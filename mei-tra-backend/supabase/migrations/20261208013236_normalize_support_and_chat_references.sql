-- Expand safely: previous backend RPC payloads remain accepted; pilotIds is a projection.
-- No dependencies table: deletion invalidates AI output for the whole conversation.
alter table public.user_profiles add column is_support_pilot boolean not null default false;
update public.user_profiles set is_support_pilot=true
where id in (select unnest(pilot_ids) from public.support_settings);
-- Self-row RLS does not protect an operator-only column. Remove table-wide grants.
revoke update on public.user_profiles from public, anon, authenticated;

-- Statement-level invalidation runs after all rows are removed. A row trigger
-- would update siblings that a bulk expiry/cascade is itself deleting.
create or replace function private.support_message_deleted() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform c.id from public.support_conversations c where exists(select 1 from deleted_support_messages d where d.conversation_id=c.id) order by c.id for update;
 update public.support_messages s set answer=null,summary=null,answer_expires_at=null,
  state=case when state in ('running','answered') then 'unavailable' else state end
 where exists(select 1 from deleted_support_messages d where d.conversation_id=s.conversation_id)
 and exists(select 1 from public.support_conversations c where c.id=s.conversation_id);
 return null;
end $$;
drop trigger support_message_delete on public.support_messages;
create trigger support_message_delete after delete on public.support_messages
referencing old table as deleted_support_messages for each statement execute function private.support_message_deleted();
create or replace function private.support_expire() returns void language plpgsql security definer set search_path='' as $$
begin
 -- Always lock the conversation before its messages, as claim/complete/submit do.
 perform c.id from public.support_conversations c where exists(select 1 from public.support_messages m where m.conversation_id=c.id and
  (m.expires_at<=now() or m.answer_expires_at<=now() or (m.state in ('pending','running') and m.created_at<now()-interval '20 seconds')))
 order by c.id for update;
 update public.support_messages set state='unavailable' where state in ('pending','running') and created_at<now()-interval '20 seconds';
 delete from public.support_ai_attempts where period<date_trunc('month',now() at time zone 'Asia/Tokyo')::date;
 delete from public.support_messages where expires_at<=now();
 update public.support_messages set answer=null,summary=null,answer_expires_at=null where answer_expires_at<=now();
 delete from public.support_conversations c where c.created_at<now()-interval '1 hour' and not exists(select 1 from public.support_messages m where m.conversation_id=c.id);
