\o /dev/null
begin;

create function pg_temp.make_user(p_guest boolean default false) returns uuid language plpgsql as $$
declare uid uuid:=gen_random_uuid();begin
 insert into auth.users(id,email,is_anonymous) values(uid,uid::text||'@titles-test.invalid',p_guest);
 return uid;
end $$;
-- 席0と2がチーム0、席1と3がチーム1。NULL の席は COM が座る。
create function pg_temp.start_match(p_users uuid[]) returns uuid language plpgsql as $$
declare rid uuid:=gen_random_uuid(); mid uuid:=gen_random_uuid(); seat uuid;begin
 insert into public.rooms(id,name,status,settings) values(rid,'titles fixture','waiting','{"gameMode":"normal"}');
 insert into public.room_players(id,room_id,user_id,name,team,is_com,seat_index)
 select gen_random_uuid(),rid,p_users[i+1],'titles player',i%2,p_users[i+1] is null,i from generate_series(0,3) i;
 select id into seat from public.room_players where room_id=rid and seat_index=0;
 perform public.atomic_update_game_state(rid,'{"playerStates":{}}',jsonb_build_object('matchId',mid,'gamePhase','blow','currentSeatId',seat),0);
 update public.rooms set status='playing' where id=rid;
 return mid;
end $$;
create function pg_temp.finish_match(p_match uuid,p_winner int default 0) returns void language plpgsql as $$
declare rid uuid; v bigint;begin
 select room_id into rid from public.game_matches where id=p_match;
 select version into v from public.game_states where match_id=p_match;
 perform public.atomic_update_game_state(rid,'{}',jsonb_build_object('winningTeam',p_winner),v);
end $$;
create function pg_temp.counts(p_user uuid) returns int[] language sql as $$
 select array[(s->>'human_matches')::int,(s->>'partner_wins')::int,(s->>'people')::int]
 from public.get_player_title_state(p_user) s;
$$;

