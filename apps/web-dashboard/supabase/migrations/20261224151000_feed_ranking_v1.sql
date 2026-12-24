-- The Drops order, the Following feed, search and discovery. docs/feed.md explains the score.

-- Drops ---------------------------------------------------------------------

-- What each recent post earned from other people. `heard` is listens of any length.
create function private.post_signals_v1(target uuid)
returns table (heard bigint, points numeric) language sql stable security definer set search_path = '' as $$
  with post as (select p.id, p.author_id, p.beat_id from public.sandbox_posts p where p.id = target),
  -- One vote per listener: their best play decides, so looping a post adds nothing.
  listens as (
    select e.profile_id, max(e.played_ms) as best,
      bool_or(e.duration_ms is not null and e.played_ms >= 0.8 * e.duration_ms) as finished
    from private.feed_events e, post
    where e.post_id = post.id and e.kind = 'play' and e.profile_id <> post.author_id
    group by e.profile_id
  )
  select (select count(*) from listens),
    (select coalesce(sum(case when finished then 1.0 when best < 3000 then -0.5 else 0.3 end), 0) from listens)
    + 3 * (select count(*) from private.sandbox_post_reactions r, post
        where r.post_id = post.id and r.kind = 'like' and r.profile_id <> post.author_id)
    + 4 * (select count(*) from private.sandbox_post_reactions r, post
        where r.post_id = post.id and r.kind = 'save' and r.profile_id <> post.author_id)
    + 3 * (select count(distinct c.author_id) from private.post_comments c, post
        where c.post_id = post.id and c.removed_at is null and c.author_id <> post.author_id)
    + 5 * (select count(distinct s.profile_id) from private.post_shares s, post
        where s.post_id = post.id and s.profile_id <> post.author_id)
    + 4 * (select count(distinct e.profile_id) from private.feed_events e, post
        where e.post_id = post.id and e.kind = 'license_open' and e.profile_id <> post.author_id)
    + 6 * (select count(distinct d.author_id) from public.sandbox_posts d, post
        where d.beat_id = post.id and d.removed_at is null and d.author_id <> post.author_id);
$$;

-- Engagement per listener, pulled towards an average post until enough people have heard it,
-- then halved in weight every two days.
create function private.post_heat_v1(heard bigint, points numeric, age_hours double precision)
returns double precision language sql immutable set search_path = ''
return greatest(0.05, (points + 4) / (heard + 8)) * power(0.5, greatest(age_hours, 0) / 48);

create function private.rank_drops_v1(viewer uuid)
returns uuid[] language plpgsql stable security definer set search_path = '' as $$
declare
  ids uuid[];
  authors uuid[];
  fresh boolean[];
  ranked uuid[] := '{}';
  last_author uuid;
  streak integer := 0;
  total integer;
  pick integer;
