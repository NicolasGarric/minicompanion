-- Tests for migration 36: larger cards, section kinds, list choices and list meta.
create or replace function pg_temp.as_user(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), false);
$$;
create or replace function pg_temp.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', label; end if;
  raise notice 'ok - %', label;
end $$;
create or replace function pg_temp.uid(n int) returns uuid language sql as $$ select md5('demo-user-' || n)::uuid $$;
create or replace function pg_temp.expect_error(sql text, code text, label text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'FAIL: % (no error)', label;
exception when others then
  if sqlerrm like 'FAIL:%' then raise; end if;
  if code is not null and sqlerrm <> code and sqlstate <> code then raise exception 'FAIL: % (got % / %)', label, sqlstate, sqlerrm; end if;
  raise notice 'ok - %', label;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
set client_min_messages = notice;
\pset tuples_only on
\pset format unaligned

reset role;
delete from public.pile_armies where local_id like 'rich-%';
delete from public.decks where name like 'Rich %';
create temp table fx (k text primary key, id uuid);
grant all on fx to anon, authenticated;
set role authenticated;

-- Card rows: 80 rows, 80 character labels, 2000 character texts
select pg_temp.ok(public.card_info_ok((select jsonb_agg(jsonb_build_object('l', 'r' || n, 't', 'n', 'v', n)) from generate_series(1, 80) n)), 'a card holds 80 rows');
select pg_temp.ok(not public.card_info_ok((select jsonb_agg(jsonb_build_object('l', 'r' || n, 't', 'n', 'v', n)) from generate_series(1, 81) n)), 'not 81 rows');
select pg_temp.ok(public.card_info_ok(jsonb_build_array(jsonb_build_object('l', repeat('L', 80), 't', 't', 'v', repeat('x', 2000)))), 'labels of 80 and texts of 2000 characters');
select pg_temp.ok(not public.card_info_ok(jsonb_build_array(jsonb_build_object('l', repeat('L', 81), 't', 't', 'v', ''))), 'not a label of 81 characters');
select pg_temp.ok(not public.card_info_ok(jsonb_build_array(jsonb_build_object('l', 'L', 't', 't', 'v', repeat('x', 2001)))), 'not a text of 2001 characters');

-- Section kinds are sections for the merge and the hiding
select pg_temp.ok(public.is_section_row('{"l":"W","t":"t","v":"§section:table:Range|A"}') and public.is_section_row('{"l":"W","t":"t","v":"§section"}')
  and not public.is_section_row('{"l":"W","t":"t","v":"§sectionX"}'), 'section markers with and without a kind');
select pg_temp.ok(public.merge_entry_rows(
  '[{"l":"Weapons","t":"t","v":"§section:table:Range|A"},{"l":"Gun","t":"t","v":"24 | 2"},{"l":"Keywords","t":"t","v":"§section:chips"},{"l":"Keywords","t":"t","v":"Infantry"}]',
  '[{"l":"weapons","t":"t","v":"§section:table:Range|A"},{"l":"Axe","t":"t","v":"Melee | 3"}]')
  = '[{"l":"Keywords","t":"t","v":"§section:chips"},{"l":"Keywords","t":"t","v":"Infantry"},{"l":"weapons","t":"t","v":"§section:table:Range|A"},{"l":"Axe","t":"t","v":"Melee | 3"}]'::jsonb,
  'merge: a list section replaces the card section of the same title, kinds kept');
select pg_temp.ok(public.apply_entry_hide(
  '[{"l":"Weapons","t":"t","v":"§section:table:Range|A"},{"l":"Gun","t":"t","v":"24 | 2"},{"l":"Rules","t":"t","v":"§section"},{"l":"Brave","t":"t","v":"x"}]',
  '["weapons§t:gun", "§:rules"]') = '[{"l":"Weapons","t":"t","v":"§section:table:Range|A"}]'::jsonb, 'hiding works in sections with a kind');
select pg_temp.ok(public.entry_hide_ok((select jsonb_agg(repeat('k', 170)) from generate_series(1, 120))), '120 hidden keys of 170 characters');
select pg_temp.ok(not public.entry_hide_ok((select jsonb_agg('k'::text) from generate_series(1, 121))), 'not 121 hidden keys');

-- A unit with a long card, a list with choices and meta
select pg_temp.as_user(pg_temp.uid(46));
with x as (insert into public.pile_armies (local_id, name) values ('rich-a', 'Rich army') returning id) insert into fx select 'army', id from x;
with x as (insert into public.pile_units (army_id, local_id, name, info) values ((select id from fx where k = 'army'), 'rich-u1', 'Mist Captain',
  (select jsonb_agg(jsonb_build_object('l', 'A rather long weapon profile name ' || n, 't', 't', 'v', repeat('y', 900))) from generate_series(1, 60) n)) returning id)
  insert into fx select 'u1', id from x;
select pg_temp.ok((select jsonb_array_length(info) from public.pile_units where id = (select id from fx where k = 'u1')) = 60, 'a long card is saved');
with x as (insert into public.decks (name, groups, entries, meta) values ('Rich list',
  jsonb_build_array(jsonb_build_array((select id from fx where k = 'u1'))),
  jsonb_build_object((select id from fx where k = 'u1')::text, jsonb_build_object('rows', '[]'::jsonb, 'enh', 'Veil Cloak', 'tier', '1 model', 'warlord', true, 'junk', 1)),
  '{"size":"Big","disposition":"Hold the line","junk":1}') returning id) insert into fx select 'deck', id from x;
select pg_temp.ok((select entries -> (select id from fx where k = 'u1')::text from public.decks where id = (select id from fx where k = 'deck'))
  = '{"rows":[],"enh":"Veil Cloak","tier":"1 model","warlord":true}'::jsonb, 'entry choices are kept, unknown keys dropped');
select pg_temp.ok((select meta from public.decks where id = (select id from fx where k = 'deck')) = '{"size":"Big","disposition":"Hold the line"}'::jsonb, 'meta keeps the size and the disposition only');
update public.decks set entries = jsonb_build_object((select id from fx where k = 'u1')::text, jsonb_build_object('rows', '[]'::jsonb, 'warlord', false))
 where id = (select id from fx where k = 'deck');
select pg_temp.ok(not ((select entries -> (select id from fx where k = 'u1')::text from public.decks where id = (select id from fx where k = 'deck')) ? 'warlord'), 'warlord false is not stored');
select pg_temp.expect_error($q$update public.decks set entries = jsonb_build_object((select id from fx where k = 'u1')::text, '{"rows":[],"enh":""}'::jsonb) where id = (select id from fx where k = 'deck')$q$, 'bad_entry', 'an empty enhancement is refused');
select pg_temp.expect_error($q$update public.decks set entries = jsonb_build_object((select id from fx where k = 'u1')::text, '{"rows":[],"warlord":"yes"}'::jsonb) where id = (select id from fx where k = 'deck')$q$, 'bad_entry', 'warlord must be a boolean');
update public.decks set meta = jsonb_build_object('size', repeat('x', 300)) where id = (select id from fx where k = 'deck');
select pg_temp.ok(char_length((select meta ->> 'size' from public.decks where id = (select id from fx where k = 'deck'))) = 40, 'a long battle size name is cut to 40 characters');

-- Another player cannot read or change it
select pg_temp.as_user(pg_temp.uid(47));
select pg_temp.ok(not exists (select 1 from public.decks where id = (select id from fx where k = 'deck')), 'a list stays private');

reset role;
delete from public.pile_armies where local_id like 'rich-%';
delete from public.decks where name like 'Rich %';
select 'rich cards: passed';
