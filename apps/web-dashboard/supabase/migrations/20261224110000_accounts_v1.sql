-- Real accounts: open sign-up by email code or Apple, an invite-only switch, account
-- suspension, terms acceptance, handle rules and self-service deletion.
-- Contract: docs/accounts.md. private.sandbox_access_error_v1() keeps its name and signature,
-- so every existing policy applies to open accounts without changes.

create table private.account_settings (
  singleton boolean primary key default true check (singleton),
  signup_mode text not null default 'open' check (signup_mode in ('open', 'invite')),
  providers text[] not null default array['email', 'apple']
);
insert into private.account_settings default values;

-- One row per person once there is something to record. No row means an active account.
create table private.accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'suspended')),
  -- Sessions that started earlier stop working. Moves forward when a suspension is lifted.
  access_since timestamptz,
  terms_version text check (char_length(terms_version) between 1 and 40),
  terms_accepted_at timestamptz,
  check ((terms_version is null) = (terms_accepted_at is null))
);

-- Only the random id of a deleted account is kept, so its stored files can be swept.
create table private.account_deletions (
  user_id uuid primary key,
  deleted_at timestamptz not null default statement_timestamp()
);

create table private.reserved_handles (handle text collate "C" primary key);
insert into private.reserved_handles values
  ('about'), ('account'), ('admin'), ('administrator'), ('anonymous'), ('api'), ('app'), ('billing'),
  ('contact'), ('deleted'), ('everyone'), ('help'), ('legal'), ('login'), ('mod'), ('moderator'),
  ('null'), ('official'), ('payments'), ('privacy'), ('root'), ('security'), ('settings'), ('signup'),
  ('staff'), ('support'), ('system'), ('team'), ('terms'), ('undefined'), ('www');

alter table private.account_settings enable row level security;
alter table private.accounts enable row level security;
alter table private.account_deletions enable row level security;
alter table private.reserved_handles enable row level security;
revoke all on private.account_settings, private.accounts, private.account_deletions, private.reserved_handles
  from public, anon, authenticated, service_role;

-- The single access rule. Null means the session may use the product.
create function private.account_session_error_v1(actor uuid, session uuid, invite uuid, product_session boolean)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when i.status in ('revoked', 'suspended') or a.status = 'suspended' then 'revoked'
    when c.signup_mode = 'invite' and i.id is null then
      case when invite is null then 'not_invited' else 'revoked' end
    when c.signup_mode = 'invite' and i.id is distinct from invite then 'forbidden'
    when s.id is null or product_session is not true or s.created_at < a.access_since then 'forbidden'
    -- An invite added after someone signed up openly must not end their session.
    when invite is not null and s.created_at < i.access_since then 'forbidden'
  end
  from private.account_settings c
  left join auth.users u on u.id = actor and u.email_confirmed_at is not null
    and not u.is_anonymous and (u.banned_until is null or u.banned_until <= now())
  left join public.beta_invites i on lower(btrim(i.email)) = lower(u.email)
  left join private.accounts a on a.user_id = u.id
  left join auth.sessions s on s.user_id = u.id and s.id = session;
$$;

create or replace function private.sandbox_access_error_v1()
returns text language sql stable security definer set search_path = '' as $$
  select private.account_session_error_v1(auth.uid(), (auth.jwt() ->> 'session_id')::uuid,
    (auth.jwt() ->> 'sandbox_invite_id')::uuid,
    auth.jwt() -> 'account_session' = 'true'::jsonb or auth.jwt() ? 'sandbox_invite_id');
$$;

