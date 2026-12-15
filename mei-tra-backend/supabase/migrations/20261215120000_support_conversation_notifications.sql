-- Additive: the previous backend ignores this column and these functions.
-- notified_seq is the last message seq the operator was emailed about.
alter table public.support_conversations add column notified_seq bigint;

-- Conversations that already exist are treated as notified, so deploying does not email old ones.
update public.support_conversations c
set notified_seq = (select max(m.seq) from public.support_messages m where m.conversation_id = c.id);

-- Marks conversations whose last message is older than p_idle and not yet emailed, and returns them.
create function public.support_claim_notifications(p_idle interval, p_limit integer)
returns table(conversation_id uuid, seq bigint, previous_seq bigint, new_messages integer)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with due as (
    select c.id, c.notified_seq as previous, last.seq as last_seq
    from public.support_conversations c
    cross join lateral (
      select max(m.seq) as seq, max(m.created_at) as created_at
      from public.support_messages m where m.conversation_id = c.id
    ) last
    -- Submitting a message sets updated_at, so older conversations have nothing new.
    where c.updated_at > now() - interval '7 days'
      and last.seq > coalesce(c.notified_seq, 0)
      and last.created_at < now() - p_idle
    order by last.created_at
    limit least(greatest(p_limit, 1), 50)
  ), locked as (
    select c.id from public.support_conversations c join due on due.id = c.id
    for update of c skip locked
  ), marked as (
    update public.support_conversations c set notified_seq = due.last_seq
    from due join locked on locked.id = due.id
    where c.id = due.id and c.notified_seq is not distinct from due.previous
    returning c.id, due.last_seq, due.previous
  )
  select marked.id, marked.last_seq, marked.previous,
    (select count(*)::integer from public.support_messages m
     where m.conversation_id = marked.id and m.seq > coalesce(marked.previous, 0))
  from marked;
end $$;

-- Undoes a claim whose email failed, unless a newer claim already replaced it.
create function public.support_release_notification(p_conversation_id uuid, p_seq bigint, p_previous_seq bigint default null)
returns void language sql security definer set search_path = '' as $$
  update public.support_conversations set notified_seq = p_previous_seq
  where id = p_conversation_id and notified_seq = p_seq;
$$;

revoke all on function public.support_claim_notifications(interval, integer) from public, anon, authenticated;
revoke all on function public.support_release_notification(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.support_claim_notifications(interval, integer) to service_role;
grant execute on function public.support_release_notification(uuid, bigint, bigint) to service_role;
