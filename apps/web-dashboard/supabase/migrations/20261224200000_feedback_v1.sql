-- What testers send through the app's Feedback sheet, and a list of it for the owner.
-- The table is private and reachable only through the functions below. Contract: docs/feedback.md.
create table private.feedback (
  -- Chosen by the sending device, so a retry never stores it twice.
  id uuid primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 2000),
  platform text not null check (platform in ('ios', 'android', 'web')),
  app_version text check (char_length(app_version) between 1 and 40),
  created_at timestamptz not null default statement_timestamp(),
  handled_at timestamptz
);
create index feedback_queue_idx on private.feedback (created_at desc, id desc);
create index feedback_profile_idx on private.feedback (profile_id, created_at);
alter table private.feedback enable row level security;
revoke all on private.feedback from public, anon, authenticated, service_role;

create function private.submit_feedback_v1(feedback_id uuid, message text, platform text, app_version text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_member_v1();
begin
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || actor, 0));
  if exists (select from private.feedback f where f.id = feedback_id and f.profile_id = actor) then return; end if;
  if (select count(*) from private.feedback f
    where f.profile_id = actor and f.created_at > statement_timestamp() - interval '1 hour') >= 20 then
    raise program_limit_exceeded using message = 'slow_down';
  end if;
  insert into private.feedback (id, profile_id, message, platform, app_version)
  values (feedback_id, actor, btrim(message, E' \t\r\n'), platform, nullif(btrim(app_version), ''));
exception when check_violation or not_null_violation or unique_violation then
  raise invalid_parameter_value using message = 'invalid_feedback';
end;
$$;

-- Newest first. `open_only` leaves out what the owner marked as handled.
create function private.list_feedback_v1(open_only boolean, cursor text, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  after record;
begin
  perform private.sandbox_require_owner_v1();
  perform private.require_page_limit_v1(page_limit);
  select * into after from private.read_cursor_v1(cursor, 'feedback-v1');
  return (
    with candidates as materialized (
      select f.* from private.feedback f
      where (open_only is false or f.handled_at is null)
        and (after.id is null or (f.created_at, f.id) < (after.at, after.id))
      order by f.created_at desc, f.id desc limit page_limit + 1
    ), page as (select * from candidates order by created_at desc, id desc limit page_limit)
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', page.id, 'message', page.message,
          'platform', page.platform, 'appVersion', page.app_version, 'createdAt', page.created_at, 'handledAt', page.handled_at,
          'sender', jsonb_build_object('id', p.id, 'handle', p.handle, 'displayName', p.display_name))
          order by page.created_at desc, page.id desc)
        from page join public.profiles p on p.id = page.profile_id), '[]'),
      'nextCursor', case when (select count(*) from candidates) > page_limit then
        (select private.write_cursor_v1('feedback-v1', created_at, id) from page order by created_at, id limit 1) end,
      'open', (select count(*) from private.feedback where handled_at is null)));
end;
$$;

create function private.set_feedback_handled_v1(feedback_id uuid, handled boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.sandbox_require_owner_v1();
  update private.feedback f set handled_at = case when handled then coalesce(f.handled_at, statement_timestamp()) end
  where f.id = feedback_id;
  if not found then raise no_data_found using message = 'not_found'; end if;
end;
$$;

-- Found by name by export_my_data_v1 (docs/safety.md).
create function private.export_section_feedback_v1(person uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('message', f.message, 'platform', f.platform, 'appVersion', f.app_version,
    'at', f.created_at) order by f.created_at), '[]')
  from private.feedback f where f.profile_id = person;
$$;

create function public.submit_feedback_v1(feedback_id uuid, message text, platform text, app_version text default null)
returns void language sql volatile security invoker set search_path = ''
return private.submit_feedback_v1(feedback_id, message, platform, app_version);
create function public.list_feedback_v1(open_only boolean default true, cursor text default null, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
return private.list_feedback_v1(open_only, cursor, page_limit);
create function public.set_feedback_handled_v1(feedback_id uuid, handled boolean)
returns void language sql volatile security invoker set search_path = ''
return private.set_feedback_handled_v1(feedback_id, handled);

revoke all on function private.submit_feedback_v1(uuid, text, text, text), private.list_feedback_v1(boolean, text, integer),
  private.set_feedback_handled_v1(uuid, boolean), private.export_section_feedback_v1(uuid),
  public.submit_feedback_v1(uuid, text, text, text), public.list_feedback_v1(boolean, text, integer),
  public.set_feedback_handled_v1(uuid, boolean)
  from public, anon, authenticated, service_role;
-- Members call the public function, which runs the private one as them. The owner check is inside.
grant execute on function private.submit_feedback_v1(uuid, text, text, text), private.list_feedback_v1(boolean, text, integer),
  private.set_feedback_handled_v1(uuid, boolean), public.submit_feedback_v1(uuid, text, text, text),
  public.list_feedback_v1(boolean, text, integer), public.set_feedback_handled_v1(uuid, boolean)
  to authenticated;
