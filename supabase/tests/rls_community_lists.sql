-- Tests for migration 33: community lists (publish, public / private, votes, comments, reports, board).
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
delete from public.shared_lists where title like 'CL %';
create temp table ids (k text primary key, id uuid);
grant all on ids to anon, authenticated;
set role authenticated;

-- Publishing
select pg_temp.as_user(pg_temp.uid(40));
select pg_temp.expect_error($$select public.publish_list(null, 'CL no rights', 'Mist game', '{}', '', 100, 200, 'Points', '{"armies":[]}', true, false)$$, 'rights_needed', 'publishing needs the rights confirmation');
insert into ids select 'pub', public.publish_list(null, 'CL Wardens', 'Mist game', array[' Competitive ', 'competitive', 'MELEE'], 'A list', 1995, 2000, 'Points', '{"armies":[],"groups":[]}', true, true);
insert into ids select 'priv', public.publish_list(null, 'CL Secret', 'Mist game', '{}', '', 10, null, null, '{"armies":[]}', false, true);
select pg_temp.ok((select tags from public.shared_lists where id = (select id from ids where k = 'pub')) = array['competitive', 'melee'], 'tags are cleaned: lower case, trimmed, no duplicates');
select pg_temp.expect_error($$insert into public.shared_lists (title, game, data, rights_ok) values ('CL direct', 'x', '{}', true)$$, '42501', 'no direct insert');

-- Visibility
select pg_temp.as_user(pg_temp.uid(41));
select pg_temp.ok((select count(*) from public.search_shared_lists('mist GAME') where title like 'CL %') = 1, 'others see the public list only (game ignores case)');
select pg_temp.ok(public.shared_list_page((select id from ids where k = 'priv')) is null, 'a private list page is closed to others');
select pg_temp.ok((public.shared_list_page((select id from ids where k = 'pub')) ->> 'title') = 'CL Wardens', 'a public list page opens with its snapshot');
select pg_temp.ok((select count(*) from public.search_shared_lists(null, array['MELEE']) where title like 'CL %') = 1, 'tag filter');
select pg_temp.ok((select count(*) from public.search_shared_lists(null, array['melee', 'casual']) where title like 'CL %') = 0, 'every tag must match');
select pg_temp.ok((select count(*) from public.search_shared_lists(null, null, 'wardens') where title like 'CL %') = 1, 'word search');
select pg_temp.expect_error($$select public.set_list_public((select id from ids where k = 'pub'), false)$$, 'forbidden', 'only the owner changes the visibility');
select pg_temp.as_user(pg_temp.uid(40));
select pg_temp.ok((select count(*) from public.search_shared_lists(null, null, null, 'new', pg_temp.uid(40)) where title like 'CL %') = 2, 'the owner sees their private list too');
reset role;
set role anon;
select pg_temp.as_user(null);
select pg_temp.ok((select count(*) from public.search_shared_lists() where title like 'CL %') = 1, 'visitors browse the board');
select pg_temp.expect_error($$select public.vote_list((select id from ids where k = 'pub'), 1)$$, '42501', 'visitors cannot vote');
reset role;
set role authenticated;

-- Votes
select pg_temp.as_user(pg_temp.uid(40));
select pg_temp.expect_error($$select public.vote_list((select id from ids where k = 'pub'), 1)$$, 'own_list', 'no vote on my own list');
select pg_temp.as_user(pg_temp.uid(41));
select pg_temp.ok(public.vote_list((select id from ids where k = 'pub'), 1) = 1, 'an upvote');
select pg_temp.ok(public.vote_list((select id from ids where k = 'pub'), 1) = 1, 'voting twice counts once');
select pg_temp.as_user(pg_temp.uid(42));
select pg_temp.ok(public.vote_list((select id from ids where k = 'pub'), -1) = 0, 'a downvote');
select pg_temp.ok(public.vote_list((select id from ids where k = 'pub'), 0) = 1, 'taking a vote back');
select pg_temp.expect_error($$select public.vote_list((select id from ids where k = 'priv'), 1)$$, 'no_list', 'no vote on a private list');
select pg_temp.ok((select my_vote from public.search_shared_lists(null, null, 'wardens')) is null, 'my vote is shown (none after taking it back)');

-- Comments
select pg_temp.as_user(pg_temp.uid(41));
insert into ids select 'c1', public.add_list_comment((select id from ids where k = 'pub'), 'Nice list');
select pg_temp.ok((select comments from public.shared_lists where id = (select id from ids where k = 'pub')) = 1, 'comments are counted');
select pg_temp.ok(exists (select 1 from public.notifications where user_id = pg_temp.uid(40) and kind = 'list_comment') is false, 'notifications stay private to their owner');
reset role;
select pg_temp.ok(exists (select 1 from public.notifications where user_id = pg_temp.uid(40) and kind = 'list_comment'), 'the owner hears about the comment');
set role authenticated;
select pg_temp.as_user(pg_temp.uid(42));
select pg_temp.expect_error($$select public.delete_list_comment((select id from ids where k = 'c1'))$$, 'forbidden', 'others cannot delete a comment');
select pg_temp.expect_error($$select public.add_list_comment((select id from ids where k = 'pub'), '   ')$$, 'bad_comment', 'an empty comment is refused');

-- Reports: three players hide a list
select pg_temp.as_user(pg_temp.uid(41)); select public.report_list_content('shared_list', (select id from ids where k = 'pub'), 'x');
select pg_temp.as_user(pg_temp.uid(42)); select public.report_list_content('shared_list', (select id from ids where k = 'pub'), 'copied');
select pg_temp.ok((select count(*) from public.search_shared_lists(null, null, 'wardens')) = 1, 'two reports do not hide it');
select pg_temp.as_user(pg_temp.uid(43)); select public.report_list_content('shared_list', (select id from ids where k = 'pub'), 'copied');
select pg_temp.ok((select count(*) from public.search_shared_lists(null, null, 'wardens')) = 0, 'three reports hide it from the board');
select pg_temp.as_user(pg_temp.uid(40));
select pg_temp.ok((public.shared_list_page((select id from ids where k = 'pub')) ->> 'is_hidden')::boolean, 'the owner still sees it, marked hidden');

-- Owner comment moderation and delete
select pg_temp.ok((select count(*) from (select public.delete_list_comment((select id from ids where k = 'c1'))) x) = 1, 'the list owner removes a comment');
select pg_temp.as_user(pg_temp.uid(41));
select pg_temp.expect_error($$select public.delete_shared_list((select id from ids where k = 'priv'))$$, 'forbidden', 'others cannot delete a list');
select pg_temp.as_user(pg_temp.uid(40));
select public.delete_shared_list((select id from ids where k = 'priv'));
select pg_temp.ok(not exists (select 1 from public.shared_lists where id = (select id from ids where k = 'priv')), 'the owner deletes a list');

reset role;
delete from public.shared_lists where title like 'CL %';
delete from public.notifications where kind = 'list_comment';
delete from public.reports where target_type::text in ('shared_list', 'list_comment');
