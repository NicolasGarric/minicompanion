-- =============================================================================================
-- Play / Paint reorganisation (owner decisions 2026-12-03). Additive only: new columns, functions,
-- triggers and policies; no data is changed or removed.
--   * Competitive: a player says "I play competitive" on their profile (free choice). Only those
--     players can host or join a competitive game (games.level = 'competitive').
--   * Match settings of a game (mode, best of 1/3/5, scoring) chosen when it is created: games.match.
--   * Live game of a quick game: its live session and join code, kept with the address
--     (game_private, readable by the host and accepted players only).
--   * Leagues can be private (only their members and organiser see them); public by default.
--   * Campaigns can be open: anyone may join a camp without the invite code.
--   * Mentors give a country and a city, to filter the list by place.
--   * Card templates (Template Builder): up to 10 per account, private.
-- =============================================================================================

-- ---------- competitive players ----------
alter table public.profiles add column if not exists plays_competitive boolean not null default false;
grant update (plays_competitive) on public.profiles to authenticated;
grant select (plays_competitive) on public.profiles to anon, authenticated;

create or replace function public.check_competitive_game()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Players only (seeds and admin scripts run without a user)
  if auth.uid() is not null and new.level = 'competitive' and (tg_op = 'INSERT' or old.level is distinct from new.level)
     and not coalesce((select plays_competitive from public.profiles where id = new.host_id), false) then
    raise exception 'not_competitive';
  end if;
  return new;
end;
$$;
drop trigger if exists games_competitive on public.games;
create trigger games_competitive before insert or update of level on public.games
  for each row execute function public.check_competitive_game();

create or replace function public.check_competitive_player()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and exists (select 1 from public.games where id = new.game_id and level = 'competitive' and host_id <> new.player_id)
     and not coalesce((select plays_competitive from public.profiles where id = new.player_id), false) then
    raise exception 'not_competitive';
  end if;
  return new;
end;
$$;
drop trigger if exists game_players_competitive on public.game_players;
create trigger game_players_competitive before insert on public.game_players
  for each row execute function public.check_competitive_player();

-- ---------- match settings ----------
alter table public.games add column if not exists match jsonb not null default '{}'::jsonb;
do $$ begin
  alter table public.games add constraint games_match_ok check (
    jsonb_typeof(match) = 'object'
    and coalesce(match ->> 'mode', 'classic') in ('classic', 'colosseum', 'custom')
    and coalesce(match ->> 'bestOf', '1') in ('1', '3', '5')
    and coalesce(match ->> 'preset', 'standard') in ('standard', 'colosseum', 'simple')
    and char_length(coalesce(match ->> 'custom', '')) <= 60
    and octet_length(match::text) <= 1000);
exception when duplicate_object then null;
end $$;

create or replace function public.set_game_match(p_game uuid, p_match jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.games where id = p_game and host_id = auth.uid()) then
    raise exception 'forbidden';
  end if;
  update public.games set match = coalesce(p_match, '{}'::jsonb) where id = p_game;
end;
$$;
revoke execute on function public.set_game_match(uuid, jsonb) from public, anon;
grant execute on function public.set_game_match(uuid, jsonb) to authenticated;

-- ---------- live game of a quick game ----------
alter table public.game_private add column if not exists live_session uuid references public.play_sessions (id) on delete set null;
alter table public.game_private add column if not exists live_code text;

create or replace function public.set_game_live(p_game uuid, p_session uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c text;
begin
  if not exists (select 1 from public.games where id = p_game and host_id = auth.uid()) then
    raise exception 'forbidden';
  end if;
  if p_session is not null then
    select code into c from public.play_sessions where id = p_session and host_id = auth.uid();
    if not found then
      raise exception 'forbidden';
    end if;
  end if;
  update public.game_private set live_session = p_session, live_code = c where game_id = p_game;
end;
$$;
revoke execute on function public.set_game_live(uuid, uuid) from public, anon;
grant execute on function public.set_game_live(uuid, uuid) to authenticated;

-- ---------- private leagues ----------
alter table public.leagues add column if not exists is_public boolean not null default true;
grant update (is_public) on public.leagues to authenticated;

create or replace function public.league_is_visible(p_league uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.leagues l where l.id = p_league
                   and (l.is_public or l.organiser_id = auth.uid()
                        or exists (select 1 from public.league_members m where m.league_id = l.id and m.player_id = auth.uid())));
$$;
revoke execute on function public.league_is_visible(uuid) from public;
grant execute on function public.league_is_visible(uuid) to anon, authenticated;

drop policy if exists "leagues are public" on public.leagues;
drop policy if exists "leagues: public ones, or mine" on public.leagues;
-- The row's own columns first (a new league is not yet visible to league_is_visible's snapshot)
create policy "leagues: public ones, or mine" on public.leagues for select
  using (is_public or organiser_id = auth.uid() or public.league_is_visible(id));
drop policy if exists "campaigns are public" on public.league_campaigns;
drop policy if exists "league maps: with the league" on public.league_campaigns;
create policy "league maps: with the league" on public.league_campaigns for select using (public.league_is_visible(league_id));
drop policy if exists "territories are public" on public.campaign_territories;
drop policy if exists "league territories: with the league" on public.campaign_territories;
create policy "league territories: with the league" on public.campaign_territories for select using (public.league_is_visible(league_id));
drop policy if exists "campaign log is public" on public.campaign_events;
drop policy if exists "league map log: with the league" on public.campaign_events;
create policy "league map log: with the league" on public.campaign_events for select using (public.league_is_visible(league_id));

