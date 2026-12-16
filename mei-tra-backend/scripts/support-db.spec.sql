begin;
insert into auth.users(id,email,is_anonymous,raw_user_meta_data) values
 ('10000001-0000-4000-8000-000000000001','support-operator@example.invalid',false,'{"display_name":"operator"}'),
 ('10000002-0000-4000-8000-000000000002',null,true,'{"display_name":"guest"}'),
 ('10000003-0000-4000-8000-000000000003','support-user@example.invalid',false,'{"display_name":"player"}');
set local role service_role;
select public.support_command('settings','10000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001','{"paused":false,"provider":"api","rollout":"all","pilotIds":[]}');
-- No body or conversation is saved unless the first submission includes consent.
do $$begin
 begin
  perform public.support_command('submit','10000003-0000-4000-8000-000000000003','10000001-0000-4000-8000-000000000001','{"conversationId":"20000009-0000-4000-8000-000000000009","requestId":"30000009-0000-4000-8000-000000000009","body":"not consented","locale":"en","context":{"screen":"rooms"},"aiAvailable":true,"allowPublic":true}');
  raise exception 'missing AI consent accepted';
 exception when others then if sqlerrm<>'support:consent_required' then raise;end if;end;
 assert not exists(select 1 from public.support_conversations where id='20000009-0000-4000-8000-000000000009'),'missing consent persisted a conversation';
end $$;
select public.support_command('submit','10000002-0000-4000-8000-000000000002','10000001-0000-4000-8000-000000000001','{"conversationId":"20000000-0000-4000-8000-000000000001","requestId":"30000000-0000-4000-8000-000000000001","body":"game issue","locale":"ja","context":{"screen":"room"},"aiAvailable":true,"aiConsentVersion":1,"allowPublic":true}');
-- Network retry is idempotent, including the original conversation creation.
select public.support_command('submit','10000002-0000-4000-8000-000000000002','10000001-0000-4000-8000-000000000001','{"conversationId":"20000000-0000-4000-8000-000000000001","requestId":"30000000-0000-4000-8000-000000000001","body":"game issue","locale":"ja","context":{"screen":"room"},"aiAvailable":true,"aiConsentVersion":1,"allowPublic":true}');
do $$begin
 assert (select count(*)=1 from public.support_messages),'duplicate message';
 assert (select ai_consent_version=1 and ai_consent_at is not null from public.support_conversations limit 1),'AI consent was not recorded';
 assert (public.support_command('get','10000002-0000-4000-8000-000000000002','10000001-0000-4000-8000-000000000001','{"conversationId":"20000000-0000-4000-8000-000000000001"}')->>'aiConsentVersion')::int=1,'stored consent missing from projection';
 assert not (public.support_command('get','10000002-0000-4000-8000-000000000002','10000001-0000-4000-8000-000000000001','{"conversationId":"20000000-0000-4000-8000-000000000001"}') ? 'comparisonAllowed'),'comparison permission exposed';
 begin
  perform public.support_command('consent','10000002-0000-4000-8000-000000000002','10000001-0000-4000-8000-000000000001','{"conversationId":"20000000-0000-4000-8000-000000000001","allowed":true}');
  raise exception 'removed consent action allowed';
 exception when others then if sqlerrm<>'support:invalid' then raise;end if;end;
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
 assert not has_table_privilege('authenticated','public.support_conversations','SELECT'),'authenticated can read conversations';
 assert to_regclass('public.support_artifacts') is null,'comparison artifacts still exist';
 assert to_regclass('public.support_object_deletions') is null,'comparison deletion queue still exists';
 assert not exists(select 1 from information_schema.columns where table_schema='public' and table_name='support_conversations' and column_name in ('comparison_allowed','consent_version')),'comparison columns still exist';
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
-- Daily starts are counted in JST, independently of monthly budget and HTTP retries.
insert into public.support_ai_attempts(id,user_id,period,reserved_yen,model)
 select gen_random_uuid(),'10000003-0000-4000-8000-000000000003',date_trunc('month',now() at time zone 'Asia/Tokyo')::date,0,'test' from generate_series(1,20);
