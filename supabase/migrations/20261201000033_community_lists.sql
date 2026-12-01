-- =============================================================================================
-- Community lists (owner request 2026-12-01): a player publishes a list for the community. Others
-- browse by game and tags, vote up / down (Reddit-like score), comment, and copy the list with its
-- cards and rules into their own pile. Publication and update dates are shown (rules versions change).
--   * shared_lists keeps a snapshot of the list (armies, units with their cards, order, rules,
--     detachments played) in `data`; the deck it came from stays private and untouched.
--   * Owner decision 2026-12-01: everything can be shared, rules text included. The publisher confirms
--     they have the right to publish it (rights_ok), content can be reported (3 reporters hide it until
--     an admin looks) and taken down from the admin dashboard (Terms: notice and takedown).
--   * Public / private per list: a private list is seen by its owner only (and kept with its votes).
-- Writes go through SECURITY DEFINER functions; tables give no direct write.
-- =============================================================================================

create table if not exists public.shared_lists (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title        text not null check (char_length(btrim(title)) between 1 and 80),
  game         text not null check (char_length(btrim(game)) between 1 and 40),
  tags         text[] not null default '{}' check (cardinality(tags) <= 8),
  description  text not null default '' check (char_length(description) <= 2000),
  total        int check (total is null or total between 0 and 1000000),
  point_limit  int check (point_limit is null or point_limit between 1 and 100000),
  cost_label   text check (cost_label is null or char_length(btrim(cost_label)) between 1 and 20),
  data         jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 1500000),
  source_deck  uuid references public.decks (id) on delete set null,
  is_public    boolean not null default true,
  is_hidden    boolean not null default false,
  rights_ok    boolean not null check (rights_ok),
  score        int not null default 0,
  comments     int not null default 0,
  copies       int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists shared_lists_board_idx on public.shared_lists (lower(game), created_at desc) where is_public and not is_hidden;
create index if not exists shared_lists_score_idx on public.shared_lists (score desc, created_at desc) where is_public and not is_hidden;
create index if not exists shared_lists_owner_idx on public.shared_lists (owner_id, updated_at desc);
create index if not exists shared_lists_tags_idx on public.shared_lists using gin (tags);
create unique index if not exists shared_lists_source_idx on public.shared_lists (source_deck) where source_deck is not null;

create table if not exists public.shared_list_votes (
  list_id    uuid not null references public.shared_lists (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  value      smallint not null check (value in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (list_id, user_id)
);
create index if not exists shared_list_votes_user_idx on public.shared_list_votes (user_id);

create table if not exists public.shared_list_comments (
  id         uuid primary key default gen_random_uuid(),
  list_id    uuid not null references public.shared_lists (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 1000),
  is_hidden  boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists shared_list_comments_list_idx on public.shared_list_comments (list_id, created_at);
create index if not exists shared_list_comments_author_idx on public.shared_list_comments (author_id, created_at);

alter table public.shared_lists enable row level security;
alter table public.shared_list_votes enable row level security;
alter table public.shared_list_comments enable row level security;
revoke insert, update, delete on public.shared_lists, public.shared_list_votes, public.shared_list_comments from anon, authenticated;
grant select on public.shared_lists, public.shared_list_comments to anon, authenticated;
grant select on public.shared_list_votes to authenticated;

create or replace function public.shared_list_visible(p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.shared_lists l
                  where l.id = p_list and ((l.is_public and not l.is_hidden) or l.owner_id = auth.uid() or public.is_admin()));
$$;

drop policy if exists "shared lists: public or mine" on public.shared_lists;
create policy "shared lists: public or mine" on public.shared_lists
  for select using ((is_public and not is_hidden) or owner_id = auth.uid() or public.is_admin());
drop policy if exists "shared list votes: mine" on public.shared_list_votes;
create policy "shared list votes: mine" on public.shared_list_votes
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "shared list comments: with the list" on public.shared_list_comments;
create policy "shared list comments: with the list" on public.shared_list_comments
  for select using (public.shared_list_visible(list_id) and (not is_hidden or author_id = auth.uid() or public.is_admin()));

drop trigger if exists shared_lists_block_suspended on public.shared_lists;
create trigger shared_lists_block_suspended before insert on public.shared_lists
  for each row execute function public.block_suspended('owner_id');
drop trigger if exists shared_list_comments_block_suspended on public.shared_list_comments;
create trigger shared_list_comments_block_suspended before insert on public.shared_list_comments
  for each row execute function public.block_suspended('author_id');

alter type public.report_target add value if not exists 'shared_list';
alter type public.report_target add value if not exists 'list_comment';

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'join_request', 'join_answer', 'game_match', 'report_to_confirm', 'report_answer', 'message',
  'game_message', 'league_game', 'round_paired', 'match_to_confirm', 'match_answer', 'contest_results',
  'round_schedule', 'mentor_request', 'mentor_answer', 'game_deleted', 'suggestion',
  'game_finished', 'game_comment',
  'company_invite', 'company_role', 'company_leader', 'company_event', 'company_announcement', 'company_removed', 'company_dissolved',
  'list_comment'));

-- Tags: lower case, trimmed, 1–24 characters, no duplicates, 8 at most.
create or replace function public.clean_tags(p_tags text[])
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(t order by first), '{}')
    from (select t, min(n) as first
            from unnest(coalesce(p_tags, '{}')) with ordinality as x(raw, n),
                 lateral (select left(regexp_replace(lower(btrim(raw)), '\s+', ' ', 'g'), 24) as t) y
           where char_length(t) >= 1
           group by t
           order by min(n)
           limit 8) z;