-- Private leagues are joined with an invite link (code readable by the organiser and members only)
create table if not exists public.league_invites (
  league_id uuid primary key references public.leagues (id) on delete cascade,
  code      text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)
);
alter table public.league_invites enable row level security;
revoke all on public.league_invites from anon, authenticated;

create or replace function public.league_invite_code(p_league uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c text;
begin
  if not exists (select 1 from public.leagues l where l.id = p_league
                   and (l.organiser_id = auth.uid() or exists (select 1 from public.league_members m where m.league_id = l.id and m.player_id = auth.uid()))) then
    raise exception 'forbidden';
  end if;
  insert into public.league_invites (league_id) values (p_league) on conflict (league_id) do nothing;
  select code into c from public.league_invites where league_id = p_league;
  return c;
end;
$$;

create or replace function public.join_league_by_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  l uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  select i.league_id into l from public.league_invites i join public.leagues g on g.id = i.league_id
   where i.code = p_code and g.ends_on >= current_date;
  if not found then
    raise exception 'bad_invite';
  end if;
  insert into public.league_members (league_id, player_id) values (l, auth.uid()) on conflict do nothing;
  return l;
end;
$$;
revoke execute on function public.league_invite_code(uuid), public.join_league_by_code(text) from public, anon;
grant execute on function public.league_invite_code(uuid), public.join_league_by_code(text) to authenticated;

-- ---------- open campaigns ----------
alter table public.campaigns add column if not exists is_open boolean not null default false;
grant select (is_open) on public.campaigns to anon, authenticated;

create or replace function public.set_campaign_open(p_campaign uuid, p_open boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.campaigns where id = p_campaign and master_id = auth.uid()) then
    raise exception 'forbidden';
  end if;
  update public.campaigns set is_open = coalesce(p_open, false), updated_at = now() where id = p_campaign;
end;
$$;

-- Anyone signed in joins an open, public, active campaign (in a camp, or as a spectator with null).
create or replace function public.join_open_campaign(p_campaign uuid, p_camp text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.campaigns;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if public.is_suspended(auth.uid()) then
    raise exception 'suspended';
  end if;
  select * into c from public.campaigns where id = p_campaign;
  if not found or not c.is_open or not c.is_public or c.status <> 'active' then
    raise exception 'not_open';
  end if;
  if p_camp is not null and not exists (select 1 from jsonb_array_elements(c.state -> 'camps') k where k ->> 'id' = p_camp) then
    raise exception 'bad_camp';
  end if;
  if (select count(*) from public.campaign_members where campaign_id = p_campaign) >= 16 then
    raise exception 'campaign_full';
  end if;
  insert into public.campaign_members (campaign_id, user_id, camp) values (p_campaign, auth.uid(), p_camp)
  on conflict (campaign_id, user_id) do update set camp = excluded.camp;
end;
$$;
revoke execute on function public.set_campaign_open(uuid, boolean), public.join_open_campaign(uuid, text) from public, anon;
grant execute on function public.set_campaign_open(uuid, boolean), public.join_open_campaign(uuid, text) to authenticated;

-- ---------- mentors: country and city ----------
alter table public.mentor_profiles add column if not exists country text check (country is null or country ~ '^[A-Z]{2}$');
alter table public.mentor_profiles add column if not exists city text check (city is null or char_length(city) <= 80);
grant insert (country, city), update (country, city) on public.mentor_profiles to authenticated;

drop function if exists public.mentors_list();
create function public.mentors_list()
returns table (user_id uuid, display_name text, handle text, games text, availability text, area text, mentees bigint, country text, city text)
language sql
stable
security definer
set search_path = public
as $$
  select m.user_id, p.display_name, p.handle, m.games, m.availability, m.area,
         (select count(*) from public.mentorships s where s.mentor_id = m.user_id and s.status in ('active', 'ended')),
         m.country, m.city
    from public.mentor_profiles m
    join public.profiles p on p.id = m.user_id
   where m.active
   order by 7 desc, m.updated_at desc
   limit 200;
$$;
revoke execute on function public.mentors_list() from public;
grant execute on function public.mentors_list() to anon, authenticated;

-- ---------- card templates (Template Builder) ----------
create table if not exists public.card_templates (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  data        jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 200000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists card_templates_owner_idx on public.card_templates (owner_id, updated_at desc);
alter table public.card_templates enable row level security;
revoke all on public.card_templates from anon;
drop policy if exists "card templates: owner reads" on public.card_templates;
create policy "card templates: owner reads" on public.card_templates for select to authenticated using (owner_id = auth.uid());
drop policy if exists "card templates: owner inserts" on public.card_templates;
create policy "card templates: owner inserts" on public.card_templates for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "card templates: owner updates" on public.card_templates;
create policy "card templates: owner updates" on public.card_templates for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "card templates: owner deletes" on public.card_templates;
create policy "card templates: owner deletes" on public.card_templates for delete to authenticated using (owner_id = auth.uid());

-- At most 10 templates per account
create or replace function public.card_templates_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.card_templates where owner_id = new.owner_id) >= 10 then
    raise exception 'too_many_templates';
  end if;
  return new;
end;
$$;
drop trigger if exists card_templates_limit on public.card_templates;
create trigger card_templates_limit before insert on public.card_templates
  for each row execute function public.card_templates_limit();

-- Members of a private league are seen only by those who see the league
drop policy if exists "league members are public" on public.league_members;
drop policy if exists "league members: with the league" on public.league_members;
create policy "league members: with the league" on public.league_members for select using (public.league_is_visible(league_id));
