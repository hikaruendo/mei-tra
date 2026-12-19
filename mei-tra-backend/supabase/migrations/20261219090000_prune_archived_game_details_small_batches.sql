-- requires: game-match-cutover
-- 保存済みの対局の明細を、1回の呼び出しで3対局ずつ消す。
-- 100対局ずつだと、溜まった明細（18対局・約1.3万行）の削除が PostgREST の
-- statement timeout（8秒）を超え、毎回ロールバックされて消えなくなった。
-- 保存ワーカーは0件が返るまで繰り返し呼ぶ。引数と戻り値は変えないので、前のリリースもそのまま呼べる。
-- 切替前のDBでは何もしない。何度適用しても同じ結果になる。
do $migration$
begin
 if to_regprocedure('public.prune_archived_game_details()') is null then
  raise notice 'prune batch migration skipped: game-match cutover not applied';
  return;
 end if;

 execute $sql$
create or replace function public.prune_archived_game_details() returns integer
language plpgsql security invoker set search_path='' as $$
declare mid uuid; removed integer:=0;
begin
 for mid in select m.id from public.game_matches m where m.status<>'in_progress'
 and (m.archive_operation='purge_all' or (m.archived_through_seq>0 and m.archived_through_seq>=coalesce((select version+1 from public.game_states where match_id=m.id),0)))
 and (m.completed_at<now()-interval '30 days' or m.id not in (select id from public.game_matches where status<>'in_progress' order by coalesce(completed_at,started_at) desc,id desc limit 10))
 and (exists(select 1 from public.game_states s where s.match_id=m.id) or exists(select 1 from public.game_history h where h.match_id=m.id))
 order by m.completed_at,m.id limit 3 for update skip locked loop
  delete from public.game_history where match_id=mid;
  delete from public.game_states where match_id=mid;
  removed:=removed+1;
 end loop;
 return removed;
end $$;
$sql$;
end
$migration$;
