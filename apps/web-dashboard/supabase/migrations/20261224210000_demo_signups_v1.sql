-- People who ask to join the demo on the website, and the owner's answer.
-- The table is private and reachable only through the functions below. Contract: docs/demo-signups.md.
create table private.demo_signups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  -- Stored in lower case, so one address signs up once.
  email text not null unique check (email = lower(email) and char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  link text check (char_length(link) between 1 and 300),
  status text not null default 'new' check (status in ('new', 'accepted', 'denied')),
  -- The invite that accepting created. An invite that was there before stays untouched.
  invite_id uuid references public.beta_invites(id) on delete set null,
  created_at timestamptz not null default statement_timestamp(),
  decided_at timestamptz
);
create index demo_signups_list_idx on private.demo_signups (created_at desc, id desc);
create index demo_signups_invite_idx on private.demo_signups (invite_id);
alter table private.demo_signups enable row level security;
revoke all on private.demo_signups from public, anon, authenticated, service_role;

-- Open to people without an account. The answer is the same for a new address and a known one, so
-- nobody can find out who signed up, and a second try never changes the first.
create function public.submit_demo_signup_v1(name text, email text, link text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform pg_advisory_xact_lock(hashtextextended('demo_signups', 0));
  if (select count(*) from private.demo_signups s where s.created_at > statement_timestamp() - interval '1 hour') >= 500 then
    raise program_limit_exceeded using message = 'slow_down';
  end if;
  insert into private.demo_signups (name, email, link)
  values (btrim(submit_demo_signup_v1.name, E' \t\r\n'), lower(btrim(submit_demo_signup_v1.email, E' \t\r\n')),
    nullif(btrim(submit_demo_signup_v1.link, E' \t\r\n'), ''))
  on conflict (email) do nothing;
exception when check_violation or not_null_violation then
  raise invalid_parameter_value using message = 'invalid_signup';
end;
$$;

-- Newest first. A null status lists everybody.
create function private.list_demo_signups_v1(status text, cursor text, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  after record;
begin
  perform private.sandbox_require_owner_v1();
  perform private.require_page_limit_v1(page_limit);
  select * into after from private.read_cursor_v1(cursor, 'demo-signups-v1');
  return (
    with candidates as materialized (
      select s.* from private.demo_signups s
      where (list_demo_signups_v1.status is null or s.status = list_demo_signups_v1.status)
        and (after.id is null or (s.created_at, s.id) < (after.at, after.id))
      order by s.created_at desc, s.id desc limit page_limit + 1
    ), page as (select * from candidates order by created_at desc, id desc limit page_limit)
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'email', p.email, 'link', p.link,
        'status', p.status, 'createdAt', p.created_at, 'decidedAt', p.decided_at) order by p.created_at desc, p.id desc) from page p), '[]'),
      'nextCursor', case when (select count(*) from candidates) > page_limit then
        (select private.write_cursor_v1('demo-signups-v1', created_at, id) from page order by created_at, id limit 1) end,
      'counts', (select jsonb_build_object('new', count(*) filter (where s.status = 'new'),
        'accepted', count(*) filter (where s.status = 'accepted'), 'denied', count(*) filter (where s.status = 'denied'))
        from private.demo_signups s)));
end;
$$;

-- Accepting puts the address on the invite list, which decides who gets in while signup_mode is
-- 'invite'. Taking that back removes the invite again. It never blocks an address.
create function private.decide_demo_signup_v1(signup_id uuid, status text)
returns void language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  signup private.demo_signups;
  invite uuid;
begin
  perform private.sandbox_require_owner_v1();
  if decide_demo_signup_v1.status is null or decide_demo_signup_v1.status not in ('new', 'accepted', 'denied') then
    raise invalid_parameter_value using message = 'invalid_status';
  end if;
  select s.* into signup from private.demo_signups s where s.id = signup_id for update;
  if not found then raise no_data_found using message = 'not_found'; end if;
  if signup.status = decide_demo_signup_v1.status then return; end if;

  if decide_demo_signup_v1.status = 'accepted' then
    -- The role is a required column without any permissions attached.
    insert into public.beta_invites (email, role, status) values (signup.email, 'artist', 'pending')
    on conflict (lower(btrim(email))) do nothing returning id into invite;
  elsif signup.invite_id is not null then
    delete from public.beta_invites i where i.id = signup.invite_id;
  end if;
  update private.demo_signups s set status = decide_demo_signup_v1.status, invite_id = invite,
    decided_at = case when decide_demo_signup_v1.status <> 'new' then statement_timestamp() end
  where s.id = signup_id;
end;
$$;

-- For somebody who asks to be forgotten.
create function private.delete_demo_signup_v1(signup_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  invite uuid;
begin
  perform private.sandbox_require_owner_v1();
  delete from private.demo_signups s where s.id = signup_id returning s.invite_id into invite;
  if not found then raise no_data_found using message = 'not_found'; end if;
  delete from public.beta_invites i where i.id = invite;
end;
$$;

-- Found by name by export_my_data_v1 (docs/safety.md).
create function private.export_section_demo_signup_v1(person uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'email', s.email, 'link', s.link, 'status', s.status,
    'at', s.created_at)), '[]')
  from private.demo_signups s join auth.users u on lower(u.email) = s.email
  where u.id = person and u.email_confirmed_at is not null;
$$;

-- As in accounts_v1, and the person's demo signup goes too.
create or replace function private.delete_account_v1()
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
  delete from private.demo_signups s where s.email = lower(btrim(address));
  delete from public.beta_invites i where lower(btrim(i.email)) = address;
  -- Cascades to the profile and everything that hangs off it, sessions, identities and roles.
  delete from auth.users u where u.id = actor;
end;
$$;

create function public.list_demo_signups_v1(status text default null, cursor text default null, page_limit integer default 50)
returns jsonb language sql stable security invoker set search_path = ''
return private.list_demo_signups_v1(status, cursor, page_limit);
create function public.decide_demo_signup_v1(signup_id uuid, status text)
returns void language sql volatile security invoker set search_path = ''
return private.decide_demo_signup_v1(signup_id, status);
create function public.delete_demo_signup_v1(signup_id uuid)
returns void language sql volatile security invoker set search_path = ''
return private.delete_demo_signup_v1(signup_id);

revoke all on function public.submit_demo_signup_v1(text, text, text),
  private.list_demo_signups_v1(text, text, integer), private.decide_demo_signup_v1(uuid, text),
  private.delete_demo_signup_v1(uuid), private.export_section_demo_signup_v1(uuid),
  public.list_demo_signups_v1(text, text, integer), public.decide_demo_signup_v1(uuid, text),
  public.delete_demo_signup_v1(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_demo_signup_v1(text, text, text) to anon, authenticated;
-- Members call the public function, which runs the private one as them. The owner check is inside.
grant execute on function private.list_demo_signups_v1(text, text, integer), private.decide_demo_signup_v1(uuid, text),
  private.delete_demo_signup_v1(uuid), public.list_demo_signups_v1(text, text, integer),
  public.decide_demo_signup_v1(uuid, text), public.delete_demo_signup_v1(uuid)
  to authenticated;

-- One signup for everybody replaces the two waitlists. Nothing on the website writes to them now.
revoke insert, update, delete on public.artist_waitlist, public.producer_waitlist from anon;
revoke insert on public.artist_waitlist, public.producer_waitlist from authenticated;
