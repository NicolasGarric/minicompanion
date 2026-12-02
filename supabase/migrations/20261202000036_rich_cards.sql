-- =============================================================================================
-- Rich cards and list choices (owner decisions 2026-12-02: free text stays, structured blocks can be
-- added by hand or by an import; list building warns, never blocks):
--   * card rows: 80 rows per card (was 40), labels up to 80 characters (was 30), texts up to 2000
--     (was 500), so a full unit sheet (weapon tables, abilities, costs, keywords) fits;
--   * a section marker may carry its kind: "§section" (text, as before) or "§section:<kind>[:cols]"
--     (stats, table with its columns, chips, costs, leads); every function that finds sections in
--     the database now accepts both forms;
--   * hidden keys per list entry: 120 keys of 170 characters (were 80 of 70), labels being longer;
--   * a list entry keeps its choices: enhancement taken ("enh"), cost tier ("tier"), warlord ("warlord");
--   * a list keeps its battle size and force disposition (decks.meta).
-- The app keeps working before this migration, but cards over the old limits cannot be saved to the
-- account until it is applied.
-- =============================================================================================

create or replace function public.is_section_row(x jsonb)
returns boolean
language sql
immutable
as $$
  select x ->> 't' = 't' and (x ->> 'v' = '§section' or left(x ->> 'v', 9) = '§section:');
$$;

create or replace function public.card_info_ok(i jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  x jsonb;
begin
  if i is null or jsonb_typeof(i) <> 'array' or jsonb_array_length(i) > 80 then
    return false;
  end if;
  for x in select value from jsonb_array_elements(i) loop
    if jsonb_typeof(x) <> 'object' or (select count(*) from jsonb_object_keys(x)) <> 3
       or jsonb_typeof(x -> 'l') <> 'string' or char_length(btrim(x ->> 'l')) not between 1 and 80 then
      return false;
    end if;
    if x ->> 't' = 'n' then
      if jsonb_typeof(x -> 'v') <> 'number' or abs((x ->> 'v')::numeric) >= 1000000 then
        return false;
      end if;
    elsif x ->> 't' = 't' then
      if jsonb_typeof(x -> 'v') <> 'string' or char_length(x ->> 'v') > 2000 then
        return false;
      end if;
    else
      return false;
    end if;
  end loop;
  return true;
end;
$$;

-- Same as migration 34, sections found in both forms, 80 rows at most.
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
    if public.is_section_row(x) then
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
    if public.is_section_row(x) then
      in_sec := true;
      skip := lower(btrim(x ->> 'l')) = any (titles);
    end if;
    continue when skip;
    continue when not in_sec and ((x ->> 't') || ':' || lower(btrim(x ->> 'l'))) = any (lead_keys);
    out := out || jsonb_build_array(x);
  end loop;
  out := out || r_secs;
  if jsonb_array_length(out) > 80 then
    select jsonb_agg(e.v order by e.n) into out from jsonb_array_elements(out) with ordinality e(v, n) where e.n <= 80;
  end if;
  return out;
end;
$$;

create or replace function public.entry_hide_ok(h jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(h) = 'array' and jsonb_array_length(h) <= 120
     and not exists (select 1 from jsonb_array_elements(h) x where jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') > 170);
$$;

-- Same as migration 35, sections found in both forms.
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
    if public.is_section_row(x) then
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

-- A list's battle size and force disposition: { size?: text, disposition?: text }.
alter table public.decks add column if not exists meta jsonb not null default '{}'::jsonb
  check (jsonb_typeof(meta) = 'object' and octet_length(meta::text) <= 2000);
grant insert (meta), update (meta) on public.decks to authenticated;

-- Same as migration 35, plus the choices kept on each entry: enhancement, cost tier, warlord.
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
    if (e.value ? 'enh' and (jsonb_typeof(e.value -> 'enh') <> 'string' or char_length(e.value ->> 'enh') not between 1 and 80))
       or (e.value ? 'tier' and (jsonb_typeof(e.value -> 'tier') <> 'string' or char_length(e.value ->> 'tier') not between 1 and 80))
       or (e.value ? 'warlord' and jsonb_typeof(e.value -> 'warlord') <> 'boolean') then
      raise exception 'bad_entry';
    end if;
    continue when e.value ? 'u' and not exists (select 1 from public.pile_units u
                                                 where u.id = public.deck_unit_of(jsonb_build_object(e.key, e.value), e.key)
                                                   and u.owner_id = new.owner_id);
    ent := ent || jsonb_build_object(e.key, jsonb_strip_nulls(jsonb_build_object(
      'u', e.value -> 'u', 'rows', coalesce(e.value -> 'rows', '[]'::jsonb), 'hide', e.value -> 'hide',
      'enh', e.value -> 'enh', 'tier', e.value -> 'tier',
      'warlord', case when (e.value ->> 'warlord') = 'true' then 'true'::jsonb end)));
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
  if jsonb_typeof(new.meta) = 'object' then
    new.meta := jsonb_strip_nulls(jsonb_build_object(
      'size', case when jsonb_typeof(new.meta -> 'size') = 'string' then left(btrim(new.meta ->> 'size'), 40) end,
      'disposition', case when jsonb_typeof(new.meta -> 'disposition') = 'string' then left(btrim(new.meta ->> 'disposition'), 60) end));
  end if;
  new.updated_at := now();
  return new;
end;
$$;
