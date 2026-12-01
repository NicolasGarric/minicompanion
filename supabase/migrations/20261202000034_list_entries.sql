-- =============================================================================================
-- List entries (owner decisions 2026-12-01): a unit of the collection has ONE card shared by every
-- list; a list holds entries, each pointing to a unit with its own list rows (cost, warlord,
-- enhancement, chosen wargear), and the same unit can be used twice (two squads).
--   * decks.groups keeps entry keys: the first use of a unit is the unit id (older lists stay valid),
--     a second use is a new uuid with entries[key].u = the unit.
--   * decks.entries = { key: { u?: unit uuid, rows: card rows } }, private like the deck.
--   * A shared deck (deck_view) and a campaign copy show each entry as its card with the list rows on top.
-- The app works before this migration: entries then stay on the device.
-- =============================================================================================

alter table public.decks add column if not exists entries jsonb not null default '{}'::jsonb
  check (jsonb_typeof(entries) = 'object' and octet_length(entries::text) <= 300000);
grant insert (entries), update (entries) on public.decks to authenticated;

-- Unit of an entry key.
create or replace function public.deck_unit_of(p_entries jsonb, p_key text)
returns uuid
language sql
immutable
as $$
  select case when coalesce(p_entries -> p_key ->> 'u', p_key) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then coalesce(p_entries -> p_key ->> 'u', p_key)::uuid end;
$$;

-- The card of an entry: list rows first, replacing card rows of the same name before the first
-- section and card sections of the same title; 40 rows at most (same as mergeEntryRows in the app).
create or replace function public.merge_entry_rows(card jsonb, p_rows jsonb)
returns jsonb
language plpgsql
immutable
as $$
declare
  x jsonb;
  out jsonb;
  r_lead jsonb := '[]'::jsonb;
  r_secs jsonb := '[]'::jsonb;
  titles text[] := '{}';
  lead_keys text[] := '{}';
  seen boolean := false;
  in_sec boolean := false;
  skip boolean := false;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    return card;
  end if;
  for x in select value from jsonb_array_elements(p_rows) loop
    if x ->> 't' = 't' and x ->> 'v' = '§section' then
      seen := true;
      titles := titles || lower(btrim(x ->> 'l'));
    end if;
    if seen then
      r_secs := r_secs || jsonb_build_array(x);
    else
      r_lead := r_lead || jsonb_build_array(x);
      lead_keys := lead_keys || ((x ->> 't') || ':' || lower(btrim(x ->> 'l')));
    end if;
  end loop;
  out := r_lead;
  for x in select value from jsonb_array_elements(coalesce(card, '[]'::jsonb)) loop
    if x ->> 't' = 't' and x ->> 'v' = '§section' then
      in_sec := true;
      skip := lower(btrim(x ->> 'l')) = any (titles);
    end if;
    continue when skip;
    continue when not in_sec and ((x ->> 't') || ':' || lower(btrim(x ->> 'l'))) = any (lead_keys);
    out := out || jsonb_build_array(x);
  end loop;
  out := out || r_secs;
  if jsonb_array_length(out) > 40 then
    select jsonb_agg(e.v order by e.n) into out from jsonb_array_elements(out) with ordinality e(v, n) where e.n <= 40;
  end if;
  return out;
end;
$$;

-- Same as migration 23, plus entries: groups keep keys whose unit is mine, entries keep keys still in
-- the groups, their unit (u) must be mine and their rows valid card rows.
create or replace function public.deck_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  grp jsonb;
  kept jsonb;
  out jsonb := '[]'::jsonb;
  ent jsonb := '{}'::jsonb;
  e record;
  keys text[];
