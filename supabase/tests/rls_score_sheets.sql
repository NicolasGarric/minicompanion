-- Tests for migration 37: score sheets (own sheets, sheets tied to a game read by its players).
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
create temp table sx (k text primary key, id uuid);
grant all on sx to anon, authenticated;
set role authenticated;

-- Host 45 makes a game, player 46 joins and is accepted, 47 is a stranger
select pg_temp.as_user(pg_temp.uid(45));
insert into sx select 'game', public.create_game('Arena', 'Colosseum', 600, now() + interval '3 days', 120, 2, 'casual', 'en', 'JP', 'Tokyo', null, 'addr', null, null);
select pg_temp.as_user(pg_temp.uid(46));
select public.request_join_game((select id from sx where k = 'game'), null);
select pg_temp.as_user(pg_temp.uid(45));
select public.respond_join_game((select id from sx where k = 'game'), pg_temp.uid(46), true);

-- The host saves a sheet tied to the game; the accepted player reads it; a stranger does not
with x as (insert into public.score_sheets (game_id, title, data) values ((select id from sx where k = 'game'), 'Bo3', '{"v":1,"games":[]}') returning id) insert into sx select 'sheet', id from x;
select pg_temp.as_user(pg_temp.uid(46));
select pg_temp.ok((select count(*) from public.score_sheets where id = (select id from sx where k = 'sheet')) = 1, 'a player of the game reads the sheet');
update public.score_sheets set title = 'changed' where id = (select id from sx where k = 'sheet');
select pg_temp.ok((select title from public.score_sheets where id = (select id from sx where k = 'sheet')) = 'Bo3', 'only the owner changes the sheet');
select pg_temp.as_user(pg_temp.uid(47));
select pg_temp.ok((select count(*) from public.score_sheets where id = (select id from sx where k = 'sheet')) = 0, 'a stranger does not read it');
select pg_temp.expect_error($q$insert into public.score_sheets (game_id, data) values ((select id from sx where k = 'game'), '{}')$q$, 'not_in_game', 'no sheet on a game one does not play');

-- A sheet without a game is private to its owner
with x as (insert into public.score_sheets (title, data) values ('Mine', '{"v":1}') returning id) insert into sx select 'own', id from x;
select pg_temp.ok((select count(*) from public.score_sheets where id = (select id from sx where k = 'own')) = 1, 'the owner reads a sheet without a game');
select pg_temp.as_user(pg_temp.uid(45));
select pg_temp.ok((select count(*) from public.score_sheets where id = (select id from sx where k = 'own')) = 0, 'nobody else reads it');

-- Checks: owner fixed, data size, JSON object
select pg_temp.as_user(pg_temp.uid(47));
select pg_temp.expect_error($q$update public.score_sheets set owner_id = md5('demo-user-45')::uuid where id = (select id from sx where k = 'own')$q$, null, 'the owner cannot be changed');
select pg_temp.expect_error($q$insert into public.score_sheets (data) values ('[1,2]')$q$, '23514', 'data is an object');
select pg_temp.expect_error($q$insert into public.score_sheets (data) values (jsonb_build_object('x', repeat('y', 70000)))$q$, '23514', 'data is capped');
delete from public.score_sheets where id = (select id from sx where k = 'own');
select pg_temp.ok((select count(*) from public.score_sheets where id = (select id from sx where k = 'own')) = 0, 'the owner deletes a sheet');

-- Anonymous visitors read nothing
select pg_temp.as_user(null);
reset role;
set role anon;
select pg_temp.expect_error($q$select count(*) from public.score_sheets$q$, '42501', 'anonymous visitors cannot read sheets');

reset role;
delete from public.score_sheets where id = (select id from sx where k = 'sheet');
select 'score sheets: passed';
