-- Keep the seeded rows and the shared post/profile cascade from the media migration.
alter table private.sandbox_post_reactions
  add column if not exists reacted_at timestamptz not null default statement_timestamp(),
  add column if not exists invite_id uuid references public.beta_invites(id) on delete cascade,
  add column if not exists save_target_kind text generated always as (
    case when kind = 'save' then 'beat' end
  ) stored;

-- Backfill membership for preexisting rows and remove rows without an active grant.
update private.sandbox_post_reactions r set invite_id = i.id
from auth.users u
join public.beta_invites i on lower(btrim(i.email)) = lower(u.email)
where u.id = r.profile_id and r.invite_id is null
  and u.email_confirmed_at is not null and not u.is_anonymous
  and i.status in ('pending', 'sent', 'accepted');
delete from private.sandbox_post_reactions r
where r.invite_id is null or exists (
  select from public.beta_invites i where i.id = r.invite_id and i.status in ('revoked', 'suspended')
);
alter table private.sandbox_post_reactions alter column invite_id set not null;

-- The legacy table permitted a trusted fixture to save a demo ID. Preserve such
-- saves on the parent, keeping the first timestamp if both rows already exist.
insert into private.sandbox_post_reactions as r (post_id, profile_id, kind, reacted_at, invite_id)
select p.beat_id, r.profile_id, 'save', min(r.reacted_at), r.invite_id
from private.sandbox_post_reactions r
join public.sandbox_posts p on p.id = r.post_id and p.kind = 'demo'
where r.kind = 'save'
group by p.beat_id, r.profile_id, r.invite_id
on conflict (post_id, profile_id, kind) do update
set reacted_at = least(r.reacted_at, excluded.reacted_at);
delete from private.sandbox_post_reactions r using public.sandbox_posts p
where r.post_id = p.id and p.kind = 'demo' and r.kind = 'save';
alter table private.sandbox_post_reactions
  drop constraint if exists sandbox_reaction_save_target,
  add constraint sandbox_reaction_save_target
    foreign key (post_id, save_target_kind) references public.sandbox_posts(id, kind) on delete cascade;

create index if not exists sandbox_reactions_profile_idx
  on private.sandbox_post_reactions (profile_id);
create index if not exists sandbox_reactions_invite_idx
  on private.sandbox_post_reactions (invite_id);
create index if not exists sandbox_reactions_saved_idx
  on private.sandbox_post_reactions (profile_id, reacted_at desc, post_id desc) where kind = 'save';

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

  -- Recheck the current grant after waiting, including the session age after a
  -- possible reactivation. The owner can also insert trusted local fixtures.
  if actor is not null then
    perform private.sandbox_require_tester_v1();
  end if;
  if new.invite_id is null then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  return new;
end;
$$;
revoke all on function private.sandbox_set_reaction_invite_v1() from public, anon, authenticated, service_role;
drop trigger if exists sandbox_set_reaction_invite on private.sandbox_post_reactions;
create trigger sandbox_set_reaction_invite before insert on private.sandbox_post_reactions
  for each row execute function private.sandbox_set_reaction_invite_v1();

create or replace function private.sandbox_purge_invite_reactions_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.sandbox_post_reactions where invite_id = old.id;
  return new;
end;
$$;
revoke all on function private.sandbox_purge_invite_reactions_v1() from public, anon, authenticated, service_role;
drop trigger if exists sandbox_purge_invite_reactions on public.beta_invites;
create trigger sandbox_purge_invite_reactions
  after update of status, email on public.beta_invites for each row
  when (new.status in ('revoked', 'suspended') or lower(btrim(old.email)) <> lower(btrim(new.email)))
  execute function private.sandbox_purge_invite_reactions_v1();

grant select, delete on private.sandbox_post_reactions to authenticated;
grant insert (post_id, profile_id, kind) on private.sandbox_post_reactions to authenticated;
drop policy if exists sandbox_own_reactions on private.sandbox_post_reactions;
create policy sandbox_own_reactions on private.sandbox_post_reactions for all to authenticated
  using (profile_id = (select auth.uid()) and (select private.sandbox_access_error_v1()) is null)
  with check (profile_id = (select auth.uid()) and (select private.sandbox_access_error_v1()) is null);

