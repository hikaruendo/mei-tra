\o /dev/null
begin;

-- 学習同意は参加した時点の学習設定で決まる（ADR-0006）。
create function pg_temp.make_user(p_learning boolean) returns uuid language plpgsql as $$
declare uid uuid:=gen_random_uuid();begin
 insert into auth.users(id,email,is_anonymous) values(uid,uid::text||'@consent-test.invalid',false);
 if not p_learning then
  update public.user_profiles set preferences=coalesce(preferences,'{}')||'{"gameLogLearningEnabled":false}' where id=uid;
 end if;
 return uid;
end $$;
-- p_users の NULL の席は COM が座る。
create function pg_temp.start_match(p_users uuid[],p_mode text default 'normal') returns uuid language plpgsql as $$
declare rid uuid:=gen_random_uuid(); mid uuid:=gen_random_uuid(); seat uuid;begin
 insert into public.rooms(id,name,status,settings) values(rid,'consent fixture','waiting',jsonb_build_object('gameMode',p_mode));
 insert into public.room_players(id,room_id,user_id,name,team,is_com,seat_index)
 select gen_random_uuid(),rid,p_users[i+1],'consent player',i%2,p_users[i+1] is null,i from generate_series(0,3) i;
 select id into seat from public.room_players where room_id=rid and seat_index=0;
 perform public.atomic_update_game_state(rid,'{"playerStates":{}}',jsonb_build_object('matchId',mid,'gamePhase','blow','currentSeatId',seat),0);
 update public.rooms set status='playing' where id=rid;
 return mid;
end $$;
-- 対局を終え、S3への保存と検証が済んだ状態にする。
create function pg_temp.finish_match(p_match uuid) returns void language plpgsql as $$
declare rid uuid; v bigint;begin
 select room_id into rid from public.game_matches where id=p_match;
 select version into v from public.game_states where match_id=p_match;
 perform public.atomic_update_game_state(rid,'{}','{"winningTeam":0}',v);
 update public.game_matches set validation_status='passed',archive_operation=null,archived_through_seq=v+2,lease_until=null where id=p_match;
end $$;
-- 席0の人をCOMに替え、同じ人を席0に戻す（再接続）。
create function pg_temp.reseat(p_match uuid,p_user uuid) returns void language sql as $$
 update public.room_players set user_id=null,is_com=true where user_id=p_user and room_id=(select room_id from public.game_matches where id=p_match);
 update public.room_players set user_id=p_user,is_com=false where seat_index=0 and room_id=(select room_id from public.game_matches where id=p_match);
$$;
-- p_match を引き当てるまで保存の対象を引く。ほかの spec が残した対局はリース中になるだけで、最後に rollback する。
create function pg_temp.claim_until(p_match uuid) returns jsonb language plpgsql as $$
declare job jsonb;begin
 loop
  job:=public.claim_game_archive();
  if job is null then raise exception 'match % was never claimed',p_match;end if;
  if (job->>'id')::uuid=p_match then return job;end if;
 end loop;
end $$;
create function pg_temp.is_candidate(p_match uuid) returns boolean language sql as $$
 select exists(select 1 from public.list_game_training_candidates(null,100) c where c.match_id=p_match);
$$;
create function pg_temp.consent(p_match uuid,p_user uuid) returns boolean[] language sql as $$
 select array_agg(learning_consent order by joined_at,id) from public.game_match_participants where match_id=p_match and user_id=p_user;
$$;

