-- Who you played with: each online result now remembers your partner, so
-- your profile can show your record as a team (you and TSwizzle) and your
-- head-to-head against each AI couple.

alter table public.match_history add column if not exists partner_id uuid references auth.users(id) on delete set null;
create index if not exists match_history_user_partner_idx on public.match_history (user_id, partner_id);

drop function if exists public.apply_match_result(uuid, boolean, integer, integer, integer, numeric);
create or replace function public.apply_match_result(p_user uuid, p_won boolean, p_your integer, p_opp integer, p_rounds integer, p_scale numeric default 1, p_partner uuid default null)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.profiles;
  gain integer := round(((case when p_won then 100 else 40 end) + least(greatest(p_rounds, 0), 20) * 5) * greatest(least(p_scale, 1), 0));
begin
  insert into public.match_history (user_id, won, your_score, opponent_score, rounds, partner_id)
  values (p_user, p_won, p_your, p_opp, p_rounds, p_partner);

  insert into public.profiles (id, username)
  values (p_user, 'player' || substr(replace(p_user::text, '-', ''), 1, 6))
  on conflict do nothing;

  update public.profiles set
    games_played = coalesce(games_played, 0) + 1,
    total_games = coalesce(total_games, 0) + 1,
    wins = coalesce(wins, 0) + (case when p_won then 1 else 0 end),
    losses = coalesce(losses, 0) + (case when p_won then 0 else 1 end),
    win_streak = case when p_won then coalesce(win_streak, 0) + 1 else 0 end,
    best_streak = greatest(coalesce(best_streak, 0), case when p_won then coalesce(win_streak, 0) + 1 else 0 end),
    rating = coalesce(rating, 1000) + (case when p_won then 15 else -10 end),
    elo_rating = coalesce(elo_rating, 1200) + (case when p_won then 15 else -10 end),
    xp = coalesce(xp, 0) + gain
  where id = p_user
  returning * into result;
  return result;
end;
$$;
revoke all on function public.apply_match_result(uuid, boolean, integer, integer, integer, numeric, uuid) from public, anon, authenticated;
grant execute on function public.apply_match_result(uuid, boolean, integer, integer, integer, numeric, uuid) to service_role;

-- Your record as a team with each partner, and against each AI player,
-- for your own profile only.
create or replace function public.my_table_record()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'partners', coalesce((
      select jsonb_agg(row_to_json(p) order by p.games desc)
      from (
        select m.partner_id as id, pr.username as name, pr.avatar_url, count(*)::int as games, count(*) filter (where m.won)::int as wins,
               max(m.played_at) as last_played
        from public.match_history m join public.profiles pr on pr.id = m.partner_id
        where m.user_id = auth.uid() and m.partner_id is not null
        group by m.partner_id, pr.username, pr.avatar_url
      ) p
    ), '[]'::jsonb),
    'rivals', coalesce((
      select jsonb_agg(row_to_json(r) order by r.games desc)
      from (
        select b.persona, count(*)::int as games, count(*) filter (where not g.won)::int as wins, max(g.played_at) as last_played
        from public.bot_games g join public.bot_accounts b on b.id = g.bot_id
        where g.people @> jsonb_build_array(jsonb_build_object('id', auth.uid()::text, 'side', 'opponent'))
        group by b.persona
      ) r
    ), '[]'::jsonb)
  )
$$;
revoke all on function public.my_table_record() from public, anon;
grant execute on function public.my_table_record() to authenticated;

-- Fill in partners for games already played: the teammate is the other
-- player recorded at the same moment with the same result and score.
update public.match_history m
set partner_id = o.user_id
from public.match_history o
where m.partner_id is null
  and o.user_id <> m.user_id
  and o.won = m.won
  and o.your_score = m.your_score
  and o.opponent_score = m.opponent_score
  and o.played_at between m.played_at - interval '10 seconds' and m.played_at + interval '10 seconds';
