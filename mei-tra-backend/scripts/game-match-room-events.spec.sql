\o /dev/null
begin;
-- 再戦のある部屋と、記録の多い別の部屋。
insert into public.rooms(id,name,status,settings) values
 ('40000030-0000-4000-8000-000000000001','replay room','finished','{"gameMode":"normal","pointsToWin":5}'),
 ('40000031-0000-4000-8000-000000000001','busy room','finished','{"gameMode":"normal","pointsToWin":5}');
insert into public.game_matches(id,room_id,mode,status,ranking_eligible,started_at,completed_at,winning_team,validation_status) values
 ('50000030-0000-4000-8000-000000000001','40000030-0000-4000-8000-000000000001','normal','completed',false,'2026-01-01','2026-01-02',0,'pending'),
 ('50000032-0000-4000-8000-000000000001','40000030-0000-4000-8000-000000000001','normal','completed',false,'2026-01-03','2026-01-04',1,'pending');
insert into public.game_history(id,match_id,sequence_no,action_type,action_data,timestamp) values
 -- 切替前の記録（対局に結び付かなかったもの）
 ('60000001-0000-4000-8000-000000000001',null,null,'game_started','{"legacyIdentity":{"roomId":"40000030-0000-4000-8000-000000000001","gameStateId":"70000001-0000-4000-8000-000000000001","actorSeatId":"seat-old"}}','2025-12-31'),
 -- 切替前の記録（対局に結び付いたもの）
 ('60000002-0000-4000-8000-000000000001','50000030-0000-4000-8000-000000000001',1,'card_played','{"card":"A♠","legacyIdentity":{"roomId":"40000030-0000-4000-8000-000000000001","actorSeatId":"seat-1"}}','2026-01-01 01:00Z'),
 -- 切替後の記録。古い身元情報は無く、フレームの中に出来事が入る。
 ('60000003-0000-4000-8000-000000000001','50000032-0000-4000-8000-000000000001',1,'blow_passed','{}','2026-01-03 01:00Z'),
 ('60000004-0000-4000-8000-000000000001','50000032-0000-4000-8000-000000000001',2,'state_committed',
  '{"roster":[{"participantId":"p-1","seatId":"seat-2"}],"events":[{"id":"event-1","actionType":"card_played","actorParticipantId":"p-1","actionData":{"card":"K♠"},"timestamp":"2026-01-03T02:00:00Z"}]}','2026-01-03 02:00Z'),
 -- 別の部屋の、結び付きのない古い記録
 ('60000005-0000-4000-8000-000000000001',null,null,'game_started','{"legacyIdentity":{"roomId":"40000031-0000-4000-8000-000000000001"}}','2025-12-31');
-- 記録の多い別の部屋。小さい表では索引より全件読みが選ばれるので、本番に近い対局数と行の大きさにする。
insert into public.game_matches(id,room_id,mode,status,ranking_eligible,started_at,completed_at,winning_team,validation_status)
select gen_random_uuid(),'40000031-0000-4000-8000-000000000001','normal','completed',false,'2026-01-01','2026-01-02',0,'pending' from generate_series(1,50);
insert into public.game_history(match_id,sequence_no,action_type,action_data,timestamp)
select m.id,n,case when mod(n,2)=0 then 'state_committed' else 'card_played' end,jsonb_build_object('note',repeat('x',800)),'2026-01-01'
from public.game_matches m cross join generate_series(1,200) n where m.room_id='40000031-0000-4000-8000-000000000001';
analyze public.game_history;
analyze public.game_matches;
do $$declare events jsonb; rows_before bigint; rows_read bigint;begin
 select seq_tup_read+idx_tup_fetch into rows_before from pg_stat_xact_user_tables where relid='public.game_history'::regclass;
 events:=public.read_room_game_events('40000030-0000-4000-8000-000000000001');
 select seq_tup_read+idx_tup_fetch-rows_before into rows_read from pg_stat_xact_user_tables where relid='public.game_history'::regclass;
 assert (select array_agg(e->>'id' order by n) from jsonb_array_elements(events) with ordinality x(e,n))=array[
  '60000001-0000-4000-8000-000000000001','60000002-0000-4000-8000-000000000001','60000003-0000-4000-8000-000000000001','event-1'],'room events missing, duplicated or out of order: '||events::text;
 assert (select array_agg(e->>'game_state_id' order by n) from jsonb_array_elements(events) with ordinality x(e,n))=array[
  '70000001-0000-4000-8000-000000000001','50000030-0000-4000-8000-000000000001','50000032-0000-4000-8000-000000000001','50000032-0000-4000-8000-000000000001'],'event match identity changed';
 assert (select array_agg(e->>'actor_seat_id' order by n) from jsonb_array_elements(events) with ordinality x(e,n))=array['seat-old','seat-1',null,'seat-2'],'event actor changed';
 assert events#>'{1,action_data}'='{"card":"A♠"}','legacy identity leaked into event data';
 -- 別の部屋の記録が増えても、読む行は増えない。
 assert rows_read<100,'room events read unrelated history rows: '||rows_read;
 assert has_function_privilege('service_role','public.read_room_game_events(uuid)','EXECUTE'),'backend lost room events access';
 assert not has_function_privilege('authenticated','public.read_room_game_events(uuid)','EXECUTE'),'room events exposed to clients';
end $$;
rollback;
\o
\echo 'Room game events checks passed.'