do $$declare a uuid; b uuid; off_user uuid; mid uuid;begin
 -- 参加した時点で OFF の人がいる対局は、あとで ON にしても候補に入らない。
 a:=pg_temp.make_user(true); off_user:=pg_temp.make_user(false);
 mid:=pg_temp.start_match(array[a,off_user,null,null]);
 assert pg_temp.consent(mid,a)=array[true],'consent at join not copied for an opted-in user';
 assert pg_temp.consent(mid,off_user)=array[false],'consent at join not copied for an opted-out user';
 assert (select bool_and(learning_consent is null) from public.game_match_participants where match_id=mid and controller_type='com'),'COM seat got a consent value';
 update public.user_profiles set preferences=preferences||'{"gameLogLearningEnabled":true}' where id=off_user;
 assert pg_temp.consent(mid,off_user)=array[false],'turning learning on mid-match changed consent';
 perform pg_temp.finish_match(mid);
 assert not pg_temp.is_candidate(mid),'match with an opted-out participant became a candidate';

 -- ON の間に終わった対局は、あとで OFF にしても候補に残り、S3 の削除も要求しない。
 a:=pg_temp.make_user(true); b:=pg_temp.make_user(true);
 mid:=pg_temp.start_match(array[a,b,null,null]);
 perform pg_temp.finish_match(mid);
 assert pg_temp.is_candidate(mid),'fully consented normal match is not a candidate';
 update public.user_profiles set preferences=preferences||'{"gameLogLearningEnabled":false}' where id=a;
 assert pg_temp.consent(mid,a)=array[true],'opt-out rewrote a finished match';
 assert pg_temp.is_candidate(mid),'opt-out removed a match collected while learning was on';
 assert (select archive_operation is null from public.game_matches where id=mid),'opt-out requested an archive purge';

 -- 進行中に OFF にした対局は外れる。途中で ON に戻して席に戻っても外れたまま。
 a:=pg_temp.make_user(true); b:=pg_temp.make_user(true);
 mid:=pg_temp.start_match(array[a,b,null,null]);
 update public.user_profiles set preferences=preferences||'{"gameLogLearningEnabled":false}' where id=a;
 assert pg_temp.consent(mid,a)=array[false],'opt-out did not withdraw an in-progress match';
 update public.user_profiles set preferences=preferences||'{"gameLogLearningEnabled":true}' where id=a;
 perform pg_temp.reseat(mid,a);
 assert pg_temp.consent(mid,a)=array[false,false],'rejoining after turning learning on restored consent';
 perform pg_temp.finish_match(mid);
 assert not pg_temp.is_candidate(mid),'match withdrawn mid-game became a candidate';

 -- 席を COM に渡して戻っても、ON のままなら同意は続く。
 a:=pg_temp.make_user(true); b:=pg_temp.make_user(true);
 mid:=pg_temp.start_match(array[a,b,null,null]);
 perform pg_temp.reseat(mid,a);
 perform pg_temp.finish_match(mid);
 assert pg_temp.consent(mid,a)=array[true,true],'reconnect lost consent';
 assert pg_temp.is_candidate(mid),'reconnected consented match is not a candidate';

 -- プロモードの対局も候補に入る。
 a:=pg_temp.make_user(true); b:=pg_temp.make_user(true);
 mid:=pg_temp.start_match(array[a,b,null,null],'pro');
 perform pg_temp.finish_match(mid);
 assert (select mode='pro' from public.game_matches where id=mid),'fixture did not create a pro match';
 assert pg_temp.is_candidate(mid),'pro match is not a training candidate';

 -- ゲストが人間として座った対局は外す。
 a:=pg_temp.make_user(true);
 mid:=pg_temp.start_match(array[a,null,null,null]);
 update public.room_players set user_id=null,is_com=false where seat_index=1 and room_id=(select room_id from public.game_matches where id=mid);
 perform pg_temp.finish_match(mid);
 assert (select learning_consent is false from public.game_match_participants where match_id=mid and seat_index=1 and controller_type='human'),'guest seat got consent';
 assert not pg_temp.is_candidate(mid),'match with a guest human became a candidate';

 -- 匿名ログインのゲストは、学習設定がONでも同意しない。あとで本登録しても、その対局は外したまま。
 a:=pg_temp.make_user(true); b:=pg_temp.make_user(true);
 update auth.users set is_anonymous=true where id=b;
 mid:=pg_temp.start_match(array[a,b,null,null]);
 perform pg_temp.finish_match(mid);
 assert (select learning_consent is false from public.game_match_participants where match_id=mid and user_id=b),'anonymous guest got consent';
 assert not pg_temp.is_candidate(mid),'match with an anonymous guest became a candidate';
 update auth.users set is_anonymous=false where id=b;
 assert not pg_temp.is_candidate(mid),'upgrading the guest account made the match a candidate';

 -- 移行前の参加行（NULL）でも、匿名ログインのゲストがいれば外す。
 update public.game_match_participants set learning_consent=null where match_id=mid;
 update auth.users set is_anonymous=true where id=b;
 assert not pg_temp.is_candidate(mid),'legacy row with an anonymous guest became a candidate';

 -- 移行前に作った参加行（NULL）は、従来どおり今の設定で判定する。
 a:=pg_temp.make_user(true); b:=pg_temp.make_user(true);
 mid:=pg_temp.start_match(array[a,b,null,null]);
 perform pg_temp.finish_match(mid);
 update public.game_match_participants set learning_consent=null where match_id=mid;
 assert pg_temp.is_candidate(mid),'legacy NULL consent with learning on is not a candidate';
 update public.user_profiles set preferences=preferences||'{"gameLogLearningEnabled":false}' where id=b;
 assert not pg_temp.is_candidate(mid),'legacy NULL consent ignored the current opt-out';