set local role service_role;
select public.support_command('submit','10000003-0000-4000-8000-000000000003','10000001-0000-4000-8000-000000000001','{"conversationId":"21000003-0000-4000-8000-000000000003","requestId":"31000003-0000-4000-8000-000000000003","body":"daily limit receipt","locale":"en","context":{"screen":"help"},"aiAvailable":true,"aiConsentVersion":1,"allowPublic":true}');
do $$begin
 assert public.support_command('claim',null,'10000001-0000-4000-8000-000000000001','{"reservationYen":1,"model":"test","aiAvailable":true,"allowPublic":true}') is null,'daily start limit bypassed';
 assert (select state='limited' from public.support_messages where id='31000003-0000-4000-8000-000000000003'),'daily limit lost intake';
 assert ('2026-12-01T15:00:00Z'::timestamptz at time zone 'Asia/Tokyo')::date='2026-12-02'::date,'JST date boundary';
end $$;
reset role;
delete from public.support_ai_attempts where user_id='10000003-0000-4000-8000-000000000003';
update public.support_ai_attempts set reserved_yen=900;
set local role service_role;
select public.support_command('submit','10000003-0000-4000-8000-000000000003','10000001-0000-4000-8000-000000000001','{"conversationId":"20000003-0000-4000-8000-000000000003","requestId":"30000003-0000-4000-8000-000000000003","body":"still receive this","locale":"en","context":{"screen":"help"},"aiAvailable":true,"aiConsentVersion":1,"allowPublic":true}');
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
end $$;
-- Expiring an old source invalidates derived answers,
-- without extending it when the conversation receives a newer message.
insert into public.support_conversations(id,user_id,locale) values('22000001-0000-4000-8000-000000000001','10000001-0000-4000-8000-000000000001','en');
insert into public.support_messages(id,conversation_id,body,expires_at) values('32000001-0000-4000-8000-000000000001','22000001-0000-4000-8000-000000000001','old source',now()-interval '1 second');
insert into public.support_messages(id,conversation_id,body,state,answer,summary,answer_expires_at) values('32000002-0000-4000-8000-000000000002','22000001-0000-4000-8000-000000000001','new source','answered','derived','derived',now()+interval '1 day');
insert into public.support_messages(id,conversation_id,body,state) values('32000003-0000-4000-8000-000000000003','22000001-0000-4000-8000-000000000001','generation in flight','running');
select private.support_expire();
do $$begin
 assert not exists(select 1 from public.support_messages where id='32000001-0000-4000-8000-000000000001'),'expired source retained';
 assert (select answer is null and summary is null from public.support_messages where id='32000002-0000-4000-8000-000000000002'),'derived text retained';
 perform public.support_command('complete',null,null,jsonb_build_object('messageId','32000003-0000-4000-8000-000000000003','state','answered','answer','must not return','summary','must not return','expiresAt',now()+interval '1 day'));
 assert (select answer is null and state='unavailable' from public.support_messages where id='32000003-0000-4000-8000-000000000003'),'deleted input resurrected an in-flight answer';
end $$;
-- More than the previous 50/100 cutoffs, including tied microsecond timestamps.
delete from public.support_conversations;
insert into auth.users(id,email,is_anonymous) values('10000004-0000-4000-8000-000000000004','support-other@example.invalid',false);
do $$declare
 i integer; cid uuid; owner_id uuid;
 actor uuid:='10000001-0000-4000-8000-000000000001';
 other_id uuid:='10000004-0000-4000-8000-000000000004';
 page jsonb; cursor_value jsonb; seen uuid[]; ids uuid[]; n integer;
