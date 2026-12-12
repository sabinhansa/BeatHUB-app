-- Supabase Storage owns the bytes. The private manifest contains verified media
-- metadata written by trusted ingest (the deterministic M1 seed).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('sandbox-audio', 'sandbox-audio', false, 8388608, array['audio/wav', 'audio/mpeg', 'audio/mp4']),
  ('sandbox-covers', 'sandbox-covers', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists private.sandbox_media (
  path text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  bucket text not null check (bucket in ('sandbox-audio', 'sandbox-covers')),
  content_type text not null,
  bytes integer not null,
  duration_sec numeric,
  check (split_part(path, '/', 1) = owner_id::text
    and substring(path from 38) collate "C" ~ '^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,254}$'
    and substring(path from 37 for 1) = '/'),
  check ((bucket = 'sandbox-audio' and content_type in ('audio/wav', 'audio/mpeg', 'audio/mp4')
      and bytes between 1 and 8388608 and duration_sec is not null and duration_sec > 0 and duration_sec <= 90)
    or (bucket = 'sandbox-covers' and content_type in ('image/jpeg', 'image/png', 'image/webp')
      and bytes between 1 and 2097152 and duration_sec is null))
);
alter table private.sandbox_media enable row level security;
revoke all on private.sandbox_media from public, anon, authenticated, service_role;

create table if not exists public.sandbox_posts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('beat', 'demo')),
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  caption text,
  created_at timestamptz not null default statement_timestamp() check (isfinite(created_at)),
  audio_path text not null references private.sandbox_media(path),
  cover_path text references private.sandbox_media(path),
  bpm numeric,
  musical_key text,
  genre text,
  mood text,
  tags text[],
  beat_id uuid,
  beat_kind text generated always as ('beat') stored,
  unique (id, kind),
  foreign key (beat_id, beat_kind) references public.sandbox_posts(id, kind),
  check (
    (kind = 'beat' and beat_id is null and bpm is not null and bpm > 0 and bpm < 'Infinity'::numeric
      and genre is not null and mood is not null and tags is not null and array_position(tags, null) is null)
    or (kind = 'demo' and beat_id is not null and bpm is null and musical_key is null
      and genre is null and mood is null and tags is null)
  )
);
create index if not exists sandbox_posts_recent_idx on public.sandbox_posts (created_at desc, id desc);
create index if not exists sandbox_posts_kind_recent_idx on public.sandbox_posts (kind, created_at desc, id desc);
create index if not exists sandbox_posts_parent_recent_idx on public.sandbox_posts (beat_id, created_at desc, id desc)
  where beat_id is not null;
create index if not exists sandbox_posts_audio_idx on public.sandbox_posts (audio_path);
create index if not exists sandbox_posts_cover_idx on public.sandbox_posts (cover_path) where cover_path is not null;

create or replace function private.sandbox_check_post_media_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select from private.sandbox_media m join storage.objects o on o.bucket_id = m.bucket and o.name = m.path
    where m.path = new.audio_path and m.bucket = 'sandbox-audio' and m.owner_id = new.author_id
      and m.duration_sec <= case new.kind when 'beat' then 90 else 60 end
      and o.owner_id = m.owner_id::text and o.metadata ->> 'mimetype' = m.content_type
      and o.metadata ->> 'size' = m.bytes::text and o.metadata ->> 'cacheControl' = 'max-age=0'
  ) or (new.cover_path is not null and not exists (
    select from private.sandbox_media m join storage.objects o on o.bucket_id = m.bucket and o.name = m.path
    where m.path = new.cover_path and m.bucket = 'sandbox-covers' and m.owner_id = new.author_id
      and o.owner_id = m.owner_id::text and o.metadata ->> 'mimetype' = m.content_type
      and o.metadata ->> 'size' = m.bytes::text and o.metadata ->> 'cacheControl' = 'max-age=0'
  )) then
    raise check_violation using message = 'Post requires verified media owned by its author within the duration limit';
  end if;
  return new;