end $$;

-- 退会すると、学習に使った完了対局も含めて参加した全対局の S3 記録を消す。
do $$declare a uuid; b uuid; done_mid uuid; live_mid uuid;begin
 a:=pg_temp.make_user(true); b:=pg_temp.make_user(true);
 done_mid:=pg_temp.start_match(array[a,b,null,null]);
 perform pg_temp.finish_match(done_mid);
 assert pg_temp.is_candidate(done_mid),'deletion fixture is not a candidate';
 live_mid:=pg_temp.start_match(array[a,b,null,null]);
 update public.room_players set user_id=null,is_com=true where user_id=a;
 delete from auth.users where id=a;
 assert (select bool_and(archive_operation='purge_all') from public.game_matches where id in (done_mid,live_mid)),'account deletion did not purge every match';
 assert not pg_temp.is_candidate(done_mid),'deleted user match stayed a candidate';
end $$;

-- 学習データの取り出しは運営のワーカーだけが使える。
do $$begin
 assert not has_function_privilege('authenticated','public.list_game_training_candidates(uuid,integer)','EXECUTE'),'training candidates exposed';
 assert not has_function_privilege('authenticated','public.read_game_archive_payload(uuid,bigint)','EXECUTE'),'archive payload exposed';
 assert has_function_privilege('service_role','public.read_game_archive_payload(uuid,bigint)','EXECUTE'),'worker cannot read archive payload';
 assert not has_function_privilege('authenticated','meitra_private.is_anonymous_user(uuid)','EXECUTE'),'anonymous check exposed to clients';
 assert not has_function_privilege('anon','meitra_private.is_anonymous_user(uuid)','EXECUTE'),'anonymous check exposed to anon';
 assert has_function_privilege('service_role','meitra_private.is_anonymous_user(uuid)','EXECUTE'),'backend cannot run the anonymous check';
 assert (select prosecdef from pg_proc where oid='meitra_private.is_anonymous_user(uuid)'::regprocedure),'anonymous check does not run as its owner';
 assert not has_function_privilege('authenticated','meitra_private.game_learning_enabled(jsonb)','EXECUTE'),'learning setting check exposed to clients';
end $$;

-- S3 へ出す参加者にはユーザー ID と学習同意、対局には勝利点数が入る。
do $$declare a uuid; b uuid; mid uuid; job jsonb; payload jsonb;begin
 a:=pg_temp.make_user(true); b:=pg_temp.make_user(false);
 mid:=pg_temp.start_match(array[a,b,null,null],'pro');
 update public.game_matches set next_attempt_at=now()-interval '1 day' where id=mid;
 job:=pg_temp.claim_until(mid);
 payload:=public.read_game_archive_payload(mid,(job->>'archive_revision')::bigint);
 assert payload#>>'{match,mode}'='pro','payload lost the mode';
 assert (payload#>>'{match,points_to_win}') is not null,'payload lost points to win';
 assert not (payload->'match' ? 'room_id'),'payload exposed the room';
 assert exists(select 1 from jsonb_array_elements(payload->'participants') p where p->>'user_id'=a::text and (p->>'learning_consent')::boolean),'payload lost the opted-in user';
 assert exists(select 1 from jsonb_array_elements(payload->'participants') p where p->>'user_id'=b::text and not (p->>'learning_consent')::boolean),'payload lost the opted-out user';
 assert not (payload->>'learningAllowed')::boolean,'payload allowed learning with an opted-out user';
end $$;

rollback;
\o
\echo 'Learning consent is fixed at join, withdrawn only for in-progress matches, and erased on account deletion.'
