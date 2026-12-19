do $$begin
 assert not exists(select 1 from public.chat_rooms where id='40000099-0000-4000-8000-000000000001'),'空の孤立チャットが切替を妨げる';
end $$;
\o /dev/null
begin;
do $$declare ranked jsonb;begin
 ranked:=public.get_win_rate_leaderboard('normal','90000001-0000-4000-8000-000000000001');
 assert (ranked#>>'{me,games_played}')::int=2,'legacy games changed';
 assert (ranked#>>'{me,games_won}')::int=1,'legacy wins changed';
 assert (select not ranking_eligible and validation_status='legacy' and status='abandoned' from public.game_matches where id='50000020-0000-4000-8000-000000000001'),'legacy COM match not preserved';
 assert exists(select 1 from public.game_states where match_id='50000020-0000-4000-8000-000000000001'),'legacy COM state dropped';
 assert exists(select 1 from public.game_history where match_id='50000020-0000-4000-8000-000000000001'),'legacy COM history detached';
 assert not exists(select 1 from information_schema.tables where table_schema='public' and table_name in ('ranked_matches','ranked_match_participants','game_participants') and table_type='BASE TABLE'),'old duplicate models remain';
end $$;
select public.reserve_room_membership('90000001-0000-4000-8000-000000000001','20000005-0000-4000-8000-000000000001','30000001-0000-4000-8000-000000000001');
select public.create_room_with_host_seat_atomic('40000001-0000-4000-8000-000000000001','new room','20000005-0000-4000-8000-000000000001','90000001-0000-4000-8000-000000000001','player','{"pointsToWin":5,"gameMode":"normal"}',5,'30000001-0000-4000-8000-000000000001');
insert into public.room_players(id,room_id,user_id,name,team,is_com,seat_index)
select ('2000000'||i||'-0000-4000-8000-000000000001')::uuid,'40000001-0000-4000-8000-000000000001',null,'COM',mod(i-5,2),true,i-5 from generate_series(6,8) i;
do $$declare loaded jsonb;begin
 assert not exists(select 1 from public.game_matches where room_id='40000001-0000-4000-8000-000000000001'),'waiting room has a match';
 loaded:=public.load_room_game_state('40000001-0000-4000-8000-000000000001');
 assert loaded#>>'{gameState,game_phase}'='waiting','stateless waiting phase not projected';
 assert loaded#>>'{gameState,match_id}' is null,'stateless waiting room has a match identity';
 assert jsonb_array_length(loaded->'roomPlayers')=4,'stateless waiting roster not restored';
 assert loaded#>>'{gameState,current_seat_id}' is null,'stateless waiting room has a current turn';
 assert (select count(*)=1 from public.chat_rooms where game_room_id='40000001-0000-4000-8000-000000000001'),'table chat not atomic';
end $$;
-- Waiting rosters retain compare-and-swap semantics without a game_states row.
do $$declare roster jsonb; saved jsonb;begin
 select jsonb_agg(jsonb_build_object('seatId',id,'seatIndex',seat_index,'userId',user_id,'name',name,'team',team,'isCOM',is_com,'isReady',is_ready)) into roster from public.room_players where room_id='40000001-0000-4000-8000-000000000001';
 saved:=public.persist_room_roster_atomic('40000001-0000-4000-8000-000000000001',roster,'{}',null,0,'{}','{}','{"type":"claim","userId":"90000001-0000-4000-8000-000000000001","transitionId":"30000002-0000-4000-8000-000000000001"}');
 assert (saved->>'version')::bigint=1,'waiting roster did not advance version';
 begin
  perform public.persist_room_roster_atomic('40000001-0000-4000-8000-000000000001',roster,'{}',null,0);
  raise exception 'stale waiting roster accepted';
 exception when sqlstate 'PT409' then null;end;
 assert not exists(select 1 from public.game_states where match_id in(select id from public.game_matches where room_id='40000001-0000-4000-8000-000000000001')),'waiting roster created gameplay state';
end $$;
select public.atomic_update_game_state('40000001-0000-4000-8000-000000000001','{"playerStates":{},"deck":[],"agari":"A♠"}',
 '{"matchId":"50000003-0000-4000-8000-000000000001","gamePhase":"blow","currentSeatId":"20000005-0000-4000-8000-000000000001"}',1);
do $$declare before_version bigint;begin
 assert (select count(*)=4 from public.game_match_participants where match_id='50000003-0000-4000-8000-000000000001'),'initial participants not captured';
 assert (select not ranking_eligible from public.game_matches where id='50000003-0000-4000-8000-000000000001'),'COM game incorrectly ranked';
 assert (select count(*)=1 and max(sequence_no)=1 from public.game_history where match_id='50000003-0000-4000-8000-000000000001'),'initial frame not atomic';
 begin
  perform public.atomic_update_game_state('40000001-0000-4000-8000-000000000001','{}','{}',99);
  raise exception 'optimistic lock not enforced';
 exception when sqlstate 'PT409' then null;end;
 assert (select version=0 from public.game_states where match_id='50000003-0000-4000-8000-000000000001'),'failed write changed state';
end $$;
update public.room_players set is_com=true where id='20000005-0000-4000-8000-000000000001';
update public.room_players set is_com=false where id='20000005-0000-4000-8000-000000000001';
do $$begin
 assert (select count(*)=3 from public.game_match_participants where match_id='50000003-0000-4000-8000-000000000001' and seat_index=0),'controller intervals overwritten';
 assert (select count(*)=1 from public.game_match_participants where match_id='50000003-0000-4000-8000-000000000001' and seat_index=0 and left_at is null),'multiple active controllers';
 assert (select count(*)=1 from jsonb_array_elements(public.read_room_match_participants('40000001-0000-4000-8000-000000000001')) p where p->>'user_id'='90000001-0000-4000-8000-000000000001'),'control intervals duplicated history viewer';
end $$;
-- Duplicate result JSON is forbidden, and a failed final state write must roll
-- back the canonical winner, room lifecycle and history together.
do $$begin
 begin
  update public.game_states set state_data=state_data||'{"gameOver":{"winningTeam":1}}' where match_id='50000003-0000-4000-8000-000000000001';
  raise exception 'duplicate result JSON accepted';
 exception when check_violation then null;end;
 begin
  update public.game_states set state_data=state_data||'{"winningTeam":1,"finalScores":{}}' where match_id='50000003-0000-4000-8000-000000000001';
  raise exception 'duplicate result aliases accepted';
 exception when check_violation then null;end;
 begin
  perform public.atomic_update_game_state('40000001-0000-4000-8000-000000000001','{"gameOver":{"winningTeam":1}}','{}',0);
  raise exception 'duplicate result RPC accepted';
 exception when sqlstate 'PT422' then null;end;
 begin
  perform public.atomic_update_game_state('40000001-0000-4000-8000-000000000001','{}','{"winningTeam":0,"gamePhase":"invalid"}',0);
  raise exception 'invalid terminal frame accepted';
 exception when invalid_text_representation then null;end;
 assert (select status='in_progress' and winning_team is null from public.game_matches where id='50000003-0000-4000-8000-000000000001'),'failed completion persisted winner';
 assert (select status='playing' from public.rooms where id='40000001-0000-4000-8000-000000000001'),'failed completion changed room';
 assert (select count(*)=1 from public.game_history where match_id='50000003-0000-4000-8000-000000000001'),'failed completion captured a frame';
end $$;
select public.atomic_update_game_state('40000001-0000-4000-8000-000000000001','{}',
 '{"winningTeam":0,"teamScores":{"0":{"play":0,"total":5},"1":{"play":0,"total":2}}}',0);
do $$begin
 assert (select status='completed' and completed_at is not null from public.game_matches where id='50000003-0000-4000-8000-000000000001'),'result not canonical';
 assert (select status='completed' and winning_team=0 and not ranking_eligible from public.game_matches where id='50000021-0000-4000-8000-000000000001'),'legacy COM result lost during JSON removal';
 assert not exists(select 1 from public.game_states where state_data ? 'rankingMatchId' or state_data ? 'matchId' or state_data ? 'gameOver'),'duplicate match identity or result JSON remains';
 assert (select action_data#>>'{state,winning_team}'='0' and not(action_data#>'{state,state_data}' ? 'gameOver')
 from public.game_history where match_id='50000003-0000-4000-8000-000000000001' and sequence_no=2),'terminal archive frame lost canonical result';
 assert (select action_data#>>'{state,team_scores,0,total}'='5' from public.game_history where match_id='50000003-0000-4000-8000-000000000001' and sequence_no=2),'terminal archive lost final score';
 assert (public.load_room_game_state('40000001-0000-4000-8000-000000000001')#>>'{gameState,winning_team}')::int=0,'read projection lost winner';
 assert (select roster_version=(select version from public.game_states where match_id='50000003-0000-4000-8000-000000000001') from public.rooms where id='40000001-0000-4000-8000-000000000001'),'terminal read version differs from committed frame';

end $$;
-- A direct rematch must retain the completed match and current memberships.
create temporary table finished_snapshot as
select to_jsonb(s) state, (select jsonb_agg(to_jsonb(p) order by p.id) from public.game_match_participants p where p.match_id=s.match_id) participants
from public.game_states s where match_id='50000003-0000-4000-8000-000000000001';
do $$begin
 assert (select status='finished' from public.rooms where id='40000001-0000-4000-8000-000000000001'),'completion did not finish room atomically';
end $$;
select public.atomic_update_game_state('40000001-0000-4000-8000-000000000001','{"playerStates":{}}',
 '{"matchId":"50000004-0000-4000-8000-000000000001","gamePhase":"blow","roundNumber":1,"teamScores":{"0":{"play":0,"total":0},"1":{"play":0,"total":0}}}',(select roster_version from public.rooms where id='40000001-0000-4000-8000-000000000001'));
do $$declare other_actor uuid;begin
 assert (select status='playing' from public.rooms where id='40000001-0000-4000-8000-000000000001'),'rematch did not start room atomically';
 assert (select to_jsonb(s)=(select state from finished_snapshot) from public.game_states s where match_id='50000003-0000-4000-8000-000000000001'),'rematch mutated previous game state';
 assert (select jsonb_agg(to_jsonb(p) order by p.id)=(select participants from finished_snapshot) from public.game_match_participants p where match_id='50000003-0000-4000-8000-000000000001'),'rematch mutated previous participants';
 assert (select not (state_data ? 'agari') from public.game_states where match_id='50000004-0000-4000-8000-000000000001'),'rematch inherited prior optional JSON';
 assert (select version=0 and round_number=1 and (team_scores#>>'{0,total}')::int=0 from public.game_states where match_id='50000004-0000-4000-8000-000000000001'),'rematch did not start fresh';
 begin
  perform public.atomic_update_game_state('40000001-0000-4000-8000-000000000001','{}',jsonb_build_object('matchId',gen_random_uuid(),'gamePhase','blow'),0);
  raise exception 'duplicate start accepted';
 exception when sqlstate 'PT409' then null;end;

 select id into other_actor from public.game_match_participants where match_id='50000003-0000-4000-8000-000000000001' limit 1;
 begin
  update public.game_history set actor_participant_id=other_actor where match_id='50000004-0000-4000-8000-000000000001';
  raise exception 'cross-match actor accepted';
 exception when foreign_key_violation then null;end;
 assert (select count(*)=2 from public.game_matches where room_id='40000001-0000-4000-8000-000000000001'),'rematch overwrote previous match';
 begin
  perform public.atomic_update_game_state('40000001-0000-4000-8000-000000000001','{}','{"matchId":"50000003-0000-4000-8000-000000000001"}',0);
  raise exception 'old match write accepted at reused v0';
 exception when sqlstate 'PT409' then null;end;
 begin
  perform public.persist_room_roster_atomic('40000001-0000-4000-8000-000000000001','[]','{}',null,0,'{}','{"matchId":"50000003-0000-4000-8000-000000000001"}');
  raise exception 'old match roster accepted at reused v0';
 exception when sqlstate 'PT409' then null;end;

end $$;
-- Opt-out withdraws only the in-progress match and cannot be backdated by a client.
create temporary table claimed as select public.claim_game_archive() job;
select public.append_match_event('40000001-0000-4000-8000-000000000001','50000003-0000-4000-8000-000000000001',1,'blow_passed','20000005-0000-4000-8000-000000000001','{}');
do $$begin
 assert (select jsonb_array_length(action_data->'events')=1 from public.game_history where match_id='50000003-0000-4000-8000-000000000001' and sequence_no=1),'claimed frame discarded a public replay annotation';
end $$;
update public.user_profiles set preferences=coalesce(preferences,'{}')||'{"gameLogLearningEnabled":false,"gameLogLearningEnabledSince":"2000-01-01T00:00:00Z"}' where id='90000001-0000-4000-8000-000000000001';
do $$begin
 assert (select bool_and(learning_consent is false) from public.game_match_participants where match_id='50000004-0000-4000-8000-000000000001' and user_id='90000001-0000-4000-8000-000000000001'),'opt-out did not withdraw the in-progress match';
 assert not exists(select 1 from public.game_match_participants where match_id='50000003-0000-4000-8000-000000000001' and learning_consent is false),'opt-out rewrote a finished match';
 assert not exists(select 1 from public.game_matches where archive_operation='purge_derived'),'opt-out requested a derived purge';
end $$;
update public.user_profiles set preferences=preferences||'{"gameLogLearningEnabled":true,"gameLogLearningEnabledSince":"2000-01-01T00:00:00Z"}' where id='90000001-0000-4000-8000-000000000001';
do $$begin
 assert (select (preferences->>'gameLogLearningEnabledSince')::timestamptz>=transaction_timestamp() from public.user_profiles where id='90000001-0000-4000-8000-000000000001'),'learning timestamp forged';
end $$;
-- Room cleanup closes active matches, but does not cascade their results/logs.
delete from public.rooms where id='40000001-0000-4000-8000-000000000001';
do $$begin
 assert (select room_id is null and status='abandoned' from public.game_matches where id='50000004-0000-4000-8000-000000000001'),'room cleanup orphaned active match';
 assert not exists(select 1 from public.chat_rooms where game_room_id='40000001-0000-4000-8000-000000000001'),'table chat survived room cleanup';
 assert exists(select 1 from public.game_history where match_id='50000004-0000-4000-8000-000000000001'),'unsaved details cascaded with room';
end $$;
-- Account deletion persists purge before auth FK anonymization, without erasing opponents' outcomes.
delete from auth.users where id='90000001-0000-4000-8000-000000000001';
do $$begin
 assert (select archive_operation='purge_all' from public.game_matches where id='50000003-0000-4000-8000-000000000001'),'raw purge intent lost';
 assert exists(select 1 from public.game_match_participants where match_id='50000001-0000-4000-8000-000000000001' and user_id='90000002-0000-4000-8000-000000000001'),'opponent outcome deleted';
 assert not exists(select 1 from meitra_private.account_anonymization_player_map where user_id='90000001-0000-4000-8000-000000000001'),'completed deletion mapping retained';
end $$;
-- Pruning protects active/unverified records and enforces BOTH count and age.
do $$declare mids uuid[]:='{}'; mid uuid; n integer;begin
 for n in 1..12 loop
  mid:=gen_random_uuid();mids:=array_append(mids,mid);
  insert into public.game_matches(id,mode,status,ranking_eligible,started_at,completed_at,winning_team,archived_through_seq,validation_status)
  values(mid,'normal','completed',false,now()-n*interval '1 hour',now()-n*interval '1 hour',0,1,'passed');
  insert into public.game_states(match_id,state_data,version) values(mid,'{}',0);
 end loop;
 -- The newest record is too old even though it is within the count window.
 update public.game_matches set started_at=now()-interval '40 days',completed_at=now()-interval '40 days' where id=mids[1];
 -- An old unsaved record must stay; its watermark has never been verified.
 update public.game_matches set archived_through_seq=0 where id=mids[12];
 -- Each call removes a small batch; the worker repeats until none are left.
 while public.prune_archived_game_details()>0 loop end loop;
 assert not exists(select 1 from public.game_states where match_id=mids[1]),'30-day limit not enforced';
 assert not exists(select 1 from public.game_states where match_id=mids[11]),'count limit not enforced';
 assert exists(select 1 from public.game_states where match_id=mids[12]),'unverified details deleted';
 assert exists(select 1 from public.game_states where match_id=mids[2]),'recent verified details removed';
end $$;
-- An unchanged active match must not create empty S3 ranges every five minutes.
do $$declare mid uuid:=gen_random_uuid();begin
 update public.game_matches set archive_operation=null,lease_until=null;
 insert into public.game_matches(id,mode,status,ranking_eligible,validation_status,archive_operation)
 values(mid,'normal','in_progress',false,'pending','upload');
 insert into public.game_states(match_id,state_data,version) values(mid,'{}',0);
 update public.game_matches set archived_through_seq=1 where id=mid;
 assert public.claim_game_archive() is null,'unchanged match claimed an empty archive range';
end $$;
-- Public clients cannot write operator-only profile flags or read private frames.
do $$begin
 assert not has_table_privilege('authenticated','public.user_profiles','UPDATE'),'self profile can write pilot flag';
 assert not has_table_privilege('anon','public.game_history','SELECT'),'anonymous client can read private frames';
 assert not has_table_privilege('authenticated','public.game_states','SELECT'),'authenticated client can read private hands';
 assert has_function_privilege('service_role','public.claim_game_archive()','EXECUTE'),'worker RPC inaccessible';
 assert not has_function_privilege('authenticated','public.claim_game_archive()','EXECUTE'),'worker RPC exposed';
end $$;
rollback;
\o
\echo 'Game match migration, identity, lifecycle, opt-out and deletion checks passed.'
