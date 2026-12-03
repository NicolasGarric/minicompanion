-- =============================================================================================
-- Game access and dates (owner decisions 2026-12-03). Additive: new columns, a private table and
-- functions; request_join_game is replaced with the same signature.
--   * When creating any game, the host chooses: a public open game (listed, anyone joins at once)
--     or a private game (not listed, joined only with a code the host alone can read and gives).
--   * Every game is dated: a fixed date (starts_at + duration, as before) or a longer period
--     (starts_at → ends_at, up to a year); a period game can be joined until its end.
-- =============================================================================================

alter table public.games add column if not exists ends_at timestamptz;
alter table public.games add column if not exists open_join boolean not null default false;
do $$ begin
  alter table public.games add constraint games_period_ok check (ends_at is null or (ends_at > starts_at and ends_at <= starts_at + interval '366 days'));
exception when duplicate_object then null;
end $$;

-- The join code of private games: no policy, read only through game_join_code() by the host
create table if not exists public.game_codes (
  game_id uuid primary key references public.games (id) on delete cascade,
  code    text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
);
alter table public.game_codes enable row level security;
revoke all on public.game_codes from anon, authenticated;

-- Host: public open or private with code, and the end of a period game (null = fixed date)
create or replace function public.set_game_access(p_game uuid, p_private boolean, p_open boolean, p_ends timestamptz default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.games where id = p_game and host_id = auth.uid()) then
    raise exception 'forbidden';
  end if;
  update public.games
     set is_public = not coalesce(p_private, false),
         open_join = not coalesce(p_private, false) and coalesce(p_open, false),
         ends_at = p_ends
   where id = p_game;
  if coalesce(p_private, false) then
    insert into public.game_codes (game_id) values (p_game) on conflict (game_id) do nothing;
  else
    delete from public.game_codes where game_id = p_game;
  end if;
end;
$$;

create or replace function public.game_join_code(p_game uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select c.code from public.game_codes c join public.games g on g.id = c.game_id
   where c.game_id = p_game and g.host_id = auth.uid();
$$;

-- Accepts a player: one more seat taken, the game full when it is
create or replace function public.accept_game_player(p_game uuid, p_player uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.game_players set status = 'accepted' where game_id = p_game and player_id = p_player;
  update public.games
     set players_count = players_count + 1,
         status = case when players_count + 1 >= max_players then 'full' else status end
   where id = p_game;
end;
$$;
revoke execute on function public.accept_game_player(uuid, uuid) from public, anon, authenticated;

-- A private game joined with its code (accepted at once)
create or replace function public.join_game_with_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.games;
  st public.join_status;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  select g2.* into g from public.game_codes c join public.games g2 on g2.id = c.game_id
   where c.code = upper(btrim(coalesce(p_code, ''))) for update of g2;
  if not found then
    raise exception 'bad_code';
  end if;
  if g.host_id = auth.uid() then
    return g.id;
  end if;
  select status into st from public.game_players where game_id = g.id and player_id = auth.uid();
  if st = 'accepted' then
    return g.id;
  end if;
  if g.status <> 'open' or coalesce(g.ends_at, g.starts_at) < now() then
    raise exception 'not_open';
  end if;
  insert into public.game_players (game_id, player_id, status)
  values (g.id, auth.uid(), 'pending')
  on conflict (game_id, player_id) do update set status = 'pending', created_at = now();
  perform public.accept_game_player(g.id, auth.uid());
  return g.id;
end;
$$;

-- Same signature as before: a period game can be joined until its end; private games need their
-- code; public open games accept at once (seats permitting)
create or replace function public.request_join_game(p_game uuid, p_message text default null)
returns public.join_status
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.games;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  select * into g from public.games where id = p_game for update;
  if not found or g.status <> 'open' or coalesce(g.ends_at, g.starts_at) < now() then
    raise exception 'not_open';
  end if;
  if g.host_id = auth.uid() then
    raise exception 'is_host';
  end if;
  if exists (select 1 from public.game_codes where game_id = p_game) then
    raise exception 'code_required';
  end if;
  insert into public.game_players (game_id, player_id, status, message)
  values (p_game, auth.uid(), 'pending', nullif(btrim(p_message), ''))
  on conflict (game_id, player_id)
    do update set status = 'pending', message = excluded.message, created_at = now()
    where public.game_players.status = 'withdrawn';
  if g.open_join and (select status from public.game_players where game_id = p_game and player_id = auth.uid()) = 'pending' then
    perform public.accept_game_player(p_game, auth.uid());
  end if;
  return (select status from public.game_players where game_id = p_game and player_id = auth.uid());
end;
$$;

revoke execute on function public.set_game_access(uuid, boolean, boolean, timestamptz), public.game_join_code(uuid), public.join_game_with_code(text) from public, anon;
grant execute on function public.set_game_access(uuid, boolean, boolean, timestamptz), public.game_join_code(uuid), public.join_game_with_code(text) to authenticated;
revoke execute on function public.request_join_game(uuid, text) from public, anon;
grant execute on function public.request_join_game(uuid, text) to authenticated;