end $$;
create or replace function public.support_command(p_action text,p_actor uuid default null,p_operator uuid default null,p_data jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 c public.support_conversations; m public.support_messages;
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
  if exists (select 1 from jsonb_array_elements_text(p_data->'pilotIds') x where not exists (select 1 from public.user_profiles p where p.id=x::uuid and p.account_deletion_started_at is null)) then raise exception 'support:invalid';end if;
  update public.user_profiles set is_support_pilot = id in (select x::uuid from jsonb_array_elements_text(p_data->'pilotIds') x) where is_support_pilot is distinct from (id in (select x::uuid from jsonb_array_elements_text(p_data->'pilotIds') x));
  update public.support_settings set paused=(p_data->>'paused')::boolean,provider=p_data->>'provider',rollout=p_data->>'rollout' where singleton;
  select * into settings from public.support_settings where singleton;
 end if;
 if p_action in ('admin','settings') then
  if not is_operator then raise exception 'support:forbidden';end if;
  return jsonb_build_object('settings',jsonb_build_object('paused',settings.paused,'provider',settings.provider,'rollout',settings.rollout,'pilotIds',(select coalesce(jsonb_agg(id order by id),'[]'::jsonb) from public.user_profiles where is_support_pilot)),
   'estimatedYen',(select coalesce(sum(coalesce(actual_yen,reserved_yen)),0) from public.support_ai_attempts where period=period_start),
   'reservedYen',(select coalesce(sum(reserved_yen),0) from public.support_ai_attempts where period=period_start and actual_yen is null));
 end if;
 if p_action='capabilities' then
  return jsonb_build_object('available',is_operator or settings.rollout='all' or (settings.rollout='pilot' and exists(select 1 from public.user_profiles where id=p_actor and is_support_pilot)),'operator',is_operator);
 end if;
 if p_action in ('list','admin_list') then
  if p_actor is null then raise exception 'support:unauthorized';end if;
  if p_action='admin_list' and not is_operator then raise exception 'support:forbidden';end if;
  return private.support_conversation_page(p_actor,p_action='admin_list',p_data->'cursor');
 end if;
 if p_action in ('get','submit','status') then
  if p_actor is null then raise exception 'support:unauthorized';end if;
  cid:=(p_data->>'conversationId')::uuid;
  if p_action='submit' then
   if not (is_operator or settings.rollout='all' or (settings.rollout='pilot' and exists(select 1 from public.user_profiles where id=p_actor and is_support_pilot))) then raise exception 'support:forbidden';end if;
   if length(p_data->>'body') not between 1 and 8000 or p_data->>'locale' not in ('ja','en') then raise exception 'support:invalid';end if;
   insert into public.support_conversations(id,user_id,locale) values(cid,p_actor,p_data->>'locale') on conflict do nothing;
  end if;
  select * into c from public.support_conversations where id=cid for update;
  if not found or (c.user_id<>p_actor and not (is_operator and p_action in ('get','status'))) then raise exception 'support:not_found';end if;
  if p_action='submit' then
   if p_data ? 'aiConsentVersion' and p_data->>'aiConsentVersion' is distinct from '1' then raise exception 'support:invalid';end if;
   if c.ai_consent_version is distinct from 1 then
    if p_data->>'aiConsentVersion' is distinct from '1' then raise exception 'support:consent_required';end if;
    update public.support_conversations set ai_consent_version=1,ai_consent_at=now() where id=cid;
   end if;
   mid:=(p_data->>'requestId')::uuid;
   select * into m from public.support_messages where id=mid;
   if found then
    if m.conversation_id<>cid or m.body<>p_data->>'body' then raise exception 'support:conflict';end if;
    return private.support_conversation_json(cid)||jsonb_build_object('owned',c.user_id=p_actor);
   end if;
   if (select count(*) from public.support_messages sm join public.support_conversations sc on sc.id=sm.conversation_id where sc.user_id=p_actor and sm.created_at>now()-interval '1 minute')>=10 then raise exception 'support:rate_limited';end if;
   insert into public.support_messages(id,conversation_id,body,context,state) values(mid,cid,p_data->>'body',coalesce(p_data->'context','{}'),case when settings.paused or (coalesce(p_actor<>p_operator,true) and not coalesce((p_data->>'allowPublic')::boolean,false)) or not coalesce((p_data->>(case when settings.provider='api' then 'aiAvailable' else 'localAvailable' end))::boolean,false) then 'unavailable' else 'pending' end);
   update public.support_conversations set status='unreviewed',updated_at=now() where id=cid;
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
  perform private.support_expire();
  select sm.* into m from public.support_messages sm join public.support_conversations sc on sc.id=sm.conversation_id
   join public.user_profiles u on u.id=sc.user_id where sm.state='pending' and sm.expires_at>now() and u.account_deletion_started_at is null
   and not exists(select 1 from public.support_messages r where r.conversation_id=sm.conversation_id and r.state='running')
   order by sm.seq limit 1;
  if not found then return null;end if;
  select * into c from public.support_conversations where id=m.conversation_id for update;
  if not found then return null;end if;
  select * into m from public.support_messages where id=m.id and state='pending' and expires_at>clock_timestamp() and created_at>clock_timestamp()-interval '20 seconds' for update;
  if not found or exists(select 1 from public.support_messages where conversation_id=c.id and state='running') then return null;end if;
  if c.ai_consent_version is distinct from 1 then
   update public.support_messages set state='unavailable' where id=m.id;return null;
  end if;
  reserve:=case when settings.provider='local' then 0 else (p_data->>'reservationYen')::numeric end;
  select coalesce(sum(coalesce(actual_yen,reserved_yen)),0) into cost from public.support_ai_attempts where period=period_start;
  if settings.paused or cost>=900 or cost+reserve>900 or (coalesce(c.user_id<>p_operator,true) and not coalesce((p_data->>'allowPublic')::boolean,false)) or not coalesce((p_data->>(case when settings.provider='api' then 'aiAvailable' else 'localAvailable' end))::boolean,false) or not (coalesce(c.user_id=p_operator,false) or settings.rollout='all' or (settings.rollout='pilot' and exists(select 1 from public.user_profiles where id=c.user_id and is_support_pilot))) then
   update public.support_messages set state='limited' where id=m.id;return null;
  end if;
  if (select count(*) from public.support_ai_attempts where user_id=c.user_id and (started_at at time zone 'Asia/Tokyo')::date=(now() at time zone 'Asia/Tokyo')::date)>=20 then
   update public.support_messages set state='limited' where id=m.id;return null;
  end if;
  perform 1 from public.support_conversations where id=c.id for update;
  attempt_id:=gen_random_uuid();
  insert into public.support_ai_attempts(id,message_id,user_id,period,reserved_yen,model) values(attempt_id,m.id,c.user_id,period_start,reserve,case when settings.provider='local' then coalesce(p_data->>'localModel','qwen3:8b') else p_data->>'model' end);
  update public.support_messages set state='running' where id=m.id;
  return jsonb_build_object('attemptId',attempt_id,'messageId',m.id,'conversationId',c.id,'locale',c.locale,'provider',settings.provider,
   'deadline',m.created_at+interval '20 seconds','redactions',to_jsonb(private.support_redactions(c.user_id)),'messages',coalesce((select jsonb_agg(to_jsonb(x) order by x.seq) from
    (select id,body,case when answer_expires_at>now() then answer end as answer,context,seq,case when answer_expires_at>now() then least(expires_at,answer_expires_at) else expires_at end as expires_at from public.support_messages
     where conversation_id=c.id and seq<=m.seq and expires_at>now() order by seq desc limit 12) x),'[]'));
 end if;
 if p_action='complete' and p_actor is null then
  mid:=(p_data->>'messageId')::uuid;
  select conversation_id into cid from public.support_messages where id=mid;
  if cid is not null then perform 1 from public.support_conversations where id=cid for update;end if;
  update public.support_ai_attempts set actual_yen=case when p_data ? 'actualYen' then (p_data->>'actualYen')::numeric end,completed_at=now() where id=(p_data->>'attemptId')::uuid;
  if not exists(select 1 from public.support_messages where id=mid and state='running' and expires_at>clock_timestamp() and created_at>clock_timestamp()-interval '20 seconds') then return null;end if;
  if (p_data->>'expiresAt')::timestamptz <= clock_timestamp() then
   update public.support_messages set state='unavailable' where id=mid;return null;
  end if;
  update public.support_messages set state=p_data->>'state',answer=p_data->>'answer',summary=p_data->>'summary',
   answer_expires_at=(p_data->>'expiresAt')::timestamptz where id=mid;
  return '{}'::jsonb;
 end if;

 raise exception 'support:invalid';
end $$;

alter table public.support_messages drop column dependencies;
alter table public.support_settings drop column pilot_ids;
comment on column public.user_profiles.is_support_pilot is 'Operator-only support pilot access; never writable through self-profile updates.';

-- Explicit table-chat parent; old clients still use the same chat UUID.
alter table public.chat_rooms add column game_room_id uuid unique
 references public.rooms(id) on delete cascade;
update public.chat_rooms c set game_room_id=r.id
from public.rooms r where c.scope='table' and c.id=r.id;
-- Existing orphan table chats must be audited at cutover, not silently deleted.
alter table public.chat_rooms add constraint chat_room_game_scope
 check ((scope='table')=(game_room_id is not null)) not valid;
create function meitra_private.set_chat_game_parent() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.scope='table' and new.game_room_id is null then new.game_room_id:=new.id;end if;
 return new;
end $$;
create trigger set_chat_game_parent before insert or update on public.chat_rooms
for each row execute function meitra_private.set_chat_game_parent();

-- One writer: room creation owns its table chat in the same database transaction.
create function meitra_private.create_game_room_chat() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.chat_rooms(id,game_room_id,scope,name,visibility,message_ttl_hours)
 values(new.id,new.id,'table','Game: '||new.name,'private',24);
 return new;
end $$;
create trigger create_game_room_chat after insert on public.rooms
for each row execute function meitra_private.create_game_room_chat();
create function meitra_private.set_game_chat_owner() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update public.chat_rooms set owner_id=new.user_id
 where game_room_id=new.room_id and owner_id is null
 and exists(select 1 from public.rooms where id=new.room_id and host_seat_id=new.id);
 return new;
end $$;
create trigger set_game_chat_owner after insert on public.room_players
for each row execute function meitra_private.set_game_chat_owner();
revoke all on function meitra_private.set_chat_game_parent(),meitra_private.create_game_room_chat(),meitra_private.set_game_chat_owner() from public,anon,authenticated;
