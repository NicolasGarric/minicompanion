-- Tests for migration 40: public open games, private games with a code, period games.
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
create temp table sx (k text primary key, id uuid, code text);
grant all on sx to anon, authenticated;
set role authenticated;

-- Public open game: joined at once
select pg_temp.as_user(pg_temp.uid(40));
insert into sx (k, id) select 'open', public.create_game('40k', 'Strike', 2000, now() + interval '2 days', 180, 2, 'casual', 'en', 'JP', 'Tokyo', null, 'addr', null, null);
select public.set_game_access((select id from sx where k = 'open'), false, true, null);
select pg_temp.as_user(pg_temp.uid(41));
select pg_temp.ok(public.request_join_game((select id from sx where k = 'open'), null) = 'accepted', 'an open game accepts at once');
select pg_temp.ok((select status::text || players_count from public.games where id = (select id from sx where k = 'open')) = 'full2', 'the seat is taken, the game is full');

-- Private game: code only, read by the host alone
select pg_temp.as_user(pg_temp.uid(40));
insert into sx (k, id) select 'priv', public.create_game('40k', 'Strike', 2000, now() + interval '2 days', 180, 2, 'casual', 'en', 'JP', 'Tokyo', null, 'addr', null, null);
select public.set_game_access((select id from sx where k = 'priv'), true, true, null);
update sx set code = public.game_join_code((select id from sx where k = 'priv')) where k = 'priv';
select pg_temp.ok((select code from sx where k = 'priv') ~ '^[0-9A-F]{6}$', 'the host reads a 6-character code');
select pg_temp.ok((select is_public from public.games where id = (select id from sx where k = 'priv')) = false, 'a private game is not listed');
select pg_temp.as_user(pg_temp.uid(42));
select pg_temp.ok(public.game_join_code((select id from sx where k = 'priv')) is null, 'nobody else reads the code');
select pg_temp.expect_error($q$select count(*) from public.game_codes$q$, '42501', 'the code table is closed');
select pg_temp.expect_error($q$select public.request_join_game((select id from sx where k = 'priv'), null)$q$, 'code_required', 'a private game needs its code');
select pg_temp.expect_error($q$select public.join_game_with_code('ZZZZZZ')$q$, 'bad_code', 'a wrong code is refused');
select pg_temp.ok(public.join_game_with_code(lower((select code from sx where k = 'priv'))) = (select id from sx where k = 'priv'), 'the right code joins the game');
select pg_temp.ok((select status::text from public.game_players where game_id = (select id from sx where k = 'priv') and player_id = pg_temp.uid(42)) = 'accepted', 'accepted at once');
select pg_temp.as_user(pg_temp.uid(43));
select pg_temp.expect_error($q$select public.join_game_with_code((select code from sx where k = 'priv'))$q$, 'not_open', 'a full private game is closed');
select pg_temp.expect_error($q$select public.set_game_access((select id from sx where k = 'priv'), false, true, null)$q$, 'forbidden', 'only the host changes the access');

-- Period game: joined until its end; the period is checked
select pg_temp.as_user(pg_temp.uid(40));
insert into sx (k, id) select 'period', public.create_game('40k', 'Strike', 2000, now() + interval '1 minute', 180, 2, 'casual', 'en', 'JP', 'Tokyo', null, 'addr', null, null);
select public.set_game_access((select id from sx where k = 'period'), false, false, now() + interval '14 days');
select pg_temp.expect_error($q$select public.set_game_access((select id from sx where k = 'period'), false, false, now() - interval '1 day')$q$, '23514', 'the end comes after the start');
reset role;
update public.games set starts_at = now() - interval '2 days' where id = (select id from sx where k = 'period');
set role authenticated;
select pg_temp.as_user(pg_temp.uid(44));
select pg_temp.ok(public.request_join_game((select id from sx where k = 'period'), null) = 'pending', 'a started period game can still be joined (on request)');

reset role;
delete from public.games where id in (select id from sx);
select 'game access and dates: passed';
