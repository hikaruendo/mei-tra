-- 公開キー（anon）やサインインした人（authenticated）が、backend を通らずに
-- DB を直接触れないことを確かめる。表や SECURITY DEFINER の関数を足したときもここで止まる。
begin;
do $$ declare found_list text;begin
 select string_agg(p.oid::regprocedure::text,', ') into found_list
 from pg_proc p cross join unnest(array['anon','authenticated']) r
 where p.pronamespace='public'::regnamespace and p.prosecdef and has_function_privilege(r,p.oid,'execute');
 if found_list is not null then raise exception 'clients can run SECURITY DEFINER functions: %',found_list;end if;

 select string_agg(r||' '||c.relname,', ') into found_list
 from pg_class c cross join unnest(array['anon','authenticated']) r
 where c.relnamespace='public'::regnamespace and c.relkind in ('r','p','v','m')
  and has_table_privilege(r,c.oid,'select,insert,update,delete,truncate');
 if found_list is not null then raise exception 'clients can reach tables directly: %',found_list;end if;

 select string_agg(c.relname,', ') into found_list
 from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','p') and not c.relrowsecurity;
 if found_list is not null then raise exception 'tables without row level security: %',found_list;end if;

 select string_agg(policyname,', ') into found_list
 from pg_policies where schemaname='storage' and tablename='objects';
 if found_list is not null then raise exception 'clients can reach storage.objects directly: %',found_list;end if;
end $$;

-- これから作る表にも、最初から権限が付かない。
create table public.client_access_probe(id int);
do $$ begin
 if has_table_privilege('anon','public.client_access_probe','select,insert,update,delete')
  or has_table_privilege('authenticated','public.client_access_probe','select,insert,update,delete') then
  raise exception 'new tables are open to clients by default';
 end if;
end $$;

-- 権限を外しても、新しい利用者のプロフィールは作られる。
do $$ declare uid uuid:=gen_random_uuid();begin
 insert into auth.users(id,email,is_anonymous) values(uid,null,true);
 if not exists(select 1 from public.user_profiles where id=uid) then
  raise exception 'sign-up no longer creates a profile';
 end if;
end $$;

-- cron と同じ postgres では、掃除の関数が動く。
select public.cleanup_old_game_data();
select public.cleanup_abandoned_private_rooms();
rollback;
