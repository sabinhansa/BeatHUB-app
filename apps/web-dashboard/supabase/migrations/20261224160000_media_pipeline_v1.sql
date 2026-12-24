-- Processed uploads: full beat files with a cut preview, recorded takes, videos and photos.
-- The trusted worker is the only writer. Contract: docs/media-pipeline.md.

-- 1. Limits ----------------------------------------------------------------------------------

alter table private.sandbox_ingest_config
  -- 50 MiB is also the largest object a free hosted Supabase project accepts.
  add column master_bytes integer not null default 52428800 check (master_bytes > 0),
  add column master_seconds integer not null default 900 check (master_seconds > 0),
  add column take_bytes integer not null default 16777216 check (take_bytes > 0),
  add column video_bytes integer not null default 52428800 check (video_bytes > 0),
  add column video_seconds integer not null default 60 check (video_seconds > 0),
  add column photo_bytes integer not null default 15728640 check (photo_bytes > 0),
  add column jobs_per_hour integer not null default 40 check (jobs_per_hour > 0),
  add column job_bytes_per_day bigint not null default 524288000 check (job_bytes_per_day > 0),
  add column jobs_in_flight integer not null default 3 check (jobs_in_flight > 0),
  add column job_ttl_seconds integer not null default 1800 check (job_ttl_seconds > 0),
  add column job_attempt_seconds integer not null default 600 check (job_attempt_seconds >= 600);

-- 2. Buckets ---------------------------------------------------------------------------------
-- sandbox-avatars is public: profile photos are shown to everyone, and a plain cacheable URL keeps
-- lists fast. Names contain a random upload id. Everything else is private.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('beat-masters', 'beat-masters', false, 52428800,
    array['audio/wav', 'audio/mpeg', 'audio/mp4', 'application/zip']),
  ('sandbox-video', 'sandbox-video', false, 52428800, array['video/mp4']),
  ('sandbox-avatars', 'sandbox-avatars', true, 2097152, array['image/jpeg']);

create function private.sync_media_caps_v1()
returns trigger language plpgsql set search_path = '' as $$
begin
  update storage.buckets set file_size_limit = new.master_bytes where id = 'beat-masters';
  update storage.buckets set file_size_limit = new.video_bytes where id = 'sandbox-video';
  return new;
end;
$$;
create trigger sync_media_caps after update of master_bytes, video_bytes on private.sandbox_ingest_config
  for each row execute function private.sync_media_caps_v1();

-- Restrictive, so no permissive policy added later can open these buckets by accident.
create policy media_pipeline_insert_guard on storage.objects as restrictive for insert to anon, authenticated
  with check (bucket_id not in ('beat-masters', 'sandbox-video', 'sandbox-avatars'));
create policy media_pipeline_update_guard on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id not in ('beat-masters', 'sandbox-video', 'sandbox-avatars'))
  with check (bucket_id not in ('beat-masters', 'sandbox-video', 'sandbox-avatars'));
create policy media_pipeline_delete_guard on storage.objects as restrictive for delete to anon, authenticated
  using (bucket_id not in ('beat-masters', 'sandbox-video', 'sandbox-avatars'));
create policy beat_masters_read_guard on storage.objects as restrictive for select to anon, authenticated
  using (bucket_id <> 'beat-masters');

drop policy sandbox_media_read on storage.objects;
create policy sandbox_media_read on storage.objects for select to authenticated
  using (bucket_id in ('sandbox-audio', 'sandbox-covers', 'sandbox-video'));
drop policy sandbox_media_read_guard on storage.objects;
create policy sandbox_media_read_guard on storage.objects as restrictive for select to authenticated
  using (bucket_id not in ('sandbox-audio', 'sandbox-covers', 'sandbox-video')
    or private.sandbox_storage_read_v1(bucket_id, name));

-- 3. Manifests -------------------------------------------------------------------------------

alter table private.sandbox_media drop constraint sandbox_media_bucket_check;
alter table private.sandbox_media add constraint sandbox_media_bucket_check
  check (bucket in ('sandbox-audio', 'sandbox-covers', 'sandbox-video', 'sandbox-avatars'));