end;
$$;
revoke all on function private.sandbox_check_post_media_v1() from public, anon, authenticated, service_role;
drop trigger if exists sandbox_check_post_media on public.sandbox_posts;
create trigger sandbox_check_post_media before insert or update of author_id, kind, audio_path, cover_path
  on public.sandbox_posts for each row execute function private.sandbox_check_post_media_v1();

alter table public.sandbox_posts enable row level security;
revoke all on public.sandbox_posts from public, anon, authenticated, service_role;
grant select, delete on public.sandbox_posts to authenticated;
grant insert (kind, author_id, title, caption, audio_path, cover_path, bpm, musical_key, genre, mood, tags, beat_id),
  update (title, caption, audio_path, cover_path, bpm, musical_key, genre, mood, tags)
  on public.sandbox_posts to authenticated;
drop policy if exists sandbox_post_read on public.sandbox_posts;
create policy sandbox_post_read on public.sandbox_posts for select to authenticated
  using ((select private.sandbox_access_error_v1()) is null);
drop policy if exists sandbox_post_write on public.sandbox_posts;
create policy sandbox_post_write on public.sandbox_posts for all to authenticated
  using (author_id = (select auth.uid()) and (select private.sandbox_access_error_v1()) is null)
  with check (author_id = (select auth.uid()) and (select private.sandbox_access_error_v1()) is null);

-- Per-kind write surfaces share one globally unique post ID and one RLS model.
create or replace view public.beats with (security_invoker = true) as
  select id, author_id, title, caption, created_at, audio_path, cover_path, bpm, musical_key, genre, mood, tags, kind
  from public.sandbox_posts where kind = 'beat' with local check option;
create or replace view public.demos with (security_invoker = true) as
  select id, author_id, title, caption, created_at, audio_path, cover_path, beat_id, kind
  from public.sandbox_posts where kind = 'demo' with local check option;
alter view public.beats alter column kind set default 'beat';
alter view public.demos alter column kind set default 'demo';
revoke all on public.beats, public.demos from public, anon, authenticated, service_role;
grant select, delete on public.beats, public.demos to authenticated;
grant insert (author_id, title, caption, audio_path, cover_path, bpm, musical_key, genre, mood, tags),
  update (title, caption, audio_path, cover_path, bpm, musical_key, genre, mood, tags)
  on public.beats to authenticated;
grant insert (author_id, title, caption, audio_path, cover_path, beat_id),
  update (title, caption, audio_path, cover_path) on public.demos to authenticated;

-- M1 seeds engagement for the read contract. Mutation APIs belong to M2.
create table if not exists private.sandbox_post_reactions (
  post_id uuid not null references public.sandbox_posts(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('like', 'save')),
  primary key (post_id, profile_id, kind)
);
alter table private.sandbox_post_reactions enable row level security;
revoke all on private.sandbox_post_reactions from public, anon, authenticated, service_role;

-- A Storage URL alone carries no access. Its signature binds it to the caller's
-- Auth session, and Storage RLS rechecks that session's live membership.
create table if not exists private.sandbox_media_signing_key (
  singleton boolean primary key default true check (singleton),
  secret bytea not null default extensions.gen_random_bytes(32)
);
alter table private.sandbox_media_signing_key enable row level security;
revoke all on private.sandbox_media_signing_key from public, anon, authenticated, service_role;
insert into private.sandbox_media_signing_key (singleton) values (true) on conflict do nothing;

create or replace function private.sandbox_media_signature_v1(bucket text, path text, expires text)
returns text language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(convert_to(
    jsonb_build_array('beathub-media-v1', auth.uid(), auth.jwt() ->> 'session_id', bucket, path, expires)::text,
    'UTF8'), secret, 'sha256'), 'hex')
  from private.sandbox_media_signing_key;
$$;
revoke all on function private.sandbox_media_signature_v1(text, text, text)
  from public, anon, authenticated, service_role;