begin
 for i in 1..125 loop
  cid:=gen_random_uuid(); owner_id:=case when i<=65 then actor else other_id end;
  insert into public.support_conversations(id,user_id,locale,updated_at) values(cid,owner_id,'en',date_trunc('second',now())+interval '0.123456 seconds');
  insert into public.support_messages(id,conversation_id,body) values(gen_random_uuid(),cid,'paging test '||i);
 end loop;
 seen:='{}'; cursor_value:=null; n:=0;
 loop
  page:=public.support_command('list',actor,actor,jsonb_build_object('cursor',cursor_value));
  assert jsonb_array_length(page->'conversations')<=20,'oversized history page';
  ids:=array(select (v->>'id')::uuid from jsonb_array_elements(page->'conversations') v);
  assert not (seen && ids),'duplicate history rows across page boundary';
  assert not exists(select 1 from public.support_conversations where id=any(ids) and user_id<>actor),'paging leaked foreign user';
  seen:=seen||ids; cursor_value:=page->'nextCursor'; n:=n+1;
  exit when cursor_value='null'::jsonb;
  assert n<10,'history cursor failed to advance';
 end loop;
 assert cardinality(seen)=65,'older owned history disappeared';
 seen:='{}'; cursor_value:=null; n:=0;
 loop
  page:=public.support_command('admin_list',actor,actor,jsonb_build_object('cursor',cursor_value));
  ids:=array(select (v->>'id')::uuid from jsonb_array_elements(page->'conversations') v);
  assert not (seen && ids),'duplicate inbox rows across page boundary';
  seen:=seen||ids; cursor_value:=page->'nextCursor'; n:=n+1;
  exit when cursor_value='null'::jsonb;
  assert n<10,'inbox cursor failed to advance';
 end loop;
 assert cardinality(seen)=125,'older inbox history disappeared';
 begin
  perform public.support_command('admin_list',other_id,actor);
  raise exception 'foreign operator inbox allowed';
 exception when others then if sqlerrm<>'support:forbidden' then raise;end if;end;
end $$;

-- A stale/legacy queued job must not call a provider without recorded consent.
reset role;
savepoint no_consent_job;
update public.support_messages set state='unavailable' where state='pending';
insert into public.support_conversations(id,user_id,locale) values('22000009-0000-4000-8000-000000000009','10000001-0000-4000-8000-000000000001','en');
insert into public.support_messages(id,conversation_id,body) values('32000009-0000-4000-8000-000000000009','22000009-0000-4000-8000-000000000009','legacy pending');
set local role service_role;
do $$declare old_attempts bigint;begin
 select count(*) into old_attempts from public.support_ai_attempts;
 assert public.support_command('claim',null,'10000001-0000-4000-8000-000000000001','{"reservationYen":1,"model":"test","aiAvailable":true,"allowPublic":true}') is null,'unconsented job claimed';
 assert (select state='unavailable' from public.support_messages where id='32000009-0000-4000-8000-000000000009'),'unconsented pending job not stopped';
 assert (select count(*)=old_attempts from public.support_ai_attempts),'unconsented job reserved a generation';
end $$;
rollback to no_consent_job;
rollback;

-- 運営一覧の絞り込み・ページ送り・状態更新を、保存済みの問い合わせで確認する。
begin;
insert into auth.users(id,email,is_anonymous) values
 ('81000001-0000-4000-8000-000000000001','inbox-operator@example.invalid',false),
 ('81000002-0000-4000-8000-000000000002','inbox-player@example.invalid',false);
set local role service_role;
do $$
declare
 actor uuid := '81000001-0000-4000-8000-000000000001';
 cid uuid; first_open uuid; page jsonb; cursor_value jsonb; ids uuid[]; seen uuid[] := '{}';
