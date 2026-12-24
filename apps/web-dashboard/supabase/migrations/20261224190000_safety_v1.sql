-- Safety: a text filter, reports on any content, public takedown notices, moderation decisions
-- with appeals and copyright strikes, rights declarations, and a copy of a person's own data.
-- Contract: docs/safety.md. Every table is private and reachable only through the functions below.
-- Content types are found by name, so other features add theirs without touching this file:
--   private.safety_target_<type>_v1(target uuid, as_viewer boolean) returns {"authorId", "text"} or null
--   private.safety_remove_<type>_v1(target uuid, removed boolean) returns boolean

-- 1. Tables ----------------------------------------------------------------------------------

create table private.blocked_terms (
  term text collate "C" primary key check (term ~ '^[^[:punct:][:space:]]+( [^[:punct:][:space:]]+)*$' and char_length(term) between 3 and 60),
  -- Also match inside a longer word or handle. Only for terms no ordinary word contains.
  anywhere boolean not null default false
);
-- A short starting list of unambiguous terms. The owner extends it in the dashboard.
insert into private.blocked_terms values
  ('nigger', false), ('niggers', false), ('faggot', true), ('kike', false), ('kikes', false), ('tranny', false), ('trannies', false),
  ('wetback', true), ('childporn', true), ('child porn', false), ('kiddie porn', false),
  ('sieg heil', false), ('heil hitler', false), ('white power', false);

-- Its row type is about to change; section 4 creates it again.
drop function private.sandbox_report_json_v1(private.sandbox_reports);
alter table private.sandbox_reports
  alter column reporter_id drop not null,
  add column target_type text not null default 'post'
    check (target_type in ('post', 'profile', 'comment', 'message', 'listing')),
  -- Who posted it, and the text as it was when it was reported.
  add column author_id uuid,
  add column excerpt text check (char_length(excerpt) <= 2000);
alter table private.sandbox_reports
  drop constraint sandbox_reports_reason_code_check,
  add constraint sandbox_reports_reason_code_check check (reason_code in ('spam', 'harassment', 'hate',
    'sexual_content', 'violence', 'self_harm', 'child_safety', 'impersonation', 'copyright', 'illegal',
    'inappropriate_content', 'other'));
create index sandbox_reports_target_idx on private.sandbox_reports (post_id, status);
create index sandbox_reports_author_idx on private.sandbox_reports (author_id) where author_id is not null;

create table private.takedown_notices (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('copyright', 'illegal', 'child_safety')),
  claimant_name text check (char_length(claimant_name) between 1 and 200),
  claimant_email text check (char_length(claimant_email) <= 320 and claimant_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  organisation text check (char_length(organisation) between 1 and 200),
  capacity text check (capacity in ('owner', 'agent')),
  work text check (char_length(work) between 1 and 2000),
  location text not null check (char_length(location) between 1 and 2000),
  explanation text not null check (char_length(explanation) between 1 and 4000),
  signature text check (char_length(signature) between 1 and 200),
  status text not null default 'open' check (status in ('open', 'accepted', 'rejected')),
  resolution text check (char_length(resolution) between 1 and 1000),
  created_at timestamptz not null default statement_timestamp(),
  resolved_at timestamptz,
  check ((status = 'open') = (resolved_at is null)),
  check (kind <> 'copyright' or (work is not null and capacity is not null and signature is not null)),
  -- Someone reporting child sexual abuse may stay anonymous.
  check (kind = 'child_safety' or (claimant_name is not null and claimant_email is not null))
);
create index takedown_notices_queue_idx on private.takedown_notices (status, created_at desc, id desc);
create index takedown_notices_recent_idx on private.takedown_notices (created_at);

create table private.moderation_decisions (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'profile', 'comment', 'message', 'listing')),
  target_id uuid not null,
  action text not null check (action in ('remove', 'suspend', 'warn')),
  ground text not null check (ground in ('copyright', 'illegal', 'terms')),
  -- The explanation the person reads: what broke which rule, and why.
  statement text not null check (char_length(statement) between 1 and 1000),
  excerpt text check (char_length(excerpt) <= 2000),
  source text not null check (source in ('report', 'notice', 'own_initiative')),
  notice_id uuid references private.takedown_notices(id) on delete set null,
  strike boolean not null default false,
  decided_by uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  appeal text check (char_length(appeal) between 1 and 2000),
  appealed_at timestamptz,
  review text check (char_length(review) between 1 and 1000),
  reviewed_at timestamptz,
  reversed_at timestamptz,
  check ((appeal is null) = (appealed_at is null)),
  check ((review is null) = (reviewed_at is null)),
  check (reversed_at is null or reviewed_at is not null)
);
-- One standing decision of each kind per target.
create unique index moderation_decisions_standing_idx
  on private.moderation_decisions (target_type, target_id, action) where reversed_at is null and action <> 'warn';
create index moderation_decisions_subject_idx on private.moderation_decisions (subject_id, created_at desc);
create index moderation_decisions_queue_idx on private.moderation_decisions (created_at desc, id desc);
create index moderation_decisions_notice_idx on private.moderation_decisions (notice_id) where notice_id is not null;

create table private.rights_declarations (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'listing')),
  -- The app declares before it publishes, so the target may not exist yet.
  target_id uuid not null,
  samples text not null check (samples in ('none', 'royalty_free', 'cleared')),
  sample_details text check (char_length(sample_details) between 1 and 1000),
  terms_version text not null check (char_length(terms_version) between 1 and 40),
  declared_at timestamptz not null default statement_timestamp(),
  primary key (target_type, target_id, profile_id),
  check (samples = 'none' or sample_details is not null)
);
create index rights_declarations_profile_idx on private.rights_declarations (profile_id);

