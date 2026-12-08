\o /dev/null
begin;
-- 部屋の削除後に残った、関連データのないチャットを再現する。
alter table public.chat_rooms drop constraint chat_room_game_scope;
alter table public.chat_rooms disable trigger set_chat_game_parent;
insert into public.chat_rooms(id,scope,name,visibility,message_ttl_hours)
values('40000099-0000-4000-8000-000000000001','table','empty orphan','private',24);
alter table public.chat_rooms enable trigger set_chat_game_parent;
alter table public.chat_rooms add constraint chat_room_game_scope
 check ((scope='table')=(game_room_id is not null)) not valid;
insert into auth.users(id,email,is_anonymous) values
 ('90000001-0000-4000-8000-000000000001','archive-a@example.invalid',false),
 ('90000002-0000-4000-8000-000000000001','archive-b@example.invalid',false),
 ('90000003-0000-4000-8000-000000000001','archive-c@example.invalid',false),
 ('90000004-0000-4000-8000-000000000001','archive-d@example.invalid',false);
insert into public.rooms(id,name,status,settings) values('40000009-0000-4000-8000-000000000001','legacy room','finished','{"gameMode":"normal","pointsToWin":5}');
insert into public.room_players(id,room_id,user_id,name,team,seat_index)
select ('2000000'||i||'-0000-4000-8000-000000000001')::uuid,'40000009-0000-4000-8000-000000000001',('9000000'||i||'-0000-4000-8000-000000000001')::uuid,'legacy player',mod(i,2),i-1 from generate_series(1,4) i;
insert into public.ranked_matches(match_id,mode,started_at,completed_at,winning_team) values
 ('50000001-0000-4000-8000-000000000001','normal',now()-interval '3 days',now()-interval '2 days',0),
 ('50000002-0000-4000-8000-000000000001','normal',now()-interval '1 day',now(),1),
 ('50000011-0000-4000-8000-000000000001','normal',now()-interval '1 day',null,null),
 ('50000012-0000-4000-8000-000000000001','pro',now()-interval '1 day',now(),1),
 ('50000013-0000-4000-8000-000000000001','pro',now()-interval '1 day',null,null);
insert into public.ranked_match_participants(match_id,user_id,team)
select m.match_id,('9000000'||i||'-0000-4000-8000-000000000001')::uuid,mod(i,2) from public.ranked_matches m cross join generate_series(1,4) i;
do $$declare ranked jsonb;begin
 ranked:=public.get_win_rate_leaderboard('normal','90000001-0000-4000-8000-000000000001');
 assert (ranked#>>'{me,games_played}')::int=2,'legacy normal fixture includes unfinished matches';
 ranked:=public.get_win_rate_leaderboard('pro','90000001-0000-4000-8000-000000000001');
 assert (ranked#>>'{me,games_played}')::int=1,'legacy pro fixture includes unfinished matches';
end $$;
insert into public.game_states(room_id,state_data,game_phase,version)
values('40000009-0000-4000-8000-000000000001','{"identitySchemaVersion":2,"rankingMatchId":"50000002-0000-4000-8000-000000000001","playerStates":{},"gameOver":{"winningTeam":1}}','round-end',3);
insert into public.game_history(room_id,game_state_id,action_type,actor_seat_id,action_data)
select room_id,id,'card_played','20000001-0000-4000-8000-000000000001','{"card":"A♠"}' from public.game_states;
-- Legacy COM matches were not in ranked_matches; they must still survive cutover.
insert into public.rooms(id,name,status,settings) values('40000020-0000-4000-8000-000000000001','legacy COM room','finished','{"gameMode":"normal","pointsToWin":5}');
insert into public.room_players(id,room_id,user_id,name,team,is_com,seat_index)
select ('2000002'||i||'-0000-4000-8000-000000000001')::uuid,'40000020-0000-4000-8000-000000000001',case when i=1 then '90000002-0000-4000-8000-000000000001'::uuid else null end,'legacy COM player',mod(i,2),i<>1,i-1 from generate_series(1,4) i;
insert into public.game_states(room_id,state_data,game_phase,version)
values('40000020-0000-4000-8000-000000000001','{"identitySchemaVersion":2,"rankingMatchId":"50000020-0000-4000-8000-000000000001","playerStates":{}}','round-end',2);
insert into public.game_history(room_id,game_state_id,action_type,actor_seat_id,action_data)
select room_id,id,'card_played','20000021-0000-4000-8000-000000000001','{"card":"A♠"}' from public.game_states where room_id='40000020-0000-4000-8000-000000000001';
-- A finished COM match can have a result only in the old state JSON.
insert into public.rooms(id,name,status,settings) values('40000021-0000-4000-8000-000000000001','legacy completed COM room','finished','{"gameMode":"normal","pointsToWin":5}');
insert into public.room_players(id,room_id,name,team,is_com,seat_index)
select gen_random_uuid(),'40000021-0000-4000-8000-000000000001','COM',mod(i,2),true,i from generate_series(0,3) i;
insert into public.game_states(room_id,state_data,team_scores,game_phase,version)
values('40000021-0000-4000-8000-000000000001','{"identitySchemaVersion":2,"rankingMatchId":"50000021-0000-4000-8000-000000000001","playerStates":{},"gameOver":{"winningTeam":0,"finalScores":{"0":{"play":0,"total":5},"1":{"play":0,"total":2}}}}','{"0":{"play":0,"total":5},"1":{"play":0,"total":2}}','round-end',2);
commit;
