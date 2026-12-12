-- Keep the dashboard's invite table as the single source of membership.
-- Fail on ambiguous legacy duplicates so the owner can reconcile them explicitly.
create unique index beta_invites_normalized_email_idx
  on public.beta_invites (lower(btrim(email)));

alter table public.beta_invites
  drop constraint beta_invites_status_check,
  add constraint beta_invites_status_check
    check (status in ('pending', 'sent', 'accepted', 'revoked', 'suspended')),
  add constraint beta_invites_email_check
    check (length(btrim(email)) <= 320 and btrim(email) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') not valid,
  add column access_since timestamptz not null default statement_timestamp();

create function private.set_invite_access_since_v1()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status in ('revoked', 'suspended') and new.status in ('pending', 'sent', 'accepted') then
    new.access_since := statement_timestamp();
  end if;
  return new;
end;
$$;

revoke execute on function private.set_invite_access_since_v1() from public, anon, authenticated, service_role;
create trigger set_invite_access_since
  before update of status on public.beta_invites
  for each row execute function private.set_invite_access_since_v1();

-- The admin role is assigned by the sandbox operator. The dashboard can only
-- set invite fields and change status. Removal retains the revocation record.
grant execute on function private.has_role(uuid, public.app_role) to authenticated;
revoke insert, update, delete, truncate on public.beta_invites from public, anon, authenticated;
grant insert (email, role, status), update (status) on public.beta_invites to authenticated;
revoke insert, update, delete, truncate on public.user_roles from public, anon, authenticated;

create function private.sandbox_before_user_created_v1(event jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when i.status in ('revoked', 'suspended') then
      '{"error":{"http_code":403,"message":"revoked"}}'::jsonb
    when i.id is null or event #>> '{user,app_metadata,provider}' is distinct from 'email' then
      '{"error":{"http_code":403,"message":"not_invited"}}'::jsonb
    else '{}'::jsonb
  end
  from (select lower(btrim(event #>> '{user,email}')) as email) candidate
  left join public.beta_invites i on lower(btrim(i.email)) = candidate.email;
$$;

create function private.sandbox_access_token_v1(event jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := (event ->> 'user_id')::uuid;
  claims jsonb := event -> 'claims';
  method text := event ->> 'authentication_method';
  membership public.beta_invites%rowtype;
  session_created timestamptz;
  denial text := 'not_invited';
begin
  select i.* into membership
  from auth.users u
  join public.beta_invites i on lower(btrim(i.email)) = lower(u.email)
  where u.id = actor and u.email_confirmed_at is not null and not u.is_anonymous;

  select created_at into session_created from auth.sessions
  where id = (claims ->> 'session_id')::uuid and user_id = actor;

  if membership.status in ('revoked', 'suspended') then
    denial := 'revoked';
  elsif membership.id is not null and session_created >= membership.access_since
    and (method = 'otp' or (method = 'token_refresh' and claims -> 'amr' @> '[{"method":"otp"}]')) then
    return jsonb_build_object('claims', claims || jsonb_build_object('sandbox_invite_id', membership.id));
  elsif membership.id is not null then
    denial := 'forbidden';
  end if;

  -- Independently provisioned dashboard owners retain their admin login.
  if method in ('password', 'token_refresh') and private.has_role(actor, 'admin') then
    return jsonb_build_object('claims', claims);
  end if;

  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', denial));
end;
$$;

revoke execute on function private.sandbox_before_user_created_v1(jsonb),
  private.sandbox_access_token_v1(jsonb) from public, anon, authenticated, service_role;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.sandbox_before_user_created_v1(jsonb),
  private.sandbox_access_token_v1(jsonb) to supabase_auth_admin;

-- Evaluate the live grant on every request, including requests using a JWT
-- minted before a status change. Session age prevents access after reactivation
-- until the tester signs in again.
create function private.sandbox_access_error_v1()
returns text language sql stable security definer set search_path = '' as $$
  select case
    when i.status in ('revoked', 'suspended') then 'revoked'
    when i.id is null then
      case when auth.jwt() ? 'sandbox_invite_id' then 'revoked' else 'not_invited' end
    when i.id::text = auth.jwt() ->> 'sandbox_invite_id' and s.created_at >= i.access_since then null
    else 'forbidden'
  end
  from (select auth.uid() as id) actor
  left join auth.users u on u.id = actor.id and u.email_confirmed_at is not null
    and not u.is_anonymous and (u.banned_until is null or u.banned_until <= now())
  left join public.beta_invites i on lower(btrim(i.email)) = lower(u.email)
  left join auth.sessions s on s.user_id = u.id and s.id = (auth.jwt() ->> 'session_id')::uuid;
$$;

revoke execute on function private.sandbox_access_error_v1() from public, anon, authenticated, service_role;
grant execute on function private.sandbox_access_error_v1() to authenticated;

create function public.sandbox_access_v1()
returns text language sql stable security invoker set search_path = ''
return private.sandbox_access_error_v1();

revoke execute on function public.sandbox_access_v1() from public, anon, authenticated, service_role;
grant execute on function public.sandbox_access_v1() to authenticated;

create table public.profiles (
  id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  handle text collate "C" not null unique check (handle ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 200),
  avatar jsonb,
  role text not null check (role in ('producer', 'artist')),
  constraint profiles_avatar_reference check (avatar is null or (
    jsonb_typeof(avatar) = 'object'
    and avatar ?& array['path', 'url', 'contentType', 'bytes', 'durationSec']
    and avatar - array['path', 'url', 'contentType', 'bytes', 'durationSec'] = '{}'::jsonb
    and jsonb_typeof(avatar -> 'path') = 'string'
    and starts_with(avatar ->> 'path', id::text || '/')
    and substring(avatar ->> 'path' from 38) collate "C" ~ '^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,254}$'
    and avatar -> 'url' = 'null'::jsonb
    and avatar ->> 'contentType' in ('image/jpeg', 'image/png', 'image/webp')
    and jsonb_typeof(avatar -> 'bytes') = 'number'
    and avatar ->> 'bytes' ~ '^[1-9][0-9]{0,7}$'
    and avatar -> 'durationSec' = 'null'::jsonb
  ) is true)
);

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant insert (id, handle, display_name, avatar, role),
  update (handle, display_name, avatar, role) on public.profiles to authenticated;

create policy "Sandbox testers read profiles" on public.profiles for select to authenticated
  using ((select private.sandbox_access_error_v1()) is null);
create policy "Sandbox testers create their profile" on public.profiles for insert to authenticated
  with check (id = (select auth.uid()) and (select private.sandbox_access_error_v1()) is null);
create policy "Sandbox testers update their profile" on public.profiles for update to authenticated
  using (id = (select auth.uid()) and (select private.sandbox_access_error_v1()) is null)
  with check (id = (select auth.uid()) and (select private.sandbox_access_error_v1()) is null);
