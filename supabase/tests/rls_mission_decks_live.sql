-- Tests for migration 38: mission decks and live games.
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
create temp table lx (k text primary key, id uuid, txt text);
grant all on lx to anon, authenticated;
set role authenticated;

-- Mission decks: private by default, public when asked
select pg_temp.as_user(pg_temp.uid(43));
with x as (insert into public.mission_decks (name, data) values ('Mine', '{"v":1,"cards":[]}') returning id) insert into lx (k, id) select 'deck', id from x;
select pg_temp.as_user(pg_temp.uid(44));
select pg_temp.ok((select count(*) from public.mission_decks where id = (select id from lx where k = 'deck')) = 0, 'a private deck is not read by others');
update public.mission_decks set name = 'stolen' where id = (select id from lx where k = 'deck');
select pg_temp.as_user(pg_temp.uid(43));
select pg_temp.ok((select name from public.mission_decks where id = (select id from lx where k = 'deck')) = 'Mine', 'others cannot change it');
update public.mission_decks set is_public = true where id = (select id from lx where k = 'deck');
select pg_temp.as_user(pg_temp.uid(44));
select pg_temp.ok((select count(*) from public.mission_decks where id = (select id from lx where k = 'deck')) = 1, 'a public deck is read by others');
select pg_temp.expect_error($q$insert into public.mission_decks (data) values ('[]')$q$, '23514', 'deck data is an object');

-- Live game: host 43 creates, 44 joins with the code, 45 cannot
select pg_temp.as_user(pg_temp.uid(43));
with x as (insert into public.play_sessions (title, data) values ('SF', '{"mode":"strike"}') returning id, code) insert into lx select 'ses', id, code from x;
select pg_temp.expect_error($q$insert into public.play_sessions (title, guest_id) values ('x', md5('demo-user-44')::uuid)$q$, '42501', 'the guest is never set directly');
select pg_temp.as_user(pg_temp.uid(44));
select pg_temp.ok((select count(*) from public.play_sessions where id = (select id from lx where k = 'ses')) = 0, 'not readable before joining');
select pg_temp.ok(public.join_play_session(lower((select txt from lx where k = 'ses'))) = (select id from lx where k = 'ses'), 'join with the code (any case)');
select pg_temp.ok((select count(*) from public.play_sessions where id = (select id from lx where k = 'ses')) = 1, 'the guest reads the game');
select pg_temp.as_user(pg_temp.uid(45));
select pg_temp.expect_error($q$select public.join_play_session((select txt from lx where k = 'ses'))$q$, 'session_full', 'a third player cannot join');
select pg_temp.ok((select count(*) from public.play_sessions where id = (select id from lx where k = 'ses')) = 0, 'a stranger does not read the game');

-- Sides: each player writes only their own
select pg_temp.as_user(pg_temp.uid(44));
insert into public.play_session_sides (session_id, data) values ((select id from lx where k = 'ses'), '{"cp":1}');
select pg_temp.as_user(pg_temp.uid(43));
insert into public.play_session_sides (session_id, data) values ((select id from lx where k = 'ses'), '{"cp":2}');
update public.play_session_sides set data = '{"cp":99}' where session_id = (select id from lx where k = 'ses') and player_id = pg_temp.uid(44);
select pg_temp.ok((select count(*) from public.play_session_sides where session_id = (select id from lx where k = 'ses')) = 2, 'both sides are read');
select pg_temp.ok((select data->>'cp' from public.play_session_sides where session_id = (select id from lx where k = 'ses') and player_id = pg_temp.uid(44)) = '1', 'the other side is not changed');
select pg_temp.as_user(pg_temp.uid(45));
select pg_temp.expect_error($q$insert into public.play_session_sides (session_id, data) values ((select id from lx where k = 'ses'), '{}')$q$, '42501', 'a stranger cannot write a side');

-- Secret dispositions: own pick only, then both revealed together
select pg_temp.as_user(pg_temp.uid(43));
insert into public.play_session_picks (session_id, pick) values ((select id from lx where k = 'ses'), 'hold');
select pg_temp.ok(public.reveal_play_picks((select id from lx where k = 'ses')) = false, 'no reveal with one pick');
select pg_temp.as_user(pg_temp.uid(44));
select pg_temp.ok((select count(*) from public.play_session_picks) = 0, 'the opponent pick is hidden');
select pg_temp.ok(public.play_picks_count((select id from lx where k = 'ses')) = 1, 'the opponent has picked (count only)');
insert into public.play_session_picks (session_id, pick) values ((select id from lx where k = 'ses'), 'purge');
select pg_temp.ok(public.reveal_play_picks((select id from lx where k = 'ses')) = true, 'both picked: revealed');
select pg_temp.ok((select data->'revealed'->>'host' || '/' || (data->'revealed'->>'guest') from public.play_sessions where id = (select id from lx where k = 'ses')) = 'hold/purge', 'both picks in the shared state');
select pg_temp.as_user(pg_temp.uid(45));
select pg_temp.expect_error($q$select public.reveal_play_picks((select id from lx where k = 'ses'))$q$, 'not_member', 'a stranger cannot reveal');

-- Only the host deletes the game
select pg_temp.as_user(pg_temp.uid(44));
delete from public.play_sessions where id = (select id from lx where k = 'ses');
select pg_temp.ok((select count(*) from public.play_sessions where id = (select id from lx where k = 'ses')) = 1, 'the guest cannot delete the game');
select pg_temp.as_user(pg_temp.uid(43));
delete from public.play_sessions where id = (select id from lx where k = 'ses');
delete from public.mission_decks where id = (select id from lx where k = 'deck');
select pg_temp.ok((select count(*) from public.play_sessions where id = (select id from lx where k = 'ses')) = 0, 'the host deletes the game');

reset role;
select 'mission decks and live games: passed';
