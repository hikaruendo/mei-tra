-- requires: game-match-cutover
-- 学習同意を対局に参加した時点の設定で決める（ADR-0006）。auth.users は is_anonymous_user だけが読む。
-- 切替前のDBでは何もしない。何度適用しても同じ結果になる。
do $migration$
begin
 if to_regclass('public.game_match_participants') is null then
  raise notice 'learning consent migration skipped: game-match cutover not applied';
  return;
 end if;

 alter table public.game_match_participants add column if not exists learning_consent boolean;
 comment on column public.game_match_participants.learning_consent is
  '人間の参加行を作った時点の学習同意。対局中にOFFにするとfalseになり、その後ONにしても戻らない。COMの行はNULL。';

 execute $sql$
create or replace function meitra_private.game_learning_enabled(p_preferences jsonb) returns boolean
language sql immutable set search_path='' as $$
 select coalesce((p_preferences->>'gameLogLearningEnabled')::boolean,true);
$$;
$sql$;
 revoke all on function meitra_private.game_learning_enabled(jsonb) from public,anon,authenticated;
 grant execute on function meitra_private.game_learning_enabled(jsonb) to service_role;

 -- 関数の持ち主（postgres）の権限で auth.users を読む。返すのは匿名ログインかどうかだけ。
 execute $sql$
create or replace function meitra_private.is_anonymous_user(p_user_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select a.is_anonymous from auth.users a where a.id=p_user_id),false);
$$;
$sql$;
 revoke all on function meitra_private.is_anonymous_user(uuid) from public,anon,authenticated;
 grant execute on function meitra_private.is_anonymous_user(uuid) to service_role;

 execute $sql$
create or replace function meitra_private.sync_match_participants(p_match uuid,p_start boolean default false) returns void
language plpgsql security invoker set search_path='' as $$
declare m public.game_matches; rp public.room_players; current_p public.game_match_participants; consent boolean;
begin
 select * into m from public.game_matches where id=p_match for update;
 for rp in select * from public.room_players where room_id=m.room_id order by seat_index loop
  select * into current_p from public.game_match_participants where match_id=p_match and seat_index=rp.seat_index and left_at is null;
  if found and (current_p.user_id is distinct from rp.user_id or current_p.controller_type is distinct from case when rp.is_com then 'com' else 'human' end or current_p.team<>rp.team) then
   update public.game_match_participants set left_at=now() where id=current_p.id;current_p.id:=null;
  end if;
  if current_p.id is null then
   consent:=null;
   if not rp.is_com then
    -- 同じ対局へ戻った人は、最初に参加した時点の同意を引き継ぐ。途中でONにしても対象にしない。
    select meitra_private.game_learning_enabled(u.preferences)
     and coalesce((select bool_and(p.learning_consent) from public.game_match_participants p
      where p.match_id=p_match and p.user_id=rp.user_id and p.controller_type='human'),true)
    into consent from public.user_profiles u where u.id=rp.user_id;
    -- ゲスト（匿名ログイン）は学習設定に関係なく同意しない。
    if meitra_private.is_anonymous_user(rp.user_id) then consent:=false; end if;
    consent:=coalesce(consent,false);
   end if;
   insert into public.game_match_participants(match_id,user_id,seat_index,team,controller_type,started_match,learning_consent)
   values(p_match,rp.user_id,rp.seat_index,rp.team,case when rp.is_com then 'com' else 'human' end,p_start,consent);
  end if;
 end loop;
end $$;
$sql$;

 execute $sql$
create or replace function meitra_private.game_learning_changed() returns trigger
language plpgsql security invoker set search_path='' as $$
declare changed boolean:=meitra_private.game_learning_enabled(new.preferences) is distinct from meitra_private.game_learning_enabled(old.preferences);
begin
 -- This timestamp is server-owned; callers cannot backdate eligibility.
 new.preferences:=coalesce(new.preferences,'{}')-'gameLogLearningEnabledSince';
 if changed and meitra_private.game_learning_enabled(new.preferences) then
  new.preferences:=new.preferences||jsonb_build_object('gameLogLearningEnabledSince',clock_timestamp());
 elsif old.preferences ? 'gameLogLearningEnabledSince' then
  new.preferences:=new.preferences||jsonb_build_object('gameLogLearningEnabledSince',old.preferences->'gameLogLearningEnabledSince');
 end if;
 -- OFFにしたら進行中の対局だけを外す。ONの間に終わった対局と、学習済みのデータはそのまま残す。
 if changed and not meitra_private.game_learning_enabled(new.preferences) then
  update public.game_match_participants p set learning_consent=false
  from public.game_matches m
  where m.id=p.match_id and m.status='in_progress' and p.user_id=new.id and p.controller_type='human'
   and p.learning_consent is distinct from false;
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
 or meitra_private.is_anonymous_user(p.user_id)
 or p.learning_consent is false
 or (p.learning_consent is null and (not meitra_private.game_learning_enabled(u.preferences)
  or coalesce((u.preferences->>'gameLogLearningEnabledSince')::timestamptz,'-infinity')>m.started_at))));
$$;
$sql$;

 execute $sql$
create or replace function public.list_game_training_candidates(p_after uuid default null,p_limit integer default 100) returns table(match_id uuid,archive_revision bigint,through_seq bigint)
language sql stable security invoker set search_path='' as $$
 select id,archive_revision,archived_through_seq from public.game_matches
 where status='completed' and validation_status='passed' and archive_operation is null and archive_deleted_at is null
 and archived_through_seq>0 and (p_after is null or id>p_after) and meitra_private.match_learning_allowed(id)
 order by id limit least(greatest(p_limit,1),100);
$$;
$sql$;

 -- 学習で人と対局を結び付けられるように、参加者のユーザーIDと同意、対局の勝利点数を出す。
 execute $sql$
create or replace function public.read_game_archive_payload(p_match_id uuid,p_revision bigint) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare m public.game_matches; allowed boolean;
begin
 select * into m from public.game_matches where id=p_match_id and archive_revision=p_revision and lease_until>now();
 if not found then raise exception 'archive_lease_lost';end if;
 allowed:=meitra_private.match_learning_allowed(m.id);
 return jsonb_build_object('match',(to_jsonb(m)-'room_id')||jsonb_build_object('points_to_win',(select s.points_to_win from public.game_states s where s.match_id=m.id)),
 'learningAllowed',allowed,
 'participants',coalesce((select jsonb_agg(to_jsonb(p) order by joined_at,id) from public.game_match_participants p where p.match_id=m.id),'[]'),
 'frames',coalesce((select jsonb_agg(to_jsonb(h) order by sequence_no) from public.game_history h
 where h.match_id=m.id and h.sequence_no>m.archived_through_seq and h.sequence_no<=m.pending_to_seq),'[]'));
end $$;
$sql$;

 -- create or replace は既存の実行権限を保つので、5つの関数の権限は変えない。
end $migration$;
