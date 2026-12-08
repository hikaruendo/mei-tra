-- Coordinated cutover only. Never copied into normal production migrations.
-- Requires stopped writers, a checked backup and the matching backend release.
begin;
select pg_advisory_xact_lock(hashtext('meitra-match-cutover'));
do $$begin
 if current_setting('meitra.allow_match_cutover',true) is distinct from 'on' then
  raise exception 'match_cutover_requires_explicit_session_opt_in';
 end if;
 if exists(select 1 from public.rooms where status='playing') then
  raise exception 'match_cutover_has_reconnectable_games';
 end if;
end $$;
lock table public.rooms, public.room_players, public.game_states, public.game_history in access exclusive mode;
-- 親の部屋もメッセージ・参加者・通報も存在しない空のチャットだけを整理する。
-- 関連データのある孤立チャットは制約検証で停止させ、手動の調査を必要とする。
delete from public.chat_rooms c
where c.scope='table' and c.game_room_id is null
 and not exists(select 1 from public.rooms r where r.id=c.id)
 and not exists(select 1 from public.chat_messages m where m.room_id=c.id)
 and not exists(select 1 from public.chat_members m where m.room_id=c.id)
 and not exists(select 1 from public.chat_message_reports r where r.room_id=c.id);
alter table public.rooms add column roster_version bigint not null default 0;
drop trigger capture_ranked_match on public.game_states;
drop trigger capture_room_player_participant on public.room_players;
drop trigger capture_room_participants_on_start on public.rooms;
drop function meitra_private.capture_ranked_match();
-- Views below are read projections for persistence DTOs, never independent writers.
create temporary table _match_state_map on commit drop as
select s.id old_state_id,s.room_id,
 coalesce(nullif(s.state_data->>'rankingMatchId','')::uuid,s.id) match_id,
 s.created_at,s.game_phase
from public.game_states s;
alter table public.ranked_matches rename to game_matches;
alter table public.game_matches rename column match_id to id;
alter table public.game_matches add column room_id uuid references public.rooms(id) on delete set null,
 add column status text not null default 'in_progress' check(status in ('in_progress','completed','abandoned')),
 add column ranking_eligible boolean not null default true,
 add column validation_status text not null default 'legacy' check(validation_status in ('pending','passed','failed','legacy')),
 add column archived_through_seq bigint not null default 0 check(archived_through_seq>=0),
 add column pending_to_seq bigint,
 add column archive_operation text check(archive_operation in ('upload','purge_derived','purge_all')),
 add column archive_revision bigint not null default 0,
 add column attempt_count integer not null default 0,
 add column next_attempt_at timestamptz,
 add column lease_until timestamptz,
 add column archive_deleted_at timestamptz;
update public.game_matches set status=case when completed_at is null then 'abandoned' else 'completed' end;
alter table public.game_matches drop constraint ranked_matches_check;
update public.game_matches set completed_at=now() where status='abandoned' and completed_at is null;
alter table public.game_matches add constraint match_completion check ((status='in_progress' and completed_at is null and winning_team is null) or (status='completed' and completed_at is not null and winning_team is not null) or (status='abandoned' and completed_at is not null and winning_team is null));
update public.game_matches m set room_id=x.room_id from _match_state_map x where x.match_id=m.id;
insert into public.game_matches(id,room_id,mode,started_at,completed_at,status,ranking_eligible,validation_status)
select x.match_id,x.room_id,coalesce(r.settings->>'gameMode','normal'),coalesce(x.created_at,now()),now(),'abandoned',false,'legacy'
from _match_state_map x join public.rooms r on r.id=x.room_id
where x.game_phase is not null and x.game_phase<>'waiting'
on conflict(id) do nothing;
create index game_matches_room_started on public.game_matches(room_id,started_at desc);
create index game_matches_archive_work on public.game_matches(next_attempt_at,started_at)
 where archive_operation is not null;
create unique index game_matches_one_active_room on public.game_matches(room_id) where status='in_progress';

alter table public.ranked_match_participants rename to game_match_participants;
alter table public.game_match_participants drop constraint ranked_match_participants_pkey;
alter table public.game_match_participants drop constraint ranked_match_participants_user_id_fkey;
alter table public.game_match_participants alter column user_id drop not null;
alter table public.game_match_participants add column id uuid not null default gen_random_uuid() primary key,
 add column seat_index integer check(seat_index between 0 and 3),
 add column controller_type text not null default 'human' check(controller_type in ('human','com')),
 add column started_match boolean not null default true,
 add column joined_at timestamptz not null default now(),
 add column left_at timestamptz,
 add constraint game_match_participants_user_fkey foreign key(user_id) references auth.users(id) on delete set null,
 add constraint game_match_participants_match_identity unique(match_id,id),
 add constraint participant_interval check(left_at is null or left_at>=joined_at);
-- NULL seat_index is retained only for legacy records whose historical seat is unknown.
update public.game_match_participants p set seat_index=rp.seat_index,joined_at=m.started_at,left_at=coalesce(m.completed_at,now())
from public.game_matches m join public.room_players rp on rp.room_id=m.room_id where p.match_id=m.id and p.user_id=rp.user_id;
insert into public.game_match_participants(match_id,user_id,team,seat_index,controller_type,started_match,joined_at,left_at)
select m.id,p.user_id,coalesce(p.team_snapshot,0),rp.seat_index,'human',false,
 least(p.joined_at,coalesce(m.completed_at,now())),coalesce(m.completed_at,now())
from public.game_participants p join public.game_matches m on m.room_id=p.room_id
left join public.room_players rp on rp.id=p.seat_id and rp.room_id=p.room_id
where not exists(select 1 from public.game_match_participants mp where mp.match_id=m.id and mp.user_id=p.user_id);
create index game_match_participants_match_seat on public.game_match_participants(match_id,seat_index);
create unique index game_match_participant_active_seat on public.game_match_participants(match_id,seat_index)
 where left_at is null and seat_index is not null;

alter table public.game_history drop constraint game_history_game_state_id_fkey;
alter table public.game_history add column match_id uuid references public.game_matches(id) on delete cascade,
 add column sequence_no bigint,
 add column actor_participant_id uuid,
 add constraint history_actor_same_match foreign key(match_id,actor_participant_id)
 references public.game_match_participants(match_id,id),
 add constraint history_sequence unique(match_id,sequence_no),
 add constraint committed_frame_identity check(action_type<>'state_committed' or (match_id is not null and sequence_no is not null and sequence_no>0));
-- Keep unresolved legacy identities in private legacy event data, not invented match links.
update public.game_history h set action_data=coalesce(h.action_data,'{}')||jsonb_build_object('legacyIdentity',
 jsonb_build_object('roomId',h.room_id,'gameStateId',h.game_state_id,'actorSeatId',h.actor_seat_id,'actorKey',h.actor_key_snapshot));
update public.game_history h set match_id=x.match_id
from _match_state_map x join public.game_matches m on m.id=x.match_id
where h.game_state_id=x.old_state_id and h.timestamp>=m.started_at;
with ordered as (select id,row_number() over(partition by match_id order by timestamp,id) n from public.game_history where match_id is not null)
update public.game_history h set sequence_no=o.n from ordered o where o.id=h.id;
update public.game_history h set actor_participant_id=p.id
from public.game_match_participants p join public.game_matches m on m.id=p.match_id
join public.room_players rp on rp.room_id=m.room_id and rp.seat_index=p.seat_index
where h.match_id=p.match_id and h.actor_seat_id=rp.id;
set constraints all immediate;
alter table public.game_history drop column game_state_id,drop column room_id,drop column actor_seat_id,drop column actor_key_snapshot;

