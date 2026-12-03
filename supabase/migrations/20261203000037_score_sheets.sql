-- =============================================================================================
-- Score sheets (owner request 2026-12-02): a match between two players as a series (best of 1, 3 or
-- 5), each game scored round by round (primary, secondary, bonus… as the players set them). Open to
-- every game; the "King of the Colosseum" mode page starts one with its preset.
--   * A sheet belongs to the player who made it; it can be tied to a quick game, then the host and the
--     accepted players of that game can read it (they see the same score on their devices).
--   * The sheet itself is one JSON document checked by the app (cleanSheet) and capped in size here.
-- =============================================================================================

create table if not exists public.score_sheets (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  game_id     uuid references public.games (id) on delete set null,
  title       text not null default '' check (char_length(title) <= 80),
  data        jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 60000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists score_sheets_owner_idx on public.score_sheets (owner_id, updated_at desc);
create index if not exists score_sheets_game_idx on public.score_sheets (game_id);

alter table public.score_sheets enable row level security;

drop policy if exists "score sheets: owner or players of the game read" on public.score_sheets;
create policy "score sheets: owner or players of the game read" on public.score_sheets
  for select to authenticated
  using (owner_id = auth.uid() or (game_id is not null and (public.is_game_host(game_id) or public.is_game_player(game_id))));

drop policy if exists "score sheets: owner writes" on public.score_sheets;
create policy "score sheets: owner writes" on public.score_sheets
  for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "score sheets: owner updates" on public.score_sheets;
create policy "score sheets: owner updates" on public.score_sheets
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "score sheets: owner deletes" on public.score_sheets;
create policy "score sheets: owner deletes" on public.score_sheets
  for delete to authenticated using (owner_id = auth.uid());

revoke all on public.score_sheets from anon;
grant select, insert, update, delete on public.score_sheets to authenticated;

-- A sheet tied to a game must be made by someone of that game; the owner never changes; 200 sheets max.
create or replace function public.score_sheet_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.owner_id <> old.owner_id then
    raise exception 'owner_is_fixed';
  end if;
  if new.game_id is not null and (tg_op = 'INSERT' or new.game_id is distinct from old.game_id)
     and not (public.is_game_host(new.game_id) or public.is_game_player(new.game_id)) then
    raise exception 'not_in_game';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.score_sheets where owner_id = new.owner_id) >= 200 then
    raise exception 'too_many_sheets';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists score_sheet_check on public.score_sheets;
create trigger score_sheet_check before insert or update on public.score_sheets
  for each row execute function public.score_sheet_check();
revoke execute on function public.score_sheet_check() from public, anon;