create or replace function private.sandbox_storage_read_v1(bucket text, path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    storage.allow_only_operation('object.get_authenticated')
    and auth.uid() is not null and auth.jwt() ->> 'session_id' is not null
    and private.sandbox_access_error_v1() is null
    and signed[1]::bigint > floor(extract(epoch from statement_timestamp()))
    and signed[2] = private.sandbox_media_signature_v1(bucket, path, signed[1])
    and exists (
      select from private.sandbox_media m where m.bucket = $1 and m.path = $2
        and (exists (select from public.sandbox_posts p where p.audio_path = m.path)
          or exists (select from public.sandbox_posts p where p.cover_path = m.path))
    ), false)
  from (select regexp_match(current_setting('request.path', true),
    '[?]bh_exp=([0-9]{1,12})&bh_sig=([0-9a-f]{64})$') as signed) ticket;
$$;
revoke all on function private.sandbox_storage_read_v1(text, text) from public, anon, authenticated, service_role;
grant execute on function private.sandbox_storage_read_v1(text, text) to authenticated;

drop policy if exists sandbox_media_read on storage.objects;
create policy sandbox_media_read on storage.objects for select to authenticated
  using (bucket_id in ('sandbox-audio', 'sandbox-covers'));
drop policy if exists sandbox_media_read_guard on storage.objects;
create policy sandbox_media_read_guard on storage.objects as restrictive for select to authenticated
  using (bucket_id not in ('sandbox-audio', 'sandbox-covers') or private.sandbox_storage_read_v1(bucket_id, name));

drop policy if exists sandbox_media_upload on storage.objects;
create policy sandbox_media_upload on storage.objects for insert to authenticated
  with check (bucket_id in ('sandbox-audio', 'sandbox-covers')
    and storage.allow_only_operation('object.upload')
    and (select private.sandbox_access_error_v1()) is null
    and owner_id = (select auth.uid())::text
    and split_part(name, '/', 1) = owner_id and substring(name from 37 for 1) = '/'
    and substring(name from 38) collate "C" ~ '^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,254}$');
drop policy if exists sandbox_media_immutable_update on storage.objects;
create policy sandbox_media_immutable_update on storage.objects as restrictive for update to authenticated
  using (bucket_id not in ('sandbox-audio', 'sandbox-covers'))
  with check (bucket_id not in ('sandbox-audio', 'sandbox-covers'));
drop policy if exists sandbox_media_immutable_delete on storage.objects;
create policy sandbox_media_immutable_delete on storage.objects as restrictive for delete to authenticated
  using (bucket_id not in ('sandbox-audio', 'sandbox-covers'));

create or replace function private.sandbox_require_tester_v1()
returns void language plpgsql stable security invoker set search_path = '' as $$
declare
  denial text := private.sandbox_access_error_v1();
begin
  if denial is not null then
    raise insufficient_privilege using message = denial;
  end if;
end;
$$;

