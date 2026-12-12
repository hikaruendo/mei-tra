-- requires: game-match-cutover
-- 20261211120000_learning_consent_at_match_join.sql を取り消す。
-- その版の sync_match_participants は auth.users を読むが、security invoker なので
-- 呼び出し元の service_role の権限で動き、auth.users を読めずにゲーム開始が失敗していた。
-- 関数を対局モデルの切替SQL（supabase/cutovers/20261208013836_canonical_game_matches.sql）の定義へ戻す。
-- learning_consent 列は残す。戻した関数はこの列を読み書きしない。
-- 切替前のDBでは何もしない。何度適用しても同じ結果になる。
do $migration$
begin
 if to_regclass('public.game_match_participants') is null then
  raise notice 'learning consent revert skipped: game-match cutover not applied';
  return;
 end if;

 execute $sql$
create or replace function meitra_private.sync_match_participants(p_match uuid,p_start boolean default false) returns void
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
$sql$;

 execute $sql$
create or replace function meitra_private.game_learning_changed() returns trigger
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
$sql$;

 execute $sql$
create or replace function meitra_private.match_learning_allowed(p_match_id uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select not exists(select 1 from public.game_match_participants p join public.game_matches m on m.id=p.match_id
 left join public.user_profiles u on u.id=p.user_id
 where p.match_id=p_match_id and p.controller_type='human' and (p.user_id is null or u.id is null or u.account_deletion_started_at is not null
 or coalesce((u.preferences->>'gameLogLearningEnabled')::boolean,true)=false
 or coalesce((u.preferences->>'gameLogLearningEnabledSince')::timestamptz,'-infinity')>m.started_at));
$$;
$sql$;

 execute $sql$
create or replace function public.list_game_training_candidates(p_after uuid default null,p_limit integer default 100) returns table(match_id uuid,archive_revision bigint,through_seq bigint)
language sql stable security invoker set search_path='' as $$
 select id,archive_revision,archived_through_seq from public.game_matches
 where status='completed' and mode='normal' and validation_status='passed' and archive_operation is null and archive_deleted_at is null
 and archived_through_seq>0 and (p_after is null or id>p_after) and meitra_private.match_learning_allowed(id)
 order by id limit least(greatest(p_limit,1),100);
$$;
$sql$;

 execute $sql$
create or replace function public.read_game_archive_payload(p_match_id uuid,p_revision bigint) returns jsonb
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
$sql$;

 -- create or replace は既存の実行権限を保つので、権限は変えない。
end $migration$;
