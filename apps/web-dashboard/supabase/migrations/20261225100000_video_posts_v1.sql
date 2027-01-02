-- Video posts: trim, mix a beat in, choose the cover, put text on the picture, and post a video that is
-- about something other than a beat. Contract: docs/media-pipeline.md.

-- 1. Upload options --------------------------------------------------------------------------
-- The functions below replace the ones in 20261224160000_media_pipeline_v1.sql. Only the `video` kind changes.

create or replace function private.media_job_options_v1(kind text, mime text, options jsonb, max_preview integer)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  start_sec numeric;
  length_sec numeric;
  lead_ms numeric;
  clean jsonb;
  field text;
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
  elsif kind = 'video' then
    -- Seconds are positions in the uploaded file, except beatStartSec, which is one in the beat's preview.
    if options - array['startSec', 'lengthSec', 'coverSec', 'beatId', 'beatStartSec', 'voiceVolume', 'beatVolume'] <> '{}'::jsonb then
      return null;
    end if;
    clean := jsonb_strip_nulls(options);
    foreach field in array array['startSec', 'coverSec', 'beatStartSec'] loop
      if clean ? field and (jsonb_typeof(clean -> field) <> 'number' or (clean ->> field)::numeric not between 0 and 3600) then return null; end if;
    end loop;
    foreach field in array array['voiceVolume', 'beatVolume'] loop
      if clean ? field and (jsonb_typeof(clean -> field) <> 'number' or (clean ->> field)::numeric not between 0 and 1) then return null; end if;
    end loop;
    if clean ? 'lengthSec' and (jsonb_typeof(clean -> 'lengthSec') <> 'number' or (clean ->> 'lengthSec')::numeric not between 1 and 3600) then return null; end if;
    if clean ? 'beatId' then
      clean := jsonb_set(clean, '{beatId}', to_jsonb((clean ->> 'beatId')::uuid));
    elsif clean ? 'beatStartSec' or clean ? 'beatVolume' then
      return null;
    end if;
    return clean;
  end if;
  return case when options = '{}'::jsonb then options end;
exception when invalid_text_representation or numeric_value_out_of_range then
  return null;
end;
$$;

create or replace function private.reserve_media_job_v1(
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
  if (upload_kind = 'take' or options ? 'beatId') and not private.sandbox_attachable_beat_v1((options ->> 'beatId')::uuid) then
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

create or replace function public.claim_media_job_v1(actor uuid, upload_id uuid, attempt_id uuid)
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
      from public.sandbox_posts p where job.kind in ('take', 'video') and p.id = (job.options ->> 'beatId')::uuid
        and p.kind = 'beat' and p.removed_at is null)
  );
end;
$$;

-- 2. Videos without a beat -------------------------------------------------------------------
-- A demo still answers a beat. Only a video may stand alone, for a promo or a kit.

do $$
declare
  shape text;
begin
  select conname into strict shape from pg_constraint
  where conrelid = 'public.sandbox_posts'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%bpm%' and pg_get_constraintdef(oid) like '%beat_id%';
  execute format('alter table public.sandbox_posts drop constraint %I', shape);
end;
$$;
alter table public.sandbox_posts add constraint sandbox_posts_shape_check check (
  (kind = 'beat' and beat_id is null and bpm is not null and bpm > 0 and bpm < 'Infinity'::numeric
    and genre is not null and mood is not null and tags is not null and array_position(tags, null) is null)
  or (kind = 'demo' and (beat_id is not null or video_path is not null) and bpm is null and musical_key is null
    and genre is null and mood is null and tags is null)
);

create or replace function private.check_post_video_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.video_path is not null and (
    not exists (select from private.sandbox_media m join storage.objects o on o.id = m.object_id and o.version = m.object_version
      where m.path = new.video_path and m.bucket = 'sandbox-video' and m.owner_id = new.author_id)
    or not exists (select from private.sandbox_media m join storage.objects o on o.id = m.object_id and o.version = m.object_version
      where m.path = new.poster_path and m.bucket = 'sandbox-covers' and m.owner_id = new.author_id)) then
    raise check_violation using message = 'Post requires a verified video owned by its author';
  end if;
  -- A video with somebody's beat mixed in always names that beat.
  if new.video_path is not null and exists (select from private.media_job_outputs o
      join private.media_jobs j on j.owner_id = o.owner_id and j.id = o.job_id
      where o.bucket = 'sandbox-video' and o.path = new.video_path
        and j.options ? 'beatId' and (j.options ->> 'beatId')::uuid is distinct from new.beat_id) then
    raise check_violation using message = 'A video that contains a beat must be posted on that beat';
  end if;
  return new;
