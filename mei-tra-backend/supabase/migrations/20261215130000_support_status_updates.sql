-- The player has not yet opened the conversation since the operator marked it planned or done.
alter table public.support_conversations
 add column status_unseen boolean not null default false;

create function private.support_status_unseen() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.status is distinct from old.status then
  new.status_unseen := new.status in ('planned','done');
 end if;
 return new;
end $$;

create trigger support_status_unseen
 before update of status on public.support_conversations
 for each row execute function private.support_status_unseen();

-- Same as 20261209035836, plus hasUpdate on rows in the player's own history (not the operator inbox).
-- A status change does not move a conversation, so in the player's own history the first page lists the
-- updated ones first and later pages skip them; otherwise an old updated one could sit pages down.
create or replace function private.support_conversation_page(p_actor uuid,p_all boolean,p_cursor jsonb,p_include_done boolean)
returns jsonb language sql stable security invoker set search_path='' as $$
 with first_page as (select p_cursor is null or p_cursor='null'::jsonb as yes),
 updated as materialized (
  select c.id,c.updated_at from public.support_conversations c
  where not p_all and (select yes from first_page) and c.user_id=p_actor and c.status_unseen
   and (p_include_done or c.status <> 'done')
   and exists(select 1 from public.support_messages m where m.conversation_id=c.id and m.expires_at>now())
  order by c.updated_at desc,c.id desc limit 20
 ), page as materialized (
  select c.id,c.updated_at,c.user_id,c.status_unseen from public.support_conversations c
  where (p_all or c.user_id=p_actor)
   and (p_all or not c.status_unseen)
   and (p_include_done or c.status <> 'done')
   and exists(select 1 from public.support_messages m where m.conversation_id=c.id and m.expires_at>now())
   and ((select yes from first_page) or
    (c.updated_at,c.id)<((p_cursor->>'updatedAt')::timestamptz,(p_cursor->>'id')::uuid))
  order by c.updated_at desc,c.id desc limit 21
 ), visible as (select * from page order by updated_at desc,id desc limit 20)
 select jsonb_build_object(
  'conversations',coalesce((select jsonb_agg(row order by rank,updated_at desc,id desc) from (
   select private.support_conversation_json(id,false)||jsonb_build_object('owned',true,'hasUpdate',true) as row,0 as rank,updated_at,id from updated
   union all
   select private.support_conversation_json(id,false)||jsonb_build_object('owned',user_id=p_actor,'hasUpdate',false),1,updated_at,id from visible
  ) rows),'[]'::jsonb),
  'nextCursor',case when (select count(*) from page)>20 then
   (select jsonb_build_object('updatedAt',updated_at,'id',id) from visible order by updated_at,id limit 1) else null end
 )
$$;

-- Counts only conversations the player can still see in their history.
create function public.support_status_updates(p_actor uuid)
returns integer language sql stable security invoker set search_path='' as $$
 select count(*)::integer from public.support_conversations c
 where c.user_id=p_actor and c.status_unseen
  and exists(select 1 from public.support_messages m where m.conversation_id=c.id and m.expires_at>now())
$$;

-- Only the conversation's owner clears it; an operator reading it does not.
create function public.support_mark_status_seen(p_actor uuid,p_conversation_id uuid)
returns void language sql security invoker set search_path='' as $$
 update public.support_conversations set status_unseen=false
 where id=p_conversation_id and user_id=p_actor and status_unseen
$$;

revoke all on function private.support_status_unseen() from public,anon,authenticated;
revoke all on function public.support_status_updates(uuid) from public,anon,authenticated;
revoke all on function public.support_mark_status_seen(uuid,uuid) from public,anon,authenticated;
grant execute on function public.support_status_updates(uuid) to service_role;
grant execute on function public.support_mark_status_seen(uuid,uuid) to service_role;
