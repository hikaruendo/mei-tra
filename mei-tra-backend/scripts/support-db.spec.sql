begin;
insert into auth.users(id,email,is_anonymous,raw_user_meta_data) values
 ('10000001-0000-4000-8000-000000000001','support-operator@example.invalid',false,'{"display_name":"operator"}'),
 ('10000002-0000-4000-8000-000000000002',null,true,'{"display_name":"guest"}'),
 ('10000003-0000-4000-8000-000000000003','support-user@example.invalid',false,'{"display_name":"player"}');
set local role service_role;
select public.support_command('settings','10000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001','{"paused":false,"provider":"api","rollout":"all","pilotIds":[]}');
select public.support_command('submit','10000002-0000-4000-8000-000000000002','10000001-0000-4000-8000-000000000001','{"conversationId":"20000000-0000-4000-8000-000000000001","requestId":"30000000-0000-4000-8000-000000000001","body":"game issue","locale":"ja","context":{"screen":"room"},"aiAvailable":true,"allowPublic":true}');
-- Network retry is idempotent, including the original conversation creation.
select public.support_command('submit','10000002-0000-4000-8000-000000000002','10000001-0000-4000-8000-000000000001','{"conversationId":"20000000-0000-4000-8000-000000000001","requestId":"30000000-0000-4000-8000-000000000001","body":"game issue","locale":"ja","context":{"screen":"room"},"aiAvailable":true,"allowPublic":true}');
do $$begin
 assert (select count(*)=1 from public.support_messages),'duplicate message';
 begin
  perform public.support_command('get','10000003-0000-4000-8000-000000000003','10000001-0000-4000-8000-000000000001','{"conversationId":"20000000-0000-4000-8000-000000000001"}');
  raise exception 'foreign conversation exposed';
 exception when others then if sqlerrm<>'support:not_found' then raise;end if;end;
 begin
  perform public.support_command('admin','10000003-0000-4000-8000-000000000003',null);
  raise exception 'unset operator allowed admin';
 exception when others then if sqlerrm<>'support:forbidden' then raise;end if;end;
 begin
  perform public.support_command('admin','10000002-0000-4000-8000-000000000002','10000002-0000-4000-8000-000000000002');
  raise exception 'anonymous operator allowed';
 exception when others then if sqlerrm<>'support:forbidden' then raise;end if;end;
end $$;
select public.support_command('claim',null,'10000001-0000-4000-8000-000000000001','{"reservationYen":1,"model":"test","aiAvailable":true,"allowPublic":true}');
do $$begin
 assert public.support_command('claim',null,'10000001-0000-4000-8000-000000000001','{"reservationYen":1,"model":"test","aiAvailable":true,"allowPublic":true}') is null,'duplicate generation';
 assert (select count(*)=1 from public.support_ai_attempts),'duplicate usage';
 assert not has_function_privilege('authenticated','public.support_command(text,uuid,uuid,jsonb)','EXECUTE'),'authenticated can invoke support';
 assert not has_table_privilege('anon','public.support_messages','SELECT'),'anon can read support';
 assert not has_table_privilege('authenticated','public.support_artifacts','SELECT'),'authenticated can read evaluations';
end $$;
select public.support_command('consent','10000002-0000-4000-8000-000000000002','10000001-0000-4000-8000-000000000001','{"conversationId":"20000000-0000-4000-8000-000000000001","allowed":true}');
select public.support_command('artifact_prepare','10000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001','{"conversationId":"20000000-0000-4000-8000-000000000001","id":"40000000-0000-4000-8000-000000000001"}');
select public.support_command('consent','10000002-0000-4000-8000-000000000002','10000001-0000-4000-8000-000000000001','{"conversationId":"20000000-0000-4000-8000-000000000001","allowed":false}');
do $$begin
 assert (select count(*)=0 from public.support_artifacts),'withdrawal left comparison';
 assert (select count(*)=1 from public.support_messages),'withdrawal deleted original';
 assert (select count(*)=1 from public.support_object_deletions),'deletion not queued';
 begin
  perform public.support_command('artifact_ready','10000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001','{"id":"40000000-0000-4000-8000-000000000001","sha256":"late"}');
  raise exception 'withdrawn comparison resurrected';
 exception when others then if sqlerrm<>'support:not_found' then raise;end if;end;
end $$;
reset role;
-- The automatic guest deletion path deletes auth.users directly, outside the application use case.
delete from auth.users where id='10000002-0000-4000-8000-000000000002';
do $$begin
 assert (select count(*)=0 from public.support_conversations),'guest deletion left conversation';
 assert (select count(*)=0 from public.support_messages),'guest deletion left messages';
 assert (select sum(reserved_yen)=1 from public.support_ai_attempts),'user deletion reset budget';
 assert (select user_id is null from public.support_ai_attempts limit 1),'user deletion retained identity';