begin
 for i in 1..46 loop
  cid := gen_random_uuid();
  insert into public.support_conversations(id,user_id,locale,status,updated_at)
  values(cid,actor,'ja',case when i<=24 then 'done' when i%2=0 then 'planned' else 'unreviewed' end,
   now() + (case when i<=24 then 100+i else i end)*interval '1 second');
  insert into public.support_messages(id,conversation_id,body,created_at)
  values(gen_random_uuid(),cid,'inbox filter fixture',now()-interval '1 hour');
  if i=25 then first_open:=cid;end if;
 end loop;
 cursor_value := null;
 loop
  page:=public.support_command('admin_list',actor,actor,jsonb_build_object('cursor',cursor_value,'includeDone',false));
  assert not exists(select 1 from jsonb_array_elements(page->'conversations') x where x->>'status'='done'),'対応済みが未対応一覧に含まれる';
  ids:=array(select (x->>'id')::uuid from jsonb_array_elements(page->'conversations') x);
  assert not (seen && ids),'ページ間で問い合わせが重複する';
  seen:=seen||ids;
  if cursor_value is null then
   assert cardinality(ids)=20,'対応済みの除外がページ分割より後に実行されている';
  end if;
  cursor_value:=nullif(page->'nextCursor','null'::jsonb);
  exit when cursor_value is null;
 end loop;
 assert cardinality(seen)=22,'未対応の問い合わせを取りこぼしている';
 page:=public.support_command('admin_list',actor,actor,'{"includeDone":true}');
 assert exists(select 1 from jsonb_array_elements(page->'conversations') x where x->>'status'='done'),'全件表示に対応済みがない';
 assert page=public.support_command('admin_list',actor,actor,'{}'),'指定を省略したクライアントの全件表示が変わる';
 page:=public.support_command('list',actor,actor,'{"includeDone":false}');
 assert exists(select 1 from jsonb_array_elements(page->'conversations') x where x->>'status'='done'),'本人の会話履歴から対応済みが消えている';
 perform public.support_command('status',actor,actor,jsonb_build_object('conversationId',first_open,'status','done'));
 page:=public.support_command('admin_list',actor,actor,'{"includeDone":false}');
 assert not exists(select 1 from jsonb_array_elements(page->'conversations') x where (x->>'id')::uuid=first_open),'対応済みへの更新が一覧に反映されない';
 perform public.support_command('submit',actor,actor,jsonb_build_object('conversationId',first_open,'requestId',gen_random_uuid(),'body','追加の要望','locale','ja','context',jsonb_build_object('screen','rooms'),'aiConsentVersion',1));
 assert (select status='unreviewed' from public.support_conversations where id=first_open),'追加投稿で未確認に戻らない';
 begin
  perform public.support_command('admin_list','81000002-0000-4000-8000-000000000002',actor,'{"includeDone":false}');
  raise exception '一般ユーザーに運営一覧を公開した';
 exception when others then if sqlerrm<>'support:forbidden' then raise;end if;end;
 assert not has_function_privilege('anon','private.support_conversation_page(uuid,boolean,jsonb,boolean)','execute'),'匿名クライアントに検索関数を公開した';
 assert not has_function_privilege('authenticated','private.support_conversation_page(uuid,boolean,jsonb,boolean)','execute'),'一般クライアントに検索関数を公開した';
end $$;
rollback;
begin;
insert into auth.users(id,email,is_anonymous) values
 ('82000001-0000-4000-8000-000000000001','status-operator@example.invalid',false),
 ('82000002-0000-4000-8000-000000000002','status-player@example.invalid',false);
set local role service_role;
select public.support_command('settings','82000001-0000-4000-8000-000000000001','82000001-0000-4000-8000-000000000001','{"paused":false,"provider":"api","rollout":"all","pilotIds":[]}');
do $$
declare
 op uuid:='82000001-0000-4000-8000-000000000001';
 player uuid:='82000002-0000-4000-8000-000000000002';
 cid uuid:='92000001-0000-4000-8000-000000000001';
 row jsonb;