begin
  if tg_op = 'UPDATE' and new.owner_id <> old.owner_id then
    raise exception 'owner_is_fixed';
  end if;
  if not public.deck_groups_ok(new.groups) then
    raise exception 'bad_groups';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.decks where owner_id = new.owner_id) >= 50 then
    raise exception 'too_many_decks';
  end if;
  for e in select key, value from jsonb_each(coalesce(new.entries, '{}'::jsonb)) loop
    continue when jsonb_typeof(e.value) <> 'object';
    if e.value ? 'rows' and not public.card_info_ok(e.value -> 'rows') then
      raise exception 'bad_entry';
    end if;
    continue when e.value ? 'u' and not exists (select 1 from public.pile_units u
                                                 where u.id = public.deck_unit_of(jsonb_build_object(e.key, e.value), e.key)
                                                   and u.owner_id = new.owner_id);
    ent := ent || jsonb_build_object(e.key, jsonb_strip_nulls(jsonb_build_object('u', e.value -> 'u', 'rows', coalesce(e.value -> 'rows', '[]'::jsonb))));
  end loop;
  for grp in select value from jsonb_array_elements(new.groups) loop
    select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb) into kept
      from jsonb_array_elements(grp) with ordinality x
     where exists (select 1 from public.pile_units u where u.id = public.deck_unit_of(ent, x.value #>> '{}') and u.owner_id = new.owner_id);
    if jsonb_array_length(kept) > 0 then
      out := out || jsonb_build_array(kept);
    end if;
  end loop;
  new.groups := out;
  select coalesce(array_agg(v), '{}') into keys from jsonb_array_elements(out) g, jsonb_array_elements_text(g.value) v;
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into new.entries from jsonb_each(ent) where key = any (keys);
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.deck_view(p_deck uuid, p_code text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  d public.decks;
begin
  select * into d from public.decks where id = p_deck;
  if not found then
    return null;
  end if;
  -- coalesce: without an account auth.uid() is null, which must count as "no"
  if not (coalesce(d.owner_id = auth.uid(), false)
          or coalesce(d.share_code = p_code, false)
          or exists (select 1 from public.game_decks g
                      where g.deck_id = d.id and (public.is_game_host(g.game_id) or public.is_game_player(g.game_id)))) then
    return null;
  end if;
  return jsonb_build_object(
    'id', d.id, 'name', d.name, 'owner', (select display_name from public.profiles where id = d.owner_id),
    'groups', d.groups,
    'refs', d.refs,
    'entries', d.entries,
    'cards', coalesce((select jsonb_agg(public.card_json(u)) from public.pile_units u
                        where u.owner_id = d.owner_id
                          and u.id in (select public.deck_unit_of(d.entries, v)
                                         from jsonb_array_elements(d.groups) x, jsonb_array_elements_text(x.value) v)), '[]'::jsonb),
    'updated_at', d.updated_at);
end;
$$;

create or replace function public.bring_deck_to_campaign(p_campaign uuid, p_deck uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.decks;
  mine text;
  old_id uuid;
  cd_id uuid;
  grp jsonb;
  ng jsonb;
  out jsonb := '[]'::jsonb;
  u public.pile_units;
  a public.pile_armies;
  cid uuid;
  k text;
  ids jsonb := '{}'::jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if public.is_suspended(auth.uid()) then
    raise exception 'suspended';
  end if;
  mine := public.my_campaign_camp(p_campaign);
  if mine is null then
    raise exception 'not_your_camp';
  end if;
  if (select status from public.campaigns where id = p_campaign) <> 'active' then
    raise exception 'campaign_finished';
  end if;
  select * into d from public.decks where id = p_deck and owner_id = auth.uid();
  if not found then
    raise exception 'not_owner';
  end if;
  select id into old_id from public.campaign_decks where campaign_id = p_campaign and owner_id = auth.uid();
  if old_id is not null then
    if exists (select 1 from public.campaign_log l
                where l.campaign_id = p_campaign and l.effect = 'card'
                  and (l.detail ->> 'card')::uuid in (select id from public.campaign_cards where campaign_deck_id = old_id)) then
      raise exception 'deck_has_history';
    end if;
    delete from public.campaign_decks where id = old_id;
  end if;
  insert into public.campaign_decks (campaign_id, owner_id, camp, name, source_deck)
  values (p_campaign, auth.uid(), mine, d.name, d.id)
  returning id into cd_id;
  for grp in select value from jsonb_array_elements(d.groups) loop
    ng := '[]'::jsonb;
    for k in select x.v from jsonb_array_elements_text(grp) with ordinality x(v, n) order by x.n loop
      -- An entry is its unit's card with this list's rows on top (migration 34)
      select * into u from public.pile_units p where p.id = public.deck_unit_of(d.entries, k) and p.owner_id = auth.uid();
      if not found then
        continue;
      end if;
      select * into a from public.pile_armies where id = u.army_id;
      insert into public.campaign_cards (campaign_deck_id, campaign_id, owner_id, source_unit, name, role, army, colour, photo, info)
      values (cd_id, p_campaign, auth.uid(), u.id, u.name, u.role, a.name, a.colour,
              coalesce(u.card_photo, u.photos -> -1 ->> 'p'), public.merge_entry_rows(u.info, d.entries -> k -> 'rows'))
      returning id into cid;
      if not ids ? u.id::text then
        ids := ids || jsonb_build_object(u.id::text, cid);
      end if;
      ng := ng || to_jsonb(cid::text);
    end loop;
    if jsonb_array_length(ng) > 0 then
      out := out || jsonb_build_array(ng);
    end if;
  end loop;
  -- Links between copied cards follow the links of the units
  update public.campaign_cards c set linked_to = (ids ->> p.linked_to::text)::uuid
    from public.pile_units p
   where c.campaign_deck_id = cd_id and p.id = c.source_unit and p.linked_to is not null and ids ? p.linked_to::text;
  update public.campaign_decks set groups = out where id = cd_id;
  return cd_id;
end;
$$;