alter table private.sandbox_media drop constraint sandbox_media_ingest_shape;
alter table private.sandbox_media add constraint sandbox_media_ingest_shape check (
  bytes > 0 and (
    (bucket = 'sandbox-audio' and content_type in ('audio/wav', 'audio/mpeg', 'audio/mp4')
      and duration_sec > 0 and duration_sec < 'Infinity'::numeric and duration_sec is not null)
    or (bucket = 'sandbox-covers' and content_type in ('image/jpeg', 'image/png', 'image/webp')
      and duration_sec is null)
    or (bucket = 'sandbox-avatars' and content_type = 'image/jpeg' and duration_sec is null and codec is not null)
    or (bucket = 'sandbox-video' and content_type = 'video/mp4' and codec is not null
      and duration_sec > 0 and duration_sec < 'Infinity'::numeric and duration_sec is not null)
  ) and (
    (object_id is null and object_version is null and codec is null and sha256 is null
      and width is null and height is null)
    or (object_id is not null and object_version is not null and codec is not null
      and sha256 is not null and sha256 collate "C" ~ '^[0-9a-f]{64}$'
      and ((bucket = 'sandbox-audio' and width is null and height is null)
        or (bucket <> 'sandbox-audio' and width is not null and height is not null
          and width > 0 and height > 0)))
  )
);

-- Full files live in their own table. Posts and listings reference private.sandbox_media, so no
-- post or listing can ever point at a full file. The row outlives its owner: a buyer keeps access.
create table private.beat_masters (
  path text primary key,
  owner_id uuid references public.profiles(id) on delete set null,
  filename text not null,
  content_type text not null,
  bytes integer not null check (bytes > 0),
  duration_sec numeric check (duration_sec > 0),
  codec text,
  sha256 text not null check (sha256 collate "C" ~ '^[0-9a-f]{64}$'),
  object_id uuid not null,
  object_version text not null,
  created_at timestamptz not null default statement_timestamp()
);
create index beat_masters_owner_idx on private.beat_masters (owner_id);

create table private.media_jobs (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  id uuid not null,
  kind text not null check (kind in ('master', 'take', 'video', 'avatar', 'cover')),
  filename text not null,
  content_type text not null,
  bytes integer not null check (bytes > 0),
  options jsonb not null,
  invite_id uuid,
  session_id uuid not null,
  reserved_at timestamptz not null,
  expires_at timestamptz not null,
  attempt uuid,
  attempt_until timestamptz,
  -- The attempt whose files were kept.
  completed_by uuid,
  result jsonb,
  primary key (owner_id, id)
);
create index media_jobs_budget_idx on private.media_jobs (owner_id, reserved_at);

-- Written before the worker stores anything, so an interrupted job never leaves an unknown object.
-- Each attempt has its own paths: a slow, superseded attempt can never replace a finished file.
create table private.media_job_outputs (
  owner_id uuid not null,
  job_id uuid not null,
  attempt uuid not null,
  role text not null,
  bucket text not null,
  path text not null,
  primary key (owner_id, job_id, attempt, role),
  unique (bucket, path),
  foreign key (owner_id, job_id) references private.media_jobs(owner_id, id) on delete cascade
);

alter table private.beat_masters enable row level security;
alter table private.media_jobs enable row level security;
alter table private.media_job_outputs enable row level security;
revoke all on private.beat_masters, private.media_jobs, private.media_job_outputs
  from public, anon, authenticated, service_role;

-- 4. Upload jobs -----------------------------------------------------------------------------

create function private.media_job_type_v1(kind text, filename text)
returns text language sql immutable set search_path = '' as $$
  select case
    when kind = 'master' then case extension when 'wav' then 'audio/wav' when 'mp3' then 'audio/mpeg'
      when 'm4a' then 'audio/mp4' when 'zip' then 'application/zip' end
    when kind = 'take' then case extension when 'wav' then 'audio/wav' when 'm4a' then 'audio/mp4'
      when 'webm' then 'audio/webm' end
    when kind = 'video' then case extension when 'mp4' then 'video/mp4' when 'mov' then 'video/quicktime' end
    when kind in ('avatar', 'cover') then case extension when 'jpg' then 'image/jpeg'
      when 'jpeg' then 'image/jpeg' when 'png' then 'image/png' end
  end
  from (select substring(lower(filename) from '\.([a-z0-9]+)$') as extension) name;