create or replace function private.sandbox_before_user_created_v1(event jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when i.status in ('revoked', 'suspended') then
      '{"error":{"http_code":403,"message":"revoked"}}'::jsonb
    when c.signup_mode = 'invite' and i.id is null
      or coalesce(event #>> '{user,app_metadata,provider}' <> all (c.providers), true) then
      '{"error":{"http_code":403,"message":"not_invited"}}'::jsonb
    else '{}'::jsonb
  end
  from private.account_settings c
  left join public.beta_invites i on lower(btrim(i.email)) = lower(btrim(event #>> '{user,email}'));
$$;

create or replace function private.sandbox_access_token_v1(event jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := (event ->> 'user_id')::uuid;
  claims jsonb := event -> 'claims';
  method text := event ->> 'authentication_method';
  invite uuid;
  denial text;
begin
  -- A passwordless sign-in (email code or a provider such as Apple), or a refresh of one.
  if method in ('otp', 'oauth') or (method = 'token_refresh'
    and (claims -> 'amr' @> '[{"method":"otp"}]' or claims -> 'amr' @> '[{"method":"oauth"}]')) then
    select i.id into invite from auth.users u
    join public.beta_invites i on lower(btrim(i.email)) = lower(u.email) where u.id = actor;
    denial := private.account_session_error_v1(actor, (claims ->> 'session_id')::uuid, invite, true);
    if denial is null then
      return jsonb_build_object('claims', claims || jsonb_build_object('account_session', true)
        || case when invite is null then '{}'::jsonb else jsonb_build_object('sandbox_invite_id', invite) end);
    end if;
  else
    denial := coalesce(private.account_session_error_v1(actor, null, null, false), 'forbidden');
  end if;

  -- Independently provisioned dashboard owners retain their admin login.
  if method in ('password', 'token_refresh') and private.has_role(actor, 'admin') then
    return jsonb_build_object('claims', claims);
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', denial));
end;
$$;

-- Open accounts have no invite, so uploads and reactions may be stored without one.
alter table private.sandbox_uploads alter column invite_id drop not null;
alter table private.sandbox_post_reactions alter column invite_id drop not null;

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
  -- Wait for a concurrent suspension or invite change before checking the account.
  perform from public.beta_invites where id = upload.invite_id for share;
  perform from private.accounts a where a.user_id = actor for share;

  select * into strict caps from private.sandbox_ingest_config;
  if private.account_session_error_v1(actor, upload.session_id, upload.invite_id, true) is not null
    or not exists (select from public.profiles where id = actor) then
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

create or replace function private.sandbox_set_reaction_invite_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is not null and new.profile_id is distinct from actor then
    raise insufficient_privilege using message = 'forbidden';
  end if;

  -- Share the invite row lock with parallel reactions. Revocation and deletion
  -- must wait, then remove the committed rows. A write waiting behind revocation
  -- sees the updated row and cannot insert.
  select i.id into new.invite_id
  from auth.users u
  join public.beta_invites i on lower(btrim(i.email)) = lower(u.email)
  where u.id = new.profile_id and u.email_confirmed_at is not null and not u.is_anonymous
    and i.status in ('pending', 'sent', 'accepted')
  for share of i;

  perform from private.accounts a where a.user_id = new.profile_id for share;

  -- Recheck the current grant after waiting, including the session age after a
  -- possible reactivation. The owner can also insert trusted local fixtures.
  if actor is not null then
    perform private.sandbox_require_tester_v1();
  end if;
  if new.invite_id is null and (select signup_mode from private.account_settings) = 'invite' then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  return new;
end;
$$;

-- Handles: keep names that look official out of reach. The error matches a duplicate handle, so
-- clients show "taken" for both.
create function private.handle_reserved_v1(candidate text)
returns boolean language sql stable security definer set search_path = '' as $$
  select starts_with(candidate, 'beathub')
    or exists (select from private.reserved_handles r where r.handle = candidate);
$$;

create function private.check_profile_handle_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Operators can still assign an official name with SQL.
  if auth.uid() is not null and private.handle_reserved_v1(new.handle) then
    raise unique_violation using message = 'handle_taken';
  end if;
  return new;
end;
$$;
create trigger check_profile_handle before insert or update of handle on public.profiles
  for each row execute function private.check_profile_handle_v1();

create function private.handle_available_v1(candidate text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  return coalesce(candidate collate "C" ~ '^[a-z0-9_]{3,24}$', false)
    and not private.handle_reserved_v1(candidate)
    and not exists (select from public.profiles p where p.handle = candidate and p.id <> auth.uid());
end;
$$;

create function private.accept_terms_v1(version text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  if version is null or char_length(version) not between 1 and 40 then
    raise check_violation using message = 'invalid_terms_version';
  end if;
  insert into private.accounts as a (user_id, terms_version, terms_accepted_at)
  values (auth.uid(), version, statement_timestamp())
  on conflict (user_id) do update
    set terms_version = excluded.terms_version, terms_accepted_at = excluded.terms_accepted_at
    where a.terms_version is distinct from excluded.terms_version;
end;
$$;

-- Files that must outlive their owner, such as a beat somebody already bought. The payments
-- migration replaces this function; until then nothing is retained.
create function private.account_media_retained_v1(bucket text, path text)
returns boolean language sql stable set search_path = '' return false;

-- Permanent and immediate. Requires a sign-in from the last ten minutes, so a borrowed unlocked
-- phone is not enough: the app asks for a fresh email code or Apple confirmation first.
create function private.delete_account_v1()
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  address text;
begin
  perform private.sandbox_require_tester_v1();
  if not exists (select from auth.sessions s where s.id = (auth.jwt() ->> 'session_id')::uuid
    and s.user_id = actor and s.created_at > statement_timestamp() - interval '10 minutes') then
    raise exception using errcode = 'P0001', message = 'reauth_required';
  end if;
  select lower(u.email) into address from auth.users u where u.id = actor for update;

  insert into private.account_deletions (user_id) values (actor) on conflict do nothing;
  -- A demo contains the beat it was recorded on, so demos on this person's beats go as well.
  delete from public.sandbox_posts p where p.author_id = actor
    or p.beat_id in (select b.id from public.sandbox_posts b where b.author_id = actor);
  delete from private.sandbox_uploads u where u.owner_id = actor;
  delete from public.artist_waitlist w where lower(btrim(w.email)) = address;
  delete from public.producer_waitlist w where lower(btrim(w.email)) = address;
  delete from public.beta_invites i where lower(btrim(i.email)) = address;
  -- Cascades to the profile and everything that hangs off it, sessions, identities and roles.
  delete from auth.users u where u.id = actor;
end;
$$;

-- The trusted worker removes the bytes through the Storage API. Storage paths start with the owner id.
create or replace function public.sweep_sandbox_uploads_v1()
returns table(bucket text, path text) language sql security definer set search_path = '' as $$
  (select u.bucket, u.path from private.sandbox_uploads u
  join storage.objects o on o.bucket_id = u.bucket and o.name = u.path
  where (u.result ? 'code' or (u.result is null and u.expires_at <= now()))
    and (u.attempt_until is null or u.attempt_until <= now())
    and not exists (select from private.sandbox_media m where m.path = u.path)
  order by u.expires_at, u.path limit 100)
  union
  (select o.bucket_id, o.name from private.account_deletions d
  join storage.objects o on starts_with(o.name, d.user_id::text || '/')
  where not private.account_media_retained_v1(o.bucket_id, o.name)
  order by d.deleted_at, o.name limit 100);
$$;

create function private.set_user_suspended_v1(user_id uuid, suspended boolean, reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.sandbox_require_owner_v1();
  reason := private.sandbox_moderation_reason_v1(reason);
  if suspended is null or user_id = auth.uid() then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  insert into private.accounts as a (user_id, status, access_since)
  values (set_user_suspended_v1.user_id, case when suspended then 'suspended' else 'active' end, null)
  on conflict on constraint accounts_pkey do update set status = excluded.status,
    access_since = case when a.status = 'suspended' and not suspended then statement_timestamp() else a.access_since end;
  insert into private.sandbox_moderation_audit (actor_id, action, target_id, reason)
  values (auth.uid(), case when suspended then 'suspend_account' else 'unsuspend_account' end,
    set_user_suspended_v1.user_id, set_user_suspended_v1.reason);
exception when foreign_key_violation then
  raise no_data_found using message = 'not_found';
end;
$$;

create function public.handle_available_v1(candidate text)
returns boolean language sql stable security invoker set search_path = ''
return private.handle_available_v1(candidate);
create function public.accept_terms_v1(version text)
returns void language sql volatile security invoker set search_path = ''
return private.accept_terms_v1(version);
create function public.delete_account_v1()
returns void language sql volatile security invoker set search_path = ''
return private.delete_account_v1();
create function public.set_user_suspended_v1(user_id uuid, suspended boolean, reason text)
returns void language sql volatile security invoker set search_path = ''
return private.set_user_suspended_v1(user_id, suspended, reason);

revoke all on function private.account_session_error_v1(uuid, uuid, uuid, boolean),
  private.handle_reserved_v1(text), private.check_profile_handle_v1(),
  private.account_media_retained_v1(text, text),
  private.handle_available_v1(text), private.accept_terms_v1(text), private.delete_account_v1(),
  private.set_user_suspended_v1(uuid, boolean, text),
  public.handle_available_v1(text), public.accept_terms_v1(text), public.delete_account_v1(),
  public.set_user_suspended_v1(uuid, boolean, text)
  from public, anon, authenticated, service_role;
grant execute on function
  private.handle_available_v1(text), private.accept_terms_v1(text), private.delete_account_v1(),
  private.set_user_suspended_v1(uuid, boolean, text),
  public.handle_available_v1(text), public.accept_terms_v1(text), public.delete_account_v1(),
  public.set_user_suspended_v1(uuid, boolean, text)
  to authenticated;