end $$;
-- Handcrafted cases have no real user transcript or consent requirement.
set local role service_role;
select public.support_command('artifact_prepare_fixture','10000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001','{"id":"40000002-0000-4000-8000-000000000002","fixtureKey":"ja-01"}');
select public.support_command('artifact_ready','10000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001','{"id":"40000002-0000-4000-8000-000000000002","sha256":"test"}');
select public.support_command('artifact_result','10000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001','{"id":"40000002-0000-4000-8000-000000000002","resultId":"40000003-0000-4000-8000-000000000003"}');
select public.support_command('artifact_ready','10000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001','{"id":"40000003-0000-4000-8000-000000000003","sha256":"test"}');
select public.support_command('artifact_review','10000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001','{"id":"40000003-0000-4000-8000-000000000003","resultId":"40000004-0000-4000-8000-000000000004"}');
reset role;
set local role service_role;
do $$begin assert jsonb_array_length(public.support_command('artifact_list','10000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001'))=3,'operator artifact list failed';end $$;
reset role;
-- Daily starts are counted in JST, independently of monthly budget and HTTP retries.
insert into public.support_ai_attempts(id,user_id,purpose,period,reserved_yen,model)
 select gen_random_uuid(),'10000003-0000-4000-8000-000000000003','public',date_trunc('month',now() at time zone 'Asia/Tokyo')::date,0,'test' from generate_series(1,20);
set local role service_role;
select public.support_command('submit','10000003-0000-4000-8000-000000000003','10000001-0000-4000-8000-000000000001','{"conversationId":"21000003-0000-4000-8000-000000000003","requestId":"31000003-0000-4000-8000-000000000003","body":"daily limit receipt","locale":"en","context":{"screen":"help"},"aiAvailable":true,"allowPublic":true}');
do $$begin
 assert public.support_command('claim',null,'10000001-0000-4000-8000-000000000001','{"reservationYen":1,"model":"test","aiAvailable":true,"allowPublic":true}') is null,'daily start limit bypassed';
 assert (select state='limited' from public.support_messages where id='31000003-0000-4000-8000-000000000003'),'daily limit lost intake';
 assert ('2026-12-01T15:00:00Z'::timestamptz at time zone 'Asia/Tokyo')::date='2026-12-02'::date,'JST date boundary';
end $$;
reset role;
delete from public.support_ai_attempts where user_id='10000003-0000-4000-8000-000000000003';
update public.support_ai_attempts set reserved_yen=900;
set local role service_role;
select public.support_command('submit','10000003-0000-4000-8000-000000000003','10000001-0000-4000-8000-000000000001','{"conversationId":"20000003-0000-4000-8000-000000000003","requestId":"30000003-0000-4000-8000-000000000003","body":"still receive this","locale":"en","context":{"screen":"help"},"aiAvailable":true,"allowPublic":true}');
do $$begin
 assert public.support_command('claim',null,'10000001-0000-4000-8000-000000000001','{"reservationYen":1,"model":"test","aiAvailable":true,"allowPublic":true}') is null,'budget overrun';
 assert (select state='limited' from public.support_messages where id='30000003-0000-4000-8000-000000000003'),'receipt lost at budget stop';
 begin
  perform public.support_command('settings','10000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001','{"paused":false,"provider":"api","rollout":"all","pilotIds":[]}');
  raise exception 'manual resume bypassed budget';
 exception when others then if sqlerrm<>'support:rate_limited' then raise;end if;end;
end $$;
reset role;
-- An in-progress account deletion must purge support before auth deletion completes.
update public.user_profiles set account_deletion_started_at=now() where id='10000003-0000-4000-8000-000000000003';
do $$begin
 assert not exists(select 1 from public.support_conversations where user_id='10000003-0000-4000-8000-000000000003'),'deletion-start left support';
 assert (select count(*)=3 from public.support_artifacts),'synthetic fixture unexpectedly removed';
end $$;
-- Expiring an old source removes its comparison and invalidates derived answers,
-- without extending it when the conversation receives a newer message.
insert into public.support_conversations(id,user_id,locale) values('22000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001','en');
insert into public.support_messages(id,conversation_id,body,expires_at) values('32000001-0000-4000-8000-000000000001','22000001-0000-4000-8000-000000000001','old source',now()-interval '1 second');
insert into public.support_messages(id,conversation_id,body,state,answer,summary,answer_expires_at,dependencies) values('32000002-0000-4000-8000-000000000002','22000001-0000-4000-8000-000000000001','new source','answered','derived','derived',now()+interval '1 day',array['32000001-0000-4000-8000-000000000001']::uuid[]);
insert into public.support_artifacts(id,conversation_id,kind,message_ids,consent_version,object_key,expires_at) values('42000001-0000-4000-8000-000000000001','22000001-0000-4000-8000-000000000001','input',array['32000001-0000-4000-8000-000000000001']::uuid[],0,'support/42000001-0000-4000-8000-000000000001.json',now()+interval '1 day');
select private.support_expire();
do $$begin
 assert not exists(select 1 from public.support_messages where id='32000001-0000-4000-8000-000000000001'),'expired source retained';
 assert (select answer is null and summary is null from public.support_messages where id='32000002-0000-4000-8000-000000000002'),'derived text retained';
 assert not exists(select 1 from public.support_artifacts where id='42000001-0000-4000-8000-000000000001'),'source comparison retained';
 assert exists(select 1 from public.support_object_deletions where object_key='support/42000001-0000-4000-8000-000000000001.json'),'expired object not queued';
end $$;
rollback;