$$;

-- Returns the options in canonical form, or null when they are not valid for the kind.
create function private.media_job_options_v1(kind text, mime text, options jsonb, max_preview integer)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  start_sec numeric;
  length_sec numeric;
  lead_ms numeric;
begin
  options := coalesce(options, '{}'::jsonb);
  if jsonb_typeof(options) <> 'object' then return null; end if;
  if kind = 'master' and mime like 'audio/%' then
    if options - array['previewStartSec', 'previewLengthSec'] <> '{}'::jsonb then return null; end if;
    start_sec := coalesce((options ->> 'previewStartSec')::numeric, 0);
    length_sec := coalesce((options ->> 'previewLengthSec')::numeric, 30);
    if start_sec between 0 and 3600 and length_sec between 5 and max_preview then
      return jsonb_build_object('previewStartSec', start_sec, 'previewLengthSec', length_sec);
    end if;
    return null;
  elsif kind = 'take' then
    if options - array['beatId', 'leadMs', 'withBeat'] <> '{}'::jsonb
      or coalesce(jsonb_typeof(options -> 'withBeat'), 'boolean') <> 'boolean' then return null; end if;
    lead_ms := round(coalesce((options ->> 'leadMs')::numeric, 0));
    if (options ->> 'beatId')::uuid is not null and lead_ms between -2000 and 10000 then
      return jsonb_build_object('beatId', (options ->> 'beatId')::uuid, 'leadMs', lead_ms,
        'withBeat', coalesce((options ->> 'withBeat')::boolean, true));
    end if;
    return null;
  end if;
  return case when options = '{}'::jsonb then options end;
exception when invalid_text_representation or numeric_value_out_of_range then
  return null;
end;
$$;

create function private.reserve_media_job_v1(
  upload_id uuid, upload_kind text, filename text, mime text, size_bytes integer, options jsonb
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  caps private.sandbox_ingest_config;
  job private.media_jobs;
  booked_at timestamptz;
  retry_at timestamptz;
  blocked_until timestamptz;
begin
  perform private.sandbox_require_tester_v1();
  if not exists (select from public.profiles where id = actor) then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  select * into strict caps from private.sandbox_ingest_config;
  if upload_id is null or upload_kind is null
    or upload_kind not in ('master', 'take', 'video', 'avatar', 'cover')
    or filename is null or char_length(filename) > 200 or filename ~ '[[:cntrl:]/\\]'
    or size_bytes is null or size_bytes < 1 then
    return jsonb_build_object('code', 'invalid_media');
  end if;
  if private.media_job_type_v1(upload_kind, filename) is distinct from mime then
    return jsonb_build_object('code', 'unsupported_media');
  end if;
  options := private.media_job_options_v1(upload_kind, mime, options, caps.beat_seconds);
  if options is null then return jsonb_build_object('code', 'invalid_media'); end if;

  -- Serialize admission for one account, including simultaneous retries.
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 41));
  perform private.sandbox_require_tester_v1();
  booked_at := clock_timestamp();
  select * into job from private.media_jobs where owner_id = actor and id = upload_id;
  if found then
    if (job.kind, job.filename, job.content_type, job.bytes, job.options)
        is distinct from (upload_kind, reserve_media_job_v1.filename, mime, size_bytes, reserve_media_job_v1.options) then
      return jsonb_build_object('code', 'invalid_media');
    end if;
    if job.result is not null then return job.result; end if;
    if job.expires_at <= booked_at then return jsonb_build_object('code', 'upload_expired'); end if;
    return jsonb_build_object('owner', actor);
  end if;

  if size_bytes > least(caps.job_bytes_per_day, case upload_kind when 'master' then caps.master_bytes
      when 'take' then caps.take_bytes when 'video' then caps.video_bytes else caps.photo_bytes end) then
    return jsonb_build_object('code', 'too_large');
  end if;
  -- The mix contains the beat, so the caller must be able to post a demo on it.
  if upload_kind = 'take' and not private.sandbox_attachable_beat_v1((options ->> 'beatId')::uuid) then
    return jsonb_build_object('code', 'beat_unavailable');
  end if;

  select j.reserved_at + interval '1 hour' into retry_at from private.media_jobs j
  where j.owner_id = actor and j.reserved_at > booked_at - interval '1 hour'
  order by j.reserved_at desc offset (caps.jobs_per_hour - 1) limit 1;
  select max(usage.reserved_at) + interval '24 hours' into blocked_until from (
    select j.reserved_at, sum(j.bytes) over (order by j.reserved_at desc, j.id) as remaining
    from private.media_jobs j where j.owner_id = actor and j.reserved_at > booked_at - interval '24 hours'
  ) usage where usage.remaining + size_bytes > caps.job_bytes_per_day;
  retry_at := greatest(retry_at, blocked_until);
  select j.expires_at into blocked_until from private.media_jobs j
  where j.owner_id = actor and j.result is null and j.expires_at > booked_at
  order by j.expires_at desc offset (caps.jobs_in_flight - 1) limit 1;
  retry_at := greatest(retry_at, blocked_until);
  if retry_at is not null then
    return jsonb_build_object('code', 'rate_limited',
      'retry_after', greatest(1, ceil(extract(epoch from retry_at - booked_at))));
  end if;

  insert into private.media_jobs
    (owner_id, id, kind, filename, content_type, bytes, options, invite_id, session_id, reserved_at, expires_at)
  values (actor, upload_id, upload_kind, reserve_media_job_v1.filename, mime, size_bytes, reserve_media_job_v1.options,
    (auth.jwt() ->> 'sandbox_invite_id')::uuid, (auth.jwt() ->> 'session_id')::uuid, booked_at,
    booked_at + make_interval(secs => caps.job_ttl_seconds));
  return jsonb_build_object('owner', actor);
