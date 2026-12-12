-- バックエンドと同じ service_role で、対局の開始と学習用の RPC を呼べることを確かめる。
-- 他の spec は postgres で実行するので、service_role に無い権限を関数が使っても通ってしまう。
\set ON_ERROR_STOP 1
\o /dev/null
begin;
insert into auth.users(id,aud,role,is_anonymous)
values('9a000001-0000-4000-8000-000000000001','authenticated','authenticated',false),
      ('9a000002-0000-4000-8000-000000000001','authenticated','authenticated',true),
      ('9a000003-0000-4000-8000-000000000001','authenticated','authenticated',false);
insert into public.user_profiles(id,username,display_name)
values('9a000001-0000-4000-8000-000000000001','svc-start-host','host'),
      ('9a000002-0000-4000-8000-000000000001','svc-start-guest','guest'),
      ('9a000003-0000-4000-8000-000000000001','svc-start-solo','solo')
on conflict(id) do nothing;
-- 部屋A: 本登録の人、匿名ログインのゲスト、COM 2人。
select public.reserve_room_membership('9a000001-0000-4000-8000-000000000001','2a000001-0000-4000-8000-000000000001','3a000001-0000-4000-8000-000000000001');
select public.create_room_with_host_seat_atomic('4a000001-0000-4000-8000-000000000001','service role start','2a000001-0000-4000-8000-000000000001','9a000001-0000-4000-8000-000000000001','host','{"pointsToWin":5,"gameMode":"normal"}',5,'3a000001-0000-4000-8000-000000000001');
insert into public.room_players(id,room_id,user_id,name,team,is_com,seat_index)
values('2a000002-0000-4000-8000-000000000001','4a000001-0000-4000-8000-000000000001','9a000002-0000-4000-8000-000000000001','guest',1,false,1),
      ('2a000003-0000-4000-8000-000000000001','4a000001-0000-4000-8000-000000000001',null,'COM',0,true,2),
      ('2a000004-0000-4000-8000-000000000001','4a000001-0000-4000-8000-000000000001',null,'COM',1,true,3);
-- 部屋B: 本登録の人と COM 3人のプロモード。
select public.reserve_room_membership('9a000003-0000-4000-8000-000000000001','2b000001-0000-4000-8000-000000000001','3b000001-0000-4000-8000-000000000001');
select public.create_room_with_host_seat_atomic('4b000001-0000-4000-8000-000000000001','service role pro','2b000001-0000-4000-8000-000000000001','9a000003-0000-4000-8000-000000000001','solo','{"pointsToWin":7,"gameMode":"pro"}',7,'3b000001-0000-4000-8000-000000000001');
insert into public.room_players(id,room_id,user_id,name,team,is_com,seat_index)
select gen_random_uuid(),'4b000001-0000-4000-8000-000000000001',null,'COM',i%2,true,i from generate_series(1,3) i;

set local role service_role;
select public.atomic_update_game_state('4a000001-0000-4000-8000-000000000001','{"playerStates":{},"deck":[],"agari":"A♠"}',
 '{"matchId":"5a000001-0000-4000-8000-000000000001","gamePhase":"blow","currentSeatId":"2a000001-0000-4000-8000-000000000001"}',null);
select public.atomic_update_game_state('4b000001-0000-4000-8000-000000000001','{"playerStates":{},"deck":[],"agari":"A♠"}',
 '{"matchId":"5b000001-0000-4000-8000-000000000001","gamePhase":"blow","currentSeatId":"2b000001-0000-4000-8000-000000000001"}',null);
do $$begin
 assert (select count(*)=4 from public.game_match_participants where match_id='5a000001-0000-4000-8000-000000000001' and left_at is null),'service_role start did not create participants';
 assert (select learning_consent from public.game_match_participants where match_id='5a000001-0000-4000-8000-000000000001' and user_id='9a000001-0000-4000-8000-000000000001'),'service_role start did not record consent';
 assert (select learning_consent is false from public.game_match_participants where match_id='5a000001-0000-4000-8000-000000000001' and user_id='9a000002-0000-4000-8000-000000000001'),'service_role start gave an anonymous guest consent';
end $$;
-- 保存のワーカーが、リース中の対局の記録を読める。
-- 部屋Aの対局を引き当てるまで引く。ほかの spec が残した対局はリース中になるだけで、最後に rollback する。
create temporary table svc_job(job jsonb);
do $$declare j jsonb;begin
 loop
  j:=public.claim_game_archive();
  assert j is not null,'service_role never claimed the match';
  exit when (j->>'id')::uuid='5a000001-0000-4000-8000-000000000001';
 end loop;
 insert into svc_job values(j);
end $$;
do $$declare payload jsonb;begin
 payload:=public.read_game_archive_payload('5a000001-0000-4000-8000-000000000001',(select (job->>'archive_revision')::bigint from svc_job));
 assert (payload#>>'{match,points_to_win}')::int=5,'payload lost points to win';
 assert exists(select 1 from jsonb_array_elements(payload->'participants') p where p->>'user_id'='9a000001-0000-4000-8000-000000000001'),'payload lost participant user ids';
 assert not (payload->>'learningAllowed')::boolean,'payload allowed learning with an anonymous guest';
end $$;
-- 学習設定を OFF にする更新もバックエンドから通る。
update public.user_profiles set preferences=coalesce(preferences,'{}')||'{"gameLogLearningEnabled":false}' where id='9a000001-0000-4000-8000-000000000001';
do $$declare v bigint;begin
 assert (select learning_consent is false from public.game_match_participants where match_id='5a000001-0000-4000-8000-000000000001' and user_id='9a000001-0000-4000-8000-000000000001'),'service_role opt-out did not withdraw the in-progress match';
 select version into v from public.game_states where match_id='5b000001-0000-4000-8000-000000000001';
 perform public.atomic_update_game_state('4b000001-0000-4000-8000-000000000001','{}','{"winningTeam":0}',v);
end $$;
reset role;
-- 部屋Bの対局を、検証まで済んだ状態にする（ワーカーの仕事を飛ばす）。
update public.game_matches set validation_status='passed',archive_operation=null,archived_through_seq=1,lease_until=null where id='5b000001-0000-4000-8000-000000000001';
set local role service_role;
do $$begin
 assert exists(select 1 from public.list_game_training_candidates(null,100) c where c.match_id='5b000001-0000-4000-8000-000000000001'),'service_role candidates lost the pro match';
 assert not exists(select 1 from public.list_game_training_candidates(null,100) c where c.match_id='5a000001-0000-4000-8000-000000000001'),'service_role candidates included the guest match';
end $$;
reset role;
rollback;
\o
\echo game-match-service-role-start.spec.sql: ok
