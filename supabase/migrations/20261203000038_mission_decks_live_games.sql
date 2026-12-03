-- =============================================================================================
-- Mission decks and live games (owner decisions 2026-12-03).
--   * mission_decks: a player's deck of mission cards (dispositions, primaries by pair of
--     dispositions, attacker / defender secondaries, deployments, twists, free types). Private by
--     default, public when the owner says so. Checked by the app (cleanDeck), size capped here.
--   * play_sessions: a 40k game followed live on both players' phones. The host creates it, the
--     opponent joins with its code. Shared state (mode, round, phase, mission cards in play) is written
--     by both; each player writes only their own side (play_session_sides: CP, VP, secondaries).
--   * play_session_picks: the secret force disposition of each player, readable only by its player
--     until both have picked; reveal_play_picks() then writes both into the shared state at once.
-- =============================================================================================

-- ---------- mission decks ----------
create table if not exists public.mission_decks (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name        text not null default '' check (char_length(name) <= 80),
  is_public   boolean not null default false,
  data        jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 500000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists mission_decks_owner_idx on public.mission_decks (owner_id, updated_at desc);
create index if not exists mission_decks_public_idx on public.mission_decks (updated_at desc) where is_public;

alter table public.mission_decks enable row level security;
drop policy if exists "mission decks: owner or public read" on public.mission_decks;
create policy "mission decks: owner or public read" on public.mission_decks
  for select using (owner_id = auth.uid() or is_public);
drop policy if exists "mission decks: owner inserts" on public.mission_decks;
create policy "mission decks: owner inserts" on public.mission_decks
  for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "mission decks: owner updates" on public.mission_decks;
create policy "mission decks: owner updates" on public.mission_decks
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "mission decks: owner deletes" on public.mission_decks;
create policy "mission decks: owner deletes" on public.mission_decks
  for delete to authenticated using (owner_id = auth.uid());
revoke all on public.mission_decks from anon;
grant select on public.mission_decks to anon;
grant select, insert, update, delete on public.mission_decks to authenticated;

create or replace function public.mission_deck_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.owner_id <> old.owner_id then
    raise exception 'owner_is_fixed';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.mission_decks where owner_id = new.owner_id) >= 50 then
    raise exception 'too_many_decks';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists mission_deck_check on public.mission_decks;
create trigger mission_deck_check before insert or update on public.mission_decks
  for each row execute function public.mission_deck_check();
revoke execute on function public.mission_deck_check() from public, anon;

-- ---------- live games ----------
create table if not exists public.play_sessions (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  host_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  guest_id    uuid references public.profiles (id) on delete set null,
  title       text not null default '' check (char_length(title) <= 80),
  data        jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 600000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists play_sessions_host_idx on public.play_sessions (host_id, updated_at desc);
create index if not exists play_sessions_guest_idx on public.play_sessions (guest_id, updated_at desc);

create table if not exists public.play_session_sides (
  session_id  uuid not null references public.play_sessions (id) on delete cascade,
  player_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  data        jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 60000),
  updated_at  timestamptz not null default now(),
  primary key (session_id, player_id)
);

create table if not exists public.play_session_picks (
  session_id  uuid not null references public.play_sessions (id) on delete cascade,
  player_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  pick        text not null check (char_length(pick) between 1 and 80),
  primary key (session_id, player_id)
);

create or replace function public.is_play_member(p_session uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.play_sessions
                  where id = p_session and auth.uid() is not null and (host_id = auth.uid() or guest_id = auth.uid()));
$$;
revoke execute on function public.is_play_member(uuid) from public, anon;
grant execute on function public.is_play_member(uuid) to authenticated;

alter table public.play_sessions      enable row level security;
alter table public.play_session_sides enable row level security;
alter table public.play_session_picks enable row level security;

drop policy if exists "play sessions: members read" on public.play_sessions;
create policy "play sessions: members read" on public.play_sessions
  for select to authenticated using (host_id = auth.uid() or guest_id = auth.uid());
drop policy if exists "play sessions: host creates" on public.play_sessions;
create policy "play sessions: host creates" on public.play_sessions
  for insert to authenticated with check (host_id = auth.uid() and guest_id is null);
drop policy if exists "play sessions: members update" on public.play_sessions;
create policy "play sessions: members update" on public.play_sessions
  for update to authenticated using (host_id = auth.uid() or guest_id = auth.uid())
  with check (host_id = auth.uid() or guest_id = auth.uid());
drop policy if exists "play sessions: host deletes" on public.play_sessions;
create policy "play sessions: host deletes" on public.play_sessions
  for delete to authenticated using (host_id = auth.uid());