do $$
declare a uuid:=pg_temp.make_user(); b uuid:=pg_temp.make_user(); c uuid:=pg_temp.make_user(); d uuid:=pg_temp.make_user();
 guest uuid:=pg_temp.make_user(true); m uuid; s jsonb;begin
 assert pg_temp.counts(a)=array[0,0,0],'counts before the first match: '||pg_temp.counts(a)::text;

 -- COMのいる対局は、縁の称号に数えない。
 m:=pg_temp.start_match(array[a,b,c,null]); perform pg_temp.finish_match(m);
 assert pg_temp.counts(a)=array[0,0,0],'a match with a COM was counted';

 -- 途中の対局も数えない。
 m:=pg_temp.start_match(array[a,b,c,d]);
 assert pg_temp.counts(a)=array[0,0,0],'an unfinished match was counted';
 perform pg_temp.finish_match(m);
 -- a と c が勝ち。a から見た相手は b, c, d の3人。
 assert pg_temp.counts(a)=array[1,1,3],'first human match: '||pg_temp.counts(a)::text;
 assert pg_temp.counts(b)=array[1,0,3],'the losing team got a partner win: '||pg_temp.counts(b)::text;

 -- 別の人と組んだ勝ちは、足し合わせない。
 perform pg_temp.finish_match(pg_temp.start_match(array[a,c,b,d]));
 assert pg_temp.counts(a)=array[2,1,3],'wins with different partners were added up';
 perform pg_temp.finish_match(pg_temp.start_match(array[a,b,c,d]));
 assert pg_temp.counts(a)=array[3,2,3],'wins with the same partner were not added up';

 -- 途中で席を離れてCOMに代わった人には数えず、残った人には数える。組んだ勝ちにはしない。
 m:=pg_temp.start_match(array[a,b,c,d]);
 update public.room_players set user_id=null,is_com=true where user_id=c and room_id=(select room_id from public.game_matches where id=m);
 perform pg_temp.finish_match(m);
 assert pg_temp.counts(c)=array[3,2,3],'a player who left was counted: '||pg_temp.counts(c)::text;
 assert pg_temp.counts(a)=array[4,2,3],'the player who stayed: '||pg_temp.counts(a)::text;

 -- 切断してCOMに代わり、同じ席へ戻った人には1回だけ数える。
 m:=pg_temp.start_match(array[a,b,c,d]);
 update public.room_players set user_id=null,is_com=true where user_id=a and room_id=(select room_id from public.game_matches where id=m);
 update public.room_players set user_id=a,is_com=false where seat_index=0 and room_id=(select room_id from public.game_matches where id=m);
 perform pg_temp.finish_match(m);
 assert pg_temp.counts(a)=array[5,3,3],'a reconnected player: '||pg_temp.counts(a)::text;

 -- 通算の局数、付けた称号、取った称号
 update public.user_profiles set games_played=12 where id=a;
 insert into public.player_titles(user_id,title) values(a,'debut');
 update public.user_profiles set worn_title='debut' where id=a;
 s:=public.get_player_title_state(a);
 assert s->>'matches'='12' and s->>'worn'='debut' and s#>>'{titles,0,key}'='debut'
  and s#>>'{titles,0,earned_at}' is not null and s#>>'{titles,0,seen_at}' is null,'saved titles: '||s::text;
 assert jsonb_array_length(s->'titles')=(select count(*) from public.titles where available)
  and s#>>'{titles,1,key}'='kaomise' and s#>>'{titles,1,name_ja}'='顔見世' and s#>'{titles,1,target}'='10'
  and s#>>'{titles,1,earned_at}' is null,'the list does not follow the master: '||s::text;
 assert not s->'titles' @> '[{"key":"manryo"}]','manryo is listed before its release';

 -- マスタにない称号は持てない。
 begin
  insert into public.player_titles(user_id,title) values(a,'emperor');
  assert false,'saved a title that is not in the master';
 exception when foreign_key_violation then null;end;

 -- 止めた称号は一覧から消え、取った人にだけ残る。
 update public.titles set available=false where key in('debut','kaomise');
 assert public.get_player_title_state(a)#>>'{titles,0,key}'='debut'
  and public.get_player_title_state(a)#>>'{titles,1,key}'='hanamichi','an unavailable title: '||public.get_player_title_state(a)::text;
 assert public.get_player_title_state(b)#>>'{titles,0,key}'='hanamichi','an unavailable title is offered';
 assert public.get_player_title_state(a)->>'worn'='debut','an unavailable title was taken off';
 begin
  update public.user_profiles set worn_title='debut' where id=b;
  assert false,'wore a title that is not owned';
 exception when foreign_key_violation then null;end;

 -- ゲスト、いない人、退会の手続き中の人
 assert public.get_player_title_state(guest) is null,'a guest has titles';
 assert public.get_player_title_state(gen_random_uuid()) is null,'an unknown player has titles';
 update public.user_profiles set account_deletion_started_at=now() where id=d;
 assert public.get_player_title_state(d) is null,'a deleting account has titles';

 -- 称号を付けたまま退会しても消せる。
 delete from auth.users where id=a;
 assert not exists(select 1 from public.player_titles where user_id=a),'titles outlived the account';

 assert has_function_privilege('service_role','public.get_player_title_state(uuid)','EXECUTE'),'backend cannot read titles';
 assert not has_function_privilege('authenticated','public.get_player_title_state(uuid)','EXECUTE')
  and not has_function_privilege('anon','public.get_player_title_state(uuid)','EXECUTE'),'title state exposed to clients';
 assert not has_table_privilege('authenticated','public.player_titles','SELECT')
  and not has_table_privilege('authenticated','public.player_titles','INSERT'),'player_titles exposed to clients';
 assert not has_table_privilege('authenticated','public.titles','SELECT')
  and not has_table_privilege('service_role','public.titles','UPDATE'),'the title master is exposed';
 assert not has_column_privilege('authenticated','public.user_profiles','worn_title','UPDATE'),'clients can set worn_title directly';
end $$;
rollback;
\o
\echo 'Player titles checks passed.'
