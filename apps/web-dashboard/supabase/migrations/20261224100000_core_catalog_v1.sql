-- Core catalog: public profile details, Shop listings with their purchase options, and the link
-- between a post and the listing it promotes. Contract: docs/core-catalog.md.

-- 1. Profile details -------------------------------------------------------------------------

create function private.profile_links_valid_v1(links jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(links) = 'object'
    and links - array['spotify', 'appleMusic', 'soundcloud', 'youtube'] = '{}'::jsonb
    and not exists (
      select from jsonb_each(links) link(platform, url)
      where jsonb_typeof(link.url) <> 'string' or char_length(link.url #>> '{}') > 300
        or (link.url #>> '{}') !~* case link.platform
          when 'spotify' then '^https://(www\.)?(open\.spotify\.com|spotify\.com|spotify\.link)/[^\s]+$'
          when 'appleMusic' then '^https://(www\.)?(music|itunes|geo\.music)\.apple\.com/[^\s]+$'
          when 'soundcloud' then '^https://(www\.|m\.|on\.)?soundcloud\.com/[^\s]+$'
          else '^https://((www\.|m\.|music\.)?youtube\.com|(www\.)?youtu\.be)/[^\s]+$' end
    );
$$;
revoke all on function private.profile_links_valid_v1(jsonb) from public, anon, authenticated, service_role;
-- Check constraints run as the writing role.
grant execute on function private.profile_links_valid_v1(jsonb) to authenticated, service_role;

alter table public.profiles
  add column created_at timestamptz not null default statement_timestamp(),
  add column bio text not null default '' check (char_length(bio) <= 160),
  add column location text not null default '' check (char_length(location) <= 80),
  add column links jsonb not null default '{}'::jsonb
    constraint profiles_links_check check (private.profile_links_valid_v1(links));
grant insert (bio, location, links), update (bio, location, links) on public.profiles to authenticated;

-- 2. Listings --------------------------------------------------------------------------------

create table public.listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('beat', 'acapella', 'loop', 'sample_pack', 'drum_kit',
    'midi_kit', 'preset', 'service')),
  status text not null default 'draft' check (status in ('draft', 'published', 'sold', 'archived')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  genre text not null default 'Other' check (char_length(btrim(genre)) between 1 and 40),
  moods text[] not null default '{}' check (cardinality(moods) <= 6 and array_position(moods, null) is null),
  tags text[] not null default '{}' check (cardinality(tags) <= 8 and array_position(tags, null) is null),
  contents text[] not null default '{}' check (cardinality(contents) <= 20 and array_position(contents, null) is null),
  bpm numeric check (bpm > 0 and bpm < 1000),
  musical_key text check (char_length(musical_key) between 1 and 20),
  -- Generated tile artwork, shown when there is no cover.
  art_color text not null check (art_color ~ '^#[0-9a-fA-F]{6}$'),
  art_ink text not null check (art_ink ~ '^#[0-9a-fA-F]{6}$'),
  art_motif smallint not null default 0 check (art_motif between 0 and 3),
  -- The public preview. The paid master files never appear in this table.
  audio_path text references private.sandbox_media(path),
  cover_path text references private.sandbox_media(path),
  preview_start_sec numeric not null default 0 check (preview_start_sec >= 0 and preview_start_sec < 3600),
  preview_length_sec numeric not null default 30 check (preview_length_sec between 1 and 60),
  -- The beat post this listing sells, when there is one.
  post_id uuid references public.sandbox_posts(id) on delete set null,
  currency text not null default 'usd' check (currency = 'usd'),
  free_download boolean not null default false,
  offers_enabled boolean not null default false,
  bulk_buy smallint check (bulk_buy between 1 and 20),
  bulk_free smallint check (bulk_free between 1 and 20),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  published_at timestamptz,
  listed_at timestamptz not null generated always as (coalesce(published_at, created_at)) stored,
  removed_at timestamptz,
  media_revision bigint not null default 0,
  check ((bulk_buy is null) = (bulk_free is null)),
  check (status = 'draft' or status = 'archived' or published_at is not null),
  check (type <> 'service' or (audio_path is null and not free_download))
);
create index listings_recent_idx on public.listings (listed_at desc, id desc)
  where status = 'published' and removed_at is null;
create index listings_seller_idx on public.listings (seller_id, listed_at desc, id desc);
create index listings_post_idx on public.listings (post_id) where post_id is not null;
create index listings_audio_idx on public.listings (audio_path) where audio_path is not null;
create index listings_cover_idx on public.listings (cover_path) where cover_path is not null;

create function private.license_terms_valid_v1(terms jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(terms) = 'object'
    and terms ?& array['streams', 'copies', 'musicVideos', 'radio', 'performances', 'stems', 'creditRequired']
    and terms - array['streams', 'copies', 'musicVideos', 'radio', 'performances', 'stems', 'creditRequired'] = '{}'::jsonb
    and not exists (
      select from jsonb_each(terms) term(name, value)
      where case when term.name in ('radio', 'stems', 'creditRequired') then jsonb_typeof(term.value) <> 'boolean'
        -- null means unlimited
        else jsonb_typeof(term.value) <> 'null' and (jsonb_typeof(term.value) <> 'number'
          or term.value #>> '{}' !~ '^[0-9]{1,12}$') end
    ), false);
$$;
revoke all on function private.license_terms_valid_v1(jsonb) from public, anon, authenticated, service_role;

-- One row per thing a buyer can pick: a license tier on a beat, a package on a service, or the
-- single price ("standard") of everything else. Checkout reads prices from here.
create table public.listing_options (
  listing_id uuid not null references public.listings(id) on delete cascade,
  option_key text not null check (option_key in ('basic', 'premium', 'trackout', 'unlimited', 'exclusive', 'standard')),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  enabled boolean not null default true,
  -- Zero is a free item. Card networks reject charges under 50 cents.
  price_cents integer not null check (price_cents = 0 or price_cents between 50 and 10000000),
  files text[] not null default '{}' check (files <@ array['MP3', 'WAV', 'Stems']),
  terms jsonb check (terms is null or private.license_terms_valid_v1(terms)),
  delivery_days smallint check (delivery_days between 1 and 365),
  revisions smallint check (revisions between 0 and 100),
  includes text[] not null default '{}' check (cardinality(includes) <= 12 and array_position(includes, null) is null),
  position smallint not null default 0,
  primary key (listing_id, option_key)
);

create function private.check_listing_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.audio_path is not null and not exists (select from private.sandbox_media m
      where m.path = new.audio_path and m.bucket = 'sandbox-audio' and m.owner_id = new.seller_id))
    or (new.cover_path is not null and not exists (select from private.sandbox_media m
      where m.path = new.cover_path and m.bucket = 'sandbox-covers' and m.owner_id = new.seller_id)) then
    raise invalid_parameter_value using message = 'invalid_media';
  end if;
  if new.post_id is not null and (new.type <> 'beat' or not exists (select from public.sandbox_posts p
      where p.id = new.post_id and p.kind = 'beat' and p.author_id = new.seller_id)) then
    raise invalid_parameter_value using message = 'invalid_post';
  end if;
  return new;
end;
$$;
revoke all on function private.check_listing_v1() from public, anon, authenticated, service_role;
create trigger check_listing before insert or update of seller_id, type, audio_path, cover_path, post_id
  on public.listings for each row execute function private.check_listing_v1();

-- Published and sold listings are public. Drafts and archived listings are the seller's own. A
-- takedown hides a listing from everyone but the owner of the platform, as it does for posts.
create function private.listing_visible_v1(listing public.listings, inspect_removed boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select (listing.status in ('published', 'sold') or listing.seller_id is not distinct from auth.uid())
    and (listing.removed_at is null or (inspect_removed and private.has_role(auth.uid(), 'admin')))
    and not private.sandbox_people_blocked_v1(auth.uid(), listing.seller_id);
$$;

alter table public.listings enable row level security;
alter table public.listing_options enable row level security;
revoke all on public.listings, public.listing_options from public, anon, authenticated, service_role;
grant select on public.listings, public.listing_options to authenticated, service_role;
create policy listing_read on public.listings for select to authenticated
  using ((select private.sandbox_access_error_v1()) is null and private.listing_visible_v1(listings, true));
-- The subquery runs under the listing policy above.
create policy listing_option_read on public.listing_options for select to authenticated
  using (exists (select from public.listings l where l.id = listing_id
    and (enabled or l.seller_id = (select auth.uid()))));

-- 3. Posts can promote one listing -----------------------------------------------------------

alter table public.sandbox_posts
  add column listing_id uuid references public.listings(id) on delete set null;
create index sandbox_posts_listing_idx on public.sandbox_posts (listing_id) where listing_id is not null;
grant insert (listing_id), update (listing_id) on public.sandbox_posts to authenticated;

create function private.check_post_listing_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.listing_id is not null and not exists (select from public.listings l where l.id = new.listing_id
      and l.status = 'published' and private.listing_visible_v1(l, false)) then
    raise invalid_parameter_value using message = 'invalid_listing';
  end if;
  return new;
end;
$$;
revoke all on function private.check_post_listing_v1() from public, anon, authenticated, service_role;
create trigger check_post_listing before insert or update of listing_id on public.sandbox_posts
  for each row execute function private.check_post_listing_v1();

create or replace view public.beats with (security_invoker = true) as
  select id, author_id, title, caption, created_at, audio_path, cover_path, bpm, musical_key, genre, mood, tags, kind, listing_id
  from public.sandbox_posts where kind = 'beat' with local check option;
create or replace view public.demos with (security_invoker = true) as
  select id, author_id, title, caption, created_at, audio_path, cover_path, beat_id, kind, listing_id
  from public.sandbox_posts where kind = 'demo' with local check option;
grant insert (listing_id), update (listing_id) on public.beats, public.demos to authenticated;

-- 4. Extension points ------------------------------------------------------------------------
-- The serializers below merge these. A feature that adds fields replaces its own function and
-- leaves the serializers alone.

create function private.post_feed_counts_v1(post public.sandbox_posts)
returns jsonb language sql stable security definer set search_path = '' return '{}'::jsonb;

create function private.post_media_json_v1(post public.sandbox_posts, expires text)
returns jsonb language sql stable security definer set search_path = '' return '{}'::jsonb;

create function private.profile_feed_counts_v1(profile_id uuid)
returns jsonb language sql stable security definer set search_path = ''
return '{"followers": 0, "following": 0, "plays": 0}'::jsonb;

create function private.listing_plays_v1(listing_id uuid)
returns bigint language sql stable security definer set search_path = '' return 0::bigint;

-- 5. Reads -----------------------------------------------------------------------------------

create or replace function private.sandbox_post_json_v1(post public.sandbox_posts)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'kind', p.kind, 'title', p.title, 'caption', p.caption,
    'createdAt', to_char(p.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'author', jsonb_build_object('id', author.id, 'handle', author.handle,
      'displayName', author.display_name, 'avatar', author.avatar),
    'audio', private.sandbox_post_media_ref_v1(audio, ttl.expires, p.id, p.media_revision, parent.media_revision, state.live),
    'cover', private.sandbox_post_media_ref_v1(cover, ttl.expires, p.id, p.media_revision, parent.media_revision, state.live),
    'productId', (select l.id from public.listings l where l.id = p.listing_id
      and l.status in ('published', 'sold') and private.listing_visible_v1(l, false)),
    'counts', jsonb_build_object('likes', likes.total, 'saves', case when p.kind = 'beat' then saves.total else 0 end,
      'demos', (select count(*) from public.sandbox_posts child where child.beat_id = p.id
        and private.sandbox_post_visible_v1(child, false))) || private.post_feed_counts_v1(p),
    'viewer', jsonb_build_object('liked', likes.own, 'saved', saves.own)
  ) || case p.kind when 'beat' then jsonb_build_object(
    'bpm', p.bpm, 'musicalKey', p.musical_key, 'genre', p.genre, 'mood', p.mood, 'tags', p.tags
  ) else jsonb_build_object('beatId', p.beat_id) end
    || private.post_media_json_v1(p, ttl.expires)
  from public.sandbox_posts p
  join public.profiles author on author.id = p.author_id
  left join public.sandbox_posts parent on parent.id = p.beat_id
  join private.sandbox_media audio on audio.path = p.audio_path
  left join private.sandbox_media cover on cover.path = p.cover_path
  cross join (select (floor(extract(epoch from statement_timestamp()))::bigint + 60)::text as expires) ttl
  cross join lateral (select p.removed_at is null and parent.removed_at is null as live) state
  cross join lateral (
    select count(*) as total, coalesce(bool_or(r.profile_id = auth.uid()), false) as own
    from private.sandbox_post_reactions r where r.post_id = p.id and r.kind = 'like' and state.live
      and not private.sandbox_people_blocked_v1(r.profile_id, p.author_id)
      and not private.sandbox_people_blocked_v1(auth.uid(), r.profile_id)
  ) likes
  cross join lateral (
    select count(*) as total, coalesce(bool_or(r.profile_id = auth.uid()), false) as own
    from private.sandbox_post_reactions r
    where r.post_id = coalesce(p.beat_id, p.id) and r.kind = 'save' and state.live
      and (parent.id is null or private.sandbox_post_visible_v1(parent, false))
      and not private.sandbox_people_blocked_v1(r.profile_id, coalesce(parent.author_id, p.author_id))
      and not private.sandbox_people_blocked_v1(auth.uid(), r.profile_id)
  ) saves
  where p.id = post.id and (select private.sandbox_access_error_v1()) is null
    and private.sandbox_post_visible_v1(p, true);
$$;

-- A media ticket names a post or a listing. The two share the path format, so an id from one can
-- never open the other's file: the signature covers the id and the object it was issued for.
create or replace function private.sandbox_storage_read_v1(bucket text, path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    storage.allow_only_operation('object.get_authenticated')
    and auth.uid() is not null and auth.jwt() ->> 'session_id' is not null
    and (select private.sandbox_access_error_v1()) is null
    and signed[2]::bigint > floor(extract(epoch from statement_timestamp()))
    and (exists (
      select from public.sandbox_posts p
      left join public.sandbox_posts parent on parent.id = p.beat_id
      join private.sandbox_media m on m.path = $2 and m.bucket = $1
      where p.id = signed[1]::uuid
        and m.path = case m.bucket when 'sandbox-audio' then p.audio_path else p.cover_path end
        and private.sandbox_post_visible_v1(p, false)
        and signed[3] = private.sandbox_media_signature_v1($1,
          private.sandbox_media_ticket_path_v1(p.id, p.media_revision, parent.media_revision, $2), signed[2])
    ) or exists (
      select from public.listings l
      join private.sandbox_media m on m.path = $2 and m.bucket = $1
      where l.id = signed[1]::uuid
        and m.path = case m.bucket when 'sandbox-audio' then l.audio_path else l.cover_path end
        and private.listing_visible_v1(l, false)
        and signed[3] = private.sandbox_media_signature_v1($1,
          private.sandbox_media_ticket_path_v1(l.id, l.media_revision, null, $2), signed[2])
    )), false)
  from (select regexp_match(current_setting('request.path', true),
    '[?]bh_post=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})&bh_exp=([0-9]{1,12})&bh_sig=([0-9a-f]{64})$')
    as signed) ticket;
$$;

create function private.listing_json_v1(listing public.listings)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', l.id, 'type', l.type, 'status', l.status, 'title', l.title, 'description', l.description,
    'seller', jsonb_build_object('id', seller.id, 'handle', seller.handle,
      'displayName', seller.display_name, 'avatar', seller.avatar),
    'artwork', jsonb_build_object('color', l.art_color, 'ink', l.art_ink, 'motif', l.art_motif),
    'preview', private.sandbox_post_media_ref_v1(audio, ttl.expires, l.id, l.media_revision, null, l.removed_at is null),
    'cover', private.sandbox_post_media_ref_v1(cover, ttl.expires, l.id, l.media_revision, null, l.removed_at is null),
    'previewStartSec', l.preview_start_sec, 'previewLengthSec', l.preview_length_sec,
    'bpm', l.bpm, 'musicalKey', l.musical_key, 'genre', l.genre, 'moods', l.moods, 'tags', l.tags,
    'contents', l.contents, 'postId', l.post_id, 'currency', l.currency,
    'createdAt', to_char(l.listed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'freeDownload', l.free_download,
    'offersEnabled', l.offers_enabled and options.exclusive, 'exclusiveAvailable', options.exclusive,
    'bulkDeal', case when l.bulk_buy is not null then jsonb_build_object('buy', l.bulk_buy, 'free', l.bulk_free) end,
    'options', options.items,
    'counts', jsonb_build_object('plays', private.listing_plays_v1(l.id), 'likes', (
      select count(*) from private.sandbox_post_reactions r join public.sandbox_posts p on p.id = r.post_id
      where r.post_id = l.post_id and r.kind = 'like' and private.sandbox_post_visible_v1(p, false)
        and not private.sandbox_people_blocked_v1(r.profile_id, l.seller_id)
        and not private.sandbox_people_blocked_v1(auth.uid(), r.profile_id)))
  )
  from public.listings l
  join public.profiles seller on seller.id = l.seller_id
  left join private.sandbox_media audio on audio.path = l.audio_path
  left join private.sandbox_media cover on cover.path = l.cover_path
  cross join (select (floor(extract(epoch from statement_timestamp()))::bigint + 60)::text as expires) ttl
  cross join lateral (
    select coalesce(jsonb_agg(jsonb_build_object('id', o.option_key, 'name', o.name, 'enabled', o.enabled,
        'priceCents', o.price_cents, 'files', o.files, 'terms', o.terms, 'deliveryDays', o.delivery_days,
        'revisions', o.revisions, 'includes', o.includes) order by o.position, o.option_key), '[]'::jsonb) as items,
      coalesce(bool_or(o.option_key = 'exclusive' and o.enabled), false) and l.status <> 'sold' as exclusive
    from public.listing_options o
    where o.listing_id = l.id and (o.enabled or l.seller_id = auth.uid())
  ) options
  where l.id = listing.id and (select private.sandbox_access_error_v1()) is null
    and private.listing_visible_v1(l, true);
$$;

-- Cursors read `<prefix>|<UTC time>|<uuid>` and mark a position in (time desc, id desc) order.
create function private.read_cursor_v1(cursor text, prefix text, out at timestamptz, out id uuid)
language plpgsql immutable set search_path = '' as $$
declare
  fields text[];
begin
  if cursor is null then return; end if;
  fields := regexp_match(cursor,
    '^' || prefix || '[|]([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{6}Z)[|]([0-9a-f-]{36})$');
  if fields is null then raise no_data_found using message = 'not_found'; end if;
  at := fields[1]::timestamptz;
  id := fields[2]::uuid;
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
  raise no_data_found using message = 'not_found';
end;
$$;

create function private.write_cursor_v1(prefix text, at timestamptz, id uuid)
returns text language sql stable set search_path = ''
return prefix || '|' || to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || id;

create function private.listing_page_v1(seller uuid, listing_type text, own boolean, cursor text, page_limit integer)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  boundary record;
begin
  perform private.sandbox_require_tester_v1();
  if page_limit is null or page_limit not between 1 and 50 then
    raise no_data_found using message = 'not_found';
  end if;
  select * into boundary from private.read_cursor_v1(cursor, 'listing-v1');
  return (
    with candidates as materialized (
      select l as listing, l.id, l.listed_at from public.listings l
      where (own or l.status = 'published') and l.removed_at is null
        and (seller is null or l.seller_id = seller)
        and (listing_type is null or l.type = listing_type)
        and (boundary.at is null or (l.listed_at, l.id) < (boundary.at, boundary.id))
      order by l.listed_at desc, l.id desc limit page_limit + 1
    ), page as (
      select * from candidates order by listed_at desc, id desc limit page_limit
    )
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(private.listing_json_v1(listing) order by listed_at desc, id desc)
        from page), '[]'::jsonb),
      'nextCursor', case when (select count(*) from candidates) > page_limit then (
        select private.write_cursor_v1('listing-v1', listed_at, id) from page order by listed_at, id limit 1) end)
  );