end;
$$;

create function public.reserve_media_job_v1(
  upload_id uuid, upload_kind text, filename text, mime text, size_bytes integer, options jsonb default '{}'
) returns jsonb language sql volatile security invoker set search_path = ''
return private.reserve_media_job_v1(upload_id, upload_kind, filename, mime, size_bytes, options);

create function public.claim_media_job_v1(actor uuid, upload_id uuid, attempt_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  job private.media_jobs;
  caps private.sandbox_ingest_config;
  claimed_at timestamptz;
  extension text;
begin
  select * into job from private.media_jobs where owner_id = actor and id = upload_id for update;
  if not found then return jsonb_build_object('code', 'upload_expired'); end if;
  if job.result is not null then return job.result; end if;
  claimed_at := clock_timestamp();
  if job.expires_at <= claimed_at then return jsonb_build_object('code', 'upload_expired'); end if;
  if job.attempt_until > claimed_at then
    -- Work is still running for this id. Ask again soon: its result is returned as soon as it exists.
    return jsonb_build_object('code', 'rate_limited', 'retry_after', 5);
  end if;
  select * into strict caps from private.sandbox_ingest_config;
  update private.media_jobs set attempt = attempt_id,
    attempt_until = claimed_at + make_interval(secs => caps.job_attempt_seconds),
    -- A job that was admitted in time may finish.
    expires_at = greatest(expires_at, claimed_at + make_interval(secs => caps.job_attempt_seconds))
    where owner_id = actor and id = upload_id;

  extension := substring(lower(job.filename) from '\.([a-z0-9]+)$');
  insert into private.media_job_outputs (owner_id, job_id, attempt, role, bucket, path)
  select actor, upload_id, attempt_id, plan.role, plan.bucket, actor || '/' || attempt_id || plan.suffix
  from (values
    ('master', 'master', 'beat-masters', '.' || extension),
    ('master', 'preview', 'sandbox-audio', '-preview.m4a'),
    ('take', 'audio', 'sandbox-audio', '-take.m4a'),
    ('video', 'video', 'sandbox-video', '.mp4'),
    ('video', 'poster', 'sandbox-covers', '-poster.jpg'),
    ('video', 'audio', 'sandbox-audio', '-sound.m4a'),
    ('avatar', 'avatar', 'sandbox-avatars', '.jpg'),
    ('cover', 'cover', 'sandbox-covers', '-cover.jpg')
  ) plan(kind, role, bucket, suffix)
  where plan.kind = job.kind and not (plan.role = 'preview' and job.content_type = 'application/zip');

  return jsonb_build_object(
    'kind', job.kind, 'options', job.options,
    'max_bytes', case job.kind when 'master' then caps.master_bytes when 'take' then caps.take_bytes
      when 'video' then caps.video_bytes else caps.photo_bytes end,
    'max_seconds', case job.kind when 'master' then caps.master_seconds when 'take' then caps.demo_seconds
      when 'video' then caps.video_seconds end,
    'outputs', (select jsonb_object_agg(o.role, jsonb_build_object('bucket', o.bucket, 'path', o.path))
      from private.media_job_outputs o where o.owner_id = actor and o.job_id = upload_id and o.attempt = attempt_id),
    'beat', (select jsonb_build_object('bucket', 'sandbox-audio', 'path', p.audio_path)
      from public.sandbox_posts p where job.kind = 'take' and p.id = (job.options ->> 'beatId')::uuid
        and p.kind = 'beat' and p.removed_at is null)
  );
end;
$$;

create function public.finish_media_job_v1(actor uuid, upload_id uuid, attempt_id uuid, outcome jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  job private.media_jobs;
  caps private.sandbox_ingest_config;
  planned private.media_job_outputs;
  file jsonb;
  object_row storage.objects;
  files jsonb := '{}'::jsonb;
  result_json jsonb;
begin
  select * into job from private.media_jobs where owner_id = actor and id = upload_id for update;
  if job.result is not null then return job.result; end if;
  if not found or job.attempt is distinct from attempt_id or job.attempt_until <= clock_timestamp() then
    return jsonb_build_object('code', 'upload_expired');
  end if;
  if outcome is null then
    update private.media_jobs set attempt = null, attempt_until = null where owner_id = actor and id = upload_id;
    return null;
  end if;
  -- Wait for a concurrent suspension or invite change before checking the account.
  perform from public.beta_invites where id = job.invite_id for share;
  perform from private.accounts a where a.user_id = actor for share;
  select * into strict caps from private.sandbox_ingest_config;

  if private.account_session_error_v1(actor, job.session_id, job.invite_id, true) is not null then
    result_json := jsonb_build_object('code', 'forbidden');
  elsif outcome ? 'code' then
    result_json := jsonb_build_object('code', outcome ->> 'code');
  else
    for planned in select * from private.media_job_outputs o
      where o.owner_id = actor and o.job_id = upload_id and o.attempt = attempt_id order by o.role loop
      file := outcome -> 'files' -> planned.role;
      -- The worker is the only writer of these paths, and they are never overwritten. Large objects
      -- have no plain MD5 entity tag on hosted Storage, so size and type identify the write.
      select * into strict object_row from storage.objects o
      where o.bucket_id = planned.bucket and o.name = planned.path and o.version is not null
        and o.metadata ->> 'size' = file ->> 'bytes' and o.metadata ->> 'mimetype' = file ->> 'contentType';
      if planned.bucket = 'beat-masters' then
        insert into private.beat_masters (path, owner_id, filename, content_type, bytes, duration_sec, codec, sha256, object_id, object_version)
        values (planned.path, actor, job.filename, file ->> 'contentType', (file ->> 'bytes')::integer,
          (file ->> 'durationSec')::numeric, file ->> 'codec', file ->> 'sha256', object_row.id, object_row.version);
      else
        insert into private.sandbox_media
          (path, owner_id, bucket, content_type, bytes, duration_sec, object_id, object_version, codec, width, height, sha256)
        values (planned.path, actor, planned.bucket, file ->> 'contentType', (file ->> 'bytes')::integer,
          (file ->> 'durationSec')::numeric, object_row.id, object_row.version, file ->> 'codec',
          (file ->> 'width')::integer, (file ->> 'height')::integer, file ->> 'sha256');
      end if;
      files := files || jsonb_build_object(planned.role, jsonb_build_object('path', planned.path, 'url', null,
        'contentType', file ->> 'contentType', 'bytes', (file ->> 'bytes')::integer,
        'durationSec', (file ->> 'durationSec')::numeric));
    end loop;
    result_json := jsonb_build_object('files', files);
  end if;
  update private.media_jobs set result = result_json, completed_by = attempt_id, attempt = null, attempt_until = null
    where owner_id = actor and id = upload_id;
  return result_json;
end;
$$;

-- Objects of failed or abandoned jobs, and profile photos that were replaced. Finished full files
-- are never listed here, so nothing a buyer paid for can be swept.
create function public.sweep_media_jobs_v1()
returns table(bucket text, path text) language sql security definer set search_path = '' as $$
  select o.bucket, o.path from private.media_job_outputs o
  join private.media_jobs j on j.owner_id = o.owner_id and j.id = o.job_id
  join storage.objects stored on stored.bucket_id = o.bucket and stored.name = o.path
  where j.expires_at <= now() and (j.attempt_until is null or j.attempt_until <= now())
    and (j.result is null or j.result ? 'code' or o.attempt <> j.completed_by or (o.role = 'avatar'
      and not exists (select from public.profiles p where p.id = o.owner_id and p.avatar ->> 'path' = o.path)))
  order by j.expires_at, o.path limit 100;
$$;

-- For checkout. Who owns a full file and what it is. No client role can call it.
create function public.media_master_v1(master_path text)
returns table(owner_id uuid, filename text, content_type text, bytes integer, duration_sec numeric, sha256 text)
language sql stable security definer set search_path = '' as $$
  select m.owner_id, m.filename, m.content_type, m.bytes, m.duration_sec, m.sha256
  from private.beat_masters m join storage.objects o on o.id = m.object_id and o.version = m.object_version
  where m.path = master_path;
$$;

-- 5. Videos on posts -------------------------------------------------------------------------
-- A video post still has audio_path: the worker extracts the sound, so a demo can be recorded over
-- a beat that was posted as a video.

alter table public.sandbox_posts
  add column video_path text references private.sandbox_media(path),
  add column poster_path text references private.sandbox_media(path),
  add constraint sandbox_posts_video_check check ((video_path is null) = (poster_path is null));
create index sandbox_posts_video_idx on public.sandbox_posts (video_path) where video_path is not null;
create index sandbox_posts_poster_idx on public.sandbox_posts (poster_path) where poster_path is not null;
-- The app makes the post id, so a retry after a lost answer cannot post twice.
grant insert (id, video_path, poster_path) on public.sandbox_posts to authenticated;

create function private.check_post_video_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.video_path is not null and (
    not exists (select from private.sandbox_media m join storage.objects o on o.id = m.object_id and o.version = m.object_version
      where m.path = new.video_path and m.bucket = 'sandbox-video' and m.owner_id = new.author_id)
    or not exists (select from private.sandbox_media m join storage.objects o on o.id = m.object_id and o.version = m.object_version
      where m.path = new.poster_path and m.bucket = 'sandbox-covers' and m.owner_id = new.author_id)) then
    raise check_violation using message = 'Post requires a verified video owned by its author';
  end if;
  return new;
end;
$$;
create trigger check_post_video before insert or update of author_id, video_path, poster_path
  on public.sandbox_posts for each row execute function private.check_post_video_v1();

create or replace view public.beats with (security_invoker = true) as
  select id, author_id, title, caption, created_at, audio_path, cover_path, bpm, musical_key, genre, mood, tags, kind, listing_id, video_path, poster_path
  from public.sandbox_posts where kind = 'beat' with local check option;
create or replace view public.demos with (security_invoker = true) as
  select id, author_id, title, caption, created_at, audio_path, cover_path, beat_id, kind, listing_id, video_path, poster_path
  from public.sandbox_posts where kind = 'demo' with local check option;
grant insert (id, video_path, poster_path) on public.beats, public.demos to authenticated;

-- A looping video keeps requesting ranges, so its ticket lasts ten minutes instead of one. Every
-- request still checks the live account, the session and the post, so a takedown applies at once.
create or replace function private.post_media_json_v1(post public.sandbox_posts, expires text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object(
      'video', private.sandbox_post_media_ref_v1(video, ttl.expires, post.id, post.media_revision, parent.media_revision, state.live)
        || jsonb_build_object('width', video.width, 'height', video.height),
      'poster', private.sandbox_post_media_ref_v1(poster, ttl.expires, post.id, post.media_revision, parent.media_revision, state.live))
    from private.sandbox_media video
    join private.sandbox_media poster on poster.path = post.poster_path
    left join public.sandbox_posts parent on parent.id = post.beat_id
    cross join lateral (select post.removed_at is null and parent.removed_at is null as live) state
    cross join (select (floor(extract(epoch from statement_timestamp()))::bigint + 600)::text as expires) ttl
    where video.path = post.video_path
  ), '{}'::jsonb);
$$;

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
        and case m.bucket when 'sandbox-audio' then m.path = p.audio_path
          when 'sandbox-video' then m.path = p.video_path
          when 'sandbox-covers' then m.path in (p.cover_path, p.poster_path) end
        and private.sandbox_post_visible_v1(p, false)
        and signed[3] = private.sandbox_media_signature_v1($1,
          private.sandbox_media_ticket_path_v1(p.id, p.media_revision, parent.media_revision, $2), signed[2])
    ) or exists (
      select from public.listings l
      join private.sandbox_media m on m.path = $2 and m.bucket = $1
      where l.id = signed[1]::uuid
        and m.path = case m.bucket when 'sandbox-audio' then l.audio_path when 'sandbox-covers' then l.cover_path end
        and private.listing_visible_v1(l, false)
        and signed[3] = private.sandbox_media_signature_v1($1,
          private.sandbox_media_ticket_path_v1(l.id, l.media_revision, null, $2), signed[2])
    )), false)
  from (select regexp_match(current_setting('request.path', true),
    '[?]bh_post=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})&bh_exp=([0-9]{1,12})&bh_sig=([0-9a-f]{64})$')
    as signed) ticket;