begin
  with taste_events as (
    select r.post_id, case r.kind when 'save' then 4 else 3 end as weight
    from private.sandbox_post_reactions r
    where r.profile_id = viewer and r.reacted_at > now() - interval '60 days'
    union all
    select e.post_id, 1 from private.feed_events e
    where e.profile_id = viewer and e.kind = 'play' and e.duration_ms is not null
      and e.played_ms >= 0.8 * e.duration_ms and e.created_at > now() - interval '60 days'
  ), taste as materialized (
    select b.genre, b.bpm, sum(t.weight)::double precision as weight
    from taste_events t
    join public.sandbox_posts p on p.id = t.post_id
    join public.sandbox_posts b on b.id = coalesce(p.beat_id, p.id)
    group by b.genre, b.bpm
  ), candidates as materialized (
    select p.id, p.author_id, p.created_at, b.genre, b.bpm
    from public.sandbox_posts p
    join public.sandbox_posts b on b.id = coalesce(p.beat_id, p.id)
    where private.sandbox_post_visible_v1(p, false)
    order by p.created_at desc, p.id desc limit 400
  ), scored as (
    select c.*, s.heard, extract(epoch from now() - c.created_at) / 3600 as age_hours,
      private.post_heat_v1(s.heard, s.points, extract(epoch from now() - c.created_at) / 3600)
      * (1
        + 0.8 * coalesce((select sum(t.weight) from taste t where t.genre = c.genre)
          / (select sum(t.weight) from taste t), 0)
        + 0.4 * coalesce((select sum(t.weight * greatest(0, 1 - abs(t.bpm - c.bpm) / 25)) from taste t)
          / (select sum(t.weight) from taste t), 0)
        + case when exists (select from private.follows f
            where f.follower_id = viewer and f.followee_id = c.author_id) then 0.5 else 0 end)
      * case
          when c.author_id = viewer then 0.1
          when mine.best is null then 1
          when mine.best < 3000 then 0.1
          else 0.2
        end as score,
      mine.best is null and c.author_id <> viewer as unheard
    from candidates c
    cross join lateral private.post_signals_v1(c.id) s
    cross join lateral (
      select max(e.played_ms) as best from private.feed_events e
      where e.post_id = c.id and e.profile_id = viewer and e.kind = 'play'
        and e.created_at > now() - interval '7 days'
    ) mine
  )
  select array_agg(id order by score desc, created_at desc, id),
    array_agg(author_id order by score desc, created_at desc, id),
    -- Still looking for its first 30 listeners.
    array_agg(unheard and heard < 30 and age_hours < 72 order by score desc, created_at desc, id)
  into ids, authors, fresh from scored;

  total := coalesce(cardinality(ids), 0);
  while cardinality(ranked) < total loop
    pick := null;
    -- Every fifth place tries a new post, whatever its score.
    if cardinality(ranked) % 5 = 4 then
      select i into pick from generate_subscripts(ids, 1) i
      where ids[i] is not null and fresh[i] and (streak < 2 or authors[i] <> last_author) order by i limit 1;
    end if;
    -- Otherwise the best one left that would not be a creator's third in a row.
    if pick is null then
      select i into pick from generate_subscripts(ids, 1) i
      where ids[i] is not null and (streak < 2 or authors[i] <> last_author) order by i limit 1;
    end if;
    if pick is null then
      select i into pick from generate_subscripts(ids, 1) i where ids[i] is not null order by i limit 1;
    end if;
    streak := case when authors[pick] = last_author then streak + 1 else 1 end;
    last_author := authors[pick];
    ranked := ranked || ids[pick];
    ids[pick] := null;
  end loop;
  return ranked;
end;
$$;

-- A page of posts by id, in the given order. Posts that went away since are left out.
create function private.posts_by_id_v1(ids uuid[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.sandbox_post_json_v1(p) order by wanted.place), '[]')
  from unnest(ids) with ordinality wanted(id, place)
  join public.sandbox_posts p on p.id = wanted.id and private.sandbox_post_visible_v1(p, false);
$$;

create function private.list_drops_v1(cursor text, page_limit integer)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  fields text[];
  session private.feed_sessions;
  start integer := 0;
begin
  perform private.sandbox_require_tester_v1();
  perform private.require_page_limit_v1(page_limit);
  if cursor is null then
    insert into private.feed_sessions (profile_id, post_ids)
    values (viewer, private.rank_drops_v1(viewer)) returning * into session;
    -- Two phones and a refresh in progress each keep their place.
    delete from private.feed_sessions s where s.id in (
      select old.id from private.feed_sessions old where old.profile_id = viewer
      order by old.created_at desc, old.id offset 5);
  else
    fields := regexp_match(cursor,
      '^drops-v1[|]([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})[|]([0-9]{1,4})$');
    if fields is null then raise no_data_found using message = 'not_found'; end if;
    start := fields[2]::integer;
    select s.* into session from private.feed_sessions s
    where s.id = fields[1]::uuid and s.profile_id = viewer;
    -- An order this old was cleaned up. End the list; the next refresh starts a new one.
    if session.id is null then return '{"items": [], "nextCursor": null}'; end if;
  end if;
  return jsonb_build_object(
    'items', private.posts_by_id_v1(session.post_ids[start + 1 : start + page_limit]),
    'nextCursor', case when start + page_limit < cardinality(session.post_ids)
      then 'drops-v1|' || session.id || '|' || (start + page_limit) end);
end;
$$;

