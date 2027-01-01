-- 称号のマスタ。名前、条件、並び順はここだけが持つ。絵はアプリが key で持つので、
-- 行を足すときは contracts/titles.ts の key と絵も一緒に足す。
create table public.titles (
  key text primary key check (key ~ '^[a-z][a-z-]{0,31}$'),
  name_ja text not null check (name_ja <> ''),
  name_en text not null check (name_en <> ''),
  -- get_player_title_state が返す数のうち、どれで数えるか
  measure text not null check (measure in ('matches', 'human_matches', 'partner_wins', 'people')),
  target integer not null check (target > 0),
  sort_order smallint not null unique,
  -- falseの間は新しく取れず、一覧にも出ない。取った人にはそのまま残る。
  available boolean not null default true
);

alter table public.titles enable row level security;
revoke all on public.titles from public, anon, authenticated, service_role;
grant select on public.titles to service_role;

insert into public.titles (key, name_ja, name_en, measure, target, sort_order) values
  ('debut', '初舞台', 'First Stage', 'matches', 1, 10),
  ('kaomise', '顔見世', 'New Face', 'matches', 10, 20),
  ('hanamichi', '花道', 'Hanamichi', 'matches', 50, 30),
  ('tateyakusha', '立役者', 'Leading Actor', 'matches', 200, 40),
  ('kanban', '看板役者', 'Headliner', 'matches', 500, 50),
  ('senryo', '千両役者', 'Senryo Star', 'matches', 1000, 60),
  ('manryo', '万両役者', 'Manryo Star', 'matches', 10000, 70),
  ('quartet', '四人衆', 'Table of Four', 'human_matches', 1, 80),
  ('duo', '名コンビ', 'Great Partners', 'partner_wins', 10, 90),
  ('circle', '顔が広い', 'Well Connected', 'people', 10, 100);

-- 万両役者は、絵も条件も入れたうえで、まだ公開しない。
update public.titles set available = false where key = 'manryo';

-- だれがどの称号を取ったか。取った称号は減らないので、条件を満たした時点で1行ずつ残す。
create table public.player_titles (
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  title text not null references public.titles(key),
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

-- 称号の判定に使う数と、称号の一覧を1回の通信で返す。plpgsqlの中の表は実行時に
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
    'titles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', t.key, 'name_ja', t.name_ja, 'name_en', t.name_en,
        'measure', t.measure, 'target', t.target,
        'earned_at', e.earned_at, 'seen_at', e.seen_at
      ) order by t.sort_order)
      from public.titles t
      left join public.player_titles e on e.title = t.key and e.user_id = p_user_id
      where t.available or e.user_id is not null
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
