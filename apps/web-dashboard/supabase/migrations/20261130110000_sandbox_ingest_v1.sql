create table if not exists private.sandbox_ingest_config (
  singleton boolean primary key default true check (singleton),
  audio_bytes integer not null default 8388608 check (audio_bytes > 0),
  cover_bytes integer not null default 2097152 check (cover_bytes > 0),
  beat_seconds integer not null default 90 check (beat_seconds > 0),
  demo_seconds integer not null default 60 check (demo_seconds > 0),
  cover_edge_pixels integer not null default 2048 check (cover_edge_pixels > 0),
  uploads_per_hour integer not null default 12 check (uploads_per_hour > 0),
  bytes_per_day bigint not null default 33554432 check (bytes_per_day > 0),
  in_flight integer not null default 3 check (in_flight > 0),
  upload_ttl_seconds integer not null default 600 check (upload_ttl_seconds > 0),
  attempt_seconds integer not null default 120 check (attempt_seconds >= 120)
);
insert into private.sandbox_ingest_config default values on conflict do nothing;
alter table private.sandbox_ingest_config enable row level security;
revoke all on private.sandbox_ingest_config from public, anon, authenticated, service_role;

create or replace function private.sandbox_sync_ingest_caps_v1()
returns trigger language plpgsql set search_path = '' as $$
begin
  update storage.buckets set file_size_limit = new.audio_bytes,
    allowed_mime_types = array['audio/wav', 'audio/mpeg', 'audio/mp4'] where id = 'sandbox-audio';
  update storage.buckets set file_size_limit = new.cover_bytes,
    allowed_mime_types = array['image/jpeg', 'image/png'] where id = 'sandbox-covers';
  return new;
end;
$$;
revoke all on function private.sandbox_sync_ingest_caps_v1() from public, anon, authenticated, service_role;
drop trigger if exists sandbox_sync_ingest_caps on private.sandbox_ingest_config;
create trigger sandbox_sync_ingest_caps after insert or update on private.sandbox_ingest_config
  for each row execute function private.sandbox_sync_ingest_caps_v1();
update private.sandbox_ingest_config set singleton = true;

-- The tester API cannot transfer bytes around the trusted worker. Preserve
-- the signed-read and immutability policies from #18.
drop policy if exists sandbox_media_upload on storage.objects;
drop policy if exists sandbox_ingest_upload_guard on storage.objects;
create policy sandbox_ingest_upload_guard on storage.objects as restrictive for insert to anon, authenticated
  with check (bucket_id not in ('sandbox-audio', 'sandbox-covers'));

create table if not exists private.sandbox_uploads (
  owner_id uuid not null,
  id uuid not null,
  path text not null unique,
  invite_id uuid not null,
  session_id uuid not null,
  kind text not null check (kind in ('beat', 'demo')),
  bucket text not null check (bucket in ('sandbox-audio', 'sandbox-covers')),
  content_type text not null,
  bytes integer not null check (bytes > 0),
  reserved_at timestamptz not null,
  expires_at timestamptz not null,
  attempt uuid,
  attempt_until timestamptz,
  result jsonb,
  primary key (owner_id, id)
);
alter table private.sandbox_uploads enable row level security;
revoke all on private.sandbox_uploads from public, anon, authenticated, service_role;
create index if not exists sandbox_uploads_budget_idx
  on private.sandbox_uploads (owner_id, reserved_at);

alter table private.sandbox_media
  add column if not exists object_id uuid,
  add column if not exists object_version text,
  add column if not exists codec text,
  add column if not exists width integer,
  add column if not exists height integer,
  add column if not exists sha256 text;
-- Keep the legacy shape and allow the owner to raise the configurable caps.
alter table private.sandbox_media drop constraint if exists sandbox_media_check1;
alter table private.sandbox_media drop constraint if exists sandbox_media_ingest_shape;
alter table private.sandbox_media add constraint sandbox_media_ingest_shape check (
  bytes > 0 and (
    (bucket = 'sandbox-audio' and content_type in ('audio/wav', 'audio/mpeg', 'audio/mp4')
      and duration_sec > 0 and duration_sec < 'Infinity'::numeric and duration_sec is not null)
    or (bucket = 'sandbox-covers' and content_type in ('image/jpeg', 'image/png', 'image/webp')
      and duration_sec is null)
  ) and (
    (object_id is null and object_version is null and codec is null and sha256 is null
      and width is null and height is null)
    or (object_id is not null and object_version is not null and codec is not null
      and sha256 is not null and sha256 collate "C" ~ '^[0-9a-f]{64}$'
      and ((bucket = 'sandbox-audio' and width is null and height is null)
        or (bucket = 'sandbox-covers' and width is not null and height is not null
          and width > 0 and height > 0)))
  )
);

