-- =============================================================================================
-- Hiding in a list (owner request 2026-12-01): a card keeps every weapon profile and ability; each
-- list entry hides the rows and sections it does not use (entries[key].hide), so changing wargear is
-- a tick, not a retype. Keys as in the app (entries.ts hideKey): "§:title" for a section,
-- "title§t:label" for a row (its section title, empty before the first section), lower case.
-- The app works before this migration: the hidden rows then stay on the device.
-- =============================================================================================

create or replace function public.entry_hide_ok(h jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(h) = 'array' and jsonb_array_length(h) <= 80
     and not exists (select 1 from jsonb_array_elements(h) x where jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') > 70);
$$;

-- The rows left once hidden rows and sections are taken out (same rule as applyHide in the app).
create or replace function public.apply_entry_hide(p_rows jsonb, p_hide jsonb)
returns jsonb
language plpgsql
immutable
as $$
declare
  x jsonb;
  out jsonb := '[]'::jsonb;
  hidden text[];
  section text := '';
  skip boolean := false;
begin
  if p_hide is null or jsonb_typeof(p_hide) <> 'array' or jsonb_array_length(p_hide) = 0 then
    return p_rows;
  end if;
  select array_agg(v) into hidden from jsonb_array_elements_text(p_hide) v;
  for x in select value from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    if x ->> 't' = 't' and x ->> 'v' = '§section' then
      section := lower(btrim(x ->> 'l'));
      skip := ('§:' || section) = any (hidden);
      if not skip then
        out := out || jsonb_build_array(x);
      end if;
      continue;
    end if;
    continue when skip or (section || '§' || (x ->> 't') || ':' || lower(btrim(x ->> 'l'))) = any (hidden);
    out := out || jsonb_build_array(x);
  end loop;
  return out;
end;
$$;

-- The card of an entry: list rows on top, then hidden rows and sections taken out.
create or replace function public.entry_card(card jsonb, p_entry jsonb)
returns jsonb
language sql
immutable
as $$
  select public.apply_entry_hide(public.merge_entry_rows(card, p_entry -> 'rows'), p_entry -> 'hide');
$$;

-- Same as migration 34, plus the hidden rows kept on each entry.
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
    if e.value ? 'hide' and not public.entry_hide_ok(e.value -> 'hide') then
      raise exception 'bad_entry';
    end if;
    continue when e.value ? 'u' and not exists (select 1 from public.pile_units u
                                                 where u.id = public.deck_unit_of(jsonb_build_object(e.key, e.value), e.key)
                                                   and u.owner_id = new.owner_id);
    ent := ent || jsonb_build_object(e.key, jsonb_strip_nulls(jsonb_build_object('u', e.value -> 'u', 'rows', coalesce(e.value -> 'rows', '[]'::jsonb),
                                                                         'hide', e.value -> 'hide')));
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


-- Same as migration 34, each entry copied as its card with its rows on top and hidden rows taken out.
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
              coalesce(u.card_photo, u.photos -> -1 ->> 'p'), public.entry_card(u.info, d.entries -> k))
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