create or replace function private.sandbox_media_ref_v1(media private.sandbox_media, expires text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when media.path is not null then jsonb_build_object(
    'path', media.path,
    'url', case when exists (
      select from storage.objects o where o.bucket_id = media.bucket and o.name = media.path
    ) then '/storage/v1/object/authenticated/' || media.bucket || '/' || media.path
      || '?bh_exp=' || expires || '&bh_sig=' || private.sandbox_media_signature_v1(media.bucket, media.path, expires) end,
    'contentType', media.content_type, 'bytes', media.bytes, 'durationSec', media.duration_sec
  ) end;
$$;

create or replace function private.sandbox_post_json_v1(post public.sandbox_posts)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'kind', p.kind, 'title', p.title, 'caption', p.caption,
    'createdAt', to_char(p.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'author', jsonb_build_object('id', author.id, 'handle', author.handle,
      'displayName', author.display_name, 'avatar', author.avatar),
    'audio', private.sandbox_media_ref_v1(audio, ttl.expires),
    'cover', private.sandbox_media_ref_v1(cover, ttl.expires),
    'counts', jsonb_build_object('likes', reaction.likes, 'saves', reaction.saves,
      'demos', (select count(*) from public.sandbox_posts child where child.beat_id = p.id)),
    'viewer', jsonb_build_object('liked', reaction.liked, 'saved', reaction.saved)
  ) || case p.kind when 'beat' then jsonb_build_object(
    'bpm', p.bpm, 'musicalKey', p.musical_key, 'genre', p.genre, 'mood', p.mood, 'tags', p.tags
  ) else jsonb_build_object('beatId', p.beat_id) end
  from public.sandbox_posts p
  join public.profiles author on author.id = p.author_id
  join private.sandbox_media audio on audio.path = p.audio_path
  left join private.sandbox_media cover on cover.path = p.cover_path
  cross join (select (floor(extract(epoch from statement_timestamp()))::bigint + 60)::text as expires) ttl
  cross join lateral (
    select count(*) filter (where kind = 'like') as likes, count(*) filter (where kind = 'save') as saves,
      coalesce(bool_or(profile_id = auth.uid()) filter (where kind = 'like'), false) as liked,
      coalesce(bool_or(profile_id = auth.uid()) filter (where kind = 'save'), false) as saved
    from private.sandbox_post_reactions where post_id = p.id
  ) reaction
  where p.id = post.id and (select private.sandbox_access_error_v1()) is null;
$$;

create or replace function private.sandbox_post_page_v1(lane text, parent uuid, cursor text, page_limit integer)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  cursor_fields text[];
  cursor_time timestamptz;
  cursor_id uuid;
begin
  perform private.sandbox_require_tester_v1();
  if lane is null or lane not in ('for_you', 'beats', 'demos') or page_limit is null or page_limit not between 1 and 50 then
    raise no_data_found using message = 'not_found';
  end if;
  if cursor is not null then
    cursor_fields := regexp_match(cursor,
      '^v1[|]([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{6}Z)[|]([0-9a-f-]{36})$');
    if cursor_fields is null then raise no_data_found using message = 'not_found'; end if;
    begin
      cursor_time := cursor_fields[1]::timestamptz;
      cursor_id := cursor_fields[2]::uuid;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
      raise no_data_found using message = 'not_found';
    end;
  end if;

  return (
    with candidates as materialized (
      select p as post, p.id, p.created_at from public.sandbox_posts p
      where (lane = 'for_you' or p.kind = case lane when 'beats' then 'beat' else 'demo' end)
        and (parent is null or p.beat_id = parent)
        and (cursor_time is null or (p.created_at, p.id) < (cursor_time, cursor_id))
      order by p.created_at desc, p.id desc limit page_limit + 1
    ), page as (
      select * from candidates order by created_at desc, id desc limit page_limit
    )
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(private.sandbox_post_json_v1(post) order by created_at desc, id desc)
        from page), '[]'::jsonb),
      'nextCursor', case when (select count(*) from candidates) > page_limit then (
        select 'v1|' || to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || id
        from page order by created_at, id limit 1
      ) end
    )
  );
end;
$$;

create or replace function public.list_posts_v1(lane text, cursor text default null, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
return private.sandbox_post_page_v1(lane, null, cursor, page_limit);

create or replace function public.get_post_v1(post_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  result jsonb;
begin
  perform private.sandbox_require_tester_v1();
  select private.sandbox_post_json_v1(p) into result from public.sandbox_posts p where p.id = post_id;
  if result is null then raise no_data_found using message = 'not_found'; end if;
  return result;
end;
$$;

create or replace function public.list_demos_for_beat_v1(beat_id uuid, cursor text default null, page_limit integer default 20)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  if not exists (select from public.beats b where b.id = list_demos_for_beat_v1.beat_id) then
    raise no_data_found using message = 'not_found';
  end if;
  return private.sandbox_post_page_v1('demos', beat_id, cursor, page_limit);
end;
$$;

revoke all on function private.sandbox_media_ref_v1(private.sandbox_media, text),
  private.sandbox_post_json_v1(public.sandbox_posts), private.sandbox_post_page_v1(text, uuid, text, integer),
  private.sandbox_require_tester_v1(), public.list_posts_v1(text, text, integer),
  public.get_post_v1(uuid), public.list_demos_for_beat_v1(uuid, text, integer)
  from public, anon, authenticated, service_role;
grant usage on schema private to authenticated;
grant execute on function private.sandbox_post_json_v1(public.sandbox_posts),
  private.sandbox_post_page_v1(text, uuid, text, integer), private.sandbox_require_tester_v1(),
  public.list_posts_v1(text, text, integer), public.get_post_v1(uuid), public.list_demos_for_beat_v1(uuid, text, integer)
  to authenticated;