create or replace function private.sandbox_check_post_media_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  caps private.sandbox_ingest_config;
begin
  select * into strict caps from private.sandbox_ingest_config;
  if not exists (
    select from private.sandbox_media m join storage.objects o on o.bucket_id = m.bucket and o.name = m.path
    where m.path = new.audio_path and m.bucket = 'sandbox-audio' and m.owner_id = new.author_id
      and m.duration_sec <= case new.kind when 'beat' then caps.beat_seconds else caps.demo_seconds end
      and m.bytes <= caps.audio_bytes
      and (case when m.object_id is null then o.owner_id = m.owner_id::text
           else o.id = m.object_id and o.version = m.object_version end)
      and o.metadata ->> 'mimetype' = m.content_type and o.metadata ->> 'size' = m.bytes::text
      and o.metadata ->> 'cacheControl' = 'max-age=0'
  ) or (new.cover_path is not null and not exists (
    select from private.sandbox_media m join storage.objects o on o.bucket_id = m.bucket and o.name = m.path
    where m.path = new.cover_path and m.bucket = 'sandbox-covers' and m.owner_id = new.author_id
      and m.bytes <= caps.cover_bytes
      and (case when m.object_id is null then o.owner_id = m.owner_id::text
           else o.id = m.object_id and o.version = m.object_version
                and greatest(m.width, m.height) <= caps.cover_edge_pixels end)
      and o.metadata ->> 'mimetype' = m.content_type and o.metadata ->> 'size' = m.bytes::text
      and o.metadata ->> 'cacheControl' = 'max-age=0'
  )) then
    raise check_violation using message = 'Post requires verified media owned by its author within the limits';
  end if;
  return new;
end;
$$;

create or replace function private.sandbox_reserve_upload_v1(
  upload_id uuid, post_kind text, filename text, mime text, size_bytes integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  caps private.sandbox_ingest_config;
  upload private.sandbox_uploads;
  file_bucket text;
  object_path text;
  expected_type text;
  booked_at timestamptz;
  retry_at timestamptz;
  blocked_until timestamptz;
begin
  perform private.sandbox_require_tester_v1();
  if not exists (select from public.profiles where id = actor) then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  if upload_id is null or post_kind is null or post_kind not in ('beat', 'demo')
    or filename is null or filename collate "C" !~ '^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,254}$'
    or size_bytes is null or size_bytes < 1 then
    return jsonb_build_object('code', 'invalid_media');
  end if;
  expected_type := case substring(lower(filename) from '\.([a-z0-9]+)$')
    when 'wav' then 'audio/wav' when 'mp3' then 'audio/mpeg' when 'm4a' then 'audio/mp4'
    when 'jpg' then 'image/jpeg' when 'jpeg' then 'image/jpeg' when 'png' then 'image/png' end;
  if expected_type is null or mime is distinct from expected_type then
    return jsonb_build_object('code', 'unsupported_media');
  end if;
  file_bucket := case when mime like 'audio/%' then 'sandbox-audio' else 'sandbox-covers' end;
  object_path := actor::text || '/' || filename;

  -- Serialize admission for one account, including simultaneous retries.
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 40));
  perform private.sandbox_require_tester_v1();
  booked_at := clock_timestamp();
  select * into strict caps from private.sandbox_ingest_config;
  select * into upload from private.sandbox_uploads where owner_id = actor and id = upload_id;
  if found then
    if (upload.path, upload.kind, upload.content_type, upload.bytes)
        is distinct from (object_path, post_kind, mime, size_bytes) then
      return jsonb_build_object('code', 'invalid_media');
    end if;
    if upload.result is not null then return upload.result; end if;
    if upload.expires_at <= booked_at then return jsonb_build_object('code', 'upload_expired'); end if;
    return jsonb_build_object('owner', actor);
  end if;
  if size_bytes > (case when file_bucket = 'sandbox-audio' then caps.audio_bytes else caps.cover_bytes end)
    or size_bytes > caps.bytes_per_day then
    return jsonb_build_object('code', 'too_large');
  end if;
  if exists (select from private.sandbox_media where path = object_path)
    or exists (select from private.sandbox_uploads where path = object_path) then
    return jsonb_build_object('code', 'invalid_media');
  end if;

  select reserved_at + interval '1 hour' into retry_at
  from private.sandbox_uploads
  where owner_id = actor and reserved_at > booked_at - interval '1 hour'
  order by reserved_at desc offset (caps.uploads_per_hour - 1) limit 1;

  select max(reserved_at) + interval '24 hours' into blocked_until
  from (
    select reserved_at, sum(bytes) over (order by reserved_at desc, id) as remaining
    from private.sandbox_uploads where owner_id = actor and reserved_at > booked_at - interval '24 hours'
  ) usage
  where usage.remaining + size_bytes > caps.bytes_per_day;
  retry_at := greatest(retry_at, blocked_until);

  select expires_at into blocked_until
  from private.sandbox_uploads
  where owner_id = actor and result is null and expires_at > booked_at
  order by expires_at desc offset (caps.in_flight - 1) limit 1;
  retry_at := greatest(retry_at, blocked_until);
  if retry_at is not null then
    return jsonb_build_object('code', 'rate_limited',
      'retry_after', greatest(1, ceil(extract(epoch from retry_at - booked_at))));
  end if;

  insert into private.sandbox_uploads
    (owner_id, id, path, invite_id, session_id, kind, bucket, content_type, bytes, reserved_at, expires_at)
  values (actor, upload_id, object_path, (auth.jwt() ->> 'sandbox_invite_id')::uuid,
    (auth.jwt() ->> 'session_id')::uuid, post_kind, file_bucket, mime, size_bytes, booked_at,
    booked_at + make_interval(secs => caps.upload_ttl_seconds));
  return jsonb_build_object('owner', actor);