create or replace function private.sandbox_post_json_v1(post public.sandbox_posts)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'kind', p.kind, 'title', p.title, 'caption', p.caption,
    'createdAt', to_char(p.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'author', jsonb_build_object('id', author.id, 'handle', author.handle,
      'displayName', author.display_name, 'avatar', author.avatar),
    'audio', private.sandbox_media_ref_v1(audio, ttl.expires),
    'cover', private.sandbox_media_ref_v1(cover, ttl.expires),
    'counts', jsonb_build_object('likes', likes.total, 'saves', case when p.kind = 'beat' then saves.total else 0 end,
      'demos', (select count(*) from public.sandbox_posts child where child.beat_id = p.id)),
    'viewer', jsonb_build_object('liked', likes.own, 'saved', saves.own)
  ) || case p.kind when 'beat' then jsonb_build_object(
    'bpm', p.bpm, 'musicalKey', p.musical_key, 'genre', p.genre, 'mood', p.mood, 'tags', p.tags
  ) else jsonb_build_object('beatId', p.beat_id) end
  from public.sandbox_posts p
  join public.profiles author on author.id = p.author_id
  join private.sandbox_media audio on audio.path = p.audio_path
  left join private.sandbox_media cover on cover.path = p.cover_path
  cross join (select (floor(extract(epoch from statement_timestamp()))::bigint + 60)::text as expires) ttl
  cross join lateral (
    select count(*) as total, coalesce(bool_or(profile_id = auth.uid()), false) as own
    from private.sandbox_post_reactions where post_id = p.id and kind = 'like'
  ) likes
  cross join lateral (
    select count(*) as total, coalesce(bool_or(profile_id = auth.uid()), false) as own
    from private.sandbox_post_reactions where post_id = coalesce(p.beat_id, p.id) and kind = 'save'
  ) saves
  where p.id = post.id and (select private.sandbox_access_error_v1()) is null;
$$;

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
  from public.sandbox_posts p where p.id = sandbox_write_reaction_v1.post_id;
  if target is null then raise no_data_found using message = 'not_found'; end if;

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
  -- The target or actor may have been deleted after it was resolved.
  perform private.sandbox_require_tester_v1();
  if not exists (select from public.profiles where id = actor) then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  raise no_data_found using message = 'not_found';
end;
$$;

create or replace function public.like_post_v1(post_id uuid)
returns jsonb language sql volatile security invoker set search_path = ''
return private.sandbox_write_reaction_v1(post_id, 'like', true);

create or replace function public.unlike_post_v1(post_id uuid)
returns jsonb language sql volatile security invoker set search_path = ''
return private.sandbox_write_reaction_v1(post_id, 'like', false);

create or replace function public.save_beat_v1(post_id uuid)
returns jsonb language sql volatile security invoker set search_path = ''
return private.sandbox_write_reaction_v1(post_id, 'save', true);

create or replace function public.unsave_beat_v1(post_id uuid)
returns jsonb language sql volatile security invoker set search_path = ''
return private.sandbox_write_reaction_v1(post_id, 'save', false);

create or replace function public.list_saved_beats_v1(cursor text default null, page_limit integer default 20)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  cursor_fields text[];
  cursor_time timestamptz;
  cursor_id uuid;
begin
  perform private.sandbox_require_tester_v1();
  if page_limit is null or page_limit not between 1 and 50 then
    raise no_data_found using message = 'not_found';
  end if;
  if cursor is not null then
    cursor_fields := regexp_match(cursor,
      '^saved-v1[|]([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{6}Z)[|]([0-9a-f-]{36})$');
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
      select p as post, r.post_id, r.reacted_at from private.sandbox_post_reactions r
      join public.sandbox_posts p on p.id = r.post_id
      where r.profile_id = (select auth.uid()) and r.kind = 'save'
        and (cursor_time is null or (r.reacted_at, r.post_id) < (cursor_time, cursor_id))
      order by r.reacted_at desc, r.post_id desc limit page_limit + 1
    ), page as (
      select * from candidates order by reacted_at desc, post_id desc limit page_limit
    )
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(private.sandbox_post_json_v1(post) order by reacted_at desc, post_id desc)
        from page), '[]'::jsonb),
      'nextCursor', case when (select count(*) from candidates) > page_limit then (
        select 'saved-v1|' || to_char(reacted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || post_id
        from page order by reacted_at, post_id limit 1
      ) end
    )
  );
end;
$$;

revoke all on function private.sandbox_write_reaction_v1(uuid, text, boolean),
  public.like_post_v1(uuid), public.unlike_post_v1(uuid), public.save_beat_v1(uuid),
  public.unsave_beat_v1(uuid), public.list_saved_beats_v1(text, integer)
  from public, anon, authenticated, service_role;
grant execute on function private.sandbox_write_reaction_v1(uuid, text, boolean),
  public.like_post_v1(uuid), public.unlike_post_v1(uuid), public.save_beat_v1(uuid),
  public.unsave_beat_v1(uuid), public.list_saved_beats_v1(text, integer)
  to authenticated;
