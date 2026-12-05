-- Additive, disabled-by-default support storage. All access passes through the backend.
create schema if not exists private;
grant usage on schema private to service_role;
create table public.support_conversations (
 id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
 locale text not null check(locale in ('ja','en')), status text not null default 'unreviewed' check(status in ('unreviewed','planned','done')),
 comparison_allowed boolean not null default false, consent_version integer not null default 0,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index support_conversations_user on public.support_conversations(user_id,updated_at desc,id desc);
create index support_conversations_activity on public.support_conversations(updated_at desc,id desc);
create table public.support_messages (
 id uuid primary key, conversation_id uuid not null references public.support_conversations(id) on delete cascade,
 seq bigint generated always as identity unique, body text not null check(length(body) between 1 and 8000), context jsonb not null default '{}',
 state text not null default 'pending' check(state in ('pending','running','answered','unavailable','limited')),
 answer text, summary text, dependencies uuid[] not null default '{}', answer_expires_at timestamptz,
 created_at timestamptz not null default now(), expires_at timestamptz not null default (now()+interval '90 days')
);
create index support_messages_conversation on public.support_messages(conversation_id,seq);
create index support_messages_pending on public.support_messages(created_at) where state='pending';
create index support_messages_expiry on public.support_messages(expires_at);
create table public.support_ai_attempts (
 id uuid primary key, message_id uuid unique references public.support_messages(id) on delete set null,
 user_id uuid references auth.users(id) on delete set null, purpose text not null check(purpose in ('public','evaluation')),
 period date not null, started_at timestamptz not null default now(), reserved_yen numeric not null check(reserved_yen>=0),
 actual_yen numeric check(actual_yen>=0), model text not null, completed_at timestamptz
);
create index support_attempts_period on public.support_ai_attempts(period);
create index support_attempts_user_day on public.support_ai_attempts(user_id,started_at);
create table public.support_settings (
 singleton boolean primary key default true check(singleton), paused boolean not null default true,
 provider text not null default 'api' check(provider in ('api','local')),
 rollout text not null default 'operators' check(rollout in ('operators','pilot','all')), pilot_ids uuid[] not null default '{}'
);
insert into public.support_settings(singleton) values(true);
create table public.support_artifacts (
 id uuid primary key, conversation_id uuid references public.support_conversations(id) on delete cascade, fixture_key text,
 parent_id uuid references public.support_artifacts(id) on delete cascade, kind text not null check(kind in ('input','result','review')),
 message_ids uuid[] not null, consent_version integer not null, object_key text not null unique,
 ready boolean not null default false, sha256 text, expires_at timestamptz not null, created_at timestamptz not null default now()
);
create index support_artifacts_conversation on public.support_artifacts(conversation_id);
create index support_artifacts_parent on public.support_artifacts(parent_id);
create table public.support_object_deletions (
 object_key text primary key, created_at timestamptz not null default now()
);
-- Expiry, user deletion, and opt-out enqueue cleanup even when the application is down.
create function private.support_artifact_deleted() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.support_object_deletions(object_key) values(old.object_key) on conflict do nothing;
 return old;
end $$;
create trigger support_artifact_delete before delete on public.support_artifacts for each row execute function private.support_artifact_deleted();
create function private.support_message_deleted() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.support_artifacts where message_ids @> array[old.id];
 update public.support_messages set answer=null,summary=null,answer_expires_at=null
 where id<>old.id and dependencies @> array[old.id];
 return old;
end $$;
create trigger support_message_delete before delete on public.support_messages for each row execute function private.support_message_deleted();
create function private.support_user_deleted() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.support_conversations where user_id=old.id;
 return old;
end $$;
create trigger support_user_delete before delete on auth.users for each row execute function private.support_user_deleted();
create function private.support_deletion_started() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.account_deletion_started_at is not null then
  delete from public.support_conversations where user_id=new.id;
 end if;
 return new;
end $$;
create trigger support_deletion_started after update of account_deletion_started_at on public.user_profiles for each row execute function private.support_deletion_started();
create function private.support_expire() returns void language plpgsql security definer set search_path='' as $$
begin
 update public.support_messages set state='unavailable' where state in ('pending','running') and created_at<now()-interval '20 seconds';
 delete from public.support_ai_attempts where period<date_trunc('month',now() at time zone 'Asia/Tokyo')::date;
 delete from public.support_messages where expires_at<=now();
 update public.support_messages set answer=null,summary=null,answer_expires_at=null where answer_expires_at<=now();
 delete from public.support_artifacts where expires_at<=now() or (not ready and created_at<now()-interval '10 minutes');
 delete from public.support_conversations c where c.created_at<now()-interval '1 hour' and not exists(select 1 from public.support_messages m where m.conversation_id=c.id);
end $$;
-- JSON projection never exposes owner IDs or expired answer bodies.
create function private.support_conversation_json(p_id uuid,p_detail boolean default true) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',c.id,'locale',c.locale,'status',c.status,'comparisonAllowed',c.comparison_allowed,'createdAt',c.created_at,'updatedAt',c.updated_at,'preview',(select left(coalesce(case when pm.answer_expires_at>now() then pm.summary end,pm.body),100) from public.support_messages pm where pm.conversation_id=c.id and pm.expires_at>now() order by pm.seq desc limit 1))
 || case when p_detail then jsonb_build_object('messages',coalesce((select jsonb_agg(jsonb_build_object(
 'id',m.id,'body',m.body,'context',m.context,'answer',case when m.answer_expires_at>now() then m.answer end,
 'summary',case when m.answer_expires_at>now() then m.summary end,'state',case when m.state in ('pending','running') and m.created_at<now()-interval '20 seconds' then 'unavailable' else m.state end,'createdAt',m.created_at,'expiresAt',m.expires_at) order by m.seq)
 from public.support_messages m where m.conversation_id=c.id and m.expires_at>now()),'[]')) else '{}'::jsonb end
 from public.support_conversations c where c.id=p_id
$$;
-- One keyset paging path for owned history and the operator inbox. Preserve timestamp precision.
create function private.support_conversation_page(p_actor uuid,p_all boolean,p_cursor jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
 with page as materialized (
  select c.id,c.updated_at,c.user_id from public.support_conversations c
  where (p_all or c.user_id=p_actor)
   and exists(select 1 from public.support_messages m where m.conversation_id=c.id and m.expires_at>now())
   and (p_cursor is null or p_cursor='null'::jsonb or
    (c.updated_at,c.id)<((p_cursor->>'updatedAt')::timestamptz,(p_cursor->>'id')::uuid))
  order by c.updated_at desc,c.id desc limit 21
 ), visible as (select * from page order by updated_at desc,id desc limit 20)
 select jsonb_build_object(
  'conversations',coalesce((select jsonb_agg(private.support_conversation_json(id,false)||jsonb_build_object('owned',user_id=p_actor) order by updated_at desc,id desc) from visible),'[]'::jsonb),
  'nextCursor',case when (select count(*) from page)>20 then
   (select jsonb_build_object('updatedAt',updated_at,'id',id) from visible order by updated_at,id limit 1) else null end
 )
$$;
revoke all on function private.support_conversation_page(uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function private.support_conversation_page(uuid,boolean,jsonb) to service_role;
create function private.support_is_operator(p_actor uuid,p_operator uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(p_actor=p_operator,false) and exists(select 1 from auth.users where id=p_actor and not coalesce(is_anonymous,false))
$$;
revoke all on function private.support_is_operator(uuid,uuid) from public,anon,authenticated;
grant execute on function private.support_is_operator(uuid,uuid) to service_role;
create function private.support_redactions(p_user uuid) returns text[] language sql stable security definer set search_path='' as $$
 select array_remove(array[u.email,p.display_name,p.username],null) from auth.users u join public.user_profiles p on p.id=u.id where u.id=p_user
$$;
revoke all on function private.support_redactions(uuid) from public,anon,authenticated;
grant execute on function private.support_redactions(uuid) to service_role;
-- INVOKER entry point is granted to service_role only, never browser/mobile identities.
create function public.support_command(p_action text,p_actor uuid default null,p_operator uuid default null,p_data jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 c public.support_conversations; m public.support_messages; a public.support_artifacts;
 settings public.support_settings; is_operator boolean:=false; cid uuid; mid uuid;
 period_start date:=date_trunc('month',now() at time zone 'Asia/Tokyo')::date;
 cost numeric; reserve numeric; result jsonb; attempt_id uuid;
begin
 if p_actor is not null then
  perform 1 from public.user_profiles where id=p_actor and account_deletion_started_at is null for share;
  if not found then raise exception 'support:unauthorized'; end if;
  is_operator:=private.support_is_operator(p_actor,p_operator);
 end if;
 select * into settings from public.support_settings where singleton;
 if p_action='cleanup' and p_actor is null then perform private.support_expire(); return '{}'::jsonb; end if;
 if p_action='settings' then
  if not is_operator then raise exception 'support:forbidden';end if;
  perform pg_catalog.pg_advisory_xact_lock(41023,extract(year from period_start)::int*100+extract(month from period_start)::int);
  -- Re-read settings after waiting: an operator may have paused while this call was queued.
  select * into settings from public.support_settings where singleton;
  if not (p_data->>'paused')::boolean and (select coalesce(sum(coalesce(actual_yen,reserved_yen)),0) from public.support_ai_attempts where period=period_start)>=900 then raise exception 'support:rate_limited';end if;
  update public.support_settings set paused=(p_data->>'paused')::boolean,provider=p_data->>'provider',rollout=p_data->>'rollout',
   pilot_ids=array(select jsonb_array_elements_text(p_data->'pilotIds')::uuid) where singleton;
  select * into settings from public.support_settings where singleton;
 end if;
 if p_action in ('admin','settings') then
  if not is_operator then raise exception 'support:forbidden';end if;
  return jsonb_build_object('settings',jsonb_build_object('paused',settings.paused,'provider',settings.provider,'rollout',settings.rollout,'pilotIds',to_jsonb(settings.pilot_ids)),
   'estimatedYen',(select coalesce(sum(coalesce(actual_yen,reserved_yen)),0) from public.support_ai_attempts where period=period_start),
   'reservedYen',(select coalesce(sum(reserved_yen),0) from public.support_ai_attempts where period=period_start and actual_yen is null));
 end if;
 if p_action='capabilities' then
  return jsonb_build_object('available',is_operator or settings.rollout='all' or (settings.rollout='pilot' and p_actor=any(settings.pilot_ids)),'operator',is_operator);
 end if;
 if p_action='evaluation_reserve' then
  if not is_operator then raise exception 'support:forbidden';end if;
  perform pg_catalog.pg_advisory_xact_lock(41023,extract(year from period_start)::int*100+extract(month from period_start)::int);
  -- Re-read settings after waiting: an operator may have paused while this call was queued.
  select * into settings from public.support_settings where singleton;
  reserve:=(p_data->>'reservationYen')::numeric;
  select coalesce(sum(coalesce(actual_yen,reserved_yen)),0) into cost from public.support_ai_attempts where period=period_start;
  if settings.paused or cost+reserve>900 then raise exception 'support:rate_limited';end if;
  attempt_id:=gen_random_uuid();
  insert into public.support_ai_attempts(id,user_id,purpose,period,reserved_yen,model) values(attempt_id,p_actor,'evaluation',period_start,reserve,p_data->>'model');
  return to_jsonb(attempt_id);
 end if;
 if p_action='evaluation_complete' and p_actor is null then
  update public.support_ai_attempts set actual_yen=(p_data->>'actualYen')::numeric,completed_at=now() where id=(p_data->>'attemptId')::uuid;
  return '{}';
 end if;
 if p_action in ('list','admin_list') then
  if p_actor is null then raise exception 'support:unauthorized';end if;
  if p_action='admin_list' and not is_operator then raise exception 'support:forbidden';end if;
  return private.support_conversation_page(p_actor,p_action='admin_list',p_data->'cursor');
 end if;
 if p_action in ('get','submit','consent','status') then
  if p_actor is null then raise exception 'support:unauthorized';end if;
  cid:=(p_data->>'conversationId')::uuid;
  if p_action='submit' then
   if not (is_operator or settings.rollout='all' or (settings.rollout='pilot' and p_actor=any(settings.pilot_ids))) then raise exception 'support:forbidden';end if;
   if length(p_data->>'body') not between 1 and 8000 or p_data->>'locale' not in ('ja','en') then raise exception 'support:invalid';end if;
   insert into public.support_conversations(id,user_id,locale) values(cid,p_actor,p_data->>'locale') on conflict do nothing;
  end if;
  select * into c from public.support_conversations where id=cid for update;
  if not found or (c.user_id<>p_actor and not (is_operator and p_action in ('get','status'))) then raise exception 'support:not_found';end if;
  if p_action='submit' then
   mid:=(p_data->>'requestId')::uuid;
   select * into m from public.support_messages where id=mid;
   if found then
    if m.conversation_id<>cid or m.body<>p_data->>'body' then raise exception 'support:conflict';end if;
    return private.support_conversation_json(cid)||jsonb_build_object('owned',c.user_id=p_actor);
   end if;
   if (select count(*) from public.support_messages sm join public.support_conversations sc on sc.id=sm.conversation_id where sc.user_id=p_actor and sm.created_at>now()-interval '1 minute')>=10 then raise exception 'support:rate_limited';end if;
   insert into public.support_messages(id,conversation_id,body,context,state) values(mid,cid,p_data->>'body',coalesce(p_data->'context','{}'),case when settings.paused or (coalesce(p_actor<>p_operator,true) and not coalesce((p_data->>'allowPublic')::boolean,false)) or not coalesce((p_data->>(case when settings.provider='api' then 'aiAvailable' else 'localAvailable' end))::boolean,false) then 'unavailable' else 'pending' end);
   update public.support_conversations set status='unreviewed',updated_at=now() where id=cid;
  elsif p_action='consent' then
   if c.comparison_allowed=(p_data->>'allowed')::boolean then return private.support_conversation_json(cid)||jsonb_build_object('owned',c.user_id=p_actor);end if;
   update public.support_conversations set comparison_allowed=(p_data->>'allowed')::boolean,consent_version=consent_version+1 where id=cid;
   delete from public.support_artifacts where conversation_id=cid;
  elsif p_action='status' then
   if not is_operator then raise exception 'support:forbidden';end if;
   update public.support_conversations set status=p_data->>'status' where id=cid;
  end if;
  return private.support_conversation_json(cid)||jsonb_build_object('owned',c.user_id=p_actor);
 end if;
 if p_action='claim' and p_actor is null then
  perform pg_catalog.pg_advisory_xact_lock(41023,extract(year from period_start)::int*100+extract(month from period_start)::int);
  -- Re-read settings after waiting: an operator may have paused while this call was queued.
  select * into settings from public.support_settings where singleton;
  update public.support_messages set state='unavailable' where state in ('pending','running') and created_at<now()-interval '20 seconds';
  select sm.* into m from public.support_messages sm join public.support_conversations sc on sc.id=sm.conversation_id
   join public.user_profiles u on u.id=sc.user_id where sm.state='pending' and sm.expires_at>now() and u.account_deletion_started_at is null
   and not exists(select 1 from public.support_messages r where r.conversation_id=sm.conversation_id and r.state='running')
   order by sm.seq for update of sm skip locked limit 1;
  if not found then return null;end if;
  select * into c from public.support_conversations where id=m.conversation_id;
  reserve:=case when settings.provider='local' then 0 else (p_data->>'reservationYen')::numeric end;
  select coalesce(sum(coalesce(actual_yen,reserved_yen)),0) into cost from public.support_ai_attempts where period=period_start;
  if settings.paused or cost>=900 or cost+reserve>900 or (coalesce(c.user_id<>p_operator,true) and not coalesce((p_data->>'allowPublic')::boolean,false)) or not coalesce((p_data->>(case when settings.provider='api' then 'aiAvailable' else 'localAvailable' end))::boolean,false) or not (coalesce(c.user_id=p_operator,false) or settings.rollout='all' or (settings.rollout='pilot' and c.user_id=any(settings.pilot_ids))) then
   update public.support_messages set state='limited' where id=m.id;return null;
  end if;
  if (select count(*) from public.support_ai_attempts where user_id=c.user_id and purpose='public' and (started_at at time zone 'Asia/Tokyo')::date=(now() at time zone 'Asia/Tokyo')::date)>=20 then
   update public.support_messages set state='limited' where id=m.id;return null;
  end if;
  attempt_id:=gen_random_uuid();
  insert into public.support_ai_attempts(id,message_id,user_id,purpose,period,reserved_yen,model) values(attempt_id,m.id,c.user_id,'public',period_start,reserve,case when settings.provider='local' then coalesce(p_data->>'localModel','qwen3:8b') else p_data->>'model' end);
  update public.support_messages set state='running' where id=m.id;
  return jsonb_build_object('attemptId',attempt_id,'messageId',m.id,'conversationId',c.id,'locale',c.locale,'provider',settings.provider,
   'deadline',m.created_at+interval '20 seconds','redactions',to_jsonb(private.support_redactions(c.user_id)),'messages',coalesce((select jsonb_agg(to_jsonb(x) order by x.seq) from
    (select id,body,case when answer_expires_at>now() then answer end as answer,context,seq,case when answer_expires_at>now() then least(expires_at,answer_expires_at) else expires_at end as expires_at from public.support_messages
     where conversation_id=c.id and seq<=m.seq and expires_at>now() order by seq desc limit 12) x),'[]'));
 end if;
 if p_action='complete' and p_actor is null then
  update public.support_ai_attempts set actual_yen=case when p_data ? 'actualYen' then (p_data->>'actualYen')::numeric end,completed_at=now() where id=(p_data->>'attemptId')::uuid;
  mid:=(p_data->>'messageId')::uuid;
  if not exists(select 1 from public.support_messages where id=mid and state='running' and created_at>now()-interval '20 seconds') then return null;end if;
  if exists(select 1 from jsonb_array_elements_text(p_data->'dependencies') d where not exists(select 1 from public.support_messages sm where sm.id=d::uuid and sm.expires_at>now())) then
   update public.support_messages set state='unavailable' where id=mid;return null;
  end if;
  update public.support_messages set state=p_data->>'state',answer=p_data->>'answer',summary=p_data->>'summary',
   dependencies=array(select jsonb_array_elements_text(p_data->'dependencies')::uuid),answer_expires_at=(p_data->>'expiresAt')::timestamptz where id=mid;
  return '{}'::jsonb;
 end if;
 if p_action like 'artifact_%' then
  if p_action not in ('artifact_delete_jobs','artifact_delete_done','artifact_known') and not is_operator then raise exception 'support:forbidden';end if;
  if p_action='artifact_delete_jobs' and p_actor is null then return coalesce((select jsonb_agg(object_key) from (select object_key from public.support_object_deletions order by created_at limit 1000) x),'[]');end if;
  if p_action='artifact_delete_done' and p_actor is null then delete from public.support_object_deletions where object_key=p_data->>'key';return '{}';end if;
  if p_action='artifact_known' and p_actor is null then return to_jsonb(exists(select 1 from public.support_artifacts where object_key=p_data->>'key'));end if;
  if p_action='artifact_list' then return coalesce((select jsonb_agg(to_jsonb(x) order by x."createdAt" desc) from
   (select id,parent_id as "parentId",fixture_key as "fixtureKey",kind,ready,expires_at as "expiresAt",created_at as "createdAt" from public.support_artifacts where expires_at>now() order by created_at desc limit 1000) x),'[]');end if;
  if p_action='artifact_prepare_fixture' then
   mid:=(p_data->>'id')::uuid;
   insert into public.support_artifacts(id,kind,fixture_key,message_ids,consent_version,object_key,expires_at)
    values(mid,'input',p_data->>'fixtureKey','{}',0,'support/'||mid||'.json',now()+interval '90 days') returning * into a;
   return to_jsonb(a);
  end if;
  if p_action in ('artifact_prepare','artifact_preview') then
   cid:=(p_data->>'conversationId')::uuid;
   select * into c from public.support_conversations where id=cid and comparison_allowed for update;
   if not found then raise exception 'support:forbidden';end if;
   if p_action='artifact_prepare' then
   mid:=(p_data->>'id')::uuid;
   insert into public.support_artifacts(id,conversation_id,kind,message_ids,consent_version,object_key,expires_at)
    select mid,c.id,'input',array_agg(sm.id order by sm.seq),c.consent_version,'support/'||mid||'.json',min(case when sm.answer_expires_at>now() then least(sm.expires_at,sm.answer_expires_at) else sm.expires_at end)
    from public.support_messages sm where sm.conversation_id=c.id and sm.expires_at>now() having count(*)>0;
   select * into a from public.support_artifacts where id=mid;
   if not found then raise exception 'support:not_found';end if;
   end if;
   return jsonb_build_object('redactions',to_jsonb(private.support_redactions(c.user_id)),'artifact',to_jsonb(a),'conversation',private.support_conversation_json(cid),'messages',
    coalesce((select jsonb_agg(to_jsonb(x) order by x.seq) from
     (select id,body,case when answer_expires_at>now() then answer end as answer,context,seq,case when answer_expires_at>now() then least(expires_at,answer_expires_at) else expires_at end as expires_at from public.support_messages
      where conversation_id=cid and expires_at>now() order by seq desc limit 12) x),'[]'));
  end if;
  select ar.* into a from public.support_artifacts ar left join public.support_conversations sc on sc.id=ar.conversation_id
   where ar.id=(p_data->>'id')::uuid and ar.expires_at>now() and ((ar.conversation_id is null and ar.fixture_key is not null) or (sc.comparison_allowed and sc.consent_version=ar.consent_version)) for update of ar;
  if not found then raise exception 'support:not_found';end if;
  if p_action='artifact_get' then if not a.ready then raise exception 'support:not_found';end if;return to_jsonb(a);end if;
  if p_action='artifact_ready' then update public.support_artifacts set ready=true,sha256=p_data->>'sha256' where id=a.id returning * into a;return to_jsonb(a);end if;
  if p_action in ('artifact_result','artifact_review') then
   if a.kind<>(case when p_action='artifact_review' then 'result' else 'input' end) or not a.ready then raise exception 'support:invalid';end if;
   insert into public.support_artifacts(id,conversation_id,fixture_key,parent_id,kind,message_ids,consent_version,object_key,expires_at)
    values((p_data->>'resultId')::uuid,a.conversation_id,a.fixture_key,a.id,case when p_action='artifact_review' then 'review' else 'result' end,a.message_ids,a.consent_version,'support/'||(p_data->>'resultId')||'.json',a.expires_at) returning * into a;
   return to_jsonb(a);
  end if;
 end if;
 raise exception 'support:invalid';
end $$;
-- Defence in depth: no direct browser/mobile reads, RPC calls or writes.
do $$ declare t text; begin
 foreach t in array array['support_conversations','support_messages','support_ai_attempts','support_settings','support_artifacts','support_object_deletions'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant all on public.%I to service_role',t);
  execute format('create policy service_only on public.%I for all to service_role using (true) with check (true)',t);
 end loop;
end $$;
grant usage,select on sequence public.support_messages_seq_seq to service_role;
revoke all on function public.support_command(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.support_command(text,uuid,uuid,jsonb) to service_role;
revoke all on function private.support_artifact_deleted(),private.support_message_deleted(),private.support_user_deleted(),private.support_deletion_started(),private.support_expire(),private.support_conversation_json(uuid,boolean) from public,anon,authenticated;
grant execute on function private.support_expire(),private.support_conversation_json(uuid,boolean) to service_role;
select cron.schedule('support-expire','*/10 * * * *','select private.support_expire()');
