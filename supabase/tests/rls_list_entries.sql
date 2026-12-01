-- Tests for migration 34: list entries (list rows, a unit used twice), shared view and merge.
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
delete from public.pile_armies where local_id like 'ent-%';
delete from public.decks where name like 'Entries %';
create temp table fx (k text primary key, id uuid);
grant all on fx to anon, authenticated;
set role authenticated;

-- merge: list rows first, same-name card rows and same-title sections replaced
select pg_temp.ok(public.merge_entry_rows(
  '[{"l":"Points","t":"n","v":80},{"l":"Profile","t":"t","v":"§section"},{"l":"M","t":"n","v":5},{"l":"Wargear","t":"t","v":"§section"},{"l":"Shield","t":"t","v":""}]',
  '[{"l":"points","t":"n","v":90},{"l":"Warlord","t":"t","v":""},{"l":"wargear","t":"t","v":"§section"},{"l":"Axe","t":"t","v":""}]')
  = '[{"l":"points","t":"n","v":90},{"l":"Warlord","t":"t","v":""},{"l":"Profile","t":"t","v":"§section"},{"l":"M","t":"n","v":5},{"l":"wargear","t":"t","v":"§section"},{"l":"Axe","t":"t","v":""}]'::jsonb,
  'merge: list rows over the card, same as the app');
select pg_temp.ok(public.merge_entry_rows('[{"l":"M","t":"n","v":5}]', null) = '[{"l":"M","t":"n","v":5}]'::jsonb, 'merge: no list rows keeps the card');

-- A player with a unit used twice
select pg_temp.as_user(pg_temp.uid(44));
with x as (insert into public.pile_armies (local_id, name) values ('ent-a', 'Entries army') returning id) insert into fx select 'army', id from x;
with x as (insert into public.pile_units (army_id, local_id, name, info) values ((select id from fx where k = 'army'), 'ent-u1', 'Warriors', '[{"l":"M","t":"n","v":5}]') returning id) insert into fx select 'u1', id from x;
insert into fx values ('k2', gen_random_uuid()), ('other', gen_random_uuid());
with x as (insert into public.decks (name, groups, entries) values ('Entries list',
  jsonb_build_array(jsonb_build_array((select id from fx where k = 'u1')), jsonb_build_array((select id from fx where k = 'k2'))),
  jsonb_build_object(
    (select id from fx where k = 'u1')::text, jsonb_build_object('rows', '[{"l":"Points","t":"n","v":100}]'::jsonb),
    (select id from fx where k = 'k2')::text, jsonb_build_object('u', (select id from fx where k = 'u1'), 'rows', '[{"l":"Points","t":"n","v":75}]'::jsonb),
    (select id from fx where k = 'other')::text, jsonb_build_object('rows', '[]'::jsonb))) returning id) insert into fx select 'deck', id from x;
select pg_temp.ok(jsonb_array_length((select groups from public.decks where id = (select id from fx where k = 'deck'))) = 2, 'a unit is used twice in one list');
select pg_temp.ok((select entries from public.decks where id = (select id from fx where k = 'deck')) ? (select id from fx where k = 'k2')::text, 'the second use keeps its own entry');
select pg_temp.ok(not ((select entries from public.decks where id = (select id from fx where k = 'deck')) ? (select id from fx where k = 'other')::text), 'entries not in the list are dropped');
select pg_temp.expect_error($q$update public.decks set entries = jsonb_build_object((select id from fx where k = 'u1')::text, '{"rows":[{"l":"","t":"n","v":1}]}'::jsonb) where id = (select id from fx where k = 'deck')$q$, 'bad_entry', 'list rows must be valid card rows');

-- An entry pointing to another player's unit is not kept
select pg_temp.as_user(pg_temp.uid(45));
with x as (insert into public.pile_armies (local_id, name) values ('ent-b', 'Entries other') returning id) insert into fx select 'army2', id from x;
insert into fx values ('k3', gen_random_uuid());
with x as (insert into public.decks (name, groups, entries) values ('Entries steal',
  jsonb_build_array(jsonb_build_array((select id from fx where k = 'k3'))),
  jsonb_build_object((select id from fx where k = 'k3')::text, jsonb_build_object('u', (select id from fx where k = 'u1'), 'rows', '[]'::jsonb))) returning id) insert into fx select 'deck2', id from x;
select pg_temp.ok((select groups from public.decks where id = (select id from fx where k = 'deck2')) = '[]'::jsonb, 'no entry on someone else''s unit');

-- Shared view: entries and one card for the unit used twice
select pg_temp.as_user(pg_temp.uid(44));
select pg_temp.ok(jsonb_array_length(public.deck_view((select id from fx where k = 'deck')) -> 'cards') = 1, 'the shared view sends the unit card once');
select pg_temp.ok((public.deck_view((select id from fx where k = 'deck')) -> 'entries') ? (select id from fx where k = 'k2')::text, 'the shared view sends the entries');

reset role;
delete from public.decks where name like 'Entries %';
delete from public.pile_armies where local_id like 'ent-%';

-- Migration 35: hidden rows and sections per entry
select pg_temp.ok(public.apply_entry_hide(
  '[{"l":"Ranged weapons","t":"t","v":"§section"},{"l":"Bolt rifle","t":"t","v":"A2"},{"l":"Plasma","t":"t","v":"A1"},{"l":"Abilities","t":"t","v":"§section"},{"l":"Veil","t":"t","v":""}]',
  '["ranged weapons§t:plasma","§:abilities"]')
  = '[{"l":"Ranged weapons","t":"t","v":"§section"},{"l":"Bolt rifle","t":"t","v":"A2"}]'::jsonb, 'hide: rows and whole sections, same keys as the app');
select pg_temp.ok(public.entry_card('[{"l":"M","t":"n","v":5}]', '{"rows":[{"l":"Points","t":"n","v":90}],"hide":["§n:m"]}') = '[{"l":"Points","t":"n","v":90}]'::jsonb, 'entry card: list rows on top, hidden rows out');
set role authenticated;
select pg_temp.as_user(pg_temp.uid(44));
with x as (insert into public.pile_armies (local_id, name) values ('ent-h', 'Entries hide') returning id) insert into fx select 'army3', id from x;
with x as (insert into public.pile_units (army_id, local_id, name) values ((select id from fx where k = 'army3'), 'ent-h1', 'Hidden') returning id) insert into fx select 'h1', id from x;
with x as (insert into public.decks (name, groups, entries) values ('Entries hide list', jsonb_build_array(jsonb_build_array((select id from fx where k = 'h1'))),
  jsonb_build_object((select id from fx where k = 'h1')::text, '{"rows":[],"hide":["§:abilities"]}'::jsonb)) returning id) insert into fx select 'deck3', id from x;
select pg_temp.ok((select entries -> (select id from fx where k = 'h1')::text -> 'hide' from public.decks where id = (select id from fx where k = 'deck3')) = '["§:abilities"]'::jsonb, 'the list keeps what it hides');
select pg_temp.expect_error($q$update public.decks set entries = jsonb_build_object((select id from fx where k = 'h1')::text, '{"rows":[],"hide":[1]}'::jsonb) where id = (select id from fx where k = 'deck3')$q$, 'bad_entry', 'hidden keys are short texts');
reset role;
delete from public.decks where name like 'Entries %';
delete from public.pile_armies where local_id like 'ent-%';
