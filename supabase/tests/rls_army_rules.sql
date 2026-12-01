-- Tests for migration 32: army rules and list detachments (owner rows only, RLS unchanged).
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
delete from public.pile_armies where owner_id = pg_temp.uid(32) and local_id like 'rules-%';
delete from public.decks where owner_id = pg_temp.uid(32) and name like 'Rules %';
set role authenticated;
select pg_temp.as_user(pg_temp.uid(32));

insert into public.pile_armies (local_id, name, rules)
  values ('rules-a', 'Rules army', '{"groups":[{"title":"Army rule","items":[{"name":"Mist","text":"Hidden"}]}],"detachments":[{"id":"d1","name":"Vanguard","groups":[]}]}');
select pg_temp.ok((select rules #>> '{groups,0,items,0,name}' from public.pile_armies where local_id = 'rules-a') = 'Mist', 'an army keeps its rules');
select pg_temp.expect_error($$insert into public.pile_armies (local_id, name, rules) values ('rules-b', 'Rules b', '[]')$$, '23514', 'rules are an object');
select pg_temp.expect_error($$insert into public.pile_armies (local_id, name, rules) values ('rules-c', 'Rules c', jsonb_build_object('t', repeat('a', 600001)))$$, '23514', 'rules stay under 600 kB');

insert into public.decks (name, detachments) values ('Rules list', '["d1"]');
select pg_temp.ok((select detachments ->> 0 from public.decks where name = 'Rules list') = 'd1', 'a list keeps its detachments');
select pg_temp.ok((select detachments from public.decks where name = 'Rules list') is not null, 'detachments default to a list');
select pg_temp.expect_error($$insert into public.decks (name, detachments) values ('Rules bad', '{}')$$, '23514', 'detachments are a list');
update public.decks set detachments = '[]' where name = 'Rules list';
select pg_temp.ok((select jsonb_array_length(detachments) from public.decks where name = 'Rules list') = 0, 'the owner changes the detachments');

select pg_temp.as_user(pg_temp.uid(33));
select pg_temp.ok((select count(*) from public.pile_armies where local_id = 'rules-a') = 0, 'another player does not see the rules');
select pg_temp.ok((select count(*) from public.decks where name = 'Rules list') = 0, 'another player does not see the list');

reset role;
delete from public.pile_armies where owner_id = pg_temp.uid(32) and local_id like 'rules-%';
delete from public.decks where owner_id = pg_temp.uid(32) and name like 'Rules %';