revoke all on public.play_sessions from anon, authenticated;
grant select, delete on public.play_sessions to authenticated;
grant insert (title, data) on public.play_sessions to authenticated;
grant update (title, data) on public.play_sessions to authenticated;

drop policy if exists "play sides: members read" on public.play_session_sides;
create policy "play sides: members read" on public.play_session_sides
  for select to authenticated using (public.is_play_member(session_id));
drop policy if exists "play sides: own side written" on public.play_session_sides;
create policy "play sides: own side written" on public.play_session_sides
  for insert to authenticated with check (player_id = auth.uid() and public.is_play_member(session_id));
drop policy if exists "play sides: own side updated" on public.play_session_sides;
create policy "play sides: own side updated" on public.play_session_sides
  for update to authenticated using (player_id = auth.uid()) with check (player_id = auth.uid() and public.is_play_member(session_id));
revoke all on public.play_session_sides from anon, authenticated;
grant select on public.play_session_sides to authenticated;
grant insert (session_id, data) on public.play_session_sides to authenticated;
grant update (data) on public.play_session_sides to authenticated;

drop policy if exists "play picks: own pick only" on public.play_session_picks;
create policy "play picks: own pick only" on public.play_session_picks
  for select to authenticated using (player_id = auth.uid());
drop policy if exists "play picks: own pick written" on public.play_session_picks;
create policy "play picks: own pick written" on public.play_session_picks
  for insert to authenticated with check (player_id = auth.uid() and public.is_play_member(session_id));
drop policy if exists "play picks: own pick updated" on public.play_session_picks;
create policy "play picks: own pick updated" on public.play_session_picks
  for update to authenticated using (player_id = auth.uid()) with check (player_id = auth.uid());
revoke all on public.play_session_picks from anon, authenticated;
grant select on public.play_session_picks to authenticated;
grant insert (session_id, pick) on public.play_session_picks to authenticated;
grant update (pick) on public.play_session_picks to authenticated;

-- Updated time and limits (20 live games hosted at once)
create or replace function public.play_session_touch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'play_sessions' and tg_op = 'INSERT' then
    if (select count(*) from public.play_sessions where host_id = auth.uid()) >= 20 then
      raise exception 'too_many_sessions';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists play_session_touch on public.play_sessions;
create trigger play_session_touch before insert or update on public.play_sessions
  for each row execute function public.play_session_touch();
drop trigger if exists play_side_touch on public.play_session_sides;
create trigger play_side_touch before insert or update on public.play_session_sides
  for each row execute function public.play_session_touch();
revoke execute on function public.play_session_touch() from public, anon;

-- The opponent joins with the code (once; the host cannot join their own game)
create or replace function public.join_play_session(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.play_sessions;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  select * into s from public.play_sessions where code = upper(btrim(p_code));
  if s.id is null then
    raise exception 'not_found';
  end if;
  if s.host_id = auth.uid() or s.guest_id = auth.uid() then
    return s.id;
  end if;
  if s.guest_id is not null then
    raise exception 'session_full';
  end if;
  update public.play_sessions set guest_id = auth.uid() where id = s.id;
  return s.id;
end;
$$;
revoke execute on function public.join_play_session(text) from public, anon;
grant execute on function public.join_play_session(text) to authenticated;

-- Both dispositions revealed at once; until then each player only sees their own pick
create or replace function public.reveal_play_picks(p_session uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.play_sessions;
  h text;
  g text;
begin
  if not public.is_play_member(p_session) then
    raise exception 'not_member';
  end if;
  select * into s from public.play_sessions where id = p_session for update;
  select pick into h from public.play_session_picks where session_id = p_session and player_id = s.host_id;
  select pick into g from public.play_session_picks where session_id = p_session and player_id = s.guest_id;
  if h is null or g is null then
    return false;
  end if;
  update public.play_sessions
     set data = jsonb_set(data, '{revealed}', jsonb_build_object('host', h, 'guest', g))
   where id = p_session;
  delete from public.play_session_picks where session_id = p_session;
  return true;
end;
$$;
revoke execute on function public.reveal_play_picks(uuid) from public, anon;
grant execute on function public.reveal_play_picks(uuid) to authenticated;

-- Has the other player picked? (yes / no only, never the pick itself)
create or replace function public.play_picks_count(p_session uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case when public.is_play_member(p_session)
              then (select count(*)::int from public.play_session_picks where session_id = p_session) end;
$$;
revoke execute on function public.play_picks_count(uuid) from public, anon;
grant execute on function public.play_picks_count(uuid) to authenticated;

-- Realtime: each table added once (the migration can be run again without error)
do $$
declare
  tbl text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array array['play_sessions', 'play_session_sides'] loop
      if not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tbl) then
        execute format('alter publication supabase_realtime add table public.%I', tbl);
      end if;
    end loop;
  end if;
end $$;