alter table public.game_states add column match_id uuid;
update public.game_states s set match_id=x.match_id from _match_state_map x
where s.id=x.old_state_id and exists(select 1 from public.game_matches m where m.id=x.match_id);
delete from public.game_states where match_id is null;
alter table public.game_states add column current_participant_id uuid;
update public.game_states s set current_participant_id=p.id from public.game_match_participants p
join public.room_players rp on rp.seat_index=p.seat_index
where p.match_id=s.match_id and s.current_seat_id=rp.id;
set constraints all immediate;
alter table public.game_states drop column id,drop column room_id,drop column current_seat_id;
alter table public.game_states alter column match_id set not null;
alter table public.game_states add primary key(match_id),
 add foreign key(match_id) references public.game_matches(id) on delete cascade,
 add foreign key(match_id,current_participant_id) references public.game_match_participants(match_id,id);
-- Preserve legacy terminal results before removing their duplicate JSON form.
update public.game_matches m set status='completed',winning_team=(s.state_data#>>'{gameOver,winningTeam}')::smallint,
 completed_at=coalesce(m.completed_at,s.updated_at,now())
from public.game_states s where s.match_id=m.id and m.status<>'completed'
 and s.state_data#>>'{gameOver,winningTeam}' in ('0','1');
update public.game_states set state_data=state_data-'rankingMatchId'-'gameOver'-'winningTeam'-'finalScores';
alter table public.game_states add constraint state_has_no_duplicate_result check(not(state_data ?| array['gameOver','winningTeam','finalScores']));
-- The old row's names are already copied only where a match is known. Preserve
-- unknown participant records as migration evidence until explicitly reconciled.
do $$begin
 if exists(select 1 from public.game_participants p join public.game_history h
   on h.match_id is null and h.action_data#>>'{legacyIdentity,roomId}'=p.room_id::text) then
  raise exception 'unresolved_legacy_participants_require_reconciliation';
 end if;
end $$;
drop function meitra_private.capture_room_player_participant();
drop function meitra_private.capture_room_participants_on_start();
drop function meitra_private.capture_game_participant(uuid,uuid,uuid,text,integer,timestamptz);
drop table public.game_participants;

-- A room may have no state before its first match. This read-only projection
-- keeps transport seat IDs out of canonical scalar state columns.
create view meitra_private.room_game_states with(security_invoker=true) as
select r.id room_id,coalesce(s.match_id,r.id) id,s.match_id,s.current_participant_id,
 rp.id current_seat_id,
 coalesce(s.game_phase,'waiting'::public.game_phase) game_phase,
 coalesce(s.round_number,1) round_number,
 coalesce(s.points_to_win,(r.settings->>'pointsToWin')::integer,5) points_to_win,
 coalesce(s.state_data,jsonb_build_object('identitySchemaVersion',2,'deck','[]'::jsonb,
 'playerStates',coalesce((select jsonb_object_agg(p.id::text,jsonb_build_object('hand','[]'::jsonb,'isPasser',false,'hasBroken',false,'hasRequiredBroken',false)) from public.room_players p where p.room_id=r.id),'{}'::jsonb))) state_data,
 coalesce(s.team_scores,'{"0":{"play":0,"total":0},"1":{"play":0,"total":0}}'::jsonb) team_scores,
 coalesce(s.team_score_records,'{"0":[],"1":[]}'::jsonb) team_score_records,
 coalesce(case when s.match_status='in_progress' then s.version else r.roster_version end,r.roster_version) version,coalesce(s.created_at,r.created_at) created_at,coalesce(s.updated_at,r.updated_at) updated_at,s.winning_team
from public.rooms r
left join lateral (select st.*,m.status match_status,m.winning_team from public.game_matches m join public.game_states st on st.match_id=m.id
 where m.room_id=r.id and (m.status='in_progress' or r.status in ('playing','finished','abandoned'))
 order by m.started_at desc,m.id desc limit 1) s on true
left join public.game_match_participants p on p.id=s.current_participant_id
left join public.room_players rp on rp.room_id=r.id and rp.seat_index=p.seat_index;
revoke all on meitra_private.room_game_states from public,anon,authenticated;
grant select on meitra_private.room_game_states to service_role;

create function meitra_private.sync_match_participants(p_match uuid,p_start boolean default false) returns void
language plpgsql security invoker set search_path='' as $$
declare m public.game_matches; rp public.room_players; current_p public.game_match_participants;
begin
 select * into m from public.game_matches where id=p_match for update;
 for rp in select * from public.room_players where room_id=m.room_id order by seat_index loop
  select * into current_p from public.game_match_participants where match_id=p_match and seat_index=rp.seat_index and left_at is null;
  if found and (current_p.user_id is distinct from rp.user_id or current_p.controller_type is distinct from case when rp.is_com then 'com' else 'human' end or current_p.team<>rp.team) then
   update public.game_match_participants set left_at=now() where id=current_p.id;current_p.id:=null;
  end if;
  if current_p.id is null then
   insert into public.game_match_participants(match_id,user_id,seat_index,team,controller_type,started_match)
   values(p_match,rp.user_id,rp.seat_index,rp.team,case when rp.is_com then 'com' else 'human' end,p_start);
  end if;
 end loop;
end $$;
create function meitra_private.match_roster_changed() returns trigger
language plpgsql security definer set search_path='' as $$
declare mid uuid;
begin
 select id into mid from public.game_matches where room_id=new.room_id and status='in_progress' for update;
 if mid is not null then perform meitra_private.sync_match_participants(mid,false);end if;
 return new;
end $$;
create trigger match_roster_changed after insert or update of user_id,is_com,team on public.room_players
for each row execute function meitra_private.match_roster_changed();

create function meitra_private.capture_match_frame() returns trigger
language plpgsql security definer set search_path='' as $$
declare mid uuid:=new.match_id; roster jsonb;
begin
 if TG_OP='UPDATE' and new.version=old.version then return new;end if;
 select jsonb_agg(jsonb_build_object('seatId',rp.id,'seatIndex',rp.seat_index,'participantId',p.id) order by rp.seat_index)
 into roster from public.game_matches m join public.room_players rp on rp.room_id=m.room_id
 join public.game_match_participants p on p.match_id=m.id and p.seat_index=rp.seat_index and p.left_at is null where m.id=mid;
 insert into public.game_history(match_id,sequence_no,action_type,action_data)
 values(mid,new.version+1,'state_committed',jsonb_build_object('state',to_jsonb(new)||jsonb_build_object('winning_team',(select winning_team from public.game_matches where id=mid)),'roster',coalesce(roster,'[]'::jsonb),'events','[]'::jsonb));
 return new;
exception when others then
 update public.game_matches set validation_status='failed' where id=mid;
 raise warning 'game_log_frame_write_failed match=% sequence=%',mid,new.version+1;
 return new;
end $$;
create trigger capture_match_frame after insert or update on public.game_states
for each row execute function meitra_private.capture_match_frame();

-- Match lifecycle has one writer. rooms.status is its room-list projection;
-- waiting/ready remains a lobby fact derived from the current roster.
create function meitra_private.refresh_lobby_status(p_room_id uuid) returns void
language plpgsql security invoker set search_path='' as $$
begin
 update public.rooms r set status=case when
   (select count(*)=coalesce((r.settings->>'maxPlayers')::integer,4)
      and bool_and(not is_com and is_ready)
    from public.room_players where room_id=r.id)
   then 'ready'::public.room_status else 'waiting'::public.room_status end
 where r.id=p_room_id and r.status in ('waiting','ready');
end $$;
create function meitra_private.project_match_lifecycle() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 -- BEFORE DELETE rooms calls abandon_room_match. Do not UPDATE the row that
 -- the enclosing DELETE is removing (Postgres triggered-data-change violation).
 if new.room_id is null or current_setting('meitra.deleting_room_id',true)=new.room_id::text then return new;end if;
 update public.rooms set
  status=case new.status when 'in_progress' then 'playing' when 'completed' then 'finished' else 'abandoned' end::public.room_status,
  last_activity_at=now(),
  roster_version=greatest(roster_version,coalesce((select version from public.game_states where match_id=new.id),0))
 where id=new.room_id;
 return new;
end $$;
create trigger project_match_insert after insert on public.game_matches
for each row execute function meitra_private.project_match_lifecycle();
create trigger project_match_status after update of status on public.game_matches
for each row when (old.status is distinct from new.status)
execute function meitra_private.project_match_lifecycle();

-- Normalize existing terminal room projections at the coordinated cutover.
update public.rooms r set status=m.status::public.room_status
from (select distinct on(room_id) room_id,
 case status when 'in_progress' then 'playing' when 'completed' then 'finished' else 'abandoned' end status
 from public.game_matches where room_id is not null order by room_id,started_at desc,id desc) m
where r.id=m.room_id and r.status in ('playing','finished','abandoned');

-- Check the final transaction, so a new match + its projection can be written
-- atomically, but a direct stale rooms.status update cannot silently succeed.
create function meitra_private.assert_room_match_lifecycle() returns trigger
language plpgsql security definer set search_path='' as $$
declare rid uuid; room_status text; active boolean;
begin
 if TG_TABLE_NAME='rooms' then rid:=new.id;else rid:=new.room_id;end if;
 select status into room_status from public.rooms where id=rid;
 if not found then return new;end if;
 select exists(select 1 from public.game_matches where room_id=rid and status='in_progress') into active;
 if active is distinct from (room_status='playing') or
   (room_status='finished' and not exists(select 1 from public.game_matches where room_id=rid and status='completed')) then
  raise exception 'room_match_lifecycle_conflict room=% status=%',rid,room_status using errcode='PT409';
 end if;
 return new;
end $$;
create constraint trigger room_match_lifecycle after insert or update of status on public.rooms
 deferrable initially deferred for each row execute function meitra_private.assert_room_match_lifecycle();
create constraint trigger verify_match_room_lifecycle after insert or update of status,room_id on public.game_matches
 deferrable initially deferred for each row execute function meitra_private.assert_room_match_lifecycle();
revoke all on function meitra_private.refresh_lobby_status(uuid),meitra_private.project_match_lifecycle(),meitra_private.assert_room_match_lifecycle() from public,anon,authenticated;
grant execute on function meitra_private.refresh_lobby_status(uuid) to service_role;

create or replace function public.atomic_update_game_state(p_room_id uuid,p_state_patch jsonb default '{}',p_scalar_patch jsonb default '{}',p_expected_version bigint default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare curr meitra_private.room_game_states; m public.game_matches; mid uuid; cp uuid; seat uuid; patch jsonb; result_team smallint;
begin
 perform 1 from public.rooms where id=p_room_id for update;
 if not found then return null;end if;
 select * into curr from meitra_private.room_game_states where room_id=p_room_id;
 if p_scalar_patch ? 'matchId' and nullif(p_scalar_patch->>'matchId','')::uuid is distinct from curr.match_id
 and (nullif(p_scalar_patch->>'matchId','') is null or exists(select 1 from public.game_matches where id=nullif(p_scalar_patch->>'matchId','')::uuid)) then
  raise exception 'game_state_match_conflict' using errcode='PT409';
 end if;
 if nullif(p_scalar_patch->>'matchId','') is not null and nullif(p_scalar_patch->>'matchId','')::uuid is distinct from curr.match_id and not exists(select 1 from public.game_matches where id=nullif(p_scalar_patch->>'matchId','')::uuid) then select roster_version into curr.version from public.rooms where id=p_room_id;end if;
 if p_expected_version is not null and curr.version<>p_expected_version then raise exception 'game_state_version_conflict' using errcode='PT409';end if;
 mid:=coalesce(nullif(p_scalar_patch->>'matchId','')::uuid,curr.match_id);
 if mid is null then
  update public.rooms set roster_version=roster_version+1,settings=case when p_scalar_patch ? 'pointsToWin' then jsonb_set(settings,'{pointsToWin}',p_scalar_patch->'pointsToWin') else settings end where id=p_room_id;
  return (select to_jsonb(s) from meitra_private.room_game_states s where room_id=p_room_id);
 end if;
 select * into m from public.game_matches where id=mid for update;
 if not found then
  if exists(select 1 from public.game_matches where room_id=p_room_id and status='in_progress') then raise exception 'room_already_has_active_match' using errcode='PT409';end if;
  if not exists(select 1 from public.rooms where id=p_room_id and status in ('waiting','ready','finished')) then raise exception 'room_cannot_start_match' using errcode='PT409';end if;
  insert into public.game_matches(id,room_id,mode,status,ranking_eligible,validation_status)
  select mid,r.id,coalesce(r.settings->>'gameMode','normal'),'in_progress',
    (select count(*)=4 and count(distinct user_id)=4 and bool_and(not is_com and user_id is not null) from public.room_players where room_id=r.id),'pending'
  from public.rooms r where r.id=p_room_id returning * into m;
  update public.game_matches set archive_operation='upload',next_attempt_at=now() where id=mid;
  perform meitra_private.sync_match_participants(mid,true);
  -- A new match must not inherit optional JSON fields from the finished match.
  curr.state_data:='{}'::jsonb;
 elsif m.room_id is distinct from p_room_id then raise exception 'match_belongs_to_other_room' using errcode='PT422';
 elsif m.status<>'in_progress' then
  update public.rooms set roster_version=roster_version+1 where id=p_room_id;
  return (select to_jsonb(s) from meitra_private.room_game_states s where room_id=p_room_id);
 end if;
 if p_state_patch ?| array['gameOver','winningTeam','finalScores'] then raise exception 'game_result_belongs_to_match' using errcode='PT422';end if;
 result_team:=nullif(p_scalar_patch->>'winningTeam','')::smallint;
 if result_team not in (0,1) then raise exception 'invalid_winning_team' using errcode='PT422';end if;
 patch:=meitra_private.canonicalize_state_identity_json(coalesce(p_state_patch,'{}'))-'rankingMatchId'-'matchId'-'players'-'playerOrder'-'teamAssignments';
 perform meitra_private.assert_state_identity_references(p_room_id,patch);
 if patch ? 'playerStates' then patch:=jsonb_set(patch,'{playerStates}',meitra_private.canonicalize_player_states(p_room_id,patch->'playerStates'));end if;
 seat:=case when p_scalar_patch ? 'currentSeatId' then nullif(p_scalar_patch->>'currentSeatId','')::uuid else curr.current_seat_id end;
 if seat is not null then
  select p.id into cp from public.room_players rp join public.game_match_participants p on p.match_id=mid and p.seat_index=rp.seat_index and p.left_at is null where rp.id=seat and rp.room_id=p_room_id;
  if cp is null then raise exception 'current_seat_not_in_match' using errcode='PT422';end if;
 end if;
 -- Finalize the canonical result before capturing the terminal state frame.
 -- Both changes commit together; history sees the winner without live JSON copies.
 if result_team is not null then
  update public.game_matches set status='completed',completed_at=now(),winning_team=result_team,
   archive_operation=coalesce(archive_operation,'upload'),next_attempt_at=now() where id=mid;
 end if;
 insert into public.game_states(match_id,current_participant_id,game_phase,round_number,points_to_win,state_data,team_scores,team_score_records,version)
 values(mid,cp,coalesce((p_scalar_patch->>'gamePhase')::public.game_phase,curr.game_phase),coalesce((p_scalar_patch->>'roundNumber')::integer,curr.round_number),
 coalesce((p_scalar_patch->>'pointsToWin')::integer,curr.points_to_win),curr.state_data||patch,
 coalesce(p_scalar_patch->'teamScores',curr.team_scores),coalesce(p_scalar_patch->'teamScoreRecords',curr.team_score_records),0)
 on conflict(match_id) do update set current_participant_id=excluded.current_participant_id,game_phase=excluded.game_phase,
 round_number=excluded.round_number,points_to_win=excluded.points_to_win,state_data=game_states.state_data||patch,
 team_scores=excluded.team_scores,team_score_records=excluded.team_score_records,version=game_states.version+1;
 if result_team is not null then
  update public.rooms set roster_version=(select version from public.game_states where match_id=mid) where id=p_room_id;
  update public.game_match_participants p set forfeited=true where p.match_id=mid and p.started_match and p.user_id is not null
   and not exists(select 1 from public.room_players rp where rp.room_id=p_room_id and rp.user_id=p.user_id and rp.team=p.team);
  update public.game_match_participants set left_at=now() where match_id=mid and left_at is null;
 end if;
 return (select to_jsonb(s) from meitra_private.room_game_states s where room_id=p_room_id);
end $$;

create or replace function public.load_room_game_state(p_room_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('gameState',to_jsonb(s),'roomPlayers',coalesce((select jsonb_agg(to_jsonb(rp) order by seat_index) from public.room_players rp where rp.room_id=p_room_id),'[]'))
 from meitra_private.room_game_states s where room_id=p_room_id;
$$;
create function public.abandon_room_match(p_room_id uuid) returns void
language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.rooms where id=p_room_id for update;
 -- Room cleanup must preserve pending privacy work and daily erasure sweeps.
 update public.game_matches set status='abandoned',completed_at=now(),
  archive_operation=coalesce(archive_operation,'upload'),next_attempt_at=now() where room_id=p_room_id and status='in_progress';
 update public.game_match_participants p set left_at=now() from public.game_matches m where p.match_id=m.id and m.room_id=p_room_id and p.left_at is null;
end $$;

create or replace function public.persist_room_roster_atomic(
  p_room_id uuid,
  p_room_players jsonb,
  p_player_states jsonb,
  p_host_id text default null,
  p_expected_version bigint default null,
  p_state_patch jsonb default '{}'::jsonb,
  p_scalar_patch jsonb default '{}'::jsonb,
  p_membership_mutation jsonb default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $function$
declare
  current_state meitra_private.room_game_states%rowtype;
  updated_state jsonb;
  player_entry jsonb;
  requested_seat_identity text;
  requested_seat_id uuid;
  existing_room_id uuid;
  incoming_seat_ids uuid[] := array[]::uuid[];
  player_seat_index integer;
  player_user_id uuid;
  canonical_player_states jsonb;
  canonical_state_patch jsonb;
  next_host_seat_id uuid;
  next_current_seat_id uuid;
  requested_current_identity text;
  lock_user_id uuid;
  mutation_type text;
  mutation_result jsonb;
  membership_mutation_applied boolean := false;
  upserted_count integer;
begin
  mutation_type := p_membership_mutation->>'type';
  if mutation_type is not null and mutation_type not in (
    'claim',
    'release',
    'complete-disconnect-timeout'
  ) then
    raise exception 'unsupported_roster_membership_mutation type=%',
      mutation_type
      using errcode = 'PT422';
  end if;

  if mutation_type = 'claim' and (
    nullif(p_membership_mutation->>'userId', '') is null
    or nullif(p_membership_mutation->>'transitionId', '') is null
  ) then
    raise exception 'claim_membership_mutation_is_incomplete'
      using errcode = 'PT422';
  end if;

  if mutation_type = 'release' and (
    nullif(p_membership_mutation->>'seatId', '') is null
    or nullif(p_membership_mutation->>'transitionId', '') is null
  ) then
    raise exception 'release_membership_mutation_is_incomplete'
      using errcode = 'PT422';
  end if;

  if mutation_type = 'complete-disconnect-timeout' and (
    nullif(p_membership_mutation->>'userId', '') is null
    or nullif(p_membership_mutation->>'expectedVersion', '') is null
    or nullif(p_membership_mutation->>'transitionId', '') is null
  ) then
    raise exception 'disconnect_membership_mutation_is_incomplete'
      using errcode = 'PT422';
  end if;

  for lock_user_id in
    select distinct nullif(player->>'userId', '')::uuid
    from jsonb_array_elements(coalesce(p_room_players, '[]'::jsonb)) as player
    where nullif(player->>'userId', '') is not null
    order by 1
  loop
    perform pg_advisory_xact_lock(
      hashtext('meitra-account-room-membership'),
      hashtext(lock_user_id::text)
    );
  end loop;

  perform 1 from public.rooms where id=p_room_id for update;
  select *
  into current_state
  from meitra_private.room_game_states
  where room_id = p_room_id;

  if not found then
    return null;
  end if;

  if p_scalar_patch ? 'matchId' and nullif(p_scalar_patch->>'matchId','')::uuid is distinct from current_state.match_id then
    raise exception 'game_state_match_conflict' using errcode='PT409';
  end if;

  if p_expected_version is not null
    and current_state.version <> p_expected_version then
    raise exception 'game_state_version_conflict room=% expected=% actual=%',
      p_room_id,
      p_expected_version,
      current_state.version
      using errcode = 'PT409';
  end if;

  if exists (
    select 1
    from (
      select (entry->>'seatIndex')::integer as seat_index, count(*)
      from jsonb_array_elements(coalesce(p_room_players, '[]'::jsonb)) as entry
      group by (entry->>'seatIndex')::integer
      having count(*) > 1
    ) as duplicate_seats
  ) then
    raise exception 'duplicate_roster_seat_index room=%', p_room_id
      using errcode = 'PT422';
  end if;

  for player_entry in
    select value
    from jsonb_array_elements(coalesce(p_room_players, '[]'::jsonb))
  loop
    if player_entry->>'seatIndex' is null then
      raise exception 'roster_seat_index_required room=%', p_room_id
        using errcode = 'PT422';
    end if;

    player_seat_index := (player_entry->>'seatIndex')::integer;
    requested_seat_identity := nullif(
      player_entry->>'seatId',
      ''
    );

    if requested_seat_identity is null then
      raise exception 'roster_seat_id_required room=% seatIndex=%',
        p_room_id,
        player_seat_index
        using errcode = 'PT422';
    end if;

    begin
      requested_seat_id := requested_seat_identity::uuid;
    exception when invalid_text_representation then
      raise exception 'invalid_roster_seat_id room=% seat=%',
        p_room_id,
        requested_seat_identity
        using errcode = 'PT422';
    end;

    existing_room_id := null;
    select room_id
    into existing_room_id
    from public.room_players
    where id = requested_seat_id
    for update;

    if found and existing_room_id <> p_room_id then
      raise exception 'roster_seat_belongs_to_other_room room=% seat=%',
        p_room_id,
        requested_seat_id
        using errcode = 'PT422';
    end if;

    if not found and exists (
      select 1
      from public.room_players
      where room_id = p_room_id
        and seat_index = player_seat_index
    ) then
      raise exception 'roster_cannot_replace_existing_seat_uuid room=% seatIndex=% requested=%',
        p_room_id,
        player_seat_index,
        requested_seat_id
        using errcode = 'PT422';
    end if;

    if requested_seat_id = any(incoming_seat_ids) then
      raise exception 'duplicate_roster_seat_id room=% seat=%',
        p_room_id,
        requested_seat_id
        using errcode = 'PT422';
    end if;

    player_user_id := nullif(player_entry->>'userId', '')::uuid;

    insert into public.room_players (
      id,
      room_id,
      user_id,
      name,
      team,
      is_ready,
      is_com,
      joined_at,
      seat_index
    ) values (
      requested_seat_id,
      p_room_id,
      player_user_id,
      player_entry->>'name',
      (player_entry->>'team')::integer,
      coalesce((player_entry->>'isReady')::boolean, false),
      coalesce((player_entry->>'isCOM')::boolean, false),
      coalesce((player_entry->>'joinedAt')::timestamptz, now()),
      player_seat_index
    )
    on conflict (id) do update
    set
      user_id = excluded.user_id,
      name = excluded.name,
      team = excluded.team,
      is_ready = excluded.is_ready,
      is_com = excluded.is_com,
      joined_at = excluded.joined_at,
      seat_index = excluded.seat_index
    where room_players.room_id = excluded.room_id;

    get diagnostics upserted_count = row_count;
    if upserted_count <> 1 then
      raise exception 'roster_seat_upsert_rejected room=% seat=% index=%',
        p_room_id,
        requested_seat_id,
        player_seat_index
        using errcode = 'PT409';
    end if;

    incoming_seat_ids := array_append(incoming_seat_ids, requested_seat_id);

    if player_user_id is not null then
      if mutation_type = 'claim'
        and p_membership_mutation->>'userId' = player_user_id::text then
        mutation_result := public.claim_room_membership(
          player_user_id,
          p_room_id,
          requested_seat_id,
          (p_membership_mutation->>'transitionId')::uuid
        );
        if mutation_result->>'result' = 'conflict' then
          raise exception 'active_room_membership_conflict user=% room=%',
            player_user_id,
            p_room_id
            using errcode = 'PT409';
        end if;
        membership_mutation_applied := true;
      end if;

      update public.active_room_memberships
      set seat_id = requested_seat_id
      where user_id = player_user_id
        and room_id = p_room_id;

      update public.room_membership_events
      set seat_id = requested_seat_id
      where user_id = player_user_id
        and seat_id is null
        and (
          from_room_id = p_room_id
          or to_room_id = p_room_id
        );
    end if;
  end loop;

  if exists (
    select 1
    from public.room_players as existing_seat
    where existing_seat.room_id = p_room_id
      and not (existing_seat.id = any(incoming_seat_ids))
  ) then
    raise exception 'roster_cannot_remove_existing_seat room=%', p_room_id
      using errcode = 'PT422';
  end if;

  if mutation_type = 'release' then
    perform public.release_room_membership_by_seat(
      p_room_id,
      (p_membership_mutation->>'seatId')::uuid,
      (p_membership_mutation->>'transitionId')::uuid
    );
    membership_mutation_applied := true;
  elsif mutation_type = 'complete-disconnect-timeout' then
    mutation_result := public.finish_room_membership_timeout(
      (p_membership_mutation->>'userId')::uuid,
      p_room_id,
      (p_membership_mutation->>'expectedVersion')::bigint,
      (p_membership_mutation->>'transitionId')::uuid,
      true
    );
    if mutation_result->>'result' <> 'completed' then
      raise exception 'disconnect_timeout_membership_stale user=% room=%',
        p_membership_mutation->>'userId',
        p_room_id
        using errcode = 'PT409';
    end if;
    membership_mutation_applied := true;
  end if;

  if mutation_type is not null and not membership_mutation_applied then
    raise exception 'roster_membership_mutation_not_applied type=% room=%',
      mutation_type,
      p_room_id
      using errcode = 'PT422';
  end if;

  if p_host_id is null then
    select host_seat_id
    into next_host_seat_id
    from public.rooms
    where id = p_room_id;
  else
    begin
      next_host_seat_id := p_host_id::uuid;
    exception when invalid_text_representation then
      raise exception 'host_seat_id_invalid room=% seat=%', p_room_id, p_host_id
        using errcode = 'PT422';
    end;
  end if;

  if next_host_seat_id is null or not exists (
    select 1
    from public.room_players
    where room_id = p_room_id
      and id = next_host_seat_id
  ) then
    raise exception 'host_seat_not_in_room room=% seat=%',
      p_room_id,
      next_host_seat_id
      using errcode = 'PT422';
  end if;

  update public.rooms
  set
    host_seat_id = next_host_seat_id,
    last_activity_at = now()
  where id = p_room_id;

  perform meitra_private.refresh_lobby_status(p_room_id);

  canonical_player_states := meitra_private.canonicalize_player_states(
    p_room_id,
    p_player_states
  );

  next_current_seat_id := current_state.current_seat_id;
  if p_scalar_patch ? 'currentSeatId' then
    requested_current_identity := nullif(
      p_scalar_patch->>'currentSeatId',
      ''
    );

    if requested_current_identity is null then
      next_current_seat_id := null;
    else
      begin
        next_current_seat_id := requested_current_identity::uuid;
      exception when invalid_text_representation then
        raise exception 'current_seat_id_invalid room=% seat=%',
          p_room_id,
          requested_current_identity
          using errcode = 'PT422';
      end;

      if not exists (
        select 1
        from public.room_players
        where room_id = p_room_id
          and id = next_current_seat_id
      ) then
        raise exception 'current_seat_not_in_room room=% seat=%',
          p_room_id,
          next_current_seat_id
          using errcode = 'PT422';
      end if;
    end if;
  end if;

  if next_current_seat_id is not null
    and not (next_current_seat_id = any(incoming_seat_ids)) then
    raise exception 'current_seat_removed_from_roster room=% seat=%',
      p_room_id,
      next_current_seat_id
      using errcode = 'PT422';
  end if;

  canonical_state_patch := coalesce(p_state_patch, '{}'::jsonb)
    - 'playerStates'
    - 'identitySchemaVersion';

  perform meitra_private.assert_state_identity_references(
    p_room_id,
    canonical_state_patch
  );

  updated_state:=public.atomic_update_game_state(p_room_id,
    canonical_state_patch||jsonb_build_object('playerStates',canonical_player_states),
    p_scalar_patch||jsonb_build_object('currentSeatId',next_current_seat_id),p_expected_version);

  return updated_state || jsonb_build_object(
    'roomPlayers', coalesce(
      (
        select jsonb_agg(to_jsonb(room_player) order by room_player.seat_index)
        from public.room_players as room_player
        where room_player.room_id = p_room_id
      ),
      '[]'::jsonb
    )
  );
end;
$function$;
CREATE OR REPLACE FUNCTION public.create_room_with_host_seat_atomic(p_room_id uuid, p_room_name text, p_host_seat_id uuid, p_host_user_id uuid, p_host_name text, p_room_settings jsonb, p_points_to_win integer, p_transition_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  current_membership public.active_room_memberships%rowtype;
  created_room public.rooms%rowtype;
  created_player public.room_players%rowtype;
begin
  if p_room_id is null
    or p_host_seat_id is null
    or p_host_user_id is null
    or p_transition_id is null then
    raise exception 'room_host_identity_required'
      using errcode = 'PT422';
  end if;

  perform pg_advisory_xact_lock(
    hashtext('meitra-account-room-membership'),
    hashtext(p_host_user_id::text)
  );

  select *
  into current_membership
  from public.active_room_memberships
  where user_id = p_host_user_id
  for update;

  if not found
    or current_membership.status <> 'moving'
    or current_membership.room_id is not null
    or current_membership.seat_id <> p_host_seat_id
    or current_membership.transition_id <> p_transition_id then
    raise exception 'room_host_membership_reservation_required user=%',
      p_host_user_id
      using errcode = 'PT409';
  end if;

  insert into public.rooms (
    id,
    name,
    host_seat_id,
    status,
    settings,
    created_at,
    updated_at,
    last_activity_at
  ) values (
    p_room_id,
    p_room_name,
    p_host_seat_id,
    'waiting',
    p_room_settings,
    now(),
    now(),
    now()
  )
  returning * into created_room;

  insert into public.room_players (
    id,
    room_id,
    user_id,
    name,
    team,
    is_ready,
    is_com,
    joined_at,
    seat_index
  ) values (
    p_host_seat_id,
    p_room_id,
    p_host_user_id,
    p_host_name,
    0,
    false,
    false,
    now(),
    0
  )
  returning * into created_player;

  update public.active_room_memberships
  set
    room_id = p_room_id,
    status = 'active',
    membership_version = membership_version + 1,
    last_seen_at = now()
  where user_id = p_host_user_id
    and transition_id = p_transition_id;

  insert into public.room_membership_events (
    transition_id,
    user_id,
    to_room_id,
    seat_id,
    event_type,
    membership_version
  ) values (
    p_transition_id,
    p_host_user_id,
    p_room_id,
    p_host_seat_id,
    'room_created_and_claimed',
    current_membership.membership_version + 1
  );

  return jsonb_build_object(
    'room', to_jsonb(created_room),
    'roomPlayer', to_jsonb(created_player)
  );
end;
$function$;

-- Include every registered player with a completed human match.
-- Preserve the response shape and grants for clients already in the stores.
create or replace function public.get_win_rate_leaderboard(
  p_mode text,
  p_viewer_id uuid
) returns jsonb
language plpgsql security definer stable
set search_path = pg_catalog, public
as $$
declare
  -- Totals contain completed matches only, so every participant has at least one.
  -- Keep this response field for existing Web and mobile clients.
  v_minimum_games constant integer := 1;
  result jsonb;
begin
  if p_mode not in ('normal', 'pro') then
    raise exception 'invalid ranking mode';
  end if;

  with totals as (
    select p.user_id, count(*)::integer as games_played,
           count(*) filter (
             where p.team = m.winning_team and not p.forfeited
           )::integer as games_won
    from public.game_match_participants p
    join public.game_matches m on m.id = p.match_id
    where m.mode = p_mode and m.status = 'completed' and m.completed_at is not null and m.ranking_eligible and p.started_match and p.user_id is not null
    group by p.user_id
  ), eligible as (
    select t.*, pr.display_name, pr.avatar_url
    from totals t
    join auth.users u on u.id = t.user_id and u.is_anonymous = false
    join public.user_profiles pr on pr.id = t.user_id
      and pr.account_deletion_started_at is null
  ), ranked as (
    select e.*, rank() over (
      order by e.games_won::numeric / e.games_played desc
    )::integer as rank,
    row_number() over (
      order by e.games_won::numeric / e.games_played desc,
               e.games_won desc, e.user_id
    ) as position
    from eligible e
  )
  select jsonb_build_object(
    'minimum_games', v_minimum_games,
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', user_id, 'display_name', display_name,
        'avatar_url', avatar_url, 'rank', rank,
        'games_played', games_played, 'games_won', games_won,
        'win_rate', round(100.0 * games_won / games_played, 1)
      ) order by position)
      from ranked where position <= 100
    ), '[]'::jsonb),
    'me', (
      select jsonb_build_object(
        'user_id', p_viewer_id, 'rank', r.rank,
        'games_played', t.games_played, 'games_won', t.games_won,
        'win_rate', round(100.0 * t.games_won / nullif(t.games_played, 0), 1)
      )
      from totals t left join ranked r on r.user_id = t.user_id
      where t.user_id = p_viewer_id
    )
  ) into result;
  return result;
end;
$$;

revoke all on function public.get_win_rate_leaderboard(text, uuid) from public, anon, authenticated;
grant execute on function public.get_win_rate_leaderboard(text, uuid) to service_role;


alter table public.chat_message_reports rename column message_id to message_id_snapshot;
alter table public.chat_message_reports rename column room_id to chat_room_id_snapshot;

-- No automatic age-based deletion can destroy unsaved game details.
create or replace function public.cleanup_old_game_data() returns void
language plpgsql security definer set search_path='' as $$begin
 -- Room retention is independent; match/log FKs preserve unsaved details.
 delete from public.rooms where updated_at<now()-interval '30 days' and status<>'playing';
end $$;
-- Backfill/report any unknown table chats before enforcing this on all old rows.
alter table public.chat_rooms validate constraint chat_room_game_scope;

revoke all on public.game_matches,public.game_match_participants,public.game_states,public.game_history from public,anon,authenticated;
grant all on public.game_matches,public.game_match_participants,public.game_states,public.game_history to service_role;

-- Only explicitly authorized server processes may use the new persistence path.
do $$declare f record;begin
 for f in select p.oid::regprocedure ident from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='meitra_private' and p.proname in ('sync_match_participants','match_roster_changed','capture_match_frame') loop
  execute format('revoke all on function %s from public,anon,authenticated',f.ident);
  execute format('grant execute on function %s to service_role',f.ident);
 end loop;
end $$;
revoke all on function public.abandon_room_match(uuid) from public,anon,authenticated;
grant execute on function public.abandon_room_match(uuid) to service_role;
create function public.append_match_event(p_room_id uuid,p_match_id uuid default null,p_sequence_no bigint default null,p_action text default null,p_actor_seat_id uuid default null,p_data jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare m public.game_matches; h public.game_history; actor uuid; event jsonb;
begin
 select * into m from public.game_matches where room_id=p_room_id and (p_match_id is null or id=p_match_id) order by started_at desc,id desc limit 1 for update;
 if not found then raise exception 'match_event_without_match';end if;
 select * into h from public.game_history where match_id=m.id and sequence_no=coalesce(p_sequence_no,(select version+1 from public.game_states where match_id=m.id)) for update;
 if not found then raise exception 'match_event_without_frame';end if;
 -- Semantic annotations are excluded by the private archive serializer; the committed snapshot remains immutable.
 select (r->>'participantId')::uuid into actor from jsonb_array_elements(h.action_data->'roster') r where r->>'seatId'=p_actor_seat_id::text;
 if p_actor_seat_id is not null and actor is null then raise exception 'match_actor_unknown';end if;
 event:=jsonb_build_object('id',gen_random_uuid(),'actionType',p_action,'actorParticipantId',actor,'actionData',coalesce(p_data,'{}'),'timestamp',clock_timestamp());
 update public.game_history set actor_participant_id=coalesce(actor_participant_id,actor),action_data=jsonb_set(action_data,'{events}',coalesce(action_data->'events','[]')||jsonb_build_array(event)) where id=h.id;
 return jsonb_build_object('id',event->'id','room_id',p_room_id,'game_state_id',m.id,'action_type',p_action,'actor_seat_id',p_actor_seat_id,'actor_key_snapshot',null,'action_data',p_data,'timestamp',event->'timestamp');
end $$;
create function public.read_room_game_events(p_room_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(event order by happened_at,event_id),'[]') from (
  select coalesce((e->>'timestamp')::timestamptz,h.timestamp) happened_at,e->>'id' event_id,jsonb_build_object('id',e->'id','room_id',p_room_id,'game_state_id',h.match_id,'action_type',e->'actionType',
   'actor_seat_id',(select r->>'seatId' from jsonb_array_elements(h.action_data->'roster') r where r->>'participantId'=e->>'actorParticipantId' limit 1),
   'actor_key_snapshot',null,'action_data',e->'actionData','timestamp',coalesce(e->'timestamp',to_jsonb(h.timestamp))) event
  from public.game_history h join public.game_matches m on m.id=h.match_id
  cross join lateral jsonb_array_elements(coalesce(h.action_data->'events','[]')) e where m.room_id=p_room_id and h.action_type='state_committed'
  union all
  select h.timestamp,h.id::text,jsonb_build_object('id',h.id,'room_id',p_room_id,'game_state_id',coalesce(h.match_id,(h.action_data#>>'{legacyIdentity,gameStateId}')::uuid),'action_type',h.action_type,
   'actor_seat_id',h.action_data#>'{legacyIdentity,actorSeatId}','actor_key_snapshot',null,'action_data',h.action_data-'legacyIdentity','timestamp',h.timestamp)
  from public.game_history h left join public.game_matches m on m.id=h.match_id
  where h.action_type<>'state_committed' and (m.room_id=p_room_id or h.action_data#>>'{legacyIdentity,roomId}'=p_room_id::text)
 ) rows;
$$;
create function public.read_room_match_participants(p_room_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 -- This compatibility DTO represents one historical member per user, not every
 -- control interval. Otherwise a reconnect/rematch would fail the history API's
 -- exactly-one-viewer check.
 select coalesce(jsonb_agg(jsonb_build_object('room_id',p_room_id,'seat_id',rp.id,'user_id',p.user_id,
  'player_name_snapshot',coalesce(pr.display_name,case when p.controller_type='com' then 'COM' else 'Deleted user' end),
  'team_snapshot',p.team,'joined_at',p.joined_at) order by p.joined_at),'[]')
 from (select distinct on (coalesce(mp.user_id::text,'seat:'||mp.seat_index::text)) mp.*,m.room_id
  from public.game_match_participants mp join public.game_matches m on m.id=mp.match_id where m.room_id=p_room_id
  order by coalesce(mp.user_id::text,'seat:'||mp.seat_index::text),mp.joined_at desc,mp.id desc) p
 join public.room_players rp on rp.room_id=p.room_id and rp.seat_index=p.seat_index
 left join public.user_profiles pr on pr.id=p.user_id;
$$;
create function public.find_finished_match_room_ids(p_user_id uuid,p_limit integer default 10) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(room_id order by completed_at desc,room_id),'[]') from (
  select m.room_id,max(m.completed_at) completed_at from public.game_matches m join public.rooms r on r.id=m.room_id
  where m.status='completed' and r.status='finished' and exists(select 1 from public.game_match_participants p where p.match_id=m.id and p.user_id=p_user_id)
  group by m.room_id order by max(m.completed_at) desc,m.room_id limit least(greatest(p_limit,1),100)
 ) finished;
$$;
revoke all on function public.find_finished_match_room_ids(uuid,integer) from public,anon,authenticated;
grant execute on function public.find_finished_match_room_ids(uuid,integer) to service_role;
revoke all on function public.append_match_event(uuid,uuid,bigint,text,uuid,jsonb),public.read_room_game_events(uuid),public.read_room_match_participants(uuid) from public,anon,authenticated;
grant execute on function public.append_match_event(uuid,uuid,bigint,text,uuid,jsonb),public.read_room_game_events(uuid),public.read_room_match_participants(uuid) to service_role;

-- All worker operations are CAS-protected by archive_revision and a bounded lease.
create function public.claim_game_archive() returns jsonb
language plpgsql security invoker set search_path='' as $$
declare m public.game_matches; last_seq bigint;
begin
 select * into m from public.game_matches where archive_operation is not null
 and coalesce(next_attempt_at,now())<=now() and coalesce(lease_until,'-infinity')<now()
 and (archive_operation<>'upload' or archived_through_seq < coalesce((select s.version+1 from public.game_states s where s.match_id=game_matches.id),(select max(sequence_no) from public.game_history h where h.match_id=game_matches.id),0))
 order by next_attempt_at nulls first,started_at,id limit 1 for update skip locked;
 if not found then return null;end if;
 select coalesce(s.version+1,(select max(sequence_no) from public.game_history where match_id=m.id),0) into last_seq
 from (select 1) x left join public.game_states s on s.match_id=m.id;
 update public.game_matches set archive_revision=archive_revision+1,lease_until=now()+interval '2 minutes',
 pending_to_seq=case when m.archive_operation='upload' then coalesce(m.pending_to_seq,least(last_seq,m.archived_through_seq+250)) else null end
 where id=m.id returning * into m;
 return to_jsonb(m);
end $$;
create function public.game_archive_lease_valid(p_match_id uuid,p_revision bigint) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.game_matches where id=p_match_id and archive_revision=p_revision and lease_until>now());
$$;
-- One current preference predicate for export and all subsequent training reads.
create function meitra_private.match_learning_allowed(p_match_id uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select not exists(select 1 from public.game_match_participants p join public.game_matches m on m.id=p.match_id
 left join public.user_profiles u on u.id=p.user_id
 where p.match_id=p_match_id and p.controller_type='human' and (p.user_id is null or u.id is null or u.account_deletion_started_at is not null
 or coalesce((u.preferences->>'gameLogLearningEnabled')::boolean,true)=false
 or coalesce((u.preferences->>'gameLogLearningEnabledSince')::timestamptz,'-infinity')>m.started_at));
$$;
revoke all on function meitra_private.match_learning_allowed(uuid) from public,anon,authenticated;
grant execute on function meitra_private.match_learning_allowed(uuid) to service_role;
create function public.list_game_training_candidates(p_after uuid default null,p_limit integer default 100) returns table(match_id uuid,archive_revision bigint,through_seq bigint)
language sql stable security invoker set search_path='' as $$
 select id,archive_revision,archived_through_seq from public.game_matches
 where status='completed' and mode='normal' and validation_status='passed' and archive_operation is null and archive_deleted_at is null
 and archived_through_seq>0 and (p_after is null or id>p_after) and meitra_private.match_learning_allowed(id)
 order by id limit least(greatest(p_limit,1),100);
$$;
revoke all on function public.list_game_training_candidates(uuid,integer) from public,anon,authenticated;
grant execute on function public.list_game_training_candidates(uuid,integer) to service_role;
create function public.read_game_archive_payload(p_match_id uuid,p_revision bigint) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare m public.game_matches; allowed boolean;
begin
 select * into m from public.game_matches where id=p_match_id and archive_revision=p_revision and lease_until>now();
 if not found then raise exception 'archive_lease_lost';end if;
 allowed:=meitra_private.match_learning_allowed(m.id);
 return jsonb_build_object('match',to_jsonb(m)-'room_id','learningAllowed',allowed,
 'participants',coalesce((select jsonb_agg(to_jsonb(p)-'user_id' order by joined_at,id) from public.game_match_participants p where p.match_id=m.id),'[]'),
 'frames',coalesce((select jsonb_agg(to_jsonb(h) order by sequence_no) from public.game_history h
 where h.match_id=m.id and h.sequence_no>m.archived_through_seq and h.sequence_no<=m.pending_to_seq),'[]'));
end $$;
create function public.finish_game_archive(p_match_id uuid,p_revision bigint,p_validation text) returns boolean
language plpgsql security invoker set search_path='' as $$
declare m public.game_matches; last_seq bigint;
begin
 select * into m from public.game_matches where id=p_match_id and archive_revision=p_revision and lease_until>now() for update;
 if not found then return false;end if;
 if m.archive_operation='upload' then
  select coalesce(version+1,m.pending_to_seq) into last_seq from (select 1) x left join public.game_states s on s.match_id=m.id;
  update public.game_matches set archived_through_seq=pending_to_seq,pending_to_seq=null,lease_until=null,attempt_count=0,
    validation_status=case when validation_status in ('failed','legacy') then validation_status when p_validation='failed' then 'failed'
      when status='completed' and pending_to_seq>=last_seq then 'passed' else 'pending' end,
    archive_operation=case when status='in_progress' or pending_to_seq<last_seq then 'upload' else null end,
    next_attempt_at=case when status='in_progress' then now()+interval '5 minutes' when pending_to_seq<last_seq then now() else null end
  where id=m.id;
 elsif m.archive_operation='purge_all' then
  -- Tombstones remain eligible for a daily sweep: an old timed-out network PUT
  -- can finish after deletion. This records the last verified-empty time.
  update public.game_matches set archive_deleted_at=now(),lease_until=null,attempt_count=0,next_attempt_at=now()+interval '1 day' where id=m.id;
 else
  select coalesce(s.version+1,(select max(sequence_no) from public.game_history where match_id=m.id),0) into last_seq from (select 1) x left join public.game_states s on s.match_id=m.id;
  update public.game_matches set archive_operation=case when status='in_progress' or archived_through_seq<last_seq then 'upload' else null end,
  pending_to_seq=null,lease_until=null,attempt_count=0,next_attempt_at=case when status='in_progress' or archived_through_seq<last_seq then now() else null end where id=m.id;
 end if;
 return true;
end $$;
create function public.fail_game_archive(p_match_id uuid,p_revision bigint) returns void
language sql security invoker set search_path='' as $$
 update public.game_matches set attempt_count=attempt_count+1,lease_until=null,
 next_attempt_at=now()+make_interval(secs=>least(3600,30*power(2,least(attempt_count,7)))::integer)
 where id=p_match_id and archive_revision=p_revision;
$$;
create function public.prune_archived_game_details() returns integer
language plpgsql security invoker set search_path='' as $$
declare mid uuid; removed integer:=0;
begin
 for mid in select m.id from public.game_matches m where m.status<>'in_progress'
 and (m.archive_operation='purge_all' or (m.archived_through_seq>0 and m.archived_through_seq>=coalesce((select version+1 from public.game_states where match_id=m.id),0)))
 and (m.completed_at<now()-interval '30 days' or m.id not in (select id from public.game_matches where status<>'in_progress' order by coalesce(completed_at,started_at) desc,id desc limit 10))
 and (exists(select 1 from public.game_states s where s.match_id=m.id) or exists(select 1 from public.game_history h where h.match_id=m.id))
 order by m.completed_at,m.id limit 100 for update skip locked loop
  delete from public.game_history where match_id=mid;
  delete from public.game_states where match_id=mid;
  removed:=removed+1;
 end loop;
 return removed;
end $$;
create function meitra_private.game_learning_changed() returns trigger
language plpgsql security invoker set search_path='' as $$
declare changed boolean:=coalesce((new.preferences->>'gameLogLearningEnabled')::boolean,true) is distinct from coalesce((old.preferences->>'gameLogLearningEnabled')::boolean,true);
begin
 -- This timestamp is server-owned; callers cannot backdate eligibility.
 new.preferences:=coalesce(new.preferences,'{}')-'gameLogLearningEnabledSince';
 if changed and coalesce((new.preferences->>'gameLogLearningEnabled')::boolean,true) then
  new.preferences:=new.preferences||jsonb_build_object('gameLogLearningEnabledSince',clock_timestamp());
 elsif old.preferences ? 'gameLogLearningEnabledSince' then
  new.preferences:=new.preferences||jsonb_build_object('gameLogLearningEnabledSince',old.preferences->'gameLogLearningEnabledSince');
 end if;
 if changed and (new.preferences->>'gameLogLearningEnabled')::boolean=false then
  update public.game_matches m set archive_operation=case when archive_operation='purge_all' then 'purge_all' else 'purge_derived' end,
  archive_revision=archive_revision+1,lease_until=null,pending_to_seq=null,next_attempt_at=now()
  where exists(select 1 from public.game_match_participants p where p.match_id=m.id and p.user_id=new.id);
 end if;
 return new;
end $$;
create trigger game_learning_changed before update of preferences on public.user_profiles
for each row execute function meitra_private.game_learning_changed();
create function meitra_private.request_user_archive_purge(p_user_id uuid) returns void
language sql security definer set search_path='' as $$
 update public.game_matches m set archive_operation='purge_all',archive_revision=archive_revision+1,
 pending_to_seq=null,lease_until=null,next_attempt_at=now()
 where exists(select 1 from public.game_match_participants p where p.match_id=m.id and p.user_id=p_user_id);
$$;
revoke all on function meitra_private.request_user_archive_purge(uuid) from public,anon,authenticated;
grant execute on function meitra_private.request_user_archive_purge(uuid) to service_role;
-- Persist deletion intent while the account-to-match association still exists.
create function meitra_private.purge_user_game_archives() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform meitra_private.request_user_archive_purge(old.id);
 return old;
end $$;
create trigger purge_user_game_archives before delete on auth.users
for each row execute function meitra_private.purge_user_game_archives();
-- The mapping is a retry record, and is removed only after identity deletion.
create function meitra_private.finish_account_mapping_cleanup() returns trigger
language plpgsql security definer set search_path='' as $$begin
 delete from meitra_private.account_anonymization_player_map where user_id=old.id;
 return old;
end $$;
create trigger finish_account_mapping_cleanup after delete on auth.users
for each row execute function meitra_private.finish_account_mapping_cleanup();
do $$declare f record;begin
 for f in select p.oid::regprocedure ident from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where (n.nspname='public' and p.proname in ('claim_game_archive','game_archive_lease_valid','read_game_archive_payload','finish_game_archive','fail_game_archive','prune_archived_game_details'))
 or (n.nspname='meitra_private' and p.proname in ('game_learning_changed','purge_user_game_archives','finish_account_mapping_cleanup')) loop
  execute format('revoke all on function %s from public,anon,authenticated',f.ident);
  execute format('grant execute on function %s to service_role',f.ident);
 end loop;
end $$;

create function meitra_private.scrub_game_personal_fields(p_value jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare result jsonb; k text; v jsonb;
begin
 if jsonb_typeof(p_value)='array' then
  select coalesce(jsonb_agg(meitra_private.scrub_game_personal_fields(value)),'[]') into result from jsonb_array_elements(p_value);return result;
 elsif jsonb_typeof(p_value)='object' then
  result:='{}';for k,v in select * from jsonb_each(p_value) loop
   if k not in ('name','playerName','playerNames','displayName','actorKey') then result:=result||jsonb_build_object(k,meitra_private.scrub_game_personal_fields(v));end if;
  end loop;return result;
 end if;return p_value;
end $$;
create or replace function public.anonymize_account_references(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare profiles public.user_profiles; states_count bigint;history_count bigint;players_count bigint;
begin
 select * into profiles from public.user_profiles where id=p_user_id for update;
 if found and profiles.account_deletion_started_at is null then raise exception 'account_anonymization_not_started';end if;
 insert into meitra_private.account_anonymization_player_map(user_id,room_id,room_player_id,was_host)
 select p_user_id,p.room_id,p.id,r.host_seat_id=p.id from public.room_players p join public.rooms r on r.id=p.room_id where p.user_id=p_user_id
 on conflict(user_id,room_player_id) do nothing;
 -- The match row owns purge intent; no archive-job table or duplicated status.
 perform meitra_private.request_user_archive_purge(p_user_id);
 update public.game_states s set state_data=meitra_private.scrub_game_personal_fields(state_data)
 where exists(select 1 from public.game_match_participants p where p.match_id=s.match_id and p.user_id=p_user_id);
 get diagnostics states_count=row_count;
 update public.game_history h set action_data=meitra_private.scrub_game_personal_fields(action_data)
 where exists(select 1 from public.game_match_participants p where p.match_id=h.match_id and p.user_id=p_user_id)
 or exists(select 1 from meitra_private.account_anonymization_player_map p where p.user_id=p_user_id and p.room_id::text=h.action_data#>>'{legacyIdentity,roomId}');
 get diagnostics history_count=row_count;
 update public.room_players set user_id=null,name='Deleted user',is_ready=false where user_id=p_user_id;
 get diagnostics players_count=row_count;
 return jsonb_build_object('anonymized_room_player_count',players_count,'anonymized_room_count',0,'anonymized_game_state_count',states_count,'anonymized_game_history_count',history_count);
end $$;
revoke all on function meitra_private.scrub_game_personal_fields(jsonb) from public,anon,authenticated;
grant execute on function meitra_private.scrub_game_personal_fields(jsonb) to service_role;


create function meitra_private.abandon_deleted_room_match() returns trigger
language plpgsql security definer set search_path='' as $$
declare previous_delete_id text:=current_setting('meitra.deleting_room_id',true);
begin
 perform set_config('meitra.deleting_room_id',old.id::text,true);
 perform public.abandon_room_match(old.id);
 perform set_config('meitra.deleting_room_id',coalesce(previous_delete_id,''),true);
 return old;
end $$;
create trigger abandon_deleted_room_match before delete on public.rooms
for each row execute function meitra_private.abandon_deleted_room_match();
revoke all on function meitra_private.abandon_deleted_room_match() from public,anon,authenticated;


create function public.reset_room_match(p_room_id uuid) returns void
language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.rooms where id=p_room_id for update;
 perform public.abandon_room_match(p_room_id);
 update public.rooms set roster_version=greatest(roster_version,coalesce((select max(s.version) from public.game_states s join public.game_matches m on m.id=s.match_id where m.room_id=p_room_id),0)),status='waiting' where id=p_room_id;
 perform meitra_private.refresh_lobby_status(p_room_id);
end $$;
revoke all on function public.reset_room_match(uuid) from public,anon,authenticated;
grant execute on function public.reset_room_match(uuid) to service_role;

commit;