end;
$$;

create function public.list_listings_v1(seller_id uuid default null, listing_type text default null,
  cursor text default null, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
return private.listing_page_v1(seller_id, listing_type, false, cursor, page_limit);

create function public.list_my_listings_v1(cursor text default null, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
return private.listing_page_v1(auth.uid(), null, true, cursor, page_limit);

create function public.get_listing_v1(listing_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  result jsonb;
begin
  perform private.sandbox_require_tester_v1();
  select private.listing_json_v1(l) into result from public.listings l where l.id = get_listing_v1.listing_id;
  if result is null then raise no_data_found using message = 'not_found'; end if;
  return result;
end;
$$;

create function private.profile_json_v1(profile public.profiles)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'handle', p.handle, 'displayName', p.display_name, 'avatar', p.avatar, 'role', p.role,
    'bio', p.bio, 'location', p.location, 'links', p.links,
    'createdAt', to_char(p.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'counts', jsonb_build_object(
      'posts', (select count(*) from public.sandbox_posts s where s.author_id = p.id
        and private.sandbox_post_visible_v1(s, false)),
      'listings', (select count(*) from public.listings l where l.seller_id = p.id and l.status = 'published'
        and private.listing_visible_v1(l, false))
    ) || private.profile_feed_counts_v1(p.id)
  )
  from public.profiles p
  where p.id = profile.id and (select private.sandbox_access_error_v1()) is null
    and private.sandbox_profile_unblocked_v1(p.id);
$$;

create function public.get_profile_v1(profile_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  result jsonb;
begin
  perform private.sandbox_require_tester_v1();
  select private.profile_json_v1(p) into result from public.profiles p where p.id = get_profile_v1.profile_id;
  if result is null then raise no_data_found using message = 'not_found'; end if;
  return result;
end;
$$;

create function public.list_profile_posts_v1(profile_id uuid, cursor text default null, page_limit integer default 20)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  boundary record;
begin
  perform private.sandbox_require_tester_v1();
  if page_limit is null or page_limit not between 1 and 50
    or not exists (select from public.profiles p where p.id = list_profile_posts_v1.profile_id) then
    raise no_data_found using message = 'not_found';
  end if;
  select * into boundary from private.read_cursor_v1(cursor, 'v1');
  return (
    with candidates as materialized (
      select p as post, p.id, p.created_at from public.sandbox_posts p
      where p.author_id = list_profile_posts_v1.profile_id
        and (boundary.at is null or (p.created_at, p.id) < (boundary.at, boundary.id))
      order by p.created_at desc, p.id desc limit page_limit + 1
    ), page as (
      select * from candidates order by created_at desc, id desc limit page_limit
    )
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(private.sandbox_post_json_v1(post) order by created_at desc, id desc)
        from page), '[]'::jsonb),
      'nextCursor', case when (select count(*) from candidates) > page_limit then (
        select private.write_cursor_v1('v1', created_at, id) from page order by created_at, id limit 1) end)
  );
end;
$$;
create index sandbox_posts_author_recent_idx on public.sandbox_posts (author_id, created_at desc, id desc);

-- 6. Seller writes ---------------------------------------------------------------------------

create function private.require_sellable_v1(target uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select from public.listing_options o where o.listing_id = target and o.enabled) then
    raise invalid_parameter_value using message = 'missing_option';
  end if;
  if exists (select from public.listing_options o join public.listings l on l.id = o.listing_id
      where l.id = target and o.enabled
        -- Only a single-price item marked as a free download can cost nothing, and it always does.
        and (o.price_cents = 0) <> (l.type not in ('beat', 'service') and l.free_download)) then
    raise invalid_parameter_value using message = 'invalid_price';
  end if;
end;
$$;

-- Creates or replaces one listing with its options in a single transaction. Sending the same id
-- again repeats the write, so a client that lost the reply can retry safely.
create function private.save_listing_v1(listing jsonb, publish boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target uuid;
  prior public.listings;
  draft public.listings;
  saved public.listings;
  allowed text[];
begin
  perform private.sandbox_require_tester_v1();
  if not exists (select from public.profiles where id = actor) then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  if publish is null or listing is null or jsonb_typeof(listing) <> 'object'
    or coalesce(jsonb_typeof(listing -> 'options'), '') <> 'array' then
    raise invalid_parameter_value using message = 'invalid_listing';
  end if;

  target := coalesce((listing ->> 'id')::uuid, gen_random_uuid());
  -- Serializes two saves of one new id as well as edits to an existing row.
  perform pg_advisory_xact_lock(hashtextextended(target::text, 24));
  select * into prior from public.listings l where l.id = target for update;
  if found then
    if prior.seller_id <> actor or prior.removed_at is not null then
      raise no_data_found using message = 'not_found';
    end if;
    if prior.status = 'sold' then raise invalid_parameter_value using message = 'listing_sold'; end if;
    if prior.type is distinct from listing ->> 'type' then
      raise invalid_parameter_value using message = 'invalid_listing';
    end if;
  end if;

  draft.type := listing ->> 'type';
  draft.title := btrim(listing ->> 'title');
  draft.description := btrim(coalesce(listing ->> 'description', ''));
  draft.genre := coalesce(nullif(btrim(listing ->> 'genre'), ''), 'Other');
  draft.moods := array(select jsonb_array_elements_text(coalesce(nullif(listing -> 'moods', 'null'), '[]')));
  draft.tags := array(select jsonb_array_elements_text(coalesce(nullif(listing -> 'tags', 'null'), '[]')));
  draft.contents := array(select jsonb_array_elements_text(coalesce(nullif(listing -> 'contents', 'null'), '[]')));
  draft.bpm := (listing ->> 'bpm')::numeric;
  draft.musical_key := nullif(btrim(listing ->> 'musicalKey'), '');
  draft.art_color := listing #>> '{artwork,color}';
  draft.art_ink := listing #>> '{artwork,ink}';
  draft.art_motif := coalesce((listing #>> '{artwork,motif}')::smallint, 0);
  draft.audio_path := listing ->> 'audioPath';
  draft.cover_path := listing ->> 'coverPath';
  draft.preview_start_sec := coalesce((listing ->> 'previewStartSec')::numeric, 0);
  draft.preview_length_sec := coalesce((listing ->> 'previewLengthSec')::numeric, 30);
  draft.post_id := (listing ->> 'postId')::uuid;
  draft.free_download := coalesce((listing ->> 'freeDownload')::boolean, false);
  draft.offers_enabled := coalesce((listing ->> 'offersEnabled')::boolean, false);
  draft.bulk_buy := (listing #>> '{bulkDeal,buy}')::smallint;
  draft.bulk_free := (listing #>> '{bulkDeal,free}')::smallint;

  insert into public.listings as l (id, seller_id, type, status, title, description, genre, moods, tags, contents,
    bpm, musical_key, art_color, art_ink, art_motif, audio_path, cover_path, preview_start_sec,
    preview_length_sec, post_id, free_download, offers_enabled, bulk_buy, bulk_free, published_at)
  values (target, actor, draft.type, case when publish then 'published' else 'draft' end, draft.title,
    draft.description, draft.genre, draft.moods, draft.tags, draft.contents, draft.bpm, draft.musical_key,
    draft.art_color, draft.art_ink, draft.art_motif, draft.audio_path, draft.cover_path, draft.preview_start_sec,
    draft.preview_length_sec, draft.post_id, draft.free_download, draft.offers_enabled, draft.bulk_buy,
    draft.bulk_free, case when publish then statement_timestamp() end)
  on conflict (id) do update set
    status = excluded.status, title = excluded.title, description = excluded.description, genre = excluded.genre,
    moods = excluded.moods, tags = excluded.tags, contents = excluded.contents, bpm = excluded.bpm,
    musical_key = excluded.musical_key, art_color = excluded.art_color, art_ink = excluded.art_ink,
    art_motif = excluded.art_motif, audio_path = excluded.audio_path, cover_path = excluded.cover_path,
    preview_start_sec = excluded.preview_start_sec, preview_length_sec = excluded.preview_length_sec,
    post_id = excluded.post_id, free_download = excluded.free_download, offers_enabled = excluded.offers_enabled,
    bulk_buy = excluded.bulk_buy, bulk_free = excluded.bulk_free,
    -- The first publication date stands, so editing a listing never moves it to the top of the Shop.
    published_at = coalesce(l.published_at, excluded.published_at), updated_at = statement_timestamp()
  returning l.* into saved;

  allowed := case saved.type when 'beat' then array['basic', 'premium', 'trackout', 'unlimited', 'exclusive']
    when 'service' then array['basic', 'standard', 'premium'] else array['standard'] end;
  if exists (select from jsonb_array_elements(listing -> 'options') item
      where not coalesce(item ->> 'id' = any (allowed), false)
        or (saved.type = 'beat' and (coalesce(jsonb_typeof(item -> 'terms'), '') <> 'object'
          or coalesce(jsonb_typeof(item -> 'files'), '') <> 'array' or item -> 'files' = '[]'::jsonb))
        or (saved.type = 'service' and item ->> 'deliveryDays' is null)) then
    raise invalid_parameter_value using message = 'invalid_option';
  end if;
  delete from public.listing_options o where o.listing_id = target;
  insert into public.listing_options (listing_id, option_key, name, enabled, price_cents, files, terms,
    delivery_days, revisions, includes, position)
  select target, item ->> 'id', btrim(item ->> 'name'), coalesce((item ->> 'enabled')::boolean, true),
    (item ->> 'priceCents')::integer,
    array(select jsonb_array_elements_text(coalesce(nullif(item -> 'files', 'null'), '[]'))),
    nullif(item -> 'terms', 'null'), (item ->> 'deliveryDays')::smallint, (item ->> 'revisions')::smallint,
    array(select jsonb_array_elements_text(coalesce(nullif(item -> 'includes', 'null'), '[]'))), ordinal
  from jsonb_array_elements(listing -> 'options') with ordinality entry(item, ordinal);

  if publish then perform private.require_sellable_v1(target); end if;
  return private.listing_json_v1(saved);
exception
  when check_violation or not_null_violation or unique_violation or invalid_text_representation
    or numeric_value_out_of_range or foreign_key_violation then
    raise invalid_parameter_value using message = 'invalid_listing';
end;
$$;

create function private.set_listing_status_v1(target uuid, next_status text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  saved public.listings;
begin
  perform private.sandbox_require_tester_v1();
  select * into saved from public.listings l where l.id = target and l.seller_id = auth.uid()
    and l.removed_at is null for update;
  if not found then raise no_data_found using message = 'not_found'; end if;
  if saved.status = 'sold' then raise invalid_parameter_value using message = 'listing_sold'; end if;
  if next_status is null or next_status not in ('draft', 'published', 'archived') then
    raise invalid_parameter_value using message = 'invalid_listing';
  end if;
  if next_status = 'published' then perform private.require_sellable_v1(target); end if;
  update public.listings l set status = next_status, updated_at = statement_timestamp(),
    published_at = case when next_status = 'published' then coalesce(l.published_at, statement_timestamp()) else l.published_at end
  where l.id = target returning l.* into saved;
  return private.listing_json_v1(saved);
end;
$$;

create function public.save_listing_v1(listing jsonb, publish boolean)
returns jsonb language sql volatile security invoker set search_path = ''
return private.save_listing_v1(listing, publish);

create function public.set_listing_status_v1(listing_id uuid, status text)
returns jsonb language sql volatile security invoker set search_path = ''
return private.set_listing_status_v1(listing_id, status);

-- 7. Function privileges ---------------------------------------------------------------------

revoke all on function private.post_feed_counts_v1(public.sandbox_posts),
  private.post_media_json_v1(public.sandbox_posts, text), private.profile_feed_counts_v1(uuid),
  private.listing_plays_v1(uuid), private.require_sellable_v1(uuid),
  private.listing_visible_v1(public.listings, boolean), private.listing_json_v1(public.listings),
  private.profile_json_v1(public.profiles), private.read_cursor_v1(text, text),
  private.write_cursor_v1(text, timestamptz, uuid),
  private.listing_page_v1(uuid, text, boolean, text, integer),
  private.save_listing_v1(jsonb, boolean), private.set_listing_status_v1(uuid, text),
  public.list_listings_v1(uuid, text, text, integer), public.list_my_listings_v1(text, integer),
  public.get_listing_v1(uuid), public.get_profile_v1(uuid), public.list_profile_posts_v1(uuid, text, integer),
  public.save_listing_v1(jsonb, boolean), public.set_listing_status_v1(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function private.listing_visible_v1(public.listings, boolean),
  private.listing_json_v1(public.listings), private.profile_json_v1(public.profiles),
  private.read_cursor_v1(text, text), private.write_cursor_v1(text, timestamptz, uuid),
  private.listing_page_v1(uuid, text, boolean, text, integer),
  private.save_listing_v1(jsonb, boolean), private.set_listing_status_v1(uuid, text),
  public.list_listings_v1(uuid, text, text, integer), public.list_my_listings_v1(text, integer),
  public.get_listing_v1(uuid), public.get_profile_v1(uuid), public.list_profile_posts_v1(uuid, text, integer),
  public.save_listing_v1(jsonb, boolean), public.set_listing_status_v1(uuid, text)
  to authenticated;
