\o /dev/null
begin;
insert into public.rooms(id,name,status,settings) values
 ('41000001-0000-4000-8000-000000000001','lifecycle','waiting','{"maxPlayers":4,"pointsToWin":5}');
insert into public.room_players(id,room_id,name,team,seat_index,is_com,is_ready)
select ('2100000'||i||'-0000-4000-8000-000000000001')::uuid,
 '41000001-0000-4000-8000-000000000001','Human',mod(i,2),i-1,false,true
from generate_series(1,4) i;
do $$declare roster jsonb;begin
 select jsonb_agg(jsonb_build_object('seatId',id,'seatIndex',seat_index,'name',name,'team',team,'isCOM',is_com,'isReady',is_ready)) into roster
 from public.room_players where room_id='41000001-0000-4000-8000-000000000001';
 perform public.persist_room_roster_atomic('41000001-0000-4000-8000-000000000001',roster,'{}','21000001-0000-4000-8000-000000000001',0);
 assert (select status='ready' from public.rooms where id='41000001-0000-4000-8000-000000000001'),'ready not derived from roster';
 roster:=jsonb_set(roster,'{0,isReady}','false');
 perform public.persist_room_roster_atomic('41000001-0000-4000-8000-000000000001',roster,'{}',null,1);
 assert (select status='waiting' from public.rooms where id='41000001-0000-4000-8000-000000000001'),'unready did not update lobby';
end $$;
select public.atomic_update_game_state('41000001-0000-4000-8000-000000000001','{}',
 '{"matchId":"51000001-0000-4000-8000-000000000001","gamePhase":"blow","currentSeatId":"21000001-0000-4000-8000-000000000001"}',2);
set constraints all immediate;
do $$begin
 assert (select status='playing' from public.rooms where id='41000001-0000-4000-8000-000000000001'),'match insert not projected';
 begin
  update public.rooms set status='waiting' where id='41000001-0000-4000-8000-000000000001';
  raise exception 'direct room status bypass accepted';
 exception when sqlstate 'PT409' then null;end;
end $$;
select public.atomic_update_game_state('41000001-0000-4000-8000-000000000001','{"gameOver":{"winningTeam":0}}','{}',0);
do $$begin
 assert (select status='finished' from public.rooms where id='41000001-0000-4000-8000-000000000001'),'completion not projected';
 begin
  update public.rooms set status='playing' where id='41000001-0000-4000-8000-000000000001';
  raise exception 'playing without active match accepted';
 exception when sqlstate 'PT409' then null;end;
end $$;
select public.atomic_update_game_state('41000001-0000-4000-8000-000000000001','{"gameOver":null}',
 '{"matchId":"51000002-0000-4000-8000-000000000001","gamePhase":"blow"}',
 (select roster_version from public.rooms where id='41000001-0000-4000-8000-000000000001'));
select public.abandon_room_match('41000001-0000-4000-8000-000000000001');
do $$begin
 assert (select status='abandoned' from public.rooms where id='41000001-0000-4000-8000-000000000001'),'abandon not projected';
end $$;
select public.reset_room_match('41000001-0000-4000-8000-000000000001');
select public.atomic_update_game_state('41000001-0000-4000-8000-000000000001','{"gameOver":null}',
 '{"matchId":"51000003-0000-4000-8000-000000000001","gamePhase":"blow"}',
 (select roster_version from public.rooms where id='41000001-0000-4000-8000-000000000001'));
set constraints all deferred;
delete from public.rooms where id='41000001-0000-4000-8000-000000000001';
do $$begin
 assert (select status='abandoned' and room_id is null from public.game_matches where id='51000003-0000-4000-8000-000000000001'),'active room deletion lost or left an active match';
end $$;
set constraints all immediate;
rollback;
\o
\echo Room lifecycle projection, readiness, reset and bypass protection checks passed.
