alter table public.sandbox_posts
  add column if not exists removed_at timestamptz,
  add column if not exists media_revision bigint not null default 0;

create table if not exists private.sandbox_blocks (
  actor_id uuid not null references public.profiles(id) on delete cascade,
  target_id uuid not null references public.profiles(id) on delete cascade,
  primary key (actor_id, target_id),
  check (actor_id <> target_id)
);
create table if not exists private.sandbox_mutes (
  actor_id uuid not null references public.profiles(id) on delete cascade,
  target_id uuid not null references public.profiles(id) on delete cascade,
  primary key (actor_id, target_id),
  check (actor_id <> target_id)
);
create index if not exists sandbox_blocks_target_idx on private.sandbox_blocks (target_id);
create index if not exists sandbox_mutes_target_idx on private.sandbox_mutes (target_id);

create table if not exists private.sandbox_reports (
  id uuid primary key default gen_random_uuid(),
  -- Keep the report history if a post or reporter is later deleted.
  post_id uuid not null,
  reporter_id uuid not null,
  reason_code text not null check (reason_code in ('spam', 'harassment', 'inappropriate_content', 'copyright', 'other')),
  note text check (char_length(note) between 1 and 500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default statement_timestamp(),
  resolved_at timestamptz,
  check ((status = 'open') = (resolved_at is null))
);
create unique index if not exists sandbox_reports_open_idx
  on private.sandbox_reports (reporter_id, post_id) where status = 'open';
create index if not exists sandbox_reports_queue_idx
  on private.sandbox_reports (created_at desc, id desc);
create index if not exists sandbox_reports_status_queue_idx
  on private.sandbox_reports (status, created_at desc, id desc);

create table if not exists private.sandbox_moderation_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  action text not null check (action in ('review_report', 'dismiss_report', 'take_down_post',
    'restore_post', 'suspend_account', 'unsuspend_account')),
  target_id uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  reason text not null check (char_length(btrim(reason)) between 1 and 500)
);
alter table private.sandbox_blocks enable row level security;
alter table private.sandbox_mutes enable row level security;
alter table private.sandbox_reports enable row level security;
alter table private.sandbox_moderation_audit enable row level security;
revoke all on private.sandbox_blocks, private.sandbox_mutes, private.sandbox_reports,
  private.sandbox_moderation_audit from public, anon, authenticated, service_role;

create or replace function private.sandbox_reject_audit_change_v1()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise insufficient_privilege using message = 'forbidden';
end;
$$;
drop trigger if exists sandbox_audit_immutable on private.sandbox_moderation_audit;
create trigger sandbox_audit_immutable before update or delete or truncate on private.sandbox_moderation_audit
  for each statement execute function private.sandbox_reject_audit_change_v1();

create or replace function private.sandbox_people_blocked_v1(first_id uuid, second_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from private.sandbox_blocks b where b.actor_id = first_id and b.target_id = second_id)
    or exists (select from private.sandbox_blocks b where b.actor_id = second_id and b.target_id = first_id);
$$;

create or replace function private.sandbox_profile_unblocked_v1(profile_id uuid)
returns boolean language sql stable security definer set search_path = ''
return not private.sandbox_people_blocked_v1(auth.uid(), profile_id);

drop policy if exists sandbox_profile_block_guard on public.profiles;
create policy sandbox_profile_block_guard on public.profiles as restrictive for select to authenticated
  using (private.sandbox_profile_unblocked_v1(id));

