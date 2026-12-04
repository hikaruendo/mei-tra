-- Include every registered player with a completed human match.
-- Preserve the response shape and grants for clients already in the stores.
create or replace function public.get_win_rate_leaderboard(
  p_mode text,
  p_viewer_id uuid
) returns jsonb
language plpgsql security definer stable
set search_path = pg_catalog, public
as $$
declare
  -- Totals contain completed matches only, so every participant has at least one.
  -- Keep this response field for existing Web and mobile clients.
  v_minimum_games constant integer := 1;
  result jsonb;
begin
  if p_mode not in ('normal', 'pro') then
    raise exception 'invalid ranking mode';
  end if;

  with totals as (
    select p.user_id, count(*)::integer as games_played,
           count(*) filter (
             where p.team = m.winning_team and not p.forfeited
           )::integer as games_won
    from public.ranked_match_participants p
    join public.ranked_matches m on m.match_id = p.match_id
    where m.mode = p_mode and m.completed_at is not null
    group by p.user_id
  ), eligible as (
    select t.*, pr.display_name, pr.avatar_url
    from totals t
    join auth.users u on u.id = t.user_id and u.is_anonymous = false
    join public.user_profiles pr on pr.id = t.user_id
      and pr.account_deletion_started_at is null
  ), ranked as (
    select e.*, rank() over (
      order by e.games_won::numeric / e.games_played desc
    )::integer as rank,
    row_number() over (
      order by e.games_won::numeric / e.games_played desc,
               e.games_won desc, e.user_id
    ) as position
    from eligible e
  )
  select jsonb_build_object(
    'minimum_games', v_minimum_games,
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', user_id, 'display_name', display_name,
        'avatar_url', avatar_url, 'rank', rank,
        'games_played', games_played, 'games_won', games_won,
        'win_rate', round(100.0 * games_won / games_played, 1)
      ) order by position)
      from ranked where position <= 100
    ), '[]'::jsonb),
    'me', (
      select jsonb_build_object(
        'user_id', p_viewer_id, 'rank', r.rank,
        'games_played', t.games_played, 'games_won', t.games_won,
        'win_rate', round(100.0 * t.games_won / nullif(t.games_played, 0), 1)
      )
      from totals t left join ranked r on r.user_id = t.user_id
      where t.user_id = p_viewer_id
    )
  ) into result;
  return result;
end;
$$;

revoke all on function public.get_win_rate_leaderboard(text, uuid) from public, anon, authenticated;
grant execute on function public.get_win_rate_leaderboard(text, uuid) to service_role;
