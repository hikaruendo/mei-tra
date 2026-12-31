-- 称号。取った称号は減らないので、条件を満たした時点で1人1行ずつ残す。
-- 条件の数（何局、何勝）は contracts/titles.ts だけが持ち、DBは数えた結果を返す。
create table public.player_titles (
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  title text not null check (title ~ '^[a-z][a-z-]{0,31}$'),
  earned_at timestamptz not null default now(),
  -- 本人の画面で知らせた時刻。NULLの間は、対局終了の画面に「新しい称号」として出す。
  seen_at timestamptz,
  primary key (user_id, title)
);

alter table public.player_titles enable row level security;
revoke all on public.player_titles from public, anon, authenticated;
grant all on public.player_titles to service_role;

-- 席の名前の下に付ける称号。持っている称号しか付けられない。
alter table public.user_profiles
  add column worn_title text,
  add constraint user_profiles_worn_title_fkey
    foreign key (id, worn_title) references public.player_titles(user_id, title);

-- 称号の判定に使う数と、取った称号を1回の通信で返す。plpgsqlの中の表は実行時に
-- 解決されるので、対局の表の切り替え前のDBにもこのmigrationは適用できる。
create function public.get_player_title_state(p_user_id uuid) returns jsonb
language plpgsql security definer stable set search_path = '' as $$
declare
  result jsonb;
begin
  with played as (
    -- 4人全員が人で始まり、本人が最後まで遊んだ対局
    select p.match_id, p.team, m.winning_team
    from public.game_match_participants p
    join public.game_matches m on m.id = p.match_id
    where p.user_id = p_user_id and p.started_match and not p.forfeited
      and m.status = 'completed' and m.ranking_eligible
  ), others as (
    select o.match_id, o.user_id,
           o.team = played.team and played.team = played.winning_team
             and not o.forfeited as won_together
    from played
    join public.game_match_participants o on o.match_id = played.match_id
    where o.started_match and o.user_id is not null and o.user_id <> p_user_id
  )
  select jsonb_build_object(
    'matches', pr.games_played,
    'human_matches', (select count(*) from played),
    'partner_wins', coalesce((
      select max(w.wins) from (
        select count(*) as wins from others where won_together group by user_id
      ) w
    ), 0),
    'people', (select count(distinct user_id) from others),
    'worn', pr.worn_title,
    'earned', coalesce((
      select jsonb_agg(jsonb_build_object(
        'title', t.title, 'earned_at', t.earned_at, 'seen_at', t.seen_at
      ) order by t.earned_at, t.title)
      from public.player_titles t where t.user_id = p_user_id
    ), '[]'::jsonb)
  ) into result
  from public.user_profiles pr
  join auth.users u on u.id = pr.id and u.is_anonymous = false
  where pr.id = p_user_id and pr.account_deletion_started_at is null;
  -- ゲストと、いないアカウントはNULL
  return result;
end;
$$;

revoke all on function public.get_player_title_state(uuid) from public, anon, authenticated;
grant execute on function public.get_player_title_state(uuid) to service_role;
