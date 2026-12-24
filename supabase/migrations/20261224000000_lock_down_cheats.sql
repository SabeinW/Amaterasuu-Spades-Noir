-- Closes the ways a signed-in player could cheat the leaderboard or bother
-- other players, found in the December review. Each block says what it
-- stops.

-- ── Practice results ───────────────────────────────────────────────────────
-- Practice games run in the player's own browser, so the result is their
-- word. Make a fake one hard to pass off as a real game: at least 8 minutes
-- since the last recorded game (a practice game to 300 takes longer), at
-- least 3 hands, and a final score a real game can end on (someone reached
-- 300, someone sank to -100, or it went 6+ hands, which covers a moon shot).
create or replace function public.record_practice_result(p_won boolean, p_your integer, p_opp integer, p_rounds integer)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  last_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if p_rounds < 3 or p_rounds > 60 or abs(p_your) > 3000 or abs(p_opp) > 3000 then
    raise exception 'implausible result';
  end if;
  if not (greatest(p_your, p_opp) >= 300 or least(p_your, p_opp) <= -100 or p_rounds >= 6) then
    raise exception 'implausible result';
  end if;
  if p_won and p_your < p_opp then
    raise exception 'implausible result';
  end if;
  if not p_won and p_your > p_opp then
    raise exception 'implausible result';
  end if;
  select max(played_at) into last_at from public.match_history where user_id = auth.uid();
  if last_at is not null and last_at > now() - interval '8 minutes' then
    raise exception 'too soon after the last recorded game';
  end if;
  return public.apply_match_result(auth.uid(), p_won, p_your, p_opp, p_rounds, 0.5);
end;
$$;
revoke all on function public.record_practice_result(boolean, integer, integer, integer) from public, anon;
grant execute on function public.record_practice_result(boolean, integer, integer, integer) to authenticated;

-- ── Achievement XP ─────────────────────────────────────────────────────────
-- Achievements are recorded by the player's app. Each still pays 25 XP, but
-- only the first earn of a badge each day, and at most 15 paid earns a day
-- (375 XP), so inserting rows in a loop no longer farms levels.
create or replace function public.award_achievement_xp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  today timestamptz := date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York';
begin
  if (select count(*) from public.achievements a where a.user_id = new.user_id and a.badge_name = new.badge_name and a.unlocked_at >= today and a.id <> new.id) = 0
     and (select count(distinct a.badge_name) from public.achievements a where a.user_id = new.user_id and a.unlocked_at >= today) <= 15 then
    update public.profiles set xp = coalesce(xp, 0) + 25 where id = new.user_id;
  end if;
  return new;
end;
$$;
-- Trigger functions are never called directly.
revoke all on function public.award_achievement_xp() from public, anon, authenticated;
revoke all on function public.bots_accept_friend_requests() from public, anon, authenticated;

-- ── Friends ────────────────────────────────────────────────────────────────
-- A request had to name you as the sender but could already say
-- "accepted", which let anyone friend anyone and then send them invites and
-- notifications. A new request is always pending (the AI players accept
-- theirs through the trigger, which runs first), and only the person asked
-- can accept it.
drop policy if exists "Send friend requests" on public.friends;
create policy "Send friend requests" on public.friends for insert
  with check (
    (select auth.uid()) = user_id
    and user_id <> friend_id
    and (status = 'pending' or exists (select 1 from public.bot_accounts b where b.id = friend_id))
  );
drop policy if exists "Accept requests sent to you" on public.friends;
create policy "Accept requests sent to you" on public.friends for update
  using ((select auth.uid()) = friend_id)
  with check ((select auth.uid()) = friend_id and status = 'accepted');

-- ── Rooms ──────────────────────────────────────────────────────────────────
-- Every room, running games included, was readable by anyone, so a
-- stranger could list live tables and their codes. Open tables still show
-- in the lobby; a game in progress or finished is visible only to the
-- people seated at it.
drop policy if exists "Anyone can view waiting rooms" on public.rooms;
drop policy if exists "Anyone can view active rooms" on public.rooms;
drop policy if exists "Open tables and your own tables" on public.rooms;
create policy "Open tables and your own tables" on public.rooms for select
  using (
    status = 'waiting'
    or players @> jsonb_build_array(jsonb_build_object('id', (select auth.uid())::text))
  );

-- ── AI spend per player ────────────────────────────────────────────────────
-- The bots' daily cap is shared by everyone, so one player looping requests
-- could use it up for the whole family. Each player also gets a daily
-- allowance of AI lines (a 4-hour game night used about 275 for two).
create table if not exists public.bot_user_usage (
  day date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  calls integer not null default 0,
  primary key (day, user_id)
);
alter table public.bot_user_usage enable row level security;

create or replace function public.bot_user_call(p_user uuid)
returns integer
language sql
security definer
set search_path = public
as $$
  insert into public.bot_user_usage as u (day, user_id, calls)
  values ((now() at time zone 'America/New_York')::date, p_user, 1)
  on conflict (day, user_id) do update set calls = u.calls + 1
  returning calls
$$;
revoke all on function public.bot_user_call(uuid) from public, anon, authenticated;
grant execute on function public.bot_user_call(uuid) to service_role;

-- ── Indexes for lookups that run every game ────────────────────────────────
create index if not exists friends_friend_id_idx on public.friends (friend_id);
create index if not exists friends_user_id_idx on public.friends (user_id);
create index if not exists match_history_user_played_idx on public.match_history (user_id, played_at desc);
create index if not exists achievements_user_unlocked_idx on public.achievements (user_id, unlocked_at desc);

-- Which AI players have already said hi at a table: each greets once, so
-- looping "they just sat down" can't make them talk on repeat.
alter table public.bot_room_talk add column if not exists greeted jsonb not null default '[]';
