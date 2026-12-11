-- バックエンドと同じ service_role で対局を始められることを確かめる。
-- 他の spec は postgres で実行するので、service_role に無い権限を関数が使っても通ってしまう。
\set ON_ERROR_STOP 1
\o /dev/null
begin;
insert into auth.users(id,aud,role,is_anonymous)
values('9a000001-0000-4000-8000-000000000001','authenticated','authenticated',false),
      ('9a000002-0000-4000-8000-000000000001','authenticated','authenticated',true);
insert into public.user_profiles(id,username,display_name)
values('9a000001-0000-4000-8000-000000000001','svc-start-host','host'),
      ('9a000002-0000-4000-8000-000000000001','svc-start-guest','guest')
on conflict(id) do nothing;
select public.reserve_room_membership('9a000001-0000-4000-8000-000000000001','2a000001-0000-4000-8000-000000000001','3a000001-0000-4000-8000-000000000001');
select public.create_room_with_host_seat_atomic('4a000001-0000-4000-8000-000000000001','service role start','2a000001-0000-4000-8000-000000000001','9a000001-0000-4000-8000-000000000001','host','{"pointsToWin":5,"gameMode":"normal"}',5,'3a000001-0000-4000-8000-000000000001');
insert into public.room_players(id,room_id,user_id,name,team,is_com,seat_index)
values('2a000002-0000-4000-8000-000000000001','4a000001-0000-4000-8000-000000000001','9a000002-0000-4000-8000-000000000001','guest',1,false,1),
      ('2a000003-0000-4000-8000-000000000001','4a000001-0000-4000-8000-000000000001',null,'COM',0,true,2),
      ('2a000004-0000-4000-8000-000000000001','4a000001-0000-4000-8000-000000000001',null,'COM',1,true,3);

set local role service_role;
select public.atomic_update_game_state('4a000001-0000-4000-8000-000000000001','{"playerStates":{},"deck":[],"agari":"A♠"}',
 '{"matchId":"5a000001-0000-4000-8000-000000000001","gamePhase":"blow","currentSeatId":"2a000001-0000-4000-8000-000000000001"}',null);
do $$begin
 assert (select count(*)=4 from public.game_match_participants where match_id='5a000001-0000-4000-8000-000000000001' and left_at is null),'service_role start did not create participants';
end $$;
reset role;
rollback;
\o
\echo game-match-service-role-start.spec.sql: ok