$$;

-- 6. Profile photos --------------------------------------------------------------------------
-- The client sends the reference it got from the upload. The database keeps only what the manifest
-- confirms, and fills in the public URL.

alter table public.profiles drop constraint profiles_avatar_reference;
alter table public.profiles add constraint profiles_avatar_reference check (avatar is null or (
  jsonb_typeof(avatar) = 'object'
  and avatar ?& array['path', 'url', 'contentType', 'bytes', 'durationSec']
  and avatar - array['path', 'url', 'contentType', 'bytes', 'durationSec'] = '{}'::jsonb
  and starts_with(avatar ->> 'path', id::text || '/')
  and (avatar -> 'url' = 'null'::jsonb
    or avatar ->> 'url' = '/storage/v1/object/public/sandbox-avatars/' || (avatar ->> 'path'))
) is true);

create function private.check_profile_avatar_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  verified jsonb;
begin
  if new.avatar is null or (tg_op = 'UPDATE' and new.avatar is not distinct from old.avatar) then
    return new;
  end if;
  select jsonb_build_object('path', m.path, 'url', '/storage/v1/object/public/sandbox-avatars/' || m.path,
    'contentType', m.content_type, 'bytes', m.bytes, 'durationSec', null) into verified
  from private.sandbox_media m join storage.objects o on o.id = m.object_id and o.version = m.object_version
  where m.path = new.avatar ->> 'path' and m.bucket = 'sandbox-avatars' and m.owner_id = new.id;
  if verified is null then
    raise invalid_parameter_value using message = 'invalid_avatar';
  end if;
  new.avatar := verified;
  return new;
end;
$$;
create trigger check_profile_avatar before insert or update of avatar on public.profiles
  for each row execute function private.check_profile_avatar_v1();

-- 7. Grants ----------------------------------------------------------------------------------

revoke all on function private.sync_media_caps_v1(), private.media_job_type_v1(text, text),
  private.media_job_options_v1(text, text, jsonb, integer),
  private.reserve_media_job_v1(uuid, text, text, text, integer, jsonb),
  private.check_post_video_v1(), private.check_profile_avatar_v1(),
  public.reserve_media_job_v1(uuid, text, text, text, integer, jsonb),
  public.claim_media_job_v1(uuid, uuid, uuid), public.finish_media_job_v1(uuid, uuid, uuid, jsonb),
  public.sweep_media_jobs_v1(), public.media_master_v1(text)
  from public, anon, authenticated, service_role;
grant execute on function private.reserve_media_job_v1(uuid, text, text, text, integer, jsonb),
  public.reserve_media_job_v1(uuid, text, text, text, integer, jsonb) to authenticated;
grant execute on function public.claim_media_job_v1(uuid, uuid, uuid),
  public.finish_media_job_v1(uuid, uuid, uuid, jsonb), public.sweep_media_jobs_v1(),
  public.media_master_v1(text) to service_role;
