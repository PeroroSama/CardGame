create table if not exists public.game_saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.game_saves enable row level security;
drop policy if exists "Users read own save" on public.game_saves;
create policy "Users read own save" on public.game_saves for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users insert own save" on public.game_saves;
create policy "Users insert own save" on public.game_saves for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users update own save" on public.game_saves;
create policy "Users update own save" on public.game_saves for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.weekly_scores (
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  display_name text not null,
  score bigint not null check (score >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, week_start)
);
alter table public.weekly_scores enable row level security;
drop policy if exists "Anyone reads weekly scores" on public.weekly_scores;
create policy "Anyone reads weekly scores" on public.weekly_scores for select to anon, authenticated using (true);
revoke insert, update, delete on public.weekly_scores from anon, authenticated;

grant select on public.weekly_scores to anon, authenticated;
grant select, insert, update on public.game_saves to authenticated;

create or replace function public.submit_week_score(p_score bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  current_name text;
  current_week date := date_trunc('week', now() at time zone 'utc')::date;
begin
  if current_user_id is null then
    raise exception 'Login required';
  end if;
  if p_score is null or p_score < 0 then
    raise exception 'Invalid score';
  end if;
  current_name := coalesce(
    nullif(auth.jwt() -> 'user_metadata' ->> 'display_name', ''),
    nullif(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1), ''),
    '玩家'
  );
  insert into public.weekly_scores(user_id, week_start, display_name, score, updated_at)
  values (current_user_id, current_week, current_name, p_score, now())
  on conflict (user_id, week_start) do update
    set display_name = excluded.display_name,
        score = greatest(public.weekly_scores.score, excluded.score),
        updated_at = now();
end;
$$;
revoke all on function public.submit_week_score(bigint) from public;
grant execute on function public.submit_week_score(bigint) to authenticated;
