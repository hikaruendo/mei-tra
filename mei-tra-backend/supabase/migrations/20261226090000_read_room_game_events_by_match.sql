-- requires: game-match-cutover
-- 対局の再生・振り返りで、その部屋の記録だけを読む。
-- 切替前から残る記録を探す条件が対局との結合とORでつながっていて、毎回 game_history 全体を読んでいた。
-- 記録が増えて、本番で PostgREST の statement timeout（8秒）を超えることがあった。
-- 対局に結び付いた記録は対局から、結び付きのない古い記録は match_id が空の行だけから探す。
-- offset 0 は、部屋の対局数の見積もりが外れても全件読みの結合に変わらないよう、対局ごとに索引で読ませるため。
-- 引数と戻り値は変えないので、前のリリースもそのまま呼べる。
-- 切替前のDBでは何もしない。何度適用しても同じ結果になる。
do $migration$
begin
 if to_regprocedure('public.read_room_game_events(uuid)') is null then
  raise notice 'room game events migration skipped: game-match cutover not applied';
  return;
 end if;

 execute $sql$
create or replace function public.read_room_game_events(p_room_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(event order by happened_at,event_id),'[]') from (
  select coalesce((e->>'timestamp')::timestamptz,h.timestamp) happened_at,e->>'id' event_id,jsonb_build_object('id',e->'id','room_id',p_room_id,'game_state_id',h.match_id,'action_type',e->'actionType',
   'actor_seat_id',(select r->>'seatId' from jsonb_array_elements(h.action_data->'roster') r where r->>'participantId'=e->>'actorParticipantId' limit 1),
   'actor_key_snapshot',null,'action_data',e->'actionData','timestamp',coalesce(e->'timestamp',to_jsonb(h.timestamp))) event
  from public.game_matches m cross join lateral (select * from public.game_history where match_id=m.id offset 0) h
  cross join lateral jsonb_array_elements(coalesce(h.action_data->'events','[]')) e where m.room_id=p_room_id and h.action_type='state_committed'
  union all
  select h.timestamp,h.id::text,jsonb_build_object('id',h.id,'room_id',p_room_id,'game_state_id',h.match_id,'action_type',h.action_type,
   'actor_seat_id',h.action_data#>'{legacyIdentity,actorSeatId}','actor_key_snapshot',null,'action_data',h.action_data-'legacyIdentity','timestamp',h.timestamp)
  from public.game_matches m cross join lateral (select * from public.game_history where match_id=m.id offset 0) h
  where m.room_id=p_room_id and h.action_type<>'state_committed'
  union all
  select h.timestamp,h.id::text,jsonb_build_object('id',h.id,'room_id',p_room_id,'game_state_id',(h.action_data#>>'{legacyIdentity,gameStateId}')::uuid,'action_type',h.action_type,
   'actor_seat_id',h.action_data#>'{legacyIdentity,actorSeatId}','actor_key_snapshot',null,'action_data',h.action_data-'legacyIdentity','timestamp',h.timestamp)
  from public.game_history h
  where h.match_id is null and h.action_type<>'state_committed' and h.action_data#>>'{legacyIdentity,roomId}'=p_room_id::text
 ) rows;
$$;
$sql$;
end
$migration$;