end;
$$;
revoke all on function private.sandbox_reserve_upload_v1(uuid, text, text, text, integer) from public, anon, authenticated, service_role;
grant execute on function private.sandbox_reserve_upload_v1(uuid, text, text, text, integer) to authenticated;

create or replace function public.reserve_sandbox_upload_v1(
  upload_id uuid, post_kind text, filename text, mime text, size_bytes integer
) returns jsonb language sql security invoker set search_path = '' as $$
  select private.sandbox_reserve_upload_v1(upload_id, post_kind, filename, mime, size_bytes);
$$;
revoke all on function public.reserve_sandbox_upload_v1(uuid, text, text, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.reserve_sandbox_upload_v1(uuid, text, text, text, integer) to authenticated;

create or replace function public.claim_sandbox_upload_v1(actor uuid, upload_id uuid, attempt_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  upload private.sandbox_uploads;
  caps private.sandbox_ingest_config;
  claimed_at timestamptz;
begin
  select * into upload from private.sandbox_uploads where owner_id = actor and id = upload_id for update;
  if not found then return jsonb_build_object('code', 'upload_expired'); end if;
  if upload.result is not null then return upload.result; end if;
  claimed_at := clock_timestamp();
  if upload.expires_at <= claimed_at then return jsonb_build_object('code', 'upload_expired'); end if;
  if upload.attempt_until > claimed_at then
    return jsonb_build_object('code', 'rate_limited', 'retry_after',
      greatest(1, ceil(extract(epoch from least(upload.attempt_until, upload.expires_at) - claimed_at))));
  end if;
  select * into strict caps from private.sandbox_ingest_config;
  update private.sandbox_uploads set attempt = attempt_id,
    attempt_until = claimed_at + make_interval(secs => caps.attempt_seconds)
    where owner_id = actor and id = upload_id;
  return jsonb_build_object('bucket', upload.bucket, 'path', upload.path,
    'max_bytes', case when upload.bucket = 'sandbox-audio' then caps.audio_bytes else caps.cover_bytes end,
    'max_seconds', case when upload.kind = 'beat' then caps.beat_seconds else caps.demo_seconds end,
    'max_edge', caps.cover_edge_pixels);
end;
$$;
revoke all on function public.claim_sandbox_upload_v1(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.claim_sandbox_upload_v1(uuid, uuid, uuid) to service_role;

-- Only the probe can commit a result. A successful row binds the verified
-- bytes to the exact Storage object version and original account grant.
create or replace function public.finish_sandbox_upload_v1(
  actor uuid, upload_id uuid, attempt_id uuid, outcome jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  upload private.sandbox_uploads;
  caps private.sandbox_ingest_config;
  object_row storage.objects;
  result_json jsonb;
  media_duration numeric := (outcome ->> 'durationSec')::numeric;
  media_width integer := (outcome ->> 'width')::integer;
  media_height integer := (outcome ->> 'height')::integer;
begin
  select * into upload from private.sandbox_uploads where owner_id = actor and id = upload_id for update;
  if upload.result is not null then return upload.result; end if;
  if not found or upload.attempt is distinct from attempt_id or upload.attempt_until <= clock_timestamp()
    or upload.expires_at <= clock_timestamp() then
    return jsonb_build_object('code', 'upload_expired');
  end if;
  if outcome is null then
    update private.sandbox_uploads set attempt = null, attempt_until = null where owner_id = actor and id = upload_id;
    return null;
  end if;
  perform from public.beta_invites where id = upload.invite_id for share;

  select * into strict caps from private.sandbox_ingest_config;
  if not exists (
    select from public.beta_invites i
    join auth.users u on lower(u.email) = lower(btrim(i.email))
    join auth.sessions s on s.user_id = u.id and s.id = upload.session_id
    join public.profiles p on p.id = u.id
    where u.id = actor and u.email_confirmed_at is not null and not u.is_anonymous
      and (u.banned_until is null or u.banned_until <= now())
      and i.id = upload.invite_id and i.status in ('pending', 'sent', 'accepted')
      and s.created_at >= i.access_since
  ) then
    result_json := jsonb_build_object('code', 'forbidden');
  elsif outcome ? 'code' then
    result_json := outcome;
  elsif upload.bytes > (case when upload.bucket = 'sandbox-audio' then caps.audio_bytes else caps.cover_bytes end) then
    result_json := jsonb_build_object('code', 'too_large');
  elsif media_duration > (case when upload.kind = 'beat' then caps.beat_seconds else caps.demo_seconds end) then
    result_json := jsonb_build_object('code', 'too_long');
  elsif greatest(media_width, media_height) > caps.cover_edge_pixels then
    result_json := jsonb_build_object('code', 'invalid_media');
  else
    select * into strict object_row from storage.objects
    where bucket_id = upload.bucket and name = upload.path
      and metadata ->> 'size' = upload.bytes::text
      and metadata ->> 'mimetype' = upload.content_type and metadata ->> 'cacheControl' = 'max-age=0'
      and trim(both '"' from metadata ->> 'eTag') = outcome ->> 'etag'
      and version is not null;
    insert into private.sandbox_media
      (path, owner_id, bucket, content_type, bytes, duration_sec, object_id, object_version, codec, width, height, sha256)
    values (upload.path, actor, upload.bucket, upload.content_type, upload.bytes, media_duration,
      object_row.id, object_row.version, outcome ->> 'codec', media_width, media_height, outcome ->> 'sha256');
    result_json := jsonb_build_object('media', jsonb_build_object(
      'path', upload.path, 'url', null, 'contentType', upload.content_type,
      'bytes', upload.bytes, 'durationSec', media_duration
    ));
  end if;
  update private.sandbox_uploads set result = result_json, attempt = null, attempt_until = null
    where owner_id = actor and id = upload_id;
  return result_json;
end;
$$;
revoke all on function public.finish_sandbox_upload_v1(uuid, uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.finish_sandbox_upload_v1(uuid, uuid, uuid, jsonb) to service_role;

create or replace function public.sweep_sandbox_uploads_v1()
returns table(bucket text, path text) language sql security definer set search_path = '' as $$
  select u.bucket, u.path from private.sandbox_uploads u
  join storage.objects o on o.bucket_id = u.bucket and o.name = u.path
  where (u.result ? 'code' or (u.result is null and u.expires_at <= now()))
    and (u.attempt_until is null or u.attempt_until <= now())
    and not exists (select from private.sandbox_media m where m.path = u.path)
  order by u.expires_at, u.path limit 100;
$$;
revoke all on function public.sweep_sandbox_uploads_v1() from public, anon, authenticated, service_role;
grant execute on function public.sweep_sandbox_uploads_v1() to service_role;