alter table private.sandbox_moderation_audit
  drop constraint sandbox_moderation_audit_action_check,
  add constraint sandbox_moderation_audit_action_check check (action in ('review_report', 'dismiss_report',
    'take_down_post', 'restore_post', 'suspend_account', 'unsuspend_account', 'remove_content', 'warn_account',
    'accept_notice', 'reject_notice', 'uphold_decision', 'reverse_decision', 'change_filter'));

alter table private.blocked_terms enable row level security;
alter table private.takedown_notices enable row level security;
alter table private.moderation_decisions enable row level security;
alter table private.rights_declarations enable row level security;
revoke all on private.blocked_terms, private.takedown_notices, private.moderation_decisions,
  private.rights_declarations from public, anon, authenticated, service_role;

-- 2. Text filter -----------------------------------------------------------------------------

create function private.safety_text_blocked_v1(content text)
returns boolean language sql stable security definer set search_path = '' as $$
  with variants as (
    select regexp_replace(lower(regexp_replace(normalize(coalesce(content, ''), NFKC), '[\u200b-\u200f\u2060\ufeff]', '', 'g')),
      '_', ' ', 'g') as plain
  ), spellings as (
    select plain as body from variants
    union select translate(plain, '013457@$!', 'oieastasi') from variants
  )
  select exists (
    select from private.blocked_terms t, spellings s
    -- The database's own collation knows which characters are letters outside English.
    where case when t.anywhere then position(t.term in s.body) > 0
      else s.body ~ ('\m' || replace(t.term, ' ', '\s+') || '\M') collate "default" end
  );
$$;