$$;

-- Publish a list, or update one of mine (p_id). Returns its id.
create or replace function public.publish_list(
  p_id uuid, p_title text, p_game text, p_tags text[], p_description text, p_total int, p_limit int,
  p_cost_label text, p_data jsonb, p_public boolean, p_rights boolean, p_source_deck uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  src uuid := p_source_deck;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if p_rights is not true then
    raise exception 'rights_needed';
  end if;
  if src is not null and not exists (select 1 from public.decks where id = src and owner_id = auth.uid()) then
    src := null;
  end if;
  if p_id is null then
    if (select count(*) from public.shared_lists where owner_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
      raise exception 'rate_limited';
    end if;
    insert into public.shared_lists (owner_id, title, game, tags, description, total, point_limit, cost_label, data, source_deck, is_public, rights_ok)
    values (auth.uid(), btrim(p_title), btrim(p_game), public.clean_tags(p_tags), coalesce(p_description, ''), p_total, p_limit,
            nullif(btrim(coalesce(p_cost_label, '')), ''), p_data, src, coalesce(p_public, true), true)
    returning id into new_id;
    return new_id;
  end if;
  update public.shared_lists
     set title = btrim(p_title), game = btrim(p_game), tags = public.clean_tags(p_tags), description = coalesce(p_description, ''),
         total = p_total, point_limit = p_limit, cost_label = nullif(btrim(coalesce(p_cost_label, '')), ''), data = p_data,
         source_deck = coalesce(src, source_deck), is_public = coalesce(p_public, is_public), rights_ok = true, updated_at = now()
   where id = p_id and owner_id = auth.uid();
  if not found then
    raise exception 'forbidden';
  end if;
  return p_id;
end;
$$;

create or replace function public.set_list_public(p_id uuid, p_public boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.shared_lists set is_public = p_public where id = p_id and owner_id = auth.uid();
  if not found then
    raise exception 'forbidden';
  end if;
end;
$$;

create or replace function public.delete_shared_list(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.shared_lists where id = p_id and (owner_id = auth.uid() or public.is_admin());
  if not found then
    raise exception 'forbidden';
  end if;
end;
$$;

-- Vote up (1), down (-1) or take the vote back (0). Returns the new score. Not on my own list.
create or replace function public.vote_list(p_id uuid, p_value int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  l public.shared_lists;
  s int;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if public.is_suspended(auth.uid()) then
    raise exception 'suspended';
  end if;
  select * into l from public.shared_lists where id = p_id;
  if not found or not ((l.is_public and not l.is_hidden) or l.owner_id = auth.uid()) then
    raise exception 'no_list';
  end if;
  if l.owner_id = auth.uid() then
    raise exception 'own_list';
  end if;
  if p_value = 0 then
    delete from public.shared_list_votes where list_id = p_id and user_id = auth.uid();
  elsif p_value in (-1, 1) then
    insert into public.shared_list_votes (list_id, user_id, value) values (p_id, auth.uid(), p_value)
    on conflict (list_id, user_id) do update set value = excluded.value, created_at = now();
  else
    raise exception 'bad_vote';
  end if;
  select coalesce(sum(value), 0) into s from public.shared_list_votes where list_id = p_id;
  update public.shared_lists set score = s where id = p_id;
  return s;
end;
$$;

-- Someone copied the list into their pile (counted once per call, signed-in players only).
create or replace function public.count_list_copy(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.shared_lists set copies = copies + 1
   where id = p_id and auth.uid() is not null and owner_id <> auth.uid() and is_public and not is_hidden;
$$;

create or replace function public.add_list_comment(p_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  l public.shared_lists;
  body text := btrim(coalesce(p_body, ''));
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  select * into l from public.shared_lists where id = p_id;
  if not found or not ((l.is_public and not l.is_hidden) or l.owner_id = auth.uid()) then
    raise exception 'no_list';
  end if;
  if char_length(body) not between 1 and 1000 then
    raise exception 'bad_comment';
  end if;
  if (select count(*) from public.shared_list_comments where author_id = auth.uid() and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'rate_limited';
  end if;
  insert into public.shared_list_comments (list_id, author_id, body) values (p_id, auth.uid(), body) returning id into new_id;
  update public.shared_lists set comments = (select count(*) from public.shared_list_comments where list_id = p_id and not is_hidden) where id = p_id;
  if l.owner_id <> auth.uid() and not exists (select 1 from public.notifications n
                                                where n.user_id = l.owner_id and n.kind = 'list_comment' and n.read_at is null
                                                  and n.payload ->> 'list_id' = p_id::text) then
    perform public.notify(l.owner_id, 'list_comment', jsonb_build_object('list_id', p_id, 'title', l.title,
      'from', (select display_name from public.profiles where id = auth.uid())));
  end if;
  return new_id;
end;
$$;

create or replace function public.delete_list_comment(p_comment uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  lid uuid;
begin
  delete from public.shared_list_comments c
   where c.id = p_comment
     and (c.author_id = auth.uid() or public.is_admin()
          or exists (select 1 from public.shared_lists l where l.id = c.list_id and l.owner_id = auth.uid()))
  returning c.list_id into lid;
  if lid is null then
    raise exception 'forbidden';
  end if;
  update public.shared_lists set comments = (select count(*) from public.shared_list_comments where list_id = lid and not is_hidden) where id = lid;
end;
$$;

-- Report a list or a comment; three distinct reporters hide it until an admin looks at it.
create or replace function public.report_list_content(p_type text, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if p_type not in ('shared_list', 'list_comment') then
    raise exception 'bad_type';
  end if;
  if p_type = 'shared_list' and not exists (select 1 from public.shared_lists where id = p_id)
     or p_type = 'list_comment' and not exists (select 1 from public.shared_list_comments where id = p_id) then
    raise exception 'not_found';
  end if;
  if exists (select 1 from public.reports where reporter_id = auth.uid() and target_type::text = p_type and target_id = p_id::text) then
    return;
  end if;
  insert into public.reports (reporter_id, target_type, target_id, reason)
  values (auth.uid(), p_type::public.report_target, p_id::text,
          case when char_length(btrim(coalesce(p_reason, ''))) < 3 then 'reported' else left(btrim(p_reason), 500) end);
  if (select count(distinct reporter_id) from public.reports where target_type::text = p_type and target_id = p_id::text and status = 'open') >= 3 then
    if p_type = 'shared_list' then
      update public.shared_lists set is_hidden = true where id = p_id;
    else
      update public.shared_list_comments set is_hidden = true where id = p_id;
    end if;
  end if;
end;
$$;

-- The board: public lists by game, tags (all of them), words, sort top / new; or one player's lists
-- (p_owner; my own private ones included when it is me). No snapshot here (light rows).
create or replace function public.search_shared_lists(
  p_game text default null, p_tags text[] default null, p_q text default null, p_sort text default 'top',
  p_owner uuid default null, p_limit int default 30, p_offset int default 0)
returns table (id uuid, title text, game text, tags text[], description text, total int, point_limit int, cost_label text,
               score int, comments int, copies int, my_vote smallint, owner_id uuid, owner_handle text, owner_name text,
               is_public boolean, created_at timestamptz, updated_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select l.id, l.title, l.game, l.tags, left(l.description, 300), l.total, l.point_limit, l.cost_label,
         l.score, l.comments, l.copies,
         (select v.value from public.shared_list_votes v where v.list_id = l.id and v.user_id = auth.uid()),
         l.owner_id, p.handle, p.display_name, l.is_public, l.created_at, l.updated_at
    from public.shared_lists l
    join public.profiles p on p.id = l.owner_id
   where ((l.is_public and not l.is_hidden) or (l.owner_id = auth.uid() and p_owner = auth.uid()))
     and (p_owner is null or l.owner_id = p_owner)
     and (nullif(btrim(coalesce(p_game, '')), '') is null or lower(l.game) = lower(btrim(p_game)))
     and (coalesce(cardinality(p_tags), 0) = 0 or l.tags @> public.clean_tags(p_tags))
     and (nullif(btrim(coalesce(p_q, '')), '') is null
          or (l.title || ' ' || l.description || ' ' || array_to_string(l.tags, ' ')) ilike '%' || btrim(p_q) || '%')
   order by case when p_sort = 'new' then null else l.score end desc nulls last, l.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 60) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- Games and tags in use on the board, most used first (tags for one game when p_game is given).
create or replace function public.shared_list_games()
returns table (game text, n bigint)
language sql
stable
security definer
set search_path = public
as $$
  select min(l.game), count(*) from public.shared_lists l where l.is_public and not l.is_hidden
   group by lower(l.game) order by count(*) desc, min(l.game) limit 60;
$$;
create or replace function public.shared_list_tags(p_game text default null)
returns table (tag text, n bigint)
language sql
stable
security definer
set search_path = public
as $$
  select t, count(*) from public.shared_lists l, unnest(l.tags) t
   where l.is_public and not l.is_hidden
     and (nullif(btrim(coalesce(p_game, '')), '') is null or lower(l.game) = lower(btrim(p_game)))
   group by t order by count(*) desc, t limit 40;
$$;

-- One list with its snapshot and comments.
create or replace function public.shared_list_page(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'id', l.id, 'title', l.title, 'game', l.game, 'tags', to_jsonb(l.tags), 'description', l.description,
           'total', l.total, 'point_limit', l.point_limit, 'cost_label', l.cost_label, 'data', l.data,
           'score', l.score, 'copies', l.copies, 'is_public', l.is_public, 'is_hidden', l.is_hidden,
           'created_at', l.created_at, 'updated_at', l.updated_at,
           'owner_id', l.owner_id, 'owner_handle', p.handle, 'owner_name', p.display_name,
           'my_vote', (select v.value from public.shared_list_votes v where v.list_id = l.id and v.user_id = auth.uid()),
           'comments', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'created_at', c.created_at,
                                   'author_id', c.author_id, 'author_handle', a.handle, 'author_name', a.display_name, 'hidden', c.is_hidden)
                                   order by c.created_at)
                                   from public.shared_list_comments c join public.profiles a on a.id = c.author_id
                                  where c.list_id = l.id and (not c.is_hidden or c.author_id = auth.uid() or public.is_admin())), '[]'::jsonb))
    from public.shared_lists l join public.profiles p on p.id = l.owner_id
   where l.id = p_id and ((l.is_public and not l.is_hidden) or l.owner_id = auth.uid() or public.is_admin());
$$;

-- The list I published from one of my decks, if any (to update it).
create or replace function public.my_shared_list_of(p_deck uuid)
returns table (id uuid, is_public boolean, updated_at timestamptz, title text, game text, tags text[], description text)
language sql
stable
security definer
set search_path = public
as $$
  select l.id, l.is_public, l.updated_at, l.title, l.game, l.tags, l.description
    from public.shared_lists l where l.source_deck = p_deck and l.owner_id = auth.uid();
$$;

revoke execute on function public.publish_list(uuid, text, text, text[], text, int, int, text, jsonb, boolean, boolean, uuid),
  public.set_list_public(uuid, boolean), public.delete_shared_list(uuid), public.vote_list(uuid, int), public.count_list_copy(uuid),
  public.add_list_comment(uuid, text), public.delete_list_comment(uuid), public.report_list_content(text, uuid, text),
  public.my_shared_list_of(uuid) from public, anon;
grant execute on function public.publish_list(uuid, text, text, text[], text, int, int, text, jsonb, boolean, boolean, uuid),
  public.set_list_public(uuid, boolean), public.delete_shared_list(uuid), public.vote_list(uuid, int), public.count_list_copy(uuid),
  public.add_list_comment(uuid, text), public.delete_list_comment(uuid), public.report_list_content(text, uuid, text),
  public.my_shared_list_of(uuid) to authenticated;
revoke execute on function public.search_shared_lists(text, text[], text, text, uuid, int, int), public.shared_list_games(),
  public.shared_list_tags(text), public.shared_list_page(uuid), public.shared_list_visible(uuid) from public;
grant execute on function public.search_shared_lists(text, text[], text, text, uuid, int, int), public.shared_list_games(),
  public.shared_list_tags(text), public.shared_list_page(uuid), public.shared_list_visible(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Moderation: reports labels, content list and hide / restore for community lists and comments
-- (same as migration 29, plus shared_list and list_comment)
-- ---------------------------------------------------------------------------------------------

create or replace function public.admin_reports(p_status text default 'open')
returns table (id uuid, created_at timestamptz, status text, target_type text, target_id text, reason text,
               reporter_handle text, target_label text, owner_id uuid, owner_handle text, target_hidden boolean, same_target bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  return query
    select r.id, r.created_at, r.status::text, r.target_type::text, r.target_id, r.reason, rp.handle,
           case r.target_type::text
             when 'swap' then (select s.title from public.swap_posts s where s.id::text = r.target_id)
             when 'challenge' then (select c.title from public.challenge_entries c where c.id::text = r.target_id)
             when 'entry' then (select e.title from public.contest_entries e where e.id::text = r.target_id)
             when 'profile' then (select p.display_name from public.profiles p where p.id::text = r.target_id)
             when 'photo' then (select gi.title from public.gallery_items gi where gi.id::text = r.target_id)
             when 'comment' then (select left(gc.body, 120) from public.game_comments gc where gc.id::text = r.target_id)
             when 'company' then (select co.name from public.companies co where co.id::text = r.target_id)
             when 'company_message' then (select left(cm.body, 120) from public.company_messages cm where cm.id::text = r.target_id)
             when 'shared_list' then (select sl.title from public.shared_lists sl where sl.id::text = r.target_id)
             when 'list_comment' then (select left(lc.body, 120) from public.shared_list_comments lc where lc.id::text = r.target_id)
             else r.target_id end,
           o.id, o.handle,
           case r.target_type::text
             when 'swap' then (select s.is_hidden from public.swap_posts s where s.id::text = r.target_id)
             when 'challenge' then (select c.is_hidden from public.challenge_entries c where c.id::text = r.target_id)
             when 'entry' then (select e.is_hidden from public.contest_entries e where e.id::text = r.target_id)
             when 'profile' then (select not p.is_public from public.profiles p where p.id::text = r.target_id)
             when 'photo' then (select not gi.is_public from public.gallery_items gi where gi.id::text = r.target_id)
             when 'comment' then (select gc.is_hidden from public.game_comments gc where gc.id::text = r.target_id)
             when 'company' then (select co.is_hidden from public.companies co where co.id::text = r.target_id)
             when 'company_message' then (select cm.is_hidden from public.company_messages cm where cm.id::text = r.target_id)
             when 'shared_list' then (select sl.is_hidden from public.shared_lists sl where sl.id::text = r.target_id)
             when 'list_comment' then (select lc.is_hidden from public.shared_list_comments lc where lc.id::text = r.target_id)
             else null end,
           (select count(*) from public.reports x where x.target_type = r.target_type and x.target_id = r.target_id)
      from public.reports r
      join public.profiles rp on rp.id = r.reporter_id
      left join public.profiles o on o.id = case r.target_type::text
             when 'swap' then (select s.user_id from public.swap_posts s where s.id::text = r.target_id)
             when 'challenge' then (select c.user_id from public.challenge_entries c where c.id::text = r.target_id)
             when 'entry' then (select e.user_id from public.contest_entries e where e.id::text = r.target_id)
             when 'profile' then r.target_id::uuid
             when 'photo' then (select gi.owner_id from public.gallery_items gi where gi.id::text = r.target_id)
             when 'comment' then (select gc.author_id from public.game_comments gc where gc.id::text = r.target_id)
             when 'company' then (select m.user_id from public.company_members m where m.company_id::text = r.target_id and m.role = 'leader')
             when 'company_message' then (select cm.sender_id from public.company_messages cm where cm.id::text = r.target_id)
             when 'shared_list' then (select sl.owner_id from public.shared_lists sl where sl.id::text = r.target_id)
             when 'list_comment' then (select lc.author_id from public.shared_list_comments lc where lc.id::text = r.target_id)
             else null end
     where p_status = 'all' or r.status::text = p_status
     order by r.created_at desc
     limit 200;
end;
$$;


create or replace function public.admin_content(p_type text, p_limit int default 50)
returns table (id text, created_at timestamptz, label text, owner_handle text, hidden boolean, link text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  if p_type = 'swap' then
    return query select s.id::text, s.created_at, s.title, p.handle, s.is_hidden, '/play/swap'::text
      from public.swap_posts s join public.profiles p on p.id = s.user_id order by s.created_at desc limit p_limit;
  elsif p_type = 'challenge' then
    return query select c.id::text, c.created_at, c.title, p.handle, c.is_hidden, '/paint/challenges'::text
      from public.challenge_entries c join public.profiles p on p.id = c.user_id order by c.created_at desc limit p_limit;
  elsif p_type = 'tournament' then
    return query select t.id::text, t.created_at, t.name, p.handle, t.is_hidden, '/play/t/' || t.slug
      from public.tournaments t join public.profiles p on p.id = t.organiser_id order by t.created_at desc limit p_limit;
  elsif p_type = 'game' then
    return query select g.id::text, g.created_at, g.game_system || ' - ' || g.city, p.handle, g.status = 'cancelled', '/play/game/' || g.id
      from public.games g join public.profiles p on p.id = g.host_id order by g.created_at desc limit p_limit;
  elsif p_type = 'lfg' then
    return query select l.id::text, l.created_at, l.game_system, p.handle, not l.is_open, '/play/quick?view=lfg'::text
      from public.lfg_posts l join public.profiles p on p.id = l.author_id order by l.created_at desc limit p_limit;
  elsif p_type = 'company' then
    return query select co.id::text, co.created_at,
                        co.name || ' (' || (select count(*) from public.company_members m where m.company_id = co.id) || ' / ' || co.limit_ceiling || ')',
                        p.handle, co.is_hidden, '/play/c/' || co.slug
      from public.companies co
      left join public.company_members l on l.company_id = co.id and l.role = 'leader'
      left join public.profiles p on p.id = l.user_id
     order by co.created_at desc limit p_limit;
  elsif p_type = 'shared_list' then
    return query select sl.id::text, sl.created_at, sl.game || ' - ' || sl.title, p.handle, sl.is_hidden, '/play/list/' || sl.id
      from public.shared_lists sl join public.profiles p on p.id = sl.owner_id order by sl.created_at desc limit p_limit;
  else
    raise exception 'bad_type';
  end if;
end;
$$;


create or replace function public.admin_moderate(p_type text, p_id text, p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  case p_type
    when 'swap' then update public.swap_posts set is_hidden = p_hidden where id::text = p_id;
    when 'challenge' then update public.challenge_entries set is_hidden = p_hidden where id::text = p_id;
    when 'entry' then update public.contest_entries set is_hidden = p_hidden where id::text = p_id;
    when 'tournament' then update public.tournaments set is_hidden = p_hidden where id::text = p_id;
    when 'game' then update public.games set status = case when p_hidden then 'cancelled' else 'open' end::public.game_status where id::text = p_id;
    when 'lfg' then update public.lfg_posts set is_open = not p_hidden where id::text = p_id;
    when 'profile' then update public.profiles set is_public = not p_hidden where id::text = p_id;
    when 'photo' then update public.gallery_items set is_public = not p_hidden where id::text = p_id;
    when 'comment' then update public.game_comments set is_hidden = p_hidden where id::text = p_id;
    when 'company' then update public.companies set is_hidden = p_hidden where id::text = p_id;
    when 'company_message' then update public.company_messages set is_hidden = p_hidden where id::text = p_id;
    when 'shared_list' then update public.shared_lists set is_hidden = p_hidden where id::text = p_id;
    when 'list_comment' then update public.shared_list_comments set is_hidden = p_hidden where id::text = p_id;
    else raise exception 'bad_type';
  end case;
end;
$$;