-- Following: everything by the people you follow, newest first. No score.
create function private.list_following_v1(cursor text, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  after record;
begin
  perform private.sandbox_require_tester_v1();
  perform private.require_page_limit_v1(page_limit);
  select * into after from private.read_cursor_v1(cursor, 'following-v1');
  return (
    with candidates as materialized (
      select p.id, p.created_at from private.follows f
      join public.sandbox_posts p on p.author_id = f.followee_id
      where f.follower_id = auth.uid() and private.sandbox_post_visible_v1(p, false)
        and (after.id is null or (p.created_at, p.id) < (after.at, after.id))
      order by p.created_at desc, p.id desc limit page_limit + 1
    ), page as (select * from candidates order by created_at desc, id desc limit page_limit)
    select jsonb_build_object(
      'items', private.posts_by_id_v1((select array_agg(id order by created_at desc, id desc) from page)),
      'nextCursor', case when (select count(*) from candidates) > page_limit then
        (select private.write_cursor_v1('following-v1', created_at, id) from page order by created_at, id limit 1) end)
  );
end;
$$;

-- Search ----------------------------------------------------------------------

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- Lowercase, no accents, words split by one space. 'Lo-Fi' becomes 'lofi', '#dark' becomes 'dark'
-- and 'F# minor' stays 'f# minor'.
create function private.search_fold_v1(value text)
returns text language sql stable set search_path = ''
return btrim(regexp_replace(regexp_replace(
  regexp_replace(lower(extensions.unaccent(coalesce(value, ''))), '[-&''’.]', '', 'g'),
  '[^[:alnum:]#_]+', ' ', 'g'), '(^| )#+', '\1', 'g'));

-- At most eight words, so a pasted text stays cheap.
create function private.search_words_v1(query text)
returns text[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(word order by place), '{}') from (
    select regexp_replace(raw, '^([0-9]+)bpm$', '\1') as word, place
    from unnest(string_to_array(private.search_fold_v1(left(query, 200)), ' ')) with ordinality split(raw, place)
    where raw not in ('', 'bpm') order by place limit 8) words;
$$;

-- How well a word fits a folded text: 3 starts a word, 2 is inside one, 1 is a typo away, 0 is no match.
create function private.word_fit_v1(word text, haystack text)
returns integer language sql immutable set search_path = ''
return case
  when strpos(' ' || haystack, ' ' || word) > 0 then 3
  when char_length(word) >= 3 and strpos(haystack, word) > 0 then 2
  when char_length(word) >= 4 and extensions.word_similarity(word, haystack) >= 0.5 then 1
  else 0 end;

-- Every word has to match something: the title, creator, genre, mood, key, tags, caption or, for a
-- number, the tempo. Better matches come first, then more liked, then newer.
create function private.search_posts_v1(query text, post_kind text, cursor text, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  words text[] := private.search_words_v1(query);
  start integer := 0;
  found_ids uuid[];
begin
  perform private.sandbox_require_tester_v1();
  perform private.require_page_limit_v1(page_limit);
  if post_kind not in ('beat', 'demo') or cursor !~ '^search-v1[|][0-9]{1,3}$' then
    raise no_data_found using message = 'not_found';
  end if;
  start := coalesce(split_part(cursor, '|', 2)::integer, 0);
  if cardinality(words) = 0 then return '{"items": [], "nextCursor": null}'; end if;

  select array_agg(id order by place) into found_ids from (
    select p.id, row_number() over (order by m.fit desc,
      (select count(*) from private.sandbox_post_reactions r where r.post_id = p.id and r.kind = 'like') desc,
      p.created_at desc, p.id desc) as place
    from public.sandbox_posts p
    join public.sandbox_posts b on b.id = coalesce(p.beat_id, p.id)
    join public.profiles a on a.id = p.author_id
    cross join lateral (select
      private.search_fold_v1(p.title) as title,
      private.search_fold_v1(concat_ws(' ', a.handle, a.display_name, b.title, b.genre, b.mood, b.musical_key,
        array_to_string(b.tags, ' '), p.caption)) as rest) t
    cross join lateral (
      select min(w.fit) as worst, sum(w.fit) as fit from (
        select greatest(2 * private.word_fit_v1(word, t.title), private.word_fit_v1(word, t.rest),
          case when word ~ '^[0-9]{2,3}$' and abs(b.bpm - word::integer) <= 2
            then 5 - abs(b.bpm - word::integer) else 0 end) as fit
        from unnest(words) word) w) m
    where (post_kind is null or p.kind = post_kind) and m.worst > 0 and private.sandbox_post_visible_v1(p, false)
    order by place offset start limit page_limit + 1) found;
  return jsonb_build_object(
    'items', private.posts_by_id_v1(found_ids[1 : page_limit]),
    'nextCursor', case when cardinality(found_ids) > page_limit and start + page_limit < 1000
      then 'search-v1|' || (start + page_limit) end);
end;
$$;

create function private.search_people_v1(query text, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  words text[] := private.search_words_v1(query);
begin
  perform private.sandbox_require_tester_v1();
  perform private.require_page_limit_v1(page_limit);
  if cardinality(words) = 0 then return '[]'; end if;
  return (select coalesce(jsonb_agg(private.person_json_v1(id) order by place), '[]') from (
    select p.id, row_number() over (order by m.fit desc,
      (select count(*) from private.follows f where f.followee_id = p.id) desc, p.handle) as place
    from public.profiles p
    cross join lateral (
      select min(w.fit) as worst, sum(w.fit) as fit from (
        select private.word_fit_v1(word, private.search_fold_v1(p.handle || ' ' || p.display_name)) as fit
        from unnest(words) word) w) m
    where m.worst > 0 and private.sandbox_profile_unblocked_v1(p.id)
    order by place limit page_limit) found);
end;
$$;

-- What the search screen shows before anything is typed.
create function private.discover_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
begin
  perform private.sandbox_require_tester_v1();
  return jsonb_build_object(
    'trending', private.posts_by_id_v1((
      select array_agg(id order by heat desc, id) from (
        select h.id, h.heat from (
          select p.id, x.heat, row_number() over (partition by p.author_id order by x.heat desc, p.id) as nth
          from (select r.* from public.sandbox_posts r where private.sandbox_post_visible_v1(r, false)
            order by r.created_at desc, r.id desc limit 400) p
          cross join lateral private.post_signals_v1(p.id) s
          cross join lateral (select private.post_heat_v1(s.heard, s.points,
            extract(epoch from now() - p.created_at) / 3600) as heat) x) h
        where h.nth <= 2 order by h.heat desc, h.id limit 10) top)),
    'people', (select coalesce(jsonb_agg(private.person_json_v1(id) order by followers desc, posts desc, id), '[]') from (
      select p.id, (select count(*) from private.follows f where f.followee_id = p.id) as followers, made.posts
      from public.profiles p
      cross join lateral (select count(*) as posts from public.sandbox_posts s
        where s.author_id = p.id and private.sandbox_post_visible_v1(s, false)) made
      where p.id <> viewer and made.posts > 0 and private.sandbox_profile_unblocked_v1(p.id)
        and not exists (select from private.follows f where f.follower_id = viewer and f.followee_id = p.id)
      order by followers desc, made.posts desc, p.id limit 10) people),
    'genres', (select coalesce(jsonb_agg(jsonb_build_object('name', genre, 'posts', posts) order by posts desc, genre), '[]')
      from (select p.genre, count(*) as posts from public.sandbox_posts p
        where p.kind = 'beat' and private.sandbox_post_visible_v1(p, false)
        group by p.genre order by posts desc, p.genre limit 12) genres));
end;
$$;

-- Public surface --------------------------------------------------------------

create function public.list_drops_v1(cursor text default null, page_limit integer default 20)
returns jsonb language sql volatile security invoker set search_path = ''
return private.list_drops_v1(cursor, page_limit);
create function public.list_following_v1(cursor text default null, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
return private.list_following_v1(cursor, page_limit);
create function public.search_posts_v1(query text, post_kind text default null, cursor text default null, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
return private.search_posts_v1(query, post_kind, cursor, page_limit);
create function public.search_people_v1(query text, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
return private.search_people_v1(query, page_limit);
create function public.discover_v1()
returns jsonb language sql stable security invoker set search_path = ''
return private.discover_v1();

revoke all on function private.post_signals_v1(uuid), private.post_heat_v1(bigint, numeric, double precision),
  private.rank_drops_v1(uuid), private.posts_by_id_v1(uuid[]), private.search_fold_v1(text),
  private.search_words_v1(text), private.word_fit_v1(text, text),
  private.list_drops_v1(text, integer), private.list_following_v1(text, integer),
  private.search_posts_v1(text, text, text, integer), private.search_people_v1(text, integer), private.discover_v1(),
  public.list_drops_v1(text, integer), public.list_following_v1(text, integer),
  public.search_posts_v1(text, text, text, integer), public.search_people_v1(text, integer), public.discover_v1()
  from public, anon, authenticated, service_role;
grant execute on function private.list_drops_v1(text, integer), private.list_following_v1(text, integer),
  private.search_posts_v1(text, text, text, integer), private.search_people_v1(text, integer), private.discover_v1(),
  public.list_drops_v1(text, integer), public.list_following_v1(text, integer),
  public.search_posts_v1(text, text, text, integer), public.search_people_v1(text, integer), public.discover_v1()
  to authenticated;