begin
 perform public.support_command('submit',player,op,jsonb_build_object('conversationId',cid,'requestId',gen_random_uuid(),'body','要望','locale','ja','context',jsonb_build_object('screen','rooms'),'aiConsentVersion',1));
 assert public.support_status_updates(player)=0,'新しい問い合わせが更新ありになる';
 perform public.support_command('status',op,op,jsonb_build_object('conversationId',cid,'status','planned'));
 assert public.support_status_updates(player)=1,'対応予定にしても更新が数えられない';
 row:=public.support_command('list',player,op,'{}')->'conversations'->0;
 assert (row->>'hasUpdate')::boolean,'本人の履歴に更新の印がない';
 row:=public.support_command('admin_list',op,op,'{}')->'conversations'->0;
 assert not (row->>'hasUpdate')::boolean,'運営の一覧に本人向けの印が出る';
 perform public.support_command('submit',op,op,jsonb_build_object('conversationId','92000002-0000-4000-8000-000000000002','requestId',gen_random_uuid(),'body','運営の試し','locale','ja','context',jsonb_build_object('screen','rooms'),'aiConsentVersion',1));
 perform public.support_command('status',op,op,'{"conversationId":"92000002-0000-4000-8000-000000000002","status":"planned"}');
 assert not exists(select 1 from jsonb_array_elements(public.support_command('admin_list',op,op,'{}')->'conversations') x where (x->>'hasUpdate')::boolean),'運営の受信箱に自分の会話の印が出る';
 assert (public.support_command('list',op,op,'{}')->'conversations'->0->>'hasUpdate')::boolean,'運営本人の履歴に印が出ない';
 perform public.support_mark_status_seen(op,cid);
 assert public.support_status_updates(player)=1,'運営が開いただけで本人の印が消える';
 perform public.support_mark_status_seen(player,cid);
 assert public.support_status_updates(player)=0,'本人が開いても印が消えない';
 perform public.support_command('status',op,op,jsonb_build_object('conversationId',cid,'status','planned'));
 assert public.support_status_updates(player)=0,'同じ状態の再保存で印が戻る';
 perform public.support_command('status',op,op,jsonb_build_object('conversationId',cid,'status','done'));
 assert public.support_status_updates(player)=1,'対応済みにしても更新が数えられない';
 perform public.support_command('submit',player,op,jsonb_build_object('conversationId',cid,'requestId',gen_random_uuid(),'body','追加','locale','ja','context',jsonb_build_object('screen','rooms'),'aiConsentVersion',1));
 assert public.support_status_updates(player)=0,'本人の追加投稿で未確認に戻っても印が残る';
 update public.support_messages set expires_at=now()-interval '1 second' where conversation_id=cid;
 update public.support_conversations set status='done' where id=cid;
 assert public.support_status_updates(player)=0,'期限切れで見えない会話が数えられる';
 assert not has_function_privilege('anon','public.support_status_updates(uuid)','execute'),'匿名クライアントに件数関数を公開した';
 assert not has_function_privilege('authenticated','public.support_status_updates(uuid)','execute'),'一般クライアントに件数関数を公開した';
 assert not has_function_privilege('authenticated','public.support_mark_status_seen(uuid,uuid)','execute'),'一般クライアントに既読関数を公開した';
end $$;
rollback;
begin;
insert into auth.users(id,email,is_anonymous) values
 ('83000001-0000-4000-8000-000000000001','page-operator@example.invalid',false),
 ('83000002-0000-4000-8000-000000000002','page-player@example.invalid',false);
set local role service_role;
do $$
declare
 op uuid:='83000001-0000-4000-8000-000000000001';
 player uuid:='83000002-0000-4000-8000-000000000002';
 oldest uuid;
 first_page jsonb;
 second_page jsonb;
begin
 insert into public.support_conversations(id,user_id,locale,updated_at)
  select ('93000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,player,'ja',now()-n*interval '1 minute' from generate_series(1,25) n;
 insert into public.support_messages(id,conversation_id,body,state)
  select gen_random_uuid(),id,'古い問い合わせ','answered' from public.support_conversations where user_id=player;
 oldest:='93000000-0000-4000-8000-000000000025';
 perform public.support_command('status',op,op,jsonb_build_object('conversationId',oldest,'status','done'));
 first_page:=public.support_command('list',player,op,'{}');
 assert first_page->'conversations'->0->>'id'=oldest::text,'更新のあった古い会話が1ページ目の先頭に来ない';
 assert (first_page->'conversations'->0->>'hasUpdate')::boolean,'先頭の会話に更新の印がない';
 assert jsonb_array_length(first_page->'conversations')=21,'更新のあった会話と通常の20件が1ページ目にそろわない';
 second_page:=public.support_command('list',player,op,jsonb_build_object('cursor',first_page->'nextCursor'));
 assert not exists(select 1 from jsonb_array_elements(second_page->'conversations') x where x->>'id'=oldest::text),'更新のあった会話が2ページ目にも出る';
 assert jsonb_array_length(second_page->'conversations')=4,'2ページ目の件数が合わない';
 assert (public.support_command('admin_list',op,op,'{}')->'conversations'->0->>'id')<>oldest::text,'運営の受信箱の並びが変わった';
 perform public.support_mark_status_seen(player,oldest);
 assert public.support_command('list',player,op,'{}')->'conversations'->0->>'id'<>oldest::text,'開いたあとも先頭に残る';
end $$;
rollback;
