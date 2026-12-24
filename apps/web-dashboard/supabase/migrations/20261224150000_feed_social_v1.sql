-- Follows, comments, shares and listening events. Every table is private and
-- has row level security with no policies: clients only reach it through the
-- functions below, which check the live grant, blocks, mutes and takedowns.
create table private.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  followee_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default statement_timestamp(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index follows_followee_idx on private.follows (followee_id, created_at desc, follower_id desc);
create index follows_follower_recent_idx on private.follows (follower_id, created_at desc, followee_id desc);

create table private.post_comments (
  id uuid primary key,
  post_id uuid not null references public.sandbox_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid,
  body text not null check (char_length(body) between 1 and 340 and body = btrim(body, E' \t\r\n')),
  created_at timestamptz not null default statement_timestamp(),
  -- Set by moderation only. An author's own delete removes the row.
  removed_at timestamptz,
  unique (id, post_id),
  -- A reply stays on its parent's post and goes away with the parent.
  foreign key (parent_id, post_id) references private.post_comments(id, post_id) on delete cascade
);
create index post_comments_post_idx on private.post_comments (post_id, created_at desc, id desc);
create index post_comments_parent_idx on private.post_comments (parent_id, created_at) where parent_id is not null;
create index post_comments_author_idx on private.post_comments (author_id, created_at desc);

create table private.comment_likes (
  comment_id uuid not null references private.post_comments(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default statement_timestamp(),
  primary key (comment_id, profile_id)
);
create index comment_likes_profile_idx on private.comment_likes (profile_id);

-- One row per person, post and channel, so repeated taps cannot inflate a count.
create table private.post_shares (
  post_id uuid not null references public.sandbox_posts(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('chat', 'system')),
  created_at timestamptz not null default statement_timestamp(),
  primary key (post_id, profile_id, channel)
);
create index post_shares_profile_idx on private.post_shares (profile_id);

-- The listening signals the feed learns from. The client makes the id, so a
-- retried batch is stored once.
create table private.feed_events (
  id uuid primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.sandbox_posts(id) on delete cascade,
  kind text not null check (kind in ('play', 'license_open')),
  source text not null check (source in ('drops', 'following', 'search', 'profile', 'detail')),
  played_ms integer check (played_ms between 0 and 3600000),
  duration_ms integer check (duration_ms between 1 and 3600000),
  created_at timestamptz not null default statement_timestamp(),
  check ((kind = 'play') = (played_ms is not null)),
  check (kind = 'play' or duration_ms is null)
);
create index feed_events_post_idx on private.feed_events (post_id, kind, profile_id);
create index feed_events_profile_idx on private.feed_events (profile_id, created_at desc);

-- One ranked Drops order per refresh. Later pages read it by position, so a
-- score that moves while someone scrolls never repeats or skips a post.
create table private.feed_sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  post_ids uuid[] not null,
  created_at timestamptz not null default clock_timestamp()
);
create index feed_sessions_profile_idx on private.feed_sessions (profile_id, created_at desc);

alter table private.follows enable row level security;
alter table private.post_comments enable row level security;
alter table private.comment_likes enable row level security;
alter table private.post_shares enable row level security;
alter table private.feed_events enable row level security;
alter table private.feed_sessions enable row level security;
revoke all on private.follows, private.post_comments, private.comment_likes, private.post_shares,
  private.feed_events, private.feed_sessions from public, anon, authenticated, service_role;

-- A follow and a block of the same two people take this lock, so neither can miss the other.
create function private.lock_pair_v1(a uuid, b uuid)
returns void language sql volatile set search_path = ''
return pg_advisory_xact_lock(hashtextextended('pair:' || least(a, b) || greatest(a, b), 0));

-- A block ends the follow in both directions.
create function private.drop_follows_on_block_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_pair_v1(new.actor_id, new.target_id);
  delete from private.follows f
  where (f.follower_id, f.followee_id) in ((new.actor_id, new.target_id), (new.target_id, new.actor_id));
  return new;
end;
$$;
create trigger drop_follows_on_block after insert on private.sandbox_blocks
  for each row execute function private.drop_follows_on_block_v1();

-- Helpers -------------------------------------------------------------------

-- Hands an event to the notifications feature. It arrives in its own migration, so look it up by
-- name and do nothing until it exists. `undo` takes the notification back.
create function private.feed_notify_v1(recipient uuid, kind text, target_type text, target_id uuid, preview text, undo boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if recipient = auth.uid() then return; end if;
  if undo then
    if to_regprocedure('private.unnotify_v1(uuid,text,uuid,text,uuid)') is not null then
      execute 'select private.unnotify_v1($1, $2, $3, $4, $5)' using recipient, kind, auth.uid(), target_type, target_id;
    end if;
  elsif to_regprocedure('private.notify_v1(uuid,text,uuid,text,uuid,text)') is not null then
    execute 'select private.notify_v1($1, $2, $3, $4, $5, $6)'
      using recipient, kind, auth.uid(), target_type, target_id, preview;
  end if;
end;
$$;

create function private.require_member_v1()
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  if not exists (select from public.profiles p where p.id = auth.uid()) then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  return auth.uid();
end;
$$;

create function private.require_page_limit_v1(page_limit integer)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if page_limit is null or page_limit not between 1 and 50 then
    raise no_data_found using message = 'not_found';
  end if;
end;
$$;

create function private.visible_post_v1(target uuid)
returns public.sandbox_posts language plpgsql stable security definer set search_path = '' as $$
declare
  found_post public.sandbox_posts;
begin
  select p.* into found_post from public.sandbox_posts p
  where p.id = target and private.sandbox_post_visible_v1(p, false);
  if found_post.id is null then raise no_data_found using message = 'not_found'; end if;
  return found_post;
end;
$$;

-- Counts --------------------------------------------------------------------
-- The core serializers merge these in, so no other lane redefines them.

create function private.comment_visible_v1(comment private.post_comments)
returns boolean language sql stable security definer set search_path = '' as $$
  select comment.removed_at is null
    and not private.sandbox_people_blocked_v1(auth.uid(), comment.author_id)
    and not exists (select from private.sandbox_mutes m
      where m.actor_id = auth.uid() and m.target_id = comment.author_id)
    and not exists (select from private.post_comments parent
      where parent.id = comment.parent_id and (parent.removed_at is not null
        or private.sandbox_people_blocked_v1(auth.uid(), parent.author_id)
        or exists (select from private.sandbox_mutes m
          where m.actor_id = auth.uid() and m.target_id = parent.author_id)));
$$;

-- A play is one person listening for at least three seconds on one day. The
-- author's own listening never counts.
create function private.post_plays_v1(target uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select count(distinct (e.profile_id, (e.created_at at time zone 'UTC')::date))
  from private.feed_events e
  join public.sandbox_posts p on p.id = e.post_id
  where e.post_id = target and e.kind = 'play' and e.played_ms >= 3000 and e.profile_id <> p.author_id;
$$;

create or replace function private.post_feed_counts_v1(post public.sandbox_posts)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'comments', (select count(*) from private.post_comments c
      where c.post_id = post.id and private.comment_visible_v1(c)),
    'shares', (select count(*) from private.post_shares s where s.post_id = post.id),
    'plays', private.post_plays_v1(post.id));
$$;

create or replace function private.profile_feed_counts_v1(profile_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'followers', (select count(*) from private.follows f where f.followee_id = $1
      and not private.sandbox_people_blocked_v1(auth.uid(), f.follower_id)),
    'following', (select count(*) from private.follows f where f.follower_id = $1
      and not private.sandbox_people_blocked_v1(auth.uid(), f.followee_id)),
    'plays', (select coalesce(sum(private.post_plays_v1(p.id)), 0) from public.sandbox_posts p
      where p.author_id = $1 and p.removed_at is null));
$$;

-- A listing is heard through the post that sells it.
create or replace function private.listing_plays_v1(listing_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce((select private.post_plays_v1(l.post_id) from public.listings l where l.id = $1), 0);
$$;

-- Follows -------------------------------------------------------------------

-- A profile card plus how the caller and that person follow each other.
create function private.person_json_v1(target uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.profile_json_v1(p) || jsonb_build_object('viewer', jsonb_build_object(
    'following', exists (select from private.follows f where f.follower_id = auth.uid() and f.followee_id = p.id),
    'followedBy', exists (select from private.follows f where f.follower_id = p.id and f.followee_id = auth.uid())))
  from public.profiles p where p.id = target;
$$;

create function private.set_follow_v1(target uuid, enabled boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_member_v1();
  person jsonb;
begin
  if enabled is null or target is null or target = actor then
    raise no_data_found using message = 'not_found';
  end if;
  if enabled then
    perform private.lock_pair_v1(actor, target);
    if private.sandbox_people_blocked_v1(actor, target) then
      raise no_data_found using message = 'not_found';
    end if;
    insert into private.follows (follower_id, followee_id) values (actor, target) on conflict do nothing;
  else
    delete from private.follows f where f.follower_id = actor and f.followee_id = target;
  end if;
  if found then
    perform private.feed_notify_v1(target, 'follow', 'profile', actor, null, not enabled);
  end if;
  person := private.person_json_v1(target);
  if person is null then raise no_data_found using message = 'not_found'; end if;
  return person;
exception when foreign_key_violation then
  raise no_data_found using message = 'not_found';
end;
$$;

create function private.get_person_v1(target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  person jsonb;
begin
  perform private.sandbox_require_tester_v1();
  person := private.person_json_v1(target);
  if person is null then raise no_data_found using message = 'not_found'; end if;
  return person;
end;
$$;

create function private.list_follows_v1(target uuid, direction text, cursor text, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  after record;
  prefix text := direction || '-v1';
begin
  perform private.get_person_v1(target);
  perform private.require_page_limit_v1(page_limit);
  select * into after from private.read_cursor_v1(cursor, prefix);
  return (
    with candidates as materialized (
      select f.created_at, other.id
      from private.follows f
      cross join lateral (select case direction when 'followers' then f.follower_id else f.followee_id end as id) other
      where case direction when 'followers' then f.followee_id else f.follower_id end = target
        and not private.sandbox_people_blocked_v1(auth.uid(), other.id)
        and (after.id is null or (f.created_at, other.id) < (after.at, after.id))
      order by f.created_at desc, other.id desc limit page_limit + 1
    ), page as (select * from candidates order by created_at desc, id desc limit page_limit)
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(private.person_json_v1(id) order by created_at desc, id desc) from page), '[]'),
      'nextCursor', case when (select count(*) from candidates) > page_limit then
        (select private.write_cursor_v1(prefix, created_at, id) from page order by created_at, id limit 1) end)
  );
end;
$$;

create function private.followed_ids_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  return (select coalesce(jsonb_agg(f.followee_id order by f.created_at desc), '[]')
    from private.follows f where f.follower_id = auth.uid());
end;
$$;

-- Comments ------------------------------------------------------------------

create function private.comment_json_v1(comment private.post_comments)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', comment.id, 'postId', comment.post_id, 'parentId', comment.parent_id,
    'author', jsonb_build_object('id', a.id, 'handle', a.handle, 'displayName', a.display_name, 'avatar', a.avatar),
    'text', comment.body,
    'createdAt', to_char(comment.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'likes', (select count(*) from private.comment_likes l where l.comment_id = comment.id
      and not private.sandbox_people_blocked_v1(auth.uid(), l.profile_id)),
    'viewer', jsonb_build_object(
      'liked', exists (select from private.comment_likes l where l.comment_id = comment.id and l.profile_id = auth.uid()),
      'canDelete', auth.uid() = comment.author_id
        or exists (select from public.sandbox_posts p where p.id = comment.post_id and p.author_id = auth.uid())))
  from public.profiles a where a.id = comment.author_id;
$$;

create function private.list_comments_v1(target uuid, cursor text, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  after record;
begin
  perform private.sandbox_require_tester_v1();
  perform private.require_page_limit_v1(page_limit);
  perform private.visible_post_v1(target);
  select * into after from private.read_cursor_v1(cursor, 'comments-v1');
  return (
    with candidates as materialized (
      select c as comment, c.id, c.created_at from private.post_comments c
      where c.post_id = target and c.parent_id is null and private.comment_visible_v1(c)
        and (after.id is null or (c.created_at, c.id) < (after.at, after.id))
      order by c.created_at desc, c.id desc limit page_limit + 1
    ), page as (select * from candidates order by created_at desc, id desc limit page_limit)
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(private.comment_json_v1(comment) || jsonb_build_object('replies',
          coalesce((select jsonb_agg(private.comment_json_v1(r) order by r.created_at, r.id) from (
            select x.* from private.post_comments x
            where x.parent_id = page.id and private.comment_visible_v1(x)
            order by x.created_at, x.id limit 100) r), '[]'))
        order by created_at desc, id desc) from page), '[]'),
      'nextCursor', case when (select count(*) from candidates) > page_limit then
        (select private.write_cursor_v1('comments-v1', created_at, id) from page order by created_at, id limit 1) end)
  );
end;
$$;

create function private.add_comment_v1(comment_id uuid, target uuid, body text, parent uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_member_v1();
  post public.sandbox_posts := private.visible_post_v1(target);
  saved private.post_comments;
  answered private.post_comments;
begin
  body := btrim(body, E' \t\r\n');
  if comment_id is null or body is null or char_length(body) not between 1 and 340 then
    raise invalid_parameter_value using message = 'invalid_comment';
  end if;

  -- One writer per author at a time, so parallel requests cannot pass the rate check together.
  perform pg_advisory_xact_lock(hashtextextended('comment:' || actor, 0));
  select c.* into saved from private.post_comments c where c.id = comment_id;
  if saved.id is not null then
    -- A retry of a comment that was already stored. Somebody else's id is not theirs to read.
    if (saved.author_id, saved.post_id) is distinct from (actor, target) then
      raise invalid_parameter_value using message = 'invalid_comment';
    end if;
    return private.comment_json_v1(saved) || '{"replies":[]}';
  end if;
  if parent is not null then
    select c.* into answered from private.post_comments c
    where c.id = parent and c.post_id = target and private.comment_visible_v1(c);
    if answered.id is null then
      raise invalid_parameter_value using message = 'invalid_comment';
    end if;
    parent := coalesce(answered.parent_id, answered.id); -- threads stay one level deep
  end if;
  if (select count(*) from private.post_comments c
    where c.author_id = actor and c.created_at > statement_timestamp() - interval '1 minute') >= 20 then
    raise program_limit_exceeded using message = 'slow_down';
  end if;

  insert into private.post_comments (id, post_id, author_id, parent_id, body)
  values (comment_id, target, actor, parent, body) returning * into saved;
  if answered.id is not null then
    perform private.feed_notify_v1(answered.author_id, 'reply', 'post', target, body, false);
  end if;
  if post.author_id is distinct from answered.author_id then
    perform private.feed_notify_v1(post.author_id, 'comment', 'post', target, body, false);
  end if;
  return private.comment_json_v1(saved) || '{"replies":[]}';
end;
$$;

-- The author can delete a comment, and so can the creator of the post it is on.
create function private.delete_comment_v1(comment_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_member_v1();
begin
  delete from private.post_comments c where c.id = comment_id and (c.author_id = actor
    or exists (select from public.sandbox_posts p where p.id = c.post_id and p.author_id = actor));
  if not found then raise no_data_found using message = 'not_found'; end if;
end;
$$;

create function private.set_comment_like_v1(target uuid, liked boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_member_v1();
  saved private.post_comments;
begin
  select c.* into saved from private.post_comments c
  join public.sandbox_posts p on p.id = c.post_id
  where c.id = target and private.comment_visible_v1(c) and private.sandbox_post_visible_v1(p, false);
  if saved.id is null or liked is null then raise no_data_found using message = 'not_found'; end if;
  if liked then
    insert into private.comment_likes (comment_id, profile_id) values (target, actor) on conflict do nothing;
  else
    delete from private.comment_likes l where l.comment_id = target and l.profile_id = actor;
  end if;
  if found then
    perform private.feed_notify_v1(saved.author_id, 'comment_like', 'post', saved.post_id, saved.body, not liked);
  end if;
  return private.comment_json_v1(saved);
exception when foreign_key_violation then
  raise no_data_found using message = 'not_found';
end;
$$;

-- Called by moderation, by name.
create function private.safety_target_comment_v1(target uuid, as_viewer boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('authorId', c.author_id, 'text', c.body)
  from private.post_comments c join public.sandbox_posts p on p.id = c.post_id
  where c.id = target and (as_viewer is not true
    or (private.comment_visible_v1(c) and private.sandbox_post_visible_v1(p, false)));
$$;

create function private.safety_remove_comment_v1(target uuid, removed boolean)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  update private.post_comments c
  set removed_at = case when removed then coalesce(c.removed_at, statement_timestamp()) end
  where c.id = target;
  return found;
end;
$$;

-- Shares and listening events -------------------------------------------------

create function private.record_share_v1(target uuid, channel text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_member_v1();
begin
  perform private.visible_post_v1(target);
  if channel is null or channel not in ('chat', 'system') then
    raise invalid_parameter_value using message = 'invalid_share';
  end if;
  insert into private.post_shares (post_id, profile_id, channel) values (target, actor, channel)
  on conflict do nothing;
  return jsonb_build_object('shares', (select count(*) from private.post_shares s where s.post_id = target));
end;
$$;

-- Stores a batch and returns how many rows were new. An event for a post the
-- listener can no longer see, or a malformed one, is dropped: losing a signal
-- must never fail the rest of the batch.
create function private.record_feed_events_v1(events jsonb)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_member_v1();
  room integer;
  stored integer;
begin
  if events is null or jsonb_typeof(events) <> 'array' or jsonb_array_length(events) > 50 then
    raise invalid_parameter_value using message = 'invalid_events';
  end if;
  select greatest(0, 1500 - count(*)) into room from private.feed_events e
  where e.profile_id = actor and e.created_at > statement_timestamp() - interval '1 hour';

  insert into private.feed_events (id, profile_id, post_id, kind, source, played_ms, duration_ms)
  select (e ->> 'id')::uuid, actor, p.id, e ->> 'kind', e ->> 'source',
    case when e ->> 'kind' = 'play' then least((e ->> 'playedMs')::bigint, 3600000) end,
    case when e ->> 'kind' = 'play' and (e ->> 'durationMs')::bigint > 0
      then least((e ->> 'durationMs')::bigint, 3600000) end
  from (
    select value as e from jsonb_array_elements(events)
    where jsonb_typeof(value) = 'object'
      and value ->> 'id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and value ->> 'postId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and value ->> 'source' in ('drops', 'following', 'search', 'profile', 'detail')
      and (value ->> 'kind' = 'license_open'
        or (value ->> 'kind' = 'play' and value ->> 'playedMs' ~ '^[0-9]{1,12}$'))
      and coalesce(value ->> 'durationMs', '0') ~ '^[0-9]{1,12}$'
  ) valid
  join public.sandbox_posts p on p.id::text = e ->> 'postId' and private.sandbox_post_visible_v1(p, false)
  limit room
  on conflict do nothing;
  get diagnostics stored = row_count;
  return stored;
end;
$$;

-- Public surface --------------------------------------------------------------

create function public.follow_profile_v1(profile_id uuid)
returns jsonb language sql volatile security invoker set search_path = ''
return private.set_follow_v1(profile_id, true);
create function public.unfollow_profile_v1(profile_id uuid)
returns jsonb language sql volatile security invoker set search_path = ''
return private.set_follow_v1(profile_id, false);
create function public.get_person_v1(profile_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
return private.get_person_v1(profile_id);
create function public.list_followers_v1(profile_id uuid, cursor text default null, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
return private.list_follows_v1(profile_id, 'followers', cursor, page_limit);
create function public.list_followed_people_v1(profile_id uuid, cursor text default null, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
return private.list_follows_v1(profile_id, 'followed', cursor, page_limit);
create function public.list_followed_ids_v1()
returns jsonb language sql stable security invoker set search_path = ''
return private.followed_ids_v1();
create function public.list_comments_v1(post_id uuid, cursor text default null, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
return private.list_comments_v1(post_id, cursor, page_limit);
create function public.add_comment_v1(comment_id uuid, post_id uuid, body text, parent_id uuid default null)
returns jsonb language sql volatile security invoker set search_path = ''
return private.add_comment_v1(comment_id, post_id, body, parent_id);
create function public.delete_comment_v1(comment_id uuid)
returns void language sql volatile security invoker set search_path = ''
return private.delete_comment_v1(comment_id);
create function public.set_comment_like_v1(comment_id uuid, liked boolean)
returns jsonb language sql volatile security invoker set search_path = ''
return private.set_comment_like_v1(comment_id, liked);
create function public.record_share_v1(post_id uuid, channel text)
returns jsonb language sql volatile security invoker set search_path = ''
return private.record_share_v1(post_id, channel);
create function public.record_feed_events_v1(events jsonb)
returns integer language sql volatile security invoker set search_path = ''
return private.record_feed_events_v1(events);

revoke all on function private.lock_pair_v1(uuid, uuid),
  private.feed_notify_v1(uuid, text, text, uuid, text, boolean), private.drop_follows_on_block_v1(), private.require_member_v1(),
  private.require_page_limit_v1(integer), private.visible_post_v1(uuid),
  private.comment_visible_v1(private.post_comments), private.post_plays_v1(uuid),
  private.post_feed_counts_v1(public.sandbox_posts), private.profile_feed_counts_v1(uuid),
  private.person_json_v1(uuid), private.comment_json_v1(private.post_comments),
  private.safety_target_comment_v1(uuid, boolean), private.safety_remove_comment_v1(uuid, boolean),
  private.set_follow_v1(uuid, boolean), private.get_person_v1(uuid),
  private.list_follows_v1(uuid, text, text, integer), private.followed_ids_v1(),
  private.list_comments_v1(uuid, text, integer), private.add_comment_v1(uuid, uuid, text, uuid),
  private.delete_comment_v1(uuid), private.set_comment_like_v1(uuid, boolean),
  private.record_share_v1(uuid, text), private.record_feed_events_v1(jsonb),
  public.follow_profile_v1(uuid), public.unfollow_profile_v1(uuid), public.get_person_v1(uuid),
  public.list_followers_v1(uuid, text, integer), public.list_followed_people_v1(uuid, text, integer),
  public.list_followed_ids_v1(), public.list_comments_v1(uuid, text, integer),
  public.add_comment_v1(uuid, uuid, text, uuid), public.delete_comment_v1(uuid),
  public.set_comment_like_v1(uuid, boolean), public.record_share_v1(uuid, text),
  public.record_feed_events_v1(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function private.set_follow_v1(uuid, boolean), private.get_person_v1(uuid),
  private.list_follows_v1(uuid, text, text, integer), private.followed_ids_v1(),
  private.list_comments_v1(uuid, text, integer), private.add_comment_v1(uuid, uuid, text, uuid),
  private.delete_comment_v1(uuid), private.set_comment_like_v1(uuid, boolean),
  private.record_share_v1(uuid, text), private.record_feed_events_v1(jsonb),
  public.follow_profile_v1(uuid), public.unfollow_profile_v1(uuid), public.get_person_v1(uuid),
  public.list_followers_v1(uuid, text, integer), public.list_followed_people_v1(uuid, text, integer),
  public.list_followed_ids_v1(), public.list_comments_v1(uuid, text, integer),
  public.add_comment_v1(uuid, uuid, text, uuid), public.delete_comment_v1(uuid),
  public.set_comment_like_v1(uuid, boolean), public.record_share_v1(uuid, text),
  public.record_feed_events_v1(jsonb) to authenticated;