create function private.safety_check_text_v1(content text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if private.safety_text_blocked_v1(content) then
    raise invalid_parameter_value using message = 'objectionable_content';
  end if;
end;
$$;

-- The trigger arguments name the columns people type into.
create function private.safety_filter_row_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  content text;
begin
  select string_agg(to_jsonb(new) ->> field, E'\n') into content from unnest(tg_argv) field;
  perform private.safety_check_text_v1(content);
  return new;
end;
$$;
create trigger safety_filter before insert or update of handle, display_name, bio, location on public.profiles
  for each row execute function private.safety_filter_row_v1('handle', 'display_name', 'bio', 'location');
create trigger safety_filter before insert or update of title, caption, genre, mood, tags on public.sandbox_posts
  for each row execute function private.safety_filter_row_v1('title', 'caption', 'genre', 'mood', 'tags');
create trigger safety_filter before insert or update of title, description, genre, moods, tags, contents on public.listings
  for each row execute function private.safety_filter_row_v1('title', 'description', 'genre', 'moods', 'tags', 'contents');
create trigger safety_filter before insert or update of name, includes on public.listing_options
  for each row execute function private.safety_filter_row_v1('name', 'includes');
create trigger safety_filter before insert or update of body on private.post_comments
  for each row execute function private.safety_filter_row_v1('body');

-- 3. Content types ---------------------------------------------------------------------------

create function private.safety_target_post_v1(target uuid, as_viewer boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('authorId', p.author_id, 'text', concat_ws(E'\n', p.title, p.caption))
  from public.sandbox_posts p
  where p.id = target and (as_viewer is not true or private.sandbox_post_visible_v1(p, false));
$$;
create function private.safety_remove_post_v1(target uuid, removed boolean)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.sandbox_posts p
  set removed_at = case when removed then coalesce(p.removed_at, statement_timestamp()) end,
      media_revision = p.media_revision + case when removed <> (p.removed_at is not null) then 1 else 0 end
  where p.id = target;
  return found;
end;
$$;

create function private.safety_target_listing_v1(target uuid, as_viewer boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('authorId', l.seller_id, 'text', concat_ws(E'\n', l.title, nullif(l.description, '')))
  from public.listings l
  where l.id = target and (as_viewer is not true or private.listing_visible_v1(l, false));
$$;
create function private.safety_remove_listing_v1(target uuid, removed boolean)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.listings l
  set removed_at = case when removed then coalesce(l.removed_at, statement_timestamp()) end,
      media_revision = l.media_revision + case when removed <> (l.removed_at is not null) then 1 else 0 end
  where l.id = target;
  return found;
end;
$$;

-- A profile cannot be removed on its own: the moderator warns or suspends the person.
create function private.safety_target_profile_v1(target uuid, as_viewer boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('authorId', p.id, 'text', concat_ws(E'\n', p.display_name, '@' || p.handle, nullif(p.bio, '')))
  from public.profiles p
  where p.id = target and (as_viewer is not true or private.sandbox_profile_unblocked_v1(p.id));
$$;

create function private.safety_target_v1(kind text, target uuid, as_viewer boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if kind is null or kind !~ '^[a-z]+$'
    or to_regprocedure(format('private.safety_target_%s_v1(uuid,boolean)', kind)) is null then
    return null;
  end if;
  execute format('select private.safety_target_%s_v1($1, $2)', kind) into result using target, as_viewer;
  return result;
end;
$$;

create function private.safety_remove_v1(kind text, target uuid, removed boolean)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  done boolean;
begin
  if kind is null or kind !~ '^[a-z]+$'
    or to_regprocedure(format('private.safety_remove_%s_v1(uuid,boolean)', kind)) is null then
    return false;
  end if;
  execute format('select private.safety_remove_%s_v1($1, $2)', kind) into done using target, removed;
  return coalesce(done, false);
end;
$$;

-- 4. Reports ---------------------------------------------------------------------------------

create function private.sandbox_report_json_v1(report private.sandbox_reports)
returns jsonb language sql stable set search_path = ''
return jsonb_build_object('id', report.id, 'postId', report.post_id, 'reporterId', report.reporter_id,
  'reasonCode', report.reason_code, 'note', report.note, 'status', report.status,
  'createdAt', report.created_at, 'resolvedAt', report.resolved_at,
  'targetType', report.target_type, 'targetId', report.post_id);

create function private.report_content_v1(kind text, target uuid, submitted_reason text, submitted_note text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  report private.sandbox_reports;
  content jsonb;
begin
  perform private.sandbox_require_tester_v1();
  if submitted_reason is null or char_length(submitted_note) > 500 or submitted_reason not in ('spam', 'harassment',
    'hate', 'sexual_content', 'violence', 'self_harm', 'child_safety', 'impersonation', 'copyright', 'illegal',
    'inappropriate_content', 'other') then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  content := private.safety_target_v1(kind, target, true);
  -- `forbidden` ends a session, so reporting yourself reads like nothing there.
  if content is null or content ->> 'authorId' = actor::text then
    raise no_data_found using message = 'not_found';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report:' || actor, 0));
  select r.* into report from private.sandbox_reports r
  where r.reporter_id = actor and r.post_id = target and r.status = 'open';
  if found then return private.sandbox_report_json_v1(report); end if;
  if (select count(*) from private.sandbox_reports r
    where r.reporter_id = actor and r.created_at > statement_timestamp() - interval '1 hour') >= 30 then
    raise program_limit_exceeded using message = 'slow_down';
  end if;
  insert into private.sandbox_reports (target_type, post_id, reporter_id, author_id, excerpt, reason_code, note)
  values (kind, target, actor, (content ->> 'authorId')::uuid, left(content ->> 'text', 2000), submitted_reason,
    nullif(btrim(submitted_note), ''))
  returning * into report;
  return private.sandbox_report_json_v1(report);
end;
$$;

create or replace function private.sandbox_report_post_v1(target uuid, submitted_reason text, submitted_note text)
returns jsonb language sql volatile security definer set search_path = ''
return private.report_content_v1('post', target, submitted_reason, submitted_note);

create function private.list_my_reports_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  return (select coalesce(jsonb_agg(row_json order by created_at desc), '[]') from (
    select r.created_at, private.sandbox_report_json_v1(r) || jsonb_build_object('actionTaken',
      r.status = 'reviewed' and exists (select from private.moderation_decisions d where d.target_type = r.target_type
        and d.target_id = r.post_id and d.reversed_at is null and d.created_at >= r.created_at)) as row_json
    from private.sandbox_reports r where r.reporter_id = auth.uid() order by r.created_at desc limit 50) mine);
end;
$$;

-- A deleted person does not stay behind in reports, neither as the author nor as the reporter.
create function private.safety_forget_person_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.sandbox_reports where target_type = 'profile' and post_id = old.id;
  update private.sandbox_reports set author_id = null, excerpt = null where author_id = old.id;
  update private.sandbox_reports set reporter_id = null, note = null where reporter_id = old.id;
  return old;
end;
$$;
create trigger safety_forget_person after delete on public.profiles
  for each row execute function private.safety_forget_person_v1();

-- 5. Takedown notices ------------------------------------------------------------------------

-- What the privacy policy promises: handled notices go after three years, handled reports after two.
create function private.safety_purge_v1()
returns void language sql volatile security definer set search_path = '' as $$
  delete from private.takedown_notices where resolved_at < statement_timestamp() - interval '3 years';
  delete from private.sandbox_reports where resolved_at < statement_timestamp() - interval '2 years';
$$;

-- Open to people without an account, as notice and action has to be.
create function public.submit_takedown_notice_v1(notice jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  field text;
  saved private.takedown_notices;
begin
  if notice is null or jsonb_typeof(notice) <> 'object'
    or notice -> 'goodFaith' is distinct from 'true'::jsonb or notice -> 'accurate' is distinct from 'true'::jsonb then
    raise invalid_parameter_value using message = 'invalid_notice';
  end if;
  foreach field in array array['kind', 'name', 'email', 'organisation', 'capacity', 'work', 'location', 'explanation', 'signature'] loop
    if jsonb_typeof(notice -> field) not in ('string', 'null') then
      raise invalid_parameter_value using message = 'invalid_notice';
    end if;
    notice := notice || jsonb_build_object(field, nullif(btrim(notice ->> field, E' \t\r\n'), ''));
  end loop;

  perform pg_advisory_xact_lock(hashtextextended('takedown_notices', 0));
  if (select count(*) >= 200 or count(*) filter (where lower(n.claimant_email) = lower(notice ->> 'email')) >= 10
    from private.takedown_notices n where n.created_at > statement_timestamp() - interval '1 hour') then
    raise program_limit_exceeded using message = 'slow_down';
  end if;
  perform private.safety_purge_v1();
  begin
    insert into private.takedown_notices (kind, claimant_name, claimant_email, organisation, capacity, work,
      location, explanation, signature)
    values (notice ->> 'kind', notice ->> 'name', notice ->> 'email', notice ->> 'organisation', notice ->> 'capacity',
      notice ->> 'work', notice ->> 'location', notice ->> 'explanation', notice ->> 'signature')
    returning * into saved;
  exception when check_violation or not_null_violation then
    raise invalid_parameter_value using message = 'invalid_notice';
  end;
  return jsonb_build_object('reference', saved.id, 'receivedAt', saved.created_at);
end;
$$;

-- The reference is unguessable, so it is the key. A notice with an address needs that address too.
create function public.takedown_notice_status_v1(reference uuid, email text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  found_notice private.takedown_notices;
begin
  select n.* into found_notice from private.takedown_notices n
  where n.id = reference and lower(n.claimant_email) is not distinct from nullif(lower(btrim(email)), '');
  if not found then raise no_data_found using message = 'not_found'; end if;
  return jsonb_build_object('reference', found_notice.id, 'status', found_notice.status,
    'receivedAt', found_notice.created_at, 'resolvedAt', found_notice.resolved_at, 'resolution', found_notice.resolution);
end;
$$;

-- 6. Decisions -------------------------------------------------------------------------------

-- Standing copyright strikes from the last twelve months. At three, the queue recommends suspension.
create function private.copyright_strikes_v1(person uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from private.moderation_decisions d
  where d.subject_id = person and d.strike and d.reversed_at is null
    and d.created_at > statement_timestamp() - interval '12 months';
$$;

create function private.decision_json_v1(decision private.moderation_decisions)
returns jsonb language sql stable set search_path = ''
return jsonb_build_object('id', decision.id, 'targetType', decision.target_type, 'targetId', decision.target_id,
  'action', decision.action, 'ground', decision.ground, 'statement', decision.statement, 'excerpt', decision.excerpt,
  'source', decision.source, 'strike', decision.strike, 'createdAt', decision.created_at, 'appeal', decision.appeal,
  'appealedAt', decision.appealed_at, 'review', decision.review, 'reviewedAt', decision.reviewed_at,
  'reversedAt', decision.reversed_at,
  'appealUntil', case when decision.appealed_at is null and decision.reviewed_at is null
    then decision.created_at + interval '6 months' end);

create function private.moderation_audit_v1(audit_action text, target uuid, reason text)
returns void language sql volatile security definer set search_path = '' as $$
  insert into private.sandbox_moderation_audit (actor_id, action, target_id, reason)
  values (auth.uid(), audit_action, target, left(reason, 500));
$$;

-- Without a target: it opens the person's list of decisions, since the content may be gone.
create function private.moderation_notify_v1(recipient uuid, message text)
returns void language sql volatile security definer set search_path = '' as $$
  select private.notify_v1(recipient, 'moderation', preview => message);
$$;

create function private.moderate_v1(kind text, target uuid, decided_action text, ground text, statement text, notice uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  content jsonb;
  person uuid;
  decision private.moderation_decisions;
  reports integer;
begin
  perform private.sandbox_require_owner_v1();
  statement := btrim(statement);
  if decided_action is null or decided_action not in ('remove', 'suspend', 'warn')
    or ground is null or ground not in ('copyright', 'illegal', 'terms')
    or statement is null or char_length(statement) not between 1 and 1000 then
    raise invalid_parameter_value using message = 'invalid_decision';
  end if;
  if notice is not null and not exists (select from private.takedown_notices n where n.id = notice) then
    raise no_data_found using message = 'not_found';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('moderate:' || target, 0));
  content := private.safety_target_v1(kind, target, false);
  if content is null then raise no_data_found using message = 'not_found'; end if;
  person := (content ->> 'authorId')::uuid;
  -- Suspension belongs to the person, whatever content led to it.
  if decided_action = 'suspend' then
    if private.has_role(person, 'admin') then raise insufficient_privilege using message = 'forbidden'; end if;
    if exists (select from private.moderation_decisions d
      where d.subject_id = person and d.action = 'suspend' and d.reversed_at is null) then
      raise invalid_parameter_value using message = 'already_decided';
    end if;
  elsif decided_action = 'remove' and exists (select from private.moderation_decisions d
    where (d.target_type, d.target_id, d.action) = (kind, target, 'remove') and d.reversed_at is null) then
    raise invalid_parameter_value using message = 'already_decided';
  end if;

  if decided_action = 'remove' and not private.safety_remove_v1(kind, target, true) then
    raise invalid_parameter_value using message = 'invalid_decision';
  elsif decided_action = 'suspend' then
    perform private.set_account_suspended_v1(person, true, statement);
  end if;

  update private.sandbox_reports r set status = 'reviewed', resolved_at = statement_timestamp()
  where r.target_type = kind and r.post_id = target and r.status = 'open';
  get diagnostics reports = row_count;
  if notice is not null then
    update private.takedown_notices n set status = 'accepted', resolved_at = statement_timestamp(),
      resolution = 'We removed the content you reported or acted on the account behind it.'
    where n.id = notice and n.status <> 'accepted';
    if found then perform private.moderation_audit_v1('accept_notice', notice, statement); end if;
  end if;
  insert into private.moderation_decisions (subject_id, target_type, target_id, action, ground, statement, excerpt,
    source, notice_id, strike, decided_by)
  values (person, kind, target, decided_action, ground, statement, left(content ->> 'text', 2000),
    case when notice is not null then 'notice' when reports > 0 then 'report' else 'own_initiative' end,
    notice, ground = 'copyright' and decided_action = 'remove', auth.uid())
  returning * into decision;
  perform private.moderation_audit_v1(case decided_action when 'remove' then 'remove_content'
    when 'suspend' then 'suspend_account' else 'warn_account' end,
    case decided_action when 'remove' then target else person end, statement);
  perform private.moderation_notify_v1(person, left(statement, 140));
  perform private.safety_purge_v1();
  return private.decision_json_v1(decision) || jsonb_build_object('strikes', private.copyright_strikes_v1(person));
end;
$$;

create function private.list_my_decisions_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  return jsonb_build_object('strikes', private.copyright_strikes_v1(auth.uid()), 'items',
    (select coalesce(jsonb_agg(private.decision_json_v1(d) order by d.created_at desc), '[]')
      from (select * from private.moderation_decisions where subject_id = auth.uid()
        order by created_at desc limit 100) d));
end;
$$;

create function private.appeal_decision_v1(decision_id uuid, message text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  decision private.moderation_decisions;
begin
  perform private.sandbox_require_tester_v1();
  message := btrim(message);
  if message is null or char_length(message) not between 1 and 2000 then
    raise invalid_parameter_value using message = 'invalid_appeal';
  end if;
  select d.* into decision from private.moderation_decisions d
  where d.id = decision_id and d.subject_id = auth.uid() for update;
  if not found then raise no_data_found using message = 'not_found'; end if;
  if decision.appealed_at is not null or decision.reviewed_at is not null
    or decision.created_at < statement_timestamp() - interval '6 months' then
    raise invalid_parameter_value using message = 'appeal_closed';
  end if;
  update private.moderation_decisions d set appeal = message, appealed_at = statement_timestamp()
  where d.id = decision_id returning d.* into decision;
  return private.decision_json_v1(decision);
end;
$$;

-- Answers an appeal, or takes a decision back without one (for example after an email from
-- somebody who is suspended and cannot open the app).
create function private.review_decision_v1(decision_id uuid, reversed boolean, reason text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  decision private.moderation_decisions;
begin
  perform private.sandbox_require_owner_v1();
  reason := btrim(reason);
  if reversed is null or reason is null or char_length(reason) not between 1 and 1000 then
    raise invalid_parameter_value using message = 'invalid_decision';
  end if;
  select d.* into decision from private.moderation_decisions d where d.id = decision_id for update;
  if not found then raise no_data_found using message = 'not_found'; end if;
  if decision.reversed_at is not null or (not reversed and decision.reviewed_at is not null) then
    raise invalid_parameter_value using message = 'already_decided';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('moderate:' || decision.target_id, 0));
  update private.moderation_decisions d set review = reason, reviewed_at = statement_timestamp(),
    reversed_at = case when reversed then statement_timestamp() end
  where d.id = decision_id returning d.* into decision;
  if reversed and decision.action = 'remove' then
    -- The author may have deleted it meanwhile; the strike is lifted either way.
    perform private.safety_remove_v1(decision.target_type, decision.target_id, false);
  elsif reversed and decision.action = 'suspend' then
    perform private.set_account_suspended_v1(decision.subject_id, false, reason);
    perform private.moderation_audit_v1('unsuspend_account', decision.subject_id, reason);
  end if;
  perform private.moderation_audit_v1(case when reversed then 'reverse_decision' else 'uphold_decision' end, decision_id, reason);
  perform private.moderation_notify_v1(decision.subject_id, left(reason, 140));
  return private.decision_json_v1(decision);
end;
$$;

create function private.resolve_takedown_notice_v1(notice_id uuid, reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.sandbox_require_owner_v1();
  reason := btrim(reason);
  if reason is null or char_length(reason) not between 1 and 1000 then
    raise invalid_parameter_value using message = 'invalid_decision';
  end if;
  update private.takedown_notices n set status = 'rejected', resolution = reason, resolved_at = statement_timestamp()
  where n.id = notice_id and n.status = 'open';
  if not found then raise no_data_found using message = 'not_found'; end if;
  perform private.moderation_audit_v1('reject_notice', notice_id, reason);
end;
$$;

-- 7. The moderation queue --------------------------------------------------------------------

create function private.safety_person_v1(person uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'handle', p.handle, 'displayName', p.display_name,
    'strikes', private.copyright_strikes_v1(p.id),
    'suspended', exists (select from private.accounts a where a.user_id = p.id and a.status = 'suspended'),
    'decisions', (select count(*) from private.moderation_decisions d where d.subject_id = p.id and d.reversed_at is null))
  from public.profiles p where p.id = person;
$$;

-- What the moderator sees about one piece of content, whether or not it is visible in the app.
create function private.safety_case_v1(kind text, target uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('targetType', kind, 'targetId', target, 'exists', content is not null,
    'text', content ->> 'text', 'author', private.safety_person_v1((content ->> 'authorId')::uuid),
    'openReports', (select count(*) from private.sandbox_reports r
      where r.target_type = kind and r.post_id = target and r.status = 'open'),
    'removed', exists (select from private.moderation_decisions d where d.target_type = kind and d.target_id = target
      and d.action = 'remove' and d.reversed_at is null),
    'rights', (select jsonb_build_object('samples', x.samples, 'details', x.sample_details, 'declaredAt', x.declared_at)
      from private.rights_declarations x where x.target_type = kind and x.target_id = target
        and x.profile_id = (content ->> 'authorId')::uuid))
  from (select private.safety_target_v1(kind, target, false) as content) found_content;
$$;

create function private.inspect_content_v1(kind text, target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.sandbox_require_owner_v1();
  return private.safety_case_v1(kind, target);
end;
$$;

-- Finds what a notice describes in words. Private messages are never searchable.
create function private.find_content_v1(query text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  pattern text;
begin
  perform private.sandbox_require_owner_v1();
  query := btrim(query);
  if query is null or char_length(query) not between 2 and 100 then return '[]'; end if;
  pattern := '%' || replace(replace(replace(ltrim(query, '@'), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return (select coalesce(jsonb_agg(private.safety_case_v1(kind, id) order by rank, created_at desc), '[]') from (
    (select 1 as rank, 'profile' as kind, p.id, p.created_at from public.profiles p
      where p.handle ilike pattern or p.display_name ilike pattern order by p.created_at desc limit 10)
    union all
    (select 2, 'post', p.id, p.created_at from public.sandbox_posts p join public.profiles a on a.id = p.author_id
      where p.title ilike pattern or a.handle ilike pattern order by p.created_at desc limit 20)
    union all
    (select 3, 'listing', l.id, l.created_at from public.listings l join public.profiles a on a.id = l.seller_id
      where l.title ilike pattern or a.handle ilike pattern order by l.created_at desc limit 20)
  ) hits);
end;
$$;

-- One page of reports, notices or appeals, newest first. `open_only` keeps what still needs an answer.
create function private.moderation_queue_v1(queue text, open_only boolean, cursor uuid, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  boundary timestamptz;
  items jsonb;
begin
  perform private.sandbox_require_owner_v1();
  perform private.require_page_limit_v1(page_limit);
  if open_only is null or queue is null or queue not in ('reports', 'notices', 'decisions') then
    raise no_data_found using message = 'not_found';
  end if;
  if cursor is not null then
    select x.at into boundary from (
      select r.created_at as at from private.sandbox_reports r where queue = 'reports' and r.id = cursor
      union all select n.created_at from private.takedown_notices n where queue = 'notices' and n.id = cursor
      union all select d.created_at from private.moderation_decisions d where queue = 'decisions' and d.id = cursor) x;
    if boundary is null then raise no_data_found using message = 'not_found'; end if;
  end if;

  if queue = 'reports' then
    select jsonb_agg(entry order by created_at desc, id desc) into items from (
      select r.created_at, r.id, private.sandbox_report_json_v1(r) || jsonb_build_object('excerpt', r.excerpt,
        'reporter', private.safety_person_v1(r.reporter_id), 'content', private.safety_case_v1(r.target_type, r.post_id)) as entry
      from private.sandbox_reports r where (not open_only or r.status = 'open')
        and (cursor is null or (r.created_at, r.id) < (boundary, cursor))
      order by r.created_at desc, r.id desc limit page_limit + 1) page;
  elsif queue = 'notices' then
    select jsonb_agg(entry order by created_at desc, id desc) into items from (
      select n.created_at, n.id, jsonb_build_object('id', n.id, 'kind', n.kind, 'name', n.claimant_name,
        'email', n.claimant_email, 'organisation', n.organisation, 'capacity', n.capacity, 'work', n.work,
        'location', n.location, 'explanation', n.explanation, 'signature', n.signature, 'status', n.status,
        'resolution', n.resolution, 'createdAt', n.created_at, 'resolvedAt', n.resolved_at) as entry
      from private.takedown_notices n where (not open_only or n.status = 'open')
        and (cursor is null or (n.created_at, n.id) < (boundary, cursor))
      order by n.created_at desc, n.id desc limit page_limit + 1) page;
  else
    select jsonb_agg(entry order by created_at desc, id desc) into items from (
      select d.created_at, d.id, private.decision_json_v1(d)
        || jsonb_build_object('subject', private.safety_person_v1(d.subject_id)) as entry
      from private.moderation_decisions d
      where (not open_only or (d.appealed_at is not null and d.reviewed_at is null))
        and (cursor is null or (d.created_at, d.id) < (boundary, cursor))
      order by d.created_at desc, d.id desc limit page_limit + 1) page;
  end if;
  items := coalesce(items, '[]');
  return jsonb_build_object(
    'items', case when jsonb_array_length(items) > page_limit then items - page_limit else items end,
    'nextCursor', case when jsonb_array_length(items) > page_limit then items -> (page_limit - 1) ->> 'id' end,
    'open', jsonb_build_object(
      'reports', (select count(*) from private.sandbox_reports where status = 'open'),
      'notices', (select count(*) from private.takedown_notices where status = 'open'),
      'decisions', (select count(*) from private.moderation_decisions where appealed_at is not null and reviewed_at is null)));
end;
$$;

create function private.blocked_terms_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.sandbox_require_owner_v1();
  return (select coalesce(jsonb_agg(jsonb_build_object('term', t.term, 'anywhere', t.anywhere) order by t.term), '[]')
    from private.blocked_terms t);
end;
$$;

create function private.set_blocked_term_v1(new_term text, match_anywhere boolean, enabled boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.sandbox_require_owner_v1();
  new_term := regexp_replace(lower(btrim(new_term)), '\s+', ' ', 'g');
  if enabled is null or match_anywhere is null then
    raise invalid_parameter_value using message = 'invalid_term';
  elsif enabled then
    insert into private.blocked_terms as t values (new_term, match_anywhere)
    on conflict (term) do update set anywhere = excluded.anywhere;
  else
    delete from private.blocked_terms t where t.term = new_term;
  end if;
  perform private.moderation_audit_v1('change_filter', auth.uid(),
    case when enabled then 'Added: ' else 'Removed: ' end || new_term);
exception when check_violation or not_null_violation then
  raise invalid_parameter_value using message = 'invalid_term';
end;
$$;

-- 8. For every member ------------------------------------------------------------------------

create function private.declare_rights_v1(kind text, target uuid, samples text, details text, version text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_member_v1();
  insert into private.rights_declarations as x (profile_id, target_type, target_id, samples, sample_details, terms_version)
  values (auth.uid(), kind, target, samples, nullif(btrim(details), ''), version)
  on conflict (target_type, target_id, profile_id) do update set samples = excluded.samples,
    sample_details = excluded.sample_details, terms_version = excluded.terms_version, declared_at = excluded.declared_at;
exception when check_violation or not_null_violation then
  raise invalid_parameter_value using message = 'invalid_declaration';
end;
$$;

create function private.list_blocked_people_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'handle', p.handle, 'displayName', p.display_name,
    'relationship', r.kind) order by p.handle, r.kind), '[]')
  from (select 'block' as kind, b.target_id from private.sandbox_blocks b where b.actor_id = auth.uid()
    union all select 'mute', m.target_id from private.sandbox_mutes m where m.actor_id = auth.uid()) r
  join public.profiles p on p.id = r.target_id);
end;
$$;

-- A copy of everything stored about the caller (GDPR articles 15 and 20). Later features add a
-- section by creating private.export_section_<name>_v1(person uuid) returns jsonb.
create function private.export_my_data_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  result jsonb;
  extra record;
  section jsonb;
begin
  perform private.sandbox_require_tester_v1();
  result := jsonb_build_object(
    'exportedAt', statement_timestamp(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'createdAt', u.created_at,
      'lastSignInAt', u.last_sign_in_at, 'termsVersion', a.terms_version, 'termsAcceptedAt', a.terms_accepted_at)
      from auth.users u left join private.accounts a on a.user_id = u.id where u.id = actor),
    'signIns', (select coalesce(jsonb_agg(jsonb_build_object('startedAt', s.created_at, 'lastUsedAt', s.refreshed_at,
      'device', s.user_agent, 'ip', host(s.ip)) order by s.created_at), '[]') from auth.sessions s where s.user_id = actor),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = actor),
    'posts', (select coalesce(jsonb_agg(to_jsonb(p) - 'beat_kind' - 'media_revision' order by p.created_at), '[]')
      from public.sandbox_posts p where p.author_id = actor),
    'listings', (select coalesce(jsonb_agg(to_jsonb(l) - 'media_revision' || jsonb_build_object('options',
      (select coalesce(jsonb_agg(to_jsonb(o) - 'listing_id' order by o.position), '[]') from public.listing_options o
        where o.listing_id = l.id)) order by l.created_at), '[]') from public.listings l where l.seller_id = actor),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('path', m.path, 'type', m.content_type, 'bytes', m.bytes)
      order by m.path), '[]') from private.sandbox_media m where m.owner_id = actor),
    'likesAndSaves', (select coalesce(jsonb_agg(jsonb_build_object('postId', r.post_id, 'kind', r.kind, 'at', r.reacted_at)
      order by r.reacted_at), '[]') from private.sandbox_post_reactions r where r.profile_id = actor),
    'following', (select coalesce(jsonb_agg(jsonb_build_object('profileId', f.followee_id, 'at', f.created_at)
      order by f.created_at), '[]') from private.follows f where f.follower_id = actor),
    'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'postId', c.post_id, 'text', c.body,
      'at', c.created_at) order by c.created_at), '[]') from private.post_comments c where c.author_id = actor),
    'commentLikes', (select coalesce(jsonb_agg(jsonb_build_object('commentId', l.comment_id, 'at', l.created_at)
      order by l.created_at), '[]') from private.comment_likes l where l.profile_id = actor),
    'shares', (select coalesce(jsonb_agg(jsonb_build_object('postId', s.post_id, 'channel', s.channel, 'at', s.created_at)
      order by s.created_at), '[]') from private.post_shares s where s.profile_id = actor),
    'listening', (select coalesce(jsonb_agg(jsonb_build_object('postId', e.post_id, 'kind', e.kind, 'source', e.source,
      'playedMs', e.played_ms, 'at', e.created_at) order by e.created_at), '[]')
      from private.feed_events e where e.profile_id = actor),
    'blockedAndMuted', private.list_blocked_people_v1(),
    'reportsMade', (select coalesce(jsonb_agg(private.sandbox_report_json_v1(r) order by r.created_at), '[]')
      from private.sandbox_reports r where r.reporter_id = actor),
    'moderationDecisions', (select coalesce(jsonb_agg(private.decision_json_v1(d) order by d.created_at), '[]')
      from private.moderation_decisions d where d.subject_id = actor),
    'rightsDeclarations', (select coalesce(jsonb_agg(to_jsonb(x) - 'profile_id' order by x.declared_at), '[]')
      from private.rights_declarations x where x.profile_id = actor));
  for extra in
    select p.proname, substring(p.proname from '^export_section_([a-z_]+)_v1$') as name from pg_catalog.pg_proc p
    where p.pronamespace = 'private'::regnamespace and p.proname ~ '^export_section_[a-z_]+_v1$'
      and p.pronargs = 1 and p.proargtypes[0] = 'uuid'::regtype
  loop
    execute format('select private.%I($1)', extra.proname) into section using actor;
    result := result || jsonb_build_object(extra.name, section);
  end loop;
  return result;
end;
$$;

create function private.export_section_orders_v1(person uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'purchases', (select coalesce(jsonb_agg(jsonb_build_object('orderId', o.id, 'licensee', o.licensee, 'status', o.status,
      'currency', o.currency, 'totalCents', o.total_cents, 'chargedCents', o.charged_cents, 'at', o.created_at, 'paidAt', o.paid_at,
      'items', (select coalesce(jsonb_agg(jsonb_build_object('title', i.listing_title, 'option', i.option_name,
        'seller', i.seller_handle, 'paidCents', i.paid_cents, 'status', i.status, 'downloadedAt', i.downloaded_at)
        order by i.position), '[]') from private.commerce_items i where i.order_id = o.id)) order by o.created_at), '[]')
      from private.commerce_orders o where o.buyer_id = person),
    'sales', (select coalesce(jsonb_agg(jsonb_build_object('title', i.listing_title, 'option', i.option_name,
      'currency', o.currency, 'paidCents', i.paid_cents, 'feeCents', i.fee_cents, 'status', i.status, 'paidAt', o.paid_at)
      order by o.paid_at), '[]') from private.commerce_items i join private.commerce_orders o on o.id = i.order_id
      where i.seller_id = person and o.paid_at is not null));
$$;

create function private.export_section_messages_v1(person uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'sent', (select coalesce(jsonb_agg(jsonb_build_object('conversationId', m.conversation_id, 'text', m.body,
      'attachment', m.attachment, 'at', m.created_at) order by m.created_at), '[]')
      from private.messages m where m.sender_id = person),
    'conversations', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id,
      'with', case when c.low_id = person then c.high_id else c.low_id end, 'since', c.created_at) order by c.created_at), '[]')
      from private.conversations c where person in (c.low_id, c.high_id)),
    'offers', (select coalesce(jsonb_agg(jsonb_build_object('listingId', o.listing_id, 'kind', o.kind, 'priceCents', o.price_cents,
      'currency', o.currency, 'state', o.state, 'at', o.created_at) order by o.created_at), '[]')
      from private.offers o where o.sender_id = person),
    'notificationSettings', (select to_jsonb(p) - 'profile_id' from private.notification_preferences p where p.profile_id = person));
$$;

-- 9. Public surface --------------------------------------------------------------------------

create function public.report_content_v1(target_type text, target_id uuid, reason_code text, note text default null)
returns jsonb language sql volatile security invoker set search_path = ''
return private.report_content_v1(target_type, target_id, reason_code, note);
create function public.list_my_reports_v1()
returns jsonb language sql stable security invoker set search_path = '' return private.list_my_reports_v1();
create function public.list_my_decisions_v1()
returns jsonb language sql stable security invoker set search_path = '' return private.list_my_decisions_v1();
create function public.appeal_decision_v1(decision_id uuid, message text)
returns jsonb language sql volatile security invoker set search_path = ''
return private.appeal_decision_v1(decision_id, message);
create function public.declare_rights_v1(target_type text, target_id uuid, samples text, sample_details text, terms_version text)
returns void language sql volatile security invoker set search_path = ''
return private.declare_rights_v1(target_type, target_id, samples, sample_details, terms_version);
create function public.list_blocked_people_v1()
returns jsonb language sql stable security invoker set search_path = '' return private.list_blocked_people_v1();
create function public.export_my_data_v1()
returns jsonb language sql stable security invoker set search_path = '' return private.export_my_data_v1();
create function public.moderation_queue_v1(queue text, open_only boolean default true, cursor uuid default null, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
return private.moderation_queue_v1(queue, open_only, cursor, page_limit);
create function public.inspect_content_v1(target_type text, target_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
return private.inspect_content_v1(target_type, target_id);
create function public.find_content_v1(query text)
returns jsonb language sql stable security invoker set search_path = '' return private.find_content_v1(query);
create function public.moderate_v1(target_type text, target_id uuid, action text, ground text, statement text, notice_id uuid default null)
returns jsonb language sql volatile security invoker set search_path = ''
return private.moderate_v1(target_type, target_id, action, ground, statement, notice_id);
create function public.review_decision_v1(decision_id uuid, reversed boolean, reason text)
returns jsonb language sql volatile security invoker set search_path = ''
return private.review_decision_v1(decision_id, reversed, reason);
create function public.reject_takedown_notice_v1(notice_id uuid, reason text)
returns void language sql volatile security invoker set search_path = ''
return private.resolve_takedown_notice_v1(notice_id, reason);
create function public.list_blocked_terms_v1()
returns jsonb language sql stable security invoker set search_path = '' return private.blocked_terms_v1();
create function public.set_blocked_term_v1(term text, anywhere boolean, enabled boolean)
returns void language sql volatile security invoker set search_path = ''
return private.set_blocked_term_v1(term, anywhere, enabled);

revoke all on function private.safety_text_blocked_v1(text), private.safety_check_text_v1(text),
  private.safety_filter_row_v1(), private.safety_target_post_v1(uuid, boolean), private.safety_remove_post_v1(uuid, boolean),
  private.safety_target_listing_v1(uuid, boolean), private.safety_remove_listing_v1(uuid, boolean),
  private.safety_target_profile_v1(uuid, boolean), private.safety_target_v1(text, uuid, boolean),
  private.safety_remove_v1(text, uuid, boolean), private.safety_forget_person_v1(), private.safety_purge_v1(),
  private.sandbox_report_json_v1(private.sandbox_reports), private.copyright_strikes_v1(uuid), private.decision_json_v1(private.moderation_decisions),
  private.moderation_audit_v1(text, uuid, text), private.moderation_notify_v1(uuid, text),
  private.safety_person_v1(uuid), private.safety_case_v1(text, uuid), private.export_section_orders_v1(uuid),
  private.export_section_messages_v1(uuid)
  from public, anon, authenticated, service_role;

do $$
declare
  fn regprocedure;
begin
  -- Members call the public function, which runs the private one as them.
  foreach fn in array array[
    'private.report_content_v1(text,uuid,text,text)', 'private.list_my_reports_v1()', 'private.list_my_decisions_v1()',
    'private.appeal_decision_v1(uuid,text)', 'private.declare_rights_v1(text,uuid,text,text,text)',
    'private.list_blocked_people_v1()', 'private.export_my_data_v1()', 'private.moderation_queue_v1(text,boolean,uuid,integer)',
    'private.inspect_content_v1(text,uuid)', 'private.find_content_v1(text)',
    'private.moderate_v1(text,uuid,text,text,text,uuid)', 'private.review_decision_v1(uuid,boolean,text)',
    'private.resolve_takedown_notice_v1(uuid,text)', 'private.blocked_terms_v1()',
    'private.set_blocked_term_v1(text,boolean,boolean)',
    'public.report_content_v1(text,uuid,text,text)', 'public.list_my_reports_v1()', 'public.list_my_decisions_v1()',
    'public.appeal_decision_v1(uuid,text)', 'public.declare_rights_v1(text,uuid,text,text,text)',
    'public.list_blocked_people_v1()', 'public.export_my_data_v1()', 'public.moderation_queue_v1(text,boolean,uuid,integer)',
    'public.inspect_content_v1(text,uuid)', 'public.find_content_v1(text)',
    'public.moderate_v1(text,uuid,text,text,text,uuid)', 'public.review_decision_v1(uuid,boolean,text)',
    'public.reject_takedown_notice_v1(uuid,text)', 'public.list_blocked_terms_v1()',
    'public.set_blocked_term_v1(text,boolean,boolean)']::regprocedure[]
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;
revoke all on function public.submit_takedown_notice_v1(jsonb), public.takedown_notice_status_v1(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_takedown_notice_v1(jsonb), public.takedown_notice_status_v1(uuid, text)
  to anon, authenticated;
