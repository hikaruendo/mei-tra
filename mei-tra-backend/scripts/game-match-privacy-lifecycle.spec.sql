\o /dev/null
begin;

-- Exercise the production state/roster triggers with a human opponent left in
-- the room. The departing human can then delete their account while COM plays.
create function pg_temp.start_privacy_match(p_user_id uuid)
returns uuid language plpgsql as $$
declare rid uuid:=gen_random_uuid(); mid uuid:=gen_random_uuid(); seat uuid;begin
 insert into auth.users(id,email,is_anonymous)
 values(p_user_id,p_user_id::text||'@archive-test.invalid',false);
 insert into public.rooms(id,name,status,settings)
 values(rid,'privacy lifecycle fixture','waiting','{"gameMode":"normal"}');
 insert into public.room_players(id,room_id,user_id,name,team,is_com,seat_index)
 select gen_random_uuid(),rid,
  case when i=0 then p_user_id when i=1 then '90000002-0000-4000-8000-000000000001'::uuid else null end,
  'fixture player',i%2,i>1,i from generate_series(0,3) i;
 select id into seat from public.room_players rp where rp.room_id=rid and seat_index=1;
 perform public.atomic_update_game_state(rid,'{"playerStates":{}}',
  jsonb_build_object('matchId',mid,'gamePhase','blow','currentSeatId',seat),0);
 update public.rooms set status='playing' where id=rid;
 return mid;
end $$;

-- Completion and room cleanup must preserve both pending and already-swept
-- erasure intents, as well as a pending opt-out's derived-data purge.
do $$declare
 terminal text; privacy text; swept boolean; uid uuid; mid uuid; rid uuid;
 revision bigint; job jsonb;
begin
 foreach terminal in array array['completed','abandoned'] loop
  foreach privacy in array array['purge_all','purge_derived'] loop
   foreach swept in array array[false,true] loop
    if privacy='purge_derived' and swept then continue;end if;
    uid:=gen_random_uuid();mid:=pg_temp.start_privacy_match(uid);
    select room_id into rid from public.game_matches where id=mid;
    if privacy='purge_all' then
     update public.room_players set user_id=null,is_com=true where room_id=rid and user_id=uid;
     delete from auth.users where id=uid;
     assert not exists(select 1 from public.game_match_participants where match_id=mid and user_id=uid),'deleted participant still has user identity';
    else
     update public.user_profiles set preferences=coalesce(preferences,'{}')||'{"gameLogLearningEnabled":false}' where id=uid;
     -- Opt-out no longer requests a derived purge; one left queued by the previous release must still finish.
     update public.game_matches set archive_operation='purge_derived',archive_revision=archive_revision+1,lease_until=null,pending_to_seq=null,next_attempt_at=now() where id=mid;
    end if;
    assert (select archive_operation=privacy from public.game_matches where id=mid),'privacy fixture did not request purge';
    if swept then
     update public.game_matches set next_attempt_at=now()-interval '100 days' where id=mid;
     job:=public.claim_game_archive();
     assert (job->>'id')::uuid=mid,'wrong purge job claimed';
     assert public.finish_game_archive(mid,(job->>'archive_revision')::bigint,'pending'),'purge acknowledgement failed';
     assert (select archive_deleted_at is not null from public.game_matches where id=mid),'erasure sweep not recorded';
    end if;
    select archive_revision into revision from public.game_matches where id=mid;
    if terminal='completed' then
     perform public.atomic_update_game_state(rid,'{}','{"winningTeam":0}',0);
    else
     delete from public.rooms where id=rid;
    end if;
    assert (select status=terminal and archive_operation=privacy and archive_revision=revision from public.game_matches where id=mid),
     format('%s replaced %s (already swept: %s)',terminal,privacy,swept);
    update public.game_matches set next_attempt_at=now()-interval '100 days' where id=mid;
    job:=public.claim_game_archive();
    assert (job->>'id')::uuid=mid and job->>'archive_operation'=privacy,'worker claimed upload instead of privacy operation';
    assert public.finish_game_archive(mid,(job->>'archive_revision')::bigint,'pending'),'terminal purge acknowledgement failed';
    if privacy='purge_all' then
     assert (select archive_operation='purge_all' and next_attempt_at>now() and archive_deleted_at is not null from public.game_matches where id=mid),
      'daily erasure sweep no longer scheduled';
    else
     assert (select archive_operation='upload' from public.game_matches where id=mid),'derived purge did not resume raw archiving';
     assert not meitra_private.match_learning_allowed(mid),'opted-out match became training eligible';
    end if;
   end loop;
  end loop;
 end loop;
end $$;

-- Both migration backfill and newly abandoned all-human games must leave the
-- completed-only normal/pro leaderboard totals unchanged.
do $$declare mode text; rid uuid; mid uuid; seat uuid; ranked jsonb; expected integer;begin
 foreach mode in array array['normal','pro'] loop
  expected:=case when mode='normal' then 2 else 1 end;
  ranked:=public.get_win_rate_leaderboard(mode,'90000001-0000-4000-8000-000000000001');
  assert (ranked#>>'{me,games_played}')::integer=expected,'migration counted an unfinished legacy match';
  assert (ranked#>>'{me,games_won}')::integer=1,'migration changed legacy wins';
  rid:=gen_random_uuid();mid:=gen_random_uuid();
  insert into public.rooms(id,name,status,settings) values(rid,'ranking abandonment fixture','waiting',jsonb_build_object('gameMode',mode));
  insert into public.room_players(id,room_id,user_id,name,team,is_com,seat_index)
  select gen_random_uuid(),rid,('9000000'||i||'-0000-4000-8000-000000000001')::uuid,'ranked human',i%2,false,i-1 from generate_series(1,4) i;
  select id into seat from public.room_players where room_id=rid and seat_index=0;
  perform public.atomic_update_game_state(rid,'{"playerStates":{}}',jsonb_build_object('matchId',mid,'gamePhase','blow','currentSeatId',seat),0);
  assert (select ranking_eligible and status='in_progress' from public.game_matches where id=mid),'new human match not ranking eligible';
  update public.rooms set status='playing' where id=rid;
  delete from public.rooms where id=rid;
  assert (select ranking_eligible and status='abandoned' and completed_at is not null and archive_operation='upload' from public.game_matches where id=mid),
   'room deletion did not abandon and schedule the human match';
  ranked:=public.get_win_rate_leaderboard(mode,'90000001-0000-4000-8000-000000000001');
  assert (ranked#>>'{me,games_played}')::integer=expected,'new abandoned match counted in rankings';
  assert (ranked#>>'{me,games_won}')::integer=1,'new abandoned match changed wins';
 end loop;
end $$;

rollback;
\o
\echo 'Privacy requests survive completion/cleanup; abandoned games stay out of rankings.'
