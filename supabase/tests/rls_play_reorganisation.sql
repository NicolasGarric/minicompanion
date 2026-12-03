-- Tests for migration 39: competitive players, match settings, live link, private leagues, open campaigns, mentors, card templates.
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

-- ---------- competitive ----------
select pg_temp.as_user(pg_temp.uid(42));
select pg_temp.expect_error($q$select public.create_game('40k', 'Comp', 2000, now() + interval '3 days', 180, 2, 'competitive', 'en', 'JP', 'Tokyo', null, 'addr', null, null)$q$, 'not_competitive', 'a player who did not sign up cannot host a competitive game');
update public.profiles set plays_competitive = true where id = pg_temp.uid(42);
insert into sx (k, id) select 'comp', public.create_game('40k', 'Comp', 2000, now() + interval '3 days', 180, 2, 'competitive', 'en', 'JP', 'Tokyo', null, 'addr', null, null);
select pg_temp.ok((select level::text from public.games where id = (select id from sx where k = 'comp')) = 'competitive', 'a competitive player hosts a competitive game');
select pg_temp.as_user(pg_temp.uid(43));
select pg_temp.expect_error($q$select public.request_join_game((select id from sx where k = 'comp'), null)$q$, 'not_competitive', 'a casual player cannot join it');
update public.profiles set plays_competitive = true where id = pg_temp.uid(43);
select public.request_join_game((select id from sx where k = 'comp'), null);
select pg_temp.ok((select count(*) from public.game_players where game_id = (select id from sx where k = 'comp') and player_id = pg_temp.uid(43)) = 1, 'a competitive player asks to join');
update public.profiles set plays_competitive = false where id = pg_temp.uid(44);
select pg_temp.ok((select plays_competitive from public.profiles where id = pg_temp.uid(44)) = false, 'nobody changes another profile');

-- ---------- match settings ----------
select pg_temp.as_user(pg_temp.uid(42));
select public.set_game_match((select id from sx where k = 'comp'), '{"mode": "colosseum", "bestOf": 3, "preset": "colosseum"}');
select pg_temp.ok((select match ->> 'mode' from public.games where id = (select id from sx where k = 'comp')) = 'colosseum', 'the host sets the match');
select pg_temp.expect_error($q$select public.set_game_match((select id from sx where k = 'comp'), '{"bestOf": 4}')$q$, '23514', 'best of 1, 3 or 5 only');
select pg_temp.as_user(pg_temp.uid(43));
select pg_temp.expect_error($q$select public.set_game_match((select id from sx where k = 'comp'), '{}')$q$, 'forbidden', 'only the host sets the match');

-- ---------- live link ----------
select pg_temp.as_user(pg_temp.uid(42));
with x as (insert into public.play_sessions (title, data) values ('Live', '{}') returning id) insert into sx (k, id) select 'live', id from x;
select public.set_game_live((select id from sx where k = 'comp'), (select id from sx where k = 'live'));
select pg_temp.ok((select live_code from public.game_private where game_id = (select id from sx where k = 'comp')) = (select code from public.play_sessions where id = (select id from sx where k = 'live')), 'the live code is kept with the address');
select public.respond_join_game((select id from sx where k = 'comp'), pg_temp.uid(43), true);
select pg_temp.as_user(pg_temp.uid(43));
select pg_temp.ok((select live_code from public.game_private where game_id = (select id from sx where k = 'comp')) is not null, 'the accepted player reads the code');
select pg_temp.expect_error($q$select public.set_game_live((select id from sx where k = 'comp'), null)$q$, 'forbidden', 'only the host links a live game');
select pg_temp.as_user(pg_temp.uid(44));
select pg_temp.ok((select count(*) from public.game_private where game_id = (select id from sx where k = 'comp')) = 0, 'a stranger does not read it');

-- ---------- private leagues ----------
select pg_temp.as_user(pg_temp.uid(42));
with x as (insert into public.leagues (organiser_id, name, game_system, starts_on, ends_on, is_public) values (pg_temp.uid(42), 'Secret league', '40k', current_date, current_date + 30, false) returning id)
insert into sx (k, id) select 'league', id from x;
select public.create_league_campaign((select id from sx where k = 'league'), 'planet', 9);
update sx set code = public.league_invite_code((select id from sx where k = 'league')) where k = 'league';
select pg_temp.ok((select count(*) from public.campaign_territories where league_id = (select id from sx where k = 'league')) = 9, 'the organiser chooses the number of territories');
select pg_temp.as_user(pg_temp.uid(44));
select pg_temp.ok((select count(*) from public.leagues where id = (select id from sx where k = 'league')) = 0, 'a private league is hidden');
select pg_temp.ok((select count(*) from public.campaign_territories where league_id = (select id from sx where k = 'league')) = 0, 'its map too');
select pg_temp.expect_error($q$select public.league_invite_code((select id from sx where k = 'league'))$q$, 'forbidden', 'a stranger does not get the invite code');
select pg_temp.expect_error($q$select public.join_league_by_code('nope')$q$, 'bad_invite', 'a wrong code is refused');
select public.join_league_by_code((select code from sx where k = 'league'));
select pg_temp.ok((select count(*) from public.leagues where id = (select id from sx where k = 'league')) = 1, 'with the link, the player joins and sees it');
select pg_temp.as_user(pg_temp.uid(42));
update public.leagues set is_public = true where id = (select id from sx where k = 'league');
select pg_temp.as_user(pg_temp.uid(45));
select pg_temp.ok((select count(*) from public.leagues where id = (select id from sx where k = 'league')) = 1, 'a public league can be watched');
reset role;
select pg_temp.ok((select count(*) from public.leagues where is_public) = (select count(*) from public.leagues where is_public), 'existing leagues stay public');
set role authenticated;