-- The owner can inspect removed metadata through normal reads. Storage and
-- interactions always use the live-post rules. A demo depends on its parent
-- for removal and block visibility, while a mute only follows its own author.
create or replace function private.sandbox_post_visible_v1(post public.sandbox_posts, inspect_removed boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select not private.sandbox_people_blocked_v1(viewer.id, post.author_id)
    and not exists (select from private.sandbox_mutes m where m.actor_id = viewer.id and m.target_id = post.author_id)
    and (post.removed_at is null or viewer.inspect)
    and (post.beat_id is null or exists (
      select from public.sandbox_posts parent where parent.id = post.beat_id
        and (parent.removed_at is null or viewer.inspect)
        and not private.sandbox_people_blocked_v1(viewer.id, parent.author_id)
    ))
  from (select auth.uid() as id, inspect_removed and private.has_role(auth.uid(), 'admin') as inspect) viewer;
$$;

drop policy if exists sandbox_post_moderation_guard on public.sandbox_posts;
create policy sandbox_post_moderation_guard on public.sandbox_posts as restrictive for select to authenticated
  using (private.sandbox_post_visible_v1(sandbox_posts, true));

create or replace function private.sandbox_attachable_beat_v1(beat_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select beat_id is null or exists (
    select from public.sandbox_posts p where p.id = $1 and p.kind = 'beat' and p.removed_at is null
      and not private.sandbox_people_blocked_v1(auth.uid(), p.author_id)
  );
$$;
drop policy if exists sandbox_post_parent_guard on public.sandbox_posts;
create policy sandbox_post_parent_guard on public.sandbox_posts as restrictive for insert to authenticated
  with check (private.sandbox_attachable_beat_v1(beat_id));

create or replace function private.sandbox_set_relationship_v1(target_id uuid, relationship text, enabled boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  perform private.sandbox_require_tester_v1();
  if enabled is null or relationship is null or relationship not in ('block', 'mute')
    or target_id = actor or not exists (select from public.profiles where id = actor) then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  if target_id is null then raise no_data_found using message = 'not_found'; end if;
  if relationship = 'block' then
    if enabled then
      insert into private.sandbox_blocks values (actor, target_id) on conflict do nothing;
    else
      delete from private.sandbox_blocks b where (b.actor_id, b.target_id) = (actor, sandbox_set_relationship_v1.target_id);
    end if;
  elsif enabled then
    insert into private.sandbox_mutes values (actor, target_id) on conflict do nothing;
  else
    delete from private.sandbox_mutes m where (m.actor_id, m.target_id) = (actor, sandbox_set_relationship_v1.target_id);
  end if;
exception when foreign_key_violation then
  raise no_data_found using message = 'not_found';
end;
$$;

create or replace function public.set_block_v1(target_id uuid, enabled boolean)
returns void language sql volatile security invoker set search_path = ''
return private.sandbox_set_relationship_v1(target_id, 'block', enabled);

create or replace function public.set_mute_v1(target_id uuid, enabled boolean)
returns void language sql volatile security invoker set search_path = ''
return private.sandbox_set_relationship_v1(target_id, 'mute', enabled);

-- Bind each ticket to its post, even when an object is reused on another post.
-- The parent revision also invalidates existing tickets for dependent demos.
create or replace function private.sandbox_media_ticket_path_v1(post_id uuid, revision bigint, parent_revision bigint, path text)
returns text language sql immutable set search_path = ''
return post_id || '/' || revision || '/' || coalesce(parent_revision, 0) || '/' || path;

create or replace function private.sandbox_storage_read_v1(bucket text, path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    storage.allow_only_operation('object.get_authenticated')
    and auth.uid() is not null and auth.jwt() ->> 'session_id' is not null
    and (select private.sandbox_access_error_v1()) is null
    and signed[2]::bigint > floor(extract(epoch from statement_timestamp()))
    and exists (
      select from public.sandbox_posts p
      left join public.sandbox_posts parent on parent.id = p.beat_id
      join private.sandbox_media m on m.path = $2 and m.bucket = $1
      where p.id = signed[1]::uuid
        and m.path = case m.bucket when 'sandbox-audio' then p.audio_path else p.cover_path end
        and private.sandbox_post_visible_v1(p, false)
        and signed[3] = private.sandbox_media_signature_v1($1,
          private.sandbox_media_ticket_path_v1(p.id, p.media_revision, parent.media_revision, $2), signed[2])
    ), false)
  from (select regexp_match(current_setting('request.path', true),
    '[?]bh_post=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})&bh_exp=([0-9]{1,12})&bh_sig=([0-9a-f]{64})$')
    as signed) ticket;
$$;

create or replace function private.sandbox_post_media_ref_v1(media private.sandbox_media, expires text,
  post_id uuid, revision bigint, parent_revision bigint, playable boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when media.path is not null then jsonb_build_object(
    'path', media.path,
    'url', case when playable and exists (
      select from storage.objects o where o.bucket_id = media.bucket and o.name = media.path
    ) then '/storage/v1/object/authenticated/' || media.bucket || '/' || media.path
      || '?bh_post=' || post_id || '&bh_exp=' || expires || '&bh_sig=' || private.sandbox_media_signature_v1(
        media.bucket, private.sandbox_media_ticket_path_v1(post_id, revision, parent_revision, media.path), expires) end,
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
    'audio', private.sandbox_post_media_ref_v1(audio, ttl.expires, p.id, p.media_revision, parent.media_revision, state.live),
    'cover', private.sandbox_post_media_ref_v1(cover, ttl.expires, p.id, p.media_revision, parent.media_revision, state.live),
    'counts', jsonb_build_object('likes', likes.total, 'saves', case when p.kind = 'beat' then saves.total else 0 end,
      'demos', (select count(*) from public.sandbox_posts child where child.beat_id = p.id
        and private.sandbox_post_visible_v1(child, false))),
    'viewer', jsonb_build_object('liked', likes.own, 'saved', saves.own)
  ) || case p.kind when 'beat' then jsonb_build_object(
    'bpm', p.bpm, 'musicalKey', p.musical_key, 'genre', p.genre, 'mood', p.mood, 'tags', p.tags
  ) else jsonb_build_object('beatId', p.beat_id) end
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

-- Keep the owner inspection exception out of reaction reads and writes.
create or replace function private.sandbox_reaction_target_v1(post_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from public.sandbox_posts p where p.id = post_id
    and private.sandbox_post_visible_v1(p, false));
$$;
drop policy if exists sandbox_reaction_moderation_guard on private.sandbox_post_reactions;
create policy sandbox_reaction_moderation_guard on private.sandbox_post_reactions as restrictive to authenticated
  using (private.sandbox_reaction_target_v1(post_id))
  with check (private.sandbox_reaction_target_v1(post_id));

create or replace function private.sandbox_write_reaction_v1(post_id uuid, reaction_kind text, enabled boolean)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target uuid;
begin
  perform private.sandbox_require_tester_v1();
  if reaction_kind is null or reaction_kind not in ('like', 'save') or enabled is null
    or not exists (select from public.profiles where id = actor) then
    raise insufficient_privilege using message = 'forbidden';
  end if;

  select case reaction_kind when 'save' then coalesce(p.beat_id, p.id) else p.id end into target
  from public.sandbox_posts p where p.id = sandbox_write_reaction_v1.post_id
    and private.sandbox_post_visible_v1(p, false);
  if target is null or not private.sandbox_reaction_target_v1(target) then
    raise no_data_found using message = 'not_found';
  end if;

  if enabled then
    insert into private.sandbox_post_reactions (post_id, profile_id, kind)
    values (target, actor, reaction_kind)
    on conflict do nothing;
  else
    delete from private.sandbox_post_reactions r
    where r.post_id = target and r.profile_id = actor and r.kind = reaction_kind;
  end if;
  return public.get_post_v1(target);
exception when foreign_key_violation then
  perform private.sandbox_require_tester_v1();
  if not exists (select from public.profiles where id = actor) then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  raise no_data_found using message = 'not_found';
end;
$$;

create or replace function private.sandbox_require_owner_v1()
returns void language plpgsql stable set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  if not private.has_role(auth.uid(), 'admin') then
    raise insufficient_privilege using message = 'forbidden';
  end if;
end;
$$;

create or replace function private.sandbox_report_json_v1(report private.sandbox_reports)
returns jsonb language sql stable set search_path = ''
return jsonb_build_object('id', report.id, 'postId', report.post_id, 'reporterId', report.reporter_id,
  'reasonCode', report.reason_code, 'note', report.note, 'status', report.status,
  'createdAt', report.created_at, 'resolvedAt', report.resolved_at);

create or replace function private.sandbox_report_post_v1(target uuid, submitted_reason text, submitted_note text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  report private.sandbox_reports;
begin
  perform private.sandbox_require_tester_v1();
  if submitted_reason is null or submitted_reason not in ('spam', 'harassment', 'inappropriate_content', 'copyright', 'other')
    or char_length(submitted_note) > 500 then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  if not exists (select from public.sandbox_posts p where p.id = target
    and private.sandbox_post_visible_v1(p, false) for share) then
    raise no_data_found using message = 'not_found';
  end if;

  insert into private.sandbox_reports as r (post_id, reporter_id, reason_code, note)
  values (target, actor, submitted_reason, nullif(btrim(submitted_note), ''))
  on conflict (reporter_id, post_id) where status = 'open' do update set id = r.id
  returning r.* into report;
  return private.sandbox_report_json_v1(report);
end;
$$;

create or replace function private.sandbox_get_report_v1(report_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  report private.sandbox_reports;
begin
  perform private.sandbox_require_tester_v1();
  select r.* into report from private.sandbox_reports r where r.id = report_id
    and (r.reporter_id = auth.uid() or private.has_role(auth.uid(), 'admin'));
  if not found then raise no_data_found using message = 'not_found'; end if;
  return private.sandbox_report_json_v1(report);
end;
$$;

create or replace function private.sandbox_list_reports_v1(status_filter text, cursor uuid, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  boundary timestamptz;
begin
  perform private.sandbox_require_owner_v1();
  if status_filter not in ('open', 'reviewed', 'dismissed') or page_limit is null or page_limit not between 1 and 50 then
    raise no_data_found using message = 'not_found';
  end if;
  if cursor is not null then
    select r.created_at into boundary from private.sandbox_reports r where r.id = cursor;
    if not found then raise no_data_found using message = 'not_found'; end if;
  end if;

  return (
    with candidates as materialized (
      select r as report, r.created_at, r.id from private.sandbox_reports r
      where (status_filter is null or r.status = status_filter)
        and (cursor is null or (r.created_at, r.id) < (boundary, cursor))
      order by r.created_at desc, r.id desc limit page_limit + 1
    ), page as (
      select * from candidates order by created_at desc, id desc limit page_limit
    )
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(private.sandbox_report_json_v1(report) order by created_at desc, id desc)
        from page), '[]'::jsonb),
      'nextCursor', case when (select count(*) from candidates) > page_limit
        then (select id from page order by created_at, id limit 1) end)
  );
end;
$$;

create or replace function private.sandbox_moderation_reason_v1(reason text)
returns text language plpgsql immutable set search_path = '' as $$
begin
  if reason is null or char_length(btrim(reason)) not between 1 and 500 then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  return btrim(reason);
end;
$$;

create or replace function private.sandbox_resolve_report_v1(report_id uuid, status text, reason text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  report private.sandbox_reports;
begin
  perform private.sandbox_require_owner_v1();
  reason := private.sandbox_moderation_reason_v1(reason);
  if status is null or status not in ('reviewed', 'dismissed') then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  update private.sandbox_reports r set status = sandbox_resolve_report_v1.status, resolved_at = statement_timestamp()
  where r.id = report_id returning r.* into report;
  if not found then raise no_data_found using message = 'not_found'; end if;
  insert into private.sandbox_moderation_audit (actor_id, action, target_id, reason)
  values (auth.uid(), case status when 'reviewed' then 'review_report' else 'dismiss_report' end, report_id, reason);
  return private.sandbox_report_json_v1(report);
end;
$$;

create or replace function private.sandbox_set_post_removed_v1(post_id uuid, removed boolean, reason text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  removed_at timestamptz;
begin
  perform private.sandbox_require_owner_v1();
  reason := private.sandbox_moderation_reason_v1(reason);
  if removed is null then raise insufficient_privilege using message = 'forbidden'; end if;
  update public.sandbox_posts p
  set removed_at = case when removed then coalesce(p.removed_at, statement_timestamp()) end,
      media_revision = p.media_revision + case when removed <> (p.removed_at is not null) then 1 else 0 end
  where p.id = post_id returning p.removed_at into removed_at;
  if not found then raise no_data_found using message = 'not_found'; end if;
  insert into private.sandbox_moderation_audit (actor_id, action, target_id, reason)
  values (auth.uid(), case when removed then 'take_down_post' else 'restore_post' end, post_id, reason);
  return jsonb_build_object('postId', post_id, 'removedAt', removed_at);
end;
$$;

-- Preserve the dashboard's existing invite updates and audit its suspension
-- transitions too. The RPC supplies a reason within its own transaction.
create or replace function private.sandbox_audit_invite_suspension_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  action text;
begin
  if new.status = 'suspended' and (tg_op = 'INSERT' or old.status <> 'suspended') then
    action := 'suspend_account';
  elsif tg_op = 'UPDATE' and old.status = 'suspended' and new.status in ('pending', 'sent', 'accepted') then
    action := 'unsuspend_account';
  end if;
  if action is not null and auth.uid() is not null then
    insert into private.sandbox_moderation_audit (actor_id, action, target_id, reason)
    values (auth.uid(), action, new.id,
      coalesce(nullif(current_setting('beathub.moderation_reason', true), ''), 'Dashboard invite status change'));
  end if;
  return new;
end;
$$;
drop trigger if exists sandbox_audit_invite_suspension on public.beta_invites;
create trigger sandbox_audit_invite_suspension after insert or update of status on public.beta_invites
  for each row execute function private.sandbox_audit_invite_suspension_v1();

create or replace function private.sandbox_set_account_suspended_v1(invite_id uuid, suspended boolean, reason text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  prior_status text;
  next_status text;
begin
  perform private.sandbox_require_owner_v1();
  reason := private.sandbox_moderation_reason_v1(reason);
  if suspended is null then raise insufficient_privilege using message = 'forbidden'; end if;
  select i.status into prior_status from public.beta_invites i where i.id = invite_id for update;
  if not found then raise no_data_found using message = 'not_found'; end if;
  if prior_status = 'revoked' then raise insufficient_privilege using message = 'revoked'; end if;

  next_status := case when suspended then 'suspended' when prior_status = 'suspended' then 'accepted' else prior_status end;
  if next_status = prior_status then
    insert into private.sandbox_moderation_audit (actor_id, action, target_id, reason)
    values (auth.uid(), case when suspended then 'suspend_account' else 'unsuspend_account' end, invite_id, reason);
  else
    perform set_config('beathub.moderation_reason', reason, true);
    update public.beta_invites set status = next_status where id = invite_id;
    perform set_config('beathub.moderation_reason', '', true);
  end if;
  return jsonb_build_object('inviteId', invite_id, 'status', next_status);
end;
$$;

create or replace function public.report_post_v1(post_id uuid, reason_code text, note text default null)
returns jsonb language sql volatile security invoker set search_path = ''
return private.sandbox_report_post_v1(post_id, reason_code, note);

create or replace function public.get_report_v1(report_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
return private.sandbox_get_report_v1(report_id);

create or replace function public.list_reports_v1(status_filter text default null, cursor uuid default null, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
return private.sandbox_list_reports_v1(status_filter, cursor, page_limit);

create or replace function public.resolve_report_v1(report_id uuid, status text, reason text)
returns jsonb language sql volatile security invoker set search_path = ''
return private.sandbox_resolve_report_v1(report_id, status, reason);

create or replace function public.set_post_removed_v1(post_id uuid, removed boolean, reason text)
returns jsonb language sql volatile security invoker set search_path = ''
return private.sandbox_set_post_removed_v1(post_id, removed, reason);

create or replace function public.set_account_suspended_v1(invite_id uuid, suspended boolean, reason text)
returns jsonb language sql volatile security invoker set search_path = ''
return private.sandbox_set_account_suspended_v1(invite_id, suspended, reason);

revoke all on function private.sandbox_people_blocked_v1(uuid, uuid),
  private.sandbox_media_ticket_path_v1(uuid, bigint, bigint, text),
  private.sandbox_post_media_ref_v1(private.sandbox_media, text, uuid, bigint, bigint, boolean),
  private.sandbox_report_json_v1(private.sandbox_reports), private.sandbox_require_owner_v1(),
  private.sandbox_moderation_reason_v1(text), private.sandbox_reject_audit_change_v1(),
  private.sandbox_audit_invite_suspension_v1()
  from public, anon, authenticated, service_role;

revoke all on function private.sandbox_profile_unblocked_v1(uuid),
  private.sandbox_post_visible_v1(public.sandbox_posts, boolean), private.sandbox_attachable_beat_v1(uuid),
  private.sandbox_reaction_target_v1(uuid), private.sandbox_set_relationship_v1(uuid, text, boolean),
  private.sandbox_report_post_v1(uuid, text, text), private.sandbox_get_report_v1(uuid),
  private.sandbox_list_reports_v1(text, uuid, integer), private.sandbox_resolve_report_v1(uuid, text, text),
  private.sandbox_set_post_removed_v1(uuid, boolean, text), private.sandbox_set_account_suspended_v1(uuid, boolean, text),
  public.set_block_v1(uuid, boolean), public.set_mute_v1(uuid, boolean), public.report_post_v1(uuid, text, text),
  public.get_report_v1(uuid), public.list_reports_v1(text, uuid, integer), public.resolve_report_v1(uuid, text, text),
  public.set_post_removed_v1(uuid, boolean, text), public.set_account_suspended_v1(uuid, boolean, text)
  from public, anon, authenticated, service_role;

grant execute on function private.sandbox_profile_unblocked_v1(uuid),
  private.sandbox_post_visible_v1(public.sandbox_posts, boolean), private.sandbox_attachable_beat_v1(uuid),
  private.sandbox_reaction_target_v1(uuid), private.sandbox_set_relationship_v1(uuid, text, boolean),
  private.sandbox_report_post_v1(uuid, text, text), private.sandbox_get_report_v1(uuid),
  private.sandbox_list_reports_v1(text, uuid, integer), private.sandbox_resolve_report_v1(uuid, text, text),
  private.sandbox_set_post_removed_v1(uuid, boolean, text), private.sandbox_set_account_suspended_v1(uuid, boolean, text),
  public.set_block_v1(uuid, boolean), public.set_mute_v1(uuid, boolean), public.report_post_v1(uuid, text, text),
  public.get_report_v1(uuid), public.list_reports_v1(text, uuid, integer), public.resolve_report_v1(uuid, text, text),
  public.set_post_removed_v1(uuid, boolean, text), public.set_account_suspended_v1(uuid, boolean, text)
  to authenticated;