end;
$$;

-- 3. Text on a video -------------------------------------------------------------------------
-- The app draws it over the picture, so it stays sharp and screen readers can read it.

create function private.video_overlays_valid_v1(overlays jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(overlays) = 'array' and jsonb_array_length(overlays) between 1 and 3 then (
    select bool_and(case when jsonb_typeof(item) = 'object'
        and item ?& array['text', 'x', 'y', 'ink', 'filled']
        and item - array['text', 'x', 'y', 'ink', 'filled'] = '{}'::jsonb
        and jsonb_typeof(item -> 'text') = 'string' and jsonb_typeof(item -> 'x') = 'number'
        and jsonb_typeof(item -> 'y') = 'number' and jsonb_typeof(item -> 'filled') = 'boolean'
      then char_length(btrim(item ->> 'text')) between 1 and 80
        and (item ->> 'x')::numeric between 0 and 1 and (item ->> 'y')::numeric between 0 and 1
        and coalesce(item ->> 'ink' in ('white', 'black', 'blue', 'yellow', 'pink', 'green'), false)
      else false end)
    from jsonb_array_elements(overlays) item
  ) else false end;
$$;
revoke all on function private.video_overlays_valid_v1(jsonb) from public, anon, authenticated, service_role;
-- A check constraint runs as the person who writes the row.
grant execute on function private.video_overlays_valid_v1(jsonb) to authenticated, service_role;

alter table public.sandbox_posts add column overlays jsonb,
  add constraint sandbox_posts_overlays_check check (
    overlays is null or (video_path is not null and private.video_overlays_valid_v1(overlays)));
grant insert (overlays) on public.sandbox_posts to authenticated;

create or replace view public.beats with (security_invoker = true) as
  select id, author_id, title, caption, created_at, audio_path, cover_path, bpm, musical_key, genre, mood, tags, kind, listing_id, video_path, poster_path, overlays
  from public.sandbox_posts where kind = 'beat' with local check option;
create or replace view public.demos with (security_invoker = true) as
  select id, author_id, title, caption, created_at, audio_path, cover_path, beat_id, kind, listing_id, video_path, poster_path, overlays
  from public.sandbox_posts where kind = 'demo' with local check option;
grant insert (overlays) on public.beats, public.demos to authenticated;

create or replace function private.post_media_json_v1(post public.sandbox_posts, expires text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object(
      'video', private.sandbox_post_media_ref_v1(video, ttl.expires, post.id, post.media_revision, parent.media_revision, state.live)
        || jsonb_build_object('width', video.width, 'height', video.height),
      'poster', private.sandbox_post_media_ref_v1(poster, ttl.expires, post.id, post.media_revision, parent.media_revision, state.live))
      || case when post.overlays is null then '{}'::jsonb else jsonb_build_object('overlays', post.overlays) end
    from private.sandbox_media video
    join private.sandbox_media poster on poster.path = post.poster_path
    left join public.sandbox_posts parent on parent.id = post.beat_id
    cross join lateral (select post.removed_at is null and parent.removed_at is null as live) state
    cross join (select (floor(extract(epoch from statement_timestamp()))::bigint + 600)::text as expires) ttl
    where video.path = post.video_path
  ), '{}'::jsonb);
$$;

drop trigger safety_filter on public.sandbox_posts;
create trigger safety_filter before insert or update of title, caption, genre, mood, tags, overlays on public.sandbox_posts
  for each row execute function private.safety_filter_row_v1('title', 'caption', 'genre', 'mood', 'tags', 'overlays');
-- Reports and takedowns keep a copy of what the post said.
create or replace function private.safety_target_post_v1(target uuid, as_viewer boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('authorId', p.author_id, 'text', concat_ws(E'\n', p.title, p.caption,
    (select string_agg(item ->> 'text', E'\n') from jsonb_array_elements(p.overlays) item)))
  from public.sandbox_posts p
  where p.id = target and (as_viewer is not true or private.sandbox_post_visible_v1(p, false));
$$;