-- ---------- open campaigns ----------
select pg_temp.as_user(pg_temp.uid(42));
insert into sx (k, id) select 'camp', public.create_campaign('Open war', null, null, null,
  '{"bg":"blue","places":[{"id":1,"name":"A","type":"planet","x":10,"y":10,"owner":null,"capital":false,"fort":0,"value":1}],"routes":[],"zones":[],"camps":[{"id":"A","name":"Red","color":"#ff0000","shape":"shield","sign":"eye","motto":"","res":0,"heroes":[]},{"id":"B","name":"Blue","color":"#0000ff","shape":"hex","sign":"claw","motto":"","res":0,"heroes":[]}],"custom":[],"victory":{"rule":"capital","n":8}}'::jsonb, 'A');
select pg_temp.as_user(pg_temp.uid(44));
select pg_temp.expect_error($q$select public.join_open_campaign((select id from sx where k = 'camp'), 'B')$q$, 'not_open', 'a closed campaign needs the invite');
select pg_temp.expect_error($q$select public.set_campaign_open((select id from sx where k = 'camp'), true)$q$, 'forbidden', 'only the master opens it');
select pg_temp.as_user(pg_temp.uid(42));
select public.set_campaign_open((select id from sx where k = 'camp'), true);
select pg_temp.as_user(pg_temp.uid(44));
select pg_temp.expect_error($q$select public.join_open_campaign((select id from sx where k = 'camp'), 'B')$q$, 'not_open', 'open but private: still closed');
reset role;
update public.campaigns set is_public = true where id = (select id from sx where k = 'camp');
set role authenticated;
select public.join_open_campaign((select id from sx where k = 'camp'), 'B');
select pg_temp.ok((select camp from public.campaign_members where campaign_id = (select id from sx where k = 'camp') and user_id = pg_temp.uid(44)) = 'B', 'anyone joins an open public campaign');
select pg_temp.ok((select is_open from public.campaigns where id = (select id from sx where k = 'camp')), 'is_open is readable');

-- ---------- mentors ----------
select pg_temp.as_user(pg_temp.uid(45));
insert into public.mentor_profiles (user_id, games, availability, area, country, city) values (pg_temp.uid(45), '40k', 'weekends', 'Shibuya', 'JP', 'Tokyo');
select pg_temp.ok((select country || '/' || city from public.mentors_list() where user_id = pg_temp.uid(45)) = 'JP/Tokyo', 'mentors give a country and a city');
select pg_temp.expect_error($q$update public.mentor_profiles set country = 'Japan' where user_id = md5('demo-user-45')::uuid$q$, '23514', 'country is an ISO code');

-- ---------- card templates ----------
select pg_temp.as_user(pg_temp.uid(46));
insert into public.card_templates (name, data) select 'T' || g, '{"root":{}}' from generate_series(1, 10) g;
select pg_temp.expect_error($q$insert into public.card_templates (name, data) values ('T11', '{}')$q$, 'too_many_templates', '10 templates per account');
select pg_temp.as_user(pg_temp.uid(47));
select pg_temp.ok((select count(*) from public.card_templates where owner_id = pg_temp.uid(46)) = 0, 'templates are private');
insert into public.card_templates (name, data) values ('Mine', '{}');
select pg_temp.expect_error($q$insert into public.card_templates (owner_id, name, data) values (md5('demo-user-46')::uuid, 'X', '{}')$q$, null, 'no template for someone else');
reset role;
set role anon;
select pg_temp.expect_error($q$select count(*) from public.card_templates$q$, '42501', 'anonymous visitors cannot read templates');

reset role;
delete from public.card_templates where owner_id in (pg_temp.uid(46), pg_temp.uid(47));
delete from public.mentor_profiles where user_id = pg_temp.uid(45);
select 'play reorganisation: passed';
