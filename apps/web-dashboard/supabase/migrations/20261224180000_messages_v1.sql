-- One-to-one conversations, licence offers, service requests, notifications and push delivery.
-- Contract: docs/messages.md. Clients only call the public *_v1 functions. Every table is private,
-- without a grant to any client role, and the functions check that the caller is one of the two people.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- 1. Tables ----------------------------------------------------------------------------------

create table private.conversations (
  id uuid primary key default gen_random_uuid(),
  low_id uuid not null references public.profiles(id) on delete cascade,
  high_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  last_seq bigint not null default 0,
  last_message_at timestamptz not null default statement_timestamp(),
  unique (low_id, high_id),
  check (low_id < high_id)
);
create index conversations_high_idx on private.conversations (high_id);
create index conversations_creator_idx on private.conversations (created_by, created_at);

-- Positions are message numbers. A new conversation has both rows from the start.
create table private.conversation_members (
  conversation_id uuid not null references private.conversations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  muted boolean not null default false,
  read_seq bigint not null default 0,
  delivered_seq bigint not null default 0,
  -- "Delete chat" hides everything up to here for this person only.
  cleared_seq bigint not null default 0,
  primary key (conversation_id, profile_id)
);
create index conversation_members_profile_idx on private.conversation_members (profile_id);

create table private.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references private.conversations(id) on delete cascade,
  seq bigint not null,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  -- Chosen by the sending device, so a retry never sends twice.
  client_id uuid not null,
  body text check (char_length(body) between 1 and 1000),
  -- A snapshot of the shared item. Offers keep their live state in private.offers.
  attachment jsonb,
  created_at timestamptz not null default statement_timestamp(),
  removed_at timestamptz,
  unique (conversation_id, seq),
  unique (sender_id, client_id),
  check (body is not null or attachment is not null)
);
create index messages_sender_idx on private.messages (sender_id, created_at);

create table private.offers (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null unique references private.messages(id) on delete cascade,
  kind text not null check (kind in ('offer', 'service_request')),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  option_key text not null,
  price_cents integer not null check (price_cents between 50 and 10000000),
  currency text not null default 'usd' check (currency = 'usd'),
  state text not null default 'pending' check (state in ('pending', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz not null default statement_timestamp(),
  responded_at timestamptz,
  expires_at timestamptz not null default statement_timestamp() + interval '14 days',
  order_id uuid,
  used_at timestamptz,
  check (buyer_id <> seller_id and sender_id in (buyer_id, seller_id)),
  check ((order_id is null) = (used_at is null))
);
create index offers_listing_idx on private.offers (listing_id);
create index offers_buyer_idx on private.offers (buyer_id);
create index offers_seller_idx on private.offers (seller_id);
create index offers_sender_idx on private.offers (sender_id);

create table private.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('like', 'demo', 'follow', 'comment', 'reply', 'comment_like',
    'offer_received', 'offer_accepted', 'offer_declined', 'service_request',
    'sale', 'order_paid', 'order_refunded', 'order_delivered', 'moderation')),
  -- The person who did it last. Null for messages from BeatHUB.
  actor_id uuid references public.profiles(id) on delete cascade,
  target_type text check (target_type in ('post', 'profile', 'conversation', 'listing', 'order')),
  target_id uuid,
  preview text check (char_length(preview) <= 200),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  read_at timestamptz,
  -- Set when everybody took the like or follow back.
  hidden boolean not null default false,
  check ((target_type is null) = (target_id is null))
);
create index notifications_recipient_idx on private.notifications (recipient_id, updated_at desc, id desc);
create index notifications_actor_idx on private.notifications (actor_id);
create index notifications_group_idx on private.notifications (recipient_id, kind, target_id);

-- Everyone behind a grouped notification ("Ada and 4 others liked your beat").
create table private.notification_actors (
  notification_id uuid not null references private.notifications(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  active boolean not null default true,
  primary key (notification_id, actor_id)
);
create index notification_actors_actor_idx on private.notification_actors (actor_id);

-- What may reach the lock screen. No row means everything is on.
create table private.notification_preferences (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  messages boolean not null default true,
  offers boolean not null default true,
  activity boolean not null default true,
  sales boolean not null default true
);

-- A token works only while the session that registered it does, so signing out ends push too.
create table private.push_tokens (
  token text primary key check (token ~ '^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]{8,200}\]$'),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid not null,
  invite_id uuid,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default statement_timestamp()
);
create index push_tokens_profile_idx on private.push_tokens (profile_id);

-- Waiting pushes. Rows go away once sent, given up, or a day old.
create table private.push_outbox (
  id bigint generated always as identity primary key,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete cascade,
  category text not null check (category in ('messages', 'offers', 'activity', 'sales', 'account')),
  title text not null,
  body text not null,
  data jsonb not null,
  conversation_id uuid references private.conversations(id) on delete cascade,
  seq bigint,
  created_at timestamptz not null default statement_timestamp(),
  attempts smallint not null default 0,
  available_at timestamptz not null default statement_timestamp()
);
create index push_outbox_ready_idx on private.push_outbox (available_at, id);
create index push_outbox_recipient_idx on private.push_outbox (recipient_id);
create index push_outbox_actor_idx on private.push_outbox (actor_id);
create index push_outbox_conversation_idx on private.push_outbox (conversation_id);

-- Expo reports dead devices some minutes later, through these receipts.
create table private.push_receipts (
  id text primary key,
  token text not null references private.push_tokens(token) on update cascade on delete cascade,
  created_at timestamptz not null default statement_timestamp()
);
create index push_receipts_token_idx on private.push_receipts (token);

do $$
declare
  name text;
begin
  foreach name in array array['conversations', 'conversation_members', 'messages', 'offers', 'notifications',
    'notification_actors', 'notification_preferences', 'push_tokens', 'push_outbox', 'push_receipts'] loop
    execute format('alter table private.%I enable row level security', name);
    execute format('revoke all on private.%I from public, anon, authenticated, service_role', name);
  end loop;
end;
$$;

-- 2. Shared helpers --------------------------------------------------------------------------

create function private.utc_v1(at timestamptz)
returns text language sql stable set search_path = ''
return to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"');

create function private.require_profile_v1()
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  if not exists (select from public.profiles where id = auth.uid()) then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  return auth.uid();
end;
$$;

create function private.message_person_v1(person uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'handle', p.handle, 'displayName', p.display_name, 'avatar', p.avatar)
  from public.profiles p where p.id = person;
$$;

create function private.conversation_peer_v1(c private.conversations, person uuid)
returns uuid language sql immutable set search_path = ''
return case person when c.low_id then c.high_id when c.high_id then c.low_id end;

-- The caller's conversation, or not_found for outsiders, unknown ids and blocked pairs alike.
create function private.require_conversation_v1(target uuid, for_write boolean)
returns private.conversations language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_profile_v1();
  c private.conversations;
begin
  if for_write then
    select * into c from private.conversations x where x.id = target and actor in (x.low_id, x.high_id) for update;
  else
    select * into c from private.conversations x where x.id = target and actor in (x.low_id, x.high_id);
  end if;
  if c.id is null or private.sandbox_people_blocked_v1(c.low_id, c.high_id) then
    raise no_data_found using message = 'not_found';
  end if;
  return c;
end;
$$;

-- Live events are hints with ids only. The client reads the change through a function, which checks
-- access again. A Realtime problem must never undo the write that caused the event.
create function private.hint_v1(person uuid, event text, payload jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform realtime.send(payload, event, 'inbox:' || person, true);
exception when others then
  raise warning 'realtime hint failed: %', sqlstate;
end;
$$;

-- Topics: inbox:<your profile id> (listen only) and conversation:<id> (typing between the two people).
create function private.realtime_allowed_v1(topic text, sending boolean)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  target uuid;
begin
  if private.sandbox_access_error_v1() is not null then return false; end if;
  if topic = 'inbox:' || auth.uid() then return not sending; end if;
  if topic !~ '^conversation:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return false; end if;
  target := substring(topic from 14)::uuid;
  return exists (select from private.conversations c where c.id = target
    and auth.uid() in (c.low_id, c.high_id)
    and not private.sandbox_people_blocked_v1(c.low_id, c.high_id));
end;
$$;

create policy beathub_topics_listen on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select private.realtime_allowed_v1((select realtime.topic()), false)));
create policy beathub_topics_send on realtime.messages for insert to authenticated
  with check (extension = 'broadcast' and (select private.realtime_allowed_v1((select realtime.topic()), true)));

-- 3. Push queue ------------------------------------------------------------------------------

-- Wakes the push-dispatch Edge Function. Does nothing until both Vault secrets exist.
create function private.kick_push_v1()
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  url text;
  secret text;
begin
  if not exists (select from private.push_outbox where available_at <= statement_timestamp())
    and not exists (select from private.push_receipts where created_at < statement_timestamp() - interval '15 minutes') then
    return;
  end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'push_dispatch_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'push_dispatch_secret';
  if url is null or secret is null then return; end if;
  perform net.http_post(url := url, body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret));
exception when others then
  raise warning 'push kick failed: %', sqlstate;
end;
$$;

create function private.kick_push_trigger_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.kick_push_v1();
  return null;
end;
$$;
create trigger kick_push after insert on private.push_outbox
  for each statement execute function private.kick_push_trigger_v1();
-- Picks up retries and receipts.
select cron.schedule('beathub-push', '* * * * *', 'select private.kick_push_v1()');

create function private.queue_push_v1(recipient uuid, actor uuid, category text, title text, body text,
  data jsonb, conversation uuid default null, message_seq bigint default null)
returns void language sql volatile security definer set search_path = '' as $$
  insert into private.push_outbox (recipient_id, actor_id, category, title, body, data, conversation_id, seq)
  select recipient, actor, category, left(title, 100), left(regexp_replace(body, '\s+', ' ', 'g'), 180), data,
    conversation, message_seq
  where exists (select from private.push_tokens t where t.profile_id = recipient);
$$;

create function private.unread_messages_v1(person uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from private.conversation_members m
  join private.conversations c on c.id = m.conversation_id
  join private.messages x on x.conversation_id = c.id and x.seq > greatest(m.read_seq, m.cleared_seq)
  where m.profile_id = person and not m.muted and x.sender_id <> person and x.removed_at is null
    and not private.sandbox_people_blocked_v1(c.low_id, c.high_id);
$$;

create function private.unread_notifications_v1(person uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from private.notifications n
  where n.recipient_id = person and n.read_at is null and not n.hidden
    and (n.actor_id is null or not private.sandbox_people_blocked_v1(person, n.actor_id));
$$;

-- 4. Notifications ---------------------------------------------------------------------------

create function private.money_v1(cents integer)
returns text language sql immutable set search_path = ''
return '$' || case when cents % 100 = 0 then (cents / 100)::text else to_char(cents / 100.0, 'FM999999990.00') end;

create function private.push_text_v1(kind text, who text, preview text)
returns text[] language sql immutable set search_path = '' as $$
  select case kind
    when 'like' then array[who, 'liked ' || coalesce(preview, 'your post')]
    when 'demo' then array[who, 'recorded a demo on ' || coalesce(preview, 'your beat')]
    when 'follow' then array[who, 'started following you']
    when 'comment' then array[who, coalesce('commented: ' || preview, 'commented on your post')]
    when 'reply' then array[who, coalesce('replied: ' || preview, 'replied to your comment')]
    when 'comment_like' then array[who, 'liked your comment']
    when 'offer_received' then array[who, coalesce('sent an offer: ' || preview, 'sent you an offer')]
    when 'offer_accepted' then array[who, coalesce('accepted: ' || preview, 'accepted your offer')]
    when 'offer_declined' then array[who, coalesce('declined: ' || preview, 'declined your offer')]
    when 'service_request' then array[who, coalesce('sent a request: ' || preview, 'sent you a request')]
    when 'sale' then array['You made a sale', coalesce(preview, 'Open BeatHUB to see it')]
    when 'order_paid' then array['Purchase complete', coalesce(preview, 'Your files are ready')]
    when 'order_refunded' then array['Order refunded', coalesce(preview, 'Open BeatHUB for details')]
    when 'order_delivered' then array['Your order was delivered', coalesce(preview, 'Open BeatHUB to see it')]
    else array['BeatHUB', coalesce(preview, 'There is an update on your account')] end;
$$;

-- The one entry point for every feature. Quietly does nothing for yourself, for blocked or muted
-- people and for deleted accounts. Likes and follows from one person notify once, however often
-- they are taken back and repeated.
create function private.notify_v1(recipient uuid, kind text, actor uuid default null,
  target_type text default null, target_id uuid default null, preview text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  grouped boolean := kind in ('like', 'comment_like', 'follow');
  short text := nullif(left(btrim(preview), 200), '');
  note uuid;
  words text[];
begin
  if recipient is null or recipient is not distinct from actor
    or not exists (select from public.profiles p where p.id = recipient)
    or (actor is not null and not exists (select from public.profiles p where p.id = actor))
    or private.sandbox_people_blocked_v1(recipient, actor)
    or exists (select from private.sandbox_mutes m where m.actor_id = recipient and m.target_id = notify_v1.actor) then
    return;
  end if;

  if grouped then
    perform pg_advisory_xact_lock(hashtextextended(concat_ws('|', recipient, kind, target_id), 31));
    select n.id into note from private.notifications n
    join private.notification_actors a on a.notification_id = n.id and a.actor_id = notify_v1.actor
    where n.recipient_id = recipient and n.kind = notify_v1.kind and n.target_id is not distinct from notify_v1.target_id
    limit 1;
    if note is not null then
      update private.notification_actors a set active = true where a.notification_id = note and a.actor_id = notify_v1.actor;
      update private.notifications n set hidden = false where n.id = note;
      perform private.hint_v1(recipient, 'notification', jsonb_build_object('id', note));
      return;
    end if;
    select n.id into note from private.notifications n
    where n.recipient_id = recipient and n.kind = notify_v1.kind and n.target_id is not distinct from notify_v1.target_id
      and n.read_at is null
    limit 1;
  end if;

  if note is null then
    insert into private.notifications (recipient_id, kind, actor_id, target_type, target_id, preview)
    values (recipient, kind, actor, target_type, target_id, short) returning id into note;
  else
    update private.notifications n set actor_id = notify_v1.actor, updated_at = statement_timestamp(), hidden = false,
      preview = coalesce(short, n.preview) where n.id = note;
  end if;
  if grouped and actor is not null then
    insert into private.notification_actors (notification_id, actor_id) values (note, actor);
  end if;

  words := private.push_text_v1(kind, coalesce((select p.display_name from public.profiles p where p.id = actor), 'BeatHUB'), short);
  perform private.queue_push_v1(recipient, actor,
    case when kind in ('offer_received', 'offer_accepted', 'offer_declined', 'service_request') then 'offers'
      when kind in ('sale', 'order_paid', 'order_refunded', 'order_delivered') then 'sales'
      when kind = 'moderation' then 'account' else 'activity' end,
    words[1], words[2],
    jsonb_build_object('type', 'notification', 'kind', kind, 'targetType', target_type, 'targetId', target_id));
  perform private.hint_v1(recipient, 'notification', jsonb_build_object('id', note));
end;
$$;

create function private.unnotify_v1(recipient uuid, kind text, actor uuid, target_type text, target_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  note uuid;
begin
  update private.notification_actors a set active = false from private.notifications n
  where n.id = a.notification_id and n.recipient_id = recipient and n.kind = unnotify_v1.kind
    and n.target_type is not distinct from unnotify_v1.target_type
    and n.target_id is not distinct from unnotify_v1.target_id and a.actor_id = unnotify_v1.actor
  returning n.id into note;
  if note is null then return; end if;
  update private.notifications n set
    hidden = not exists (select from private.notification_actors a where a.notification_id = note and a.active),
    actor_id = coalesce((select a.actor_id from private.notification_actors a
      where a.notification_id = note and a.active order by a.actor_id limit 1), n.actor_id)
  where n.id = note;
  perform private.hint_v1(recipient, 'notification', jsonb_build_object('id', note));
end;
$$;

create function private.notify_reaction_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r private.sandbox_post_reactions := case tg_op when 'DELETE' then old else new end;
  post public.sandbox_posts;
begin
  -- Only a person's own tap counts. Seeds and account clean-ups stay silent.
  if r.kind <> 'like' or auth.uid() is distinct from r.profile_id then return null; end if;
  select * into post from public.sandbox_posts p where p.id = r.post_id;
  if tg_op = 'INSERT' then
    perform private.notify_v1(post.author_id, 'like', r.profile_id, 'post', post.id, post.title);
  else
    perform private.unnotify_v1(post.author_id, 'like', r.profile_id, 'post', post.id);
  end if;
  return null;
end;
$$;
create trigger notify_reaction after insert or delete on private.sandbox_post_reactions
  for each row execute function private.notify_reaction_v1();

create function private.notify_demo_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is distinct from new.author_id then return null; end if;
  perform private.notify_v1(b.author_id, 'demo', new.author_id, 'post', new.id, b.title)
  from public.sandbox_posts b where b.id = new.beat_id;
  return null;
end;
$$;
create trigger notify_demo after insert on public.sandbox_posts
  for each row when (new.kind = 'demo') execute function private.notify_demo_v1();

create function private.notification_json_v1(n private.notifications)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', n.id, 'kind', n.kind, 'actor', private.message_person_v1(n.actor_id),
    'actorCount', greatest(1, (select count(*) from private.notification_actors a where a.notification_id = n.id and a.active)),
    'targetType', n.target_type, 'targetId', n.target_id, 'preview', n.preview,
    'createdAt', private.utc_v1(n.updated_at), 'read', n.read_at is not null);
$$;

create function private.list_notifications_v1(cursor text, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.require_profile_v1();
  boundary record;
begin
  if page_limit is null or page_limit not between 1 and 50 then raise no_data_found using message = 'not_found'; end if;
  select * into boundary from private.read_cursor_v1(cursor, 'note-v1');
  return (
    with candidates as materialized (
      select n as note, n.updated_at, n.id from private.notifications n
      where n.recipient_id = actor and not n.hidden
        and (n.actor_id is null or not private.sandbox_people_blocked_v1(actor, n.actor_id))
        and (boundary.at is null or (n.updated_at, n.id) < (boundary.at, boundary.id))
      order by n.updated_at desc, n.id desc limit page_limit + 1
    ), page as (select * from candidates order by updated_at desc, id desc limit page_limit)
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(private.notification_json_v1(note) order by updated_at desc, id desc) from page), '[]'::jsonb),
      'nextCursor', case when (select count(*) from candidates) > page_limit then (
        select private.write_cursor_v1('note-v1', updated_at, id) from page order by updated_at, id limit 1) end)
  );
end;
$$;

-- Everything up to the newest one the person has seen, so a later arrival stays unread.
create function private.mark_notifications_read_v1(up_to timestamptz)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_profile_v1();
begin
  update private.notifications n set read_at = statement_timestamp()
  where n.recipient_id = actor and n.read_at is null and n.updated_at <= up_to;
  if found then perform private.hint_v1(actor, 'notification', '{}'::jsonb); end if;
end;
$$;

create function private.inbox_counts_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.require_profile_v1();
begin
  return jsonb_build_object('messages', private.unread_messages_v1(actor), 'notifications', private.unread_notifications_v1(actor));
end;
$$;

create function private.notification_preferences_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.require_profile_v1();
begin
  return coalesce((select to_jsonb(p) - 'profile_id' from private.notification_preferences p where p.profile_id = actor),
    '{"messages": true, "offers": true, "activity": true, "sales": true}'::jsonb);
end;
$$;

create function private.set_notification_preferences_v1(messages boolean, offers boolean, activity boolean, sales boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_profile_v1();
begin
  insert into private.notification_preferences as p
  values (actor, coalesce($1, true), coalesce($2, true), coalesce($3, true), coalesce($4, true))
  on conflict (profile_id) do update set messages = coalesce($1, p.messages), offers = coalesce($2, p.offers),
    activity = coalesce($3, p.activity), sales = coalesce($4, p.sales);
  return private.notification_preferences_v1();
end;
$$;

-- 5. Conversations ---------------------------------------------------------------------------

create function private.offer_state_v1(o private.offers)
returns text language sql stable set search_path = ''
return case when o.used_at is not null then 'paid'
  when o.state in ('pending', 'accepted') and o.expires_at <= statement_timestamp() then 'expired' else o.state end;

create function private.message_json_v1(m private.messages)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'conversationId', m.conversation_id, 'seq', m.seq, 'senderId', m.sender_id,
    'clientId', case when m.sender_id = auth.uid() then m.client_id end,
    'text', case when m.removed_at is null then m.body end,
    'attachment', case when m.removed_at is null then m.attachment || coalesce((
      select jsonb_build_object('offerId', o.id, 'buyerId', o.buyer_id, 'sellerId', o.seller_id,
        'state', private.offer_state_v1(o), 'expiresAt', private.utc_v1(o.expires_at))
      from private.offers o where o.message_id = m.id), '{}'::jsonb) end,
    'createdAt', private.utc_v1(m.created_at), 'removed', m.removed_at is not null);
$$;

create function private.conversation_json_v1(c private.conversations, person uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'peer', private.message_person_v1(other.profile_id),
    'muted', me.muted, 'readSeq', me.read_seq, 'lastSeq', c.last_seq,
    'peerReadSeq', other.read_seq, 'peerDeliveredSeq', greatest(other.delivered_seq, other.read_seq),
    'lastMessage', (select private.message_json_v1(m) from private.messages m
      where m.conversation_id = c.id and m.seq = c.last_seq and m.seq > me.cleared_seq),
    'unread', (select count(*) from private.messages m where m.conversation_id = c.id
      and m.seq > greatest(me.read_seq, me.cleared_seq) and m.sender_id <> person and m.removed_at is null),
    'lastMessageAt', private.utc_v1(c.last_message_at))
  from private.conversation_members me
  join private.conversation_members other on other.conversation_id = c.id and other.profile_id <> person
  where me.conversation_id = c.id and me.profile_id = person;
$$;

create function private.open_conversation_v1(person uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_profile_v1();
  c private.conversations;
begin
  if person is null or person = actor or not exists (select from public.profiles p where p.id = person)
    or private.sandbox_people_blocked_v1(actor, person) then
    raise no_data_found using message = 'not_found';
  end if;
  select * into c from private.conversations x where (x.low_id, x.high_id) = (least(actor, person), greatest(actor, person));
  if c.id is null then
    if (select count(*) from private.conversations x where x.created_by = actor
        and x.created_at > statement_timestamp() - interval '1 day') >= 50 then
      raise exception using errcode = 'PT429', message = 'rate_limited';
    end if;
    insert into private.conversations (low_id, high_id, created_by)
    values (least(actor, person), greatest(actor, person), actor) on conflict (low_id, high_id) do nothing returning * into c;
    if c.id is null then
      select * into strict c from private.conversations x where (x.low_id, x.high_id) = (least(actor, person), greatest(actor, person));
    else
      insert into private.conversation_members (conversation_id, profile_id) values (c.id, actor), (c.id, person);
    end if;
  end if;
  return private.conversation_json_v1(c, actor);
end;
$$;

create function private.get_conversation_v1(target uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  return private.conversation_json_v1(private.require_conversation_v1(target, false), auth.uid());
end;
$$;

create function private.list_conversations_v1(cursor text, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.require_profile_v1();
  boundary record;
begin
  if page_limit is null or page_limit not between 1 and 50 then raise no_data_found using message = 'not_found'; end if;
  select * into boundary from private.read_cursor_v1(cursor, 'chat-v1');
  return (
    with candidates as materialized (
      select c as conversation, c.last_message_at, c.id
      from private.conversation_members m join private.conversations c on c.id = m.conversation_id
      where m.profile_id = actor and c.last_seq > m.cleared_seq
        and not private.sandbox_people_blocked_v1(c.low_id, c.high_id)
        and (boundary.at is null or (c.last_message_at, c.id) < (boundary.at, boundary.id))
      order by c.last_message_at desc, c.id desc limit page_limit + 1
    ), page as (select * from candidates order by last_message_at desc, id desc limit page_limit)
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(private.conversation_json_v1(conversation, actor) order by last_message_at desc, id desc)
        from page), '[]'::jsonb),
      'nextCursor', case when (select count(*) from candidates) > page_limit then (
        select private.write_cursor_v1('chat-v1', last_message_at, id) from page order by last_message_at, id limit 1) end)
  );
end;
$$;

-- before_seq pages back through history. after_seq fills the gap after a lost connection.
create function private.list_messages_v1(target uuid, before_seq bigint, after_seq bigint, page_limit integer)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c private.conversations := private.require_conversation_v1(target, false);
  cleared bigint;
begin
  if page_limit is null or page_limit not between 1 and 100 then raise no_data_found using message = 'not_found'; end if;
  select m.cleared_seq into cleared from private.conversation_members m
  where m.conversation_id = c.id and m.profile_id = auth.uid();
  return (
    with candidates as materialized (
      select m as message, m.seq from private.messages m
      where m.conversation_id = c.id and m.seq > greatest(cleared, coalesce(after_seq, 0))
        and (before_seq is null or m.seq < before_seq)
      order by case when after_seq is null then -m.seq else m.seq end limit page_limit + 1
    ), page as (
      select * from candidates order by case when after_seq is null then -seq else seq end limit page_limit
    )
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(private.message_json_v1(message) order by seq) from page), '[]'::jsonb),
      'more', (select count(*) from candidates) > page_limit)
  );
end;
$$;

-- Turns what the client asked to share into a card. Titles, owners and prices come from the
-- catalog, never from the client.
create function private.attachment_card_v1(actor uuid, peer uuid, wanted jsonb, out card jsonb, out offer private.offers)
language plpgsql stable security definer set search_path = '' as $$
declare
  wish text := wanted ->> 'kind';
  post public.sandbox_posts;
  listing public.listings;
  option public.listing_options;
begin
  if wish in ('beat', 'demo') then
    select * into post from public.sandbox_posts p where p.id = (wanted ->> 'id')::uuid and p.kind = wish
      and private.sandbox_post_visible_v1(p, false);
    if post.id is null then raise invalid_parameter_value using message = 'invalid_attachment'; end if;
    select jsonb_build_object('kind', wish, 'id', post.id, 'title', post.title, 'byline', p.display_name)
      || case wish when 'demo' then jsonb_build_object('beatId', post.beat_id, 'beatTitle',
        (select b.title from public.sandbox_posts b where b.id = post.beat_id)) else '{}'::jsonb end
      into card from public.profiles p where p.id = post.author_id;
    return;
  end if;

  if wish is null or wish not in ('listing', 'offer', 'service_request') then
    raise invalid_parameter_value using message = 'invalid_attachment';
  end if;
  select * into listing from public.listings l where l.id = (wanted ->> 'listingId')::uuid
    and l.status in ('published', 'sold') and private.listing_visible_v1(l, false);
  if listing.id is null then raise invalid_parameter_value using message = 'invalid_attachment'; end if;
  select jsonb_build_object('kind', wish, 'listingId', listing.id, 'title', listing.title, 'byline', p.display_name,
      'artwork', jsonb_build_object('color', listing.art_color, 'ink', listing.art_ink, 'motif', listing.art_motif))
    into card from public.profiles p where p.id = listing.seller_id;
  if wish = 'listing' then
    card := card || (select jsonb_build_object('listingType', listing.type, 'fromCents', min(o.price_cents),
      'manyPrices', count(*) > 1) from public.listing_options o where o.listing_id = listing.id and o.enabled);
    return;
  end if;

  select * into option from public.listing_options o where o.listing_id = listing.id
    and o.option_key = wanted ->> 'optionKey' and o.enabled;
  if option.listing_id is null or listing.status <> 'published' or option.price_cents = 0
    or listing.seller_id not in (actor, peer) then
    raise invalid_parameter_value using message = 'invalid_offer';
  end if;
  offer.kind := wish;
  offer.sender_id := actor;
  offer.seller_id := listing.seller_id;
  offer.buyer_id := case listing.seller_id when actor then peer else actor end;
  offer.listing_id := listing.id;
  offer.option_key := option.option_key;
  if wish = 'offer' then
    -- Sellers can always offer their own beats. Buyers only where the seller takes offers.
    if listing.type <> 'beat' or (listing.seller_id <> actor and not listing.offers_enabled)
      or coalesce(wanted ->> 'priceCents', '') !~ '^[0-9]{2,8}$'
      or (wanted ->> 'priceCents')::integer not between 50 and 10000000 then
      raise invalid_parameter_value using message = 'invalid_offer';
    end if;
    offer.price_cents := (wanted ->> 'priceCents')::integer;
  else
    if listing.type <> 'service' or listing.seller_id = actor then
      raise invalid_parameter_value using message = 'invalid_offer';
    end if;
    offer.price_cents := option.price_cents;
    card := card || jsonb_build_object('deliveryDays', option.delivery_days);
  end if;
  card := card || jsonb_build_object('optionKey', option.option_key, 'optionName', option.name,
    'priceCents', offer.price_cents, 'listCents', option.price_cents);
exception when invalid_text_representation then
  raise invalid_parameter_value using message = 'invalid_attachment';
end;
$$;

create function private.send_message_v1(target uuid, message_client_id uuid, body text, attachment jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c private.conversations;
  actor uuid;
  peer uuid;
  words text := nullif(btrim(body, E' \n\r\t'), '');
  shared record;
  m private.messages;
begin
  -- The row lock orders messages and makes two retries of one message run one after the other.
  c := private.require_conversation_v1(target, true);
  actor := auth.uid();
  peer := private.conversation_peer_v1(c, actor);
  if message_client_id is null then raise invalid_parameter_value using message = 'invalid_message'; end if;
  select * into m from private.messages x where x.sender_id = actor and x.client_id = message_client_id;
  if m.id is not null then
    if m.conversation_id <> c.id then raise invalid_parameter_value using message = 'invalid_message'; end if;
    return private.message_json_v1(m);
  end if;
  if words is null and coalesce(jsonb_typeof(attachment), 'null') = 'null' then
    raise invalid_parameter_value using message = 'invalid_message';
  end if;
  if char_length(words) > 1000 then raise invalid_parameter_value using message = 'message_too_long'; end if;
  if (select count(*) from private.messages x where x.sender_id = actor
      and x.created_at > statement_timestamp() - interval '1 minute') >= 40 then
    raise exception using errcode = 'PT429', message = 'rate_limited';
  end if;
  if coalesce(jsonb_typeof(attachment), 'null') <> 'null' then
    select * into shared from private.attachment_card_v1(actor, peer, attachment);
  else
    select null::jsonb as card, null::private.offers as offer into shared;
  end if;

  insert into private.messages (conversation_id, seq, sender_id, client_id, body, attachment)
  values (c.id, c.last_seq + 1, actor, message_client_id, words, shared.card) returning * into m;
  if (shared.offer).kind is not null then
    insert into private.offers (message_id, kind, sender_id, buyer_id, seller_id, listing_id, option_key, price_cents)
    values (m.id, (shared.offer).kind, actor, (shared.offer).buyer_id, (shared.offer).seller_id,
      (shared.offer).listing_id, (shared.offer).option_key, (shared.offer).price_cents);
  end if;
  update private.conversations set last_seq = m.seq, last_message_at = m.created_at where id = c.id;
  -- Writing back means you have seen what came before.
  update private.conversation_members x set read_seq = m.seq, delivered_seq = m.seq
  where x.conversation_id = c.id and x.profile_id = actor;

  if (shared.offer).kind is not null then
    perform private.notify_v1(peer, case (shared.offer).kind when 'offer' then 'offer_received' else 'service_request' end,
      actor, 'conversation', c.id, private.money_v1((shared.offer).price_cents) || ' for ' || (shared.card ->> 'title'));
  else
    perform private.queue_push_v1(peer, actor, 'messages', p.display_name,
      coalesce(words, 'Sent ' || (shared.card ->> 'title')),
      jsonb_build_object('type', 'message', 'conversationId', c.id), c.id, m.seq)
    from public.profiles p where p.id = actor;
  end if;
  perform private.hint_v1(x, 'message', jsonb_build_object('conversationId', c.id, 'seq', m.seq))
  from unnest(array[actor, peer]) x;
  return private.message_json_v1(m);
end;
$$;

-- Read and delivered positions only move forward, and never past the newest message.
create function private.mark_conversation_v1(target uuid, up_to bigint, opened boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  c private.conversations := private.require_conversation_v1(target, false);
  reached bigint := least(up_to, c.last_seq);
begin
  update private.conversation_members m set delivered_seq = greatest(m.delivered_seq, reached),
    read_seq = case when opened then greatest(m.read_seq, reached) else m.read_seq end
  where m.conversation_id = c.id and m.profile_id = auth.uid()
    and (m.delivered_seq < reached or (opened and m.read_seq < reached));
  if found then
    perform private.hint_v1(x, 'receipt', jsonb_build_object('conversationId', c.id)) from unnest(array[c.low_id, c.high_id]) x;
  end if;
end;
$$;

create function private.set_conversation_muted_v1(target uuid, muted boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  c private.conversations := private.require_conversation_v1(target, false);
begin
  if muted is null then raise invalid_parameter_value using message = 'invalid_message'; end if;
  update private.conversation_members m set muted = set_conversation_muted_v1.muted
  where m.conversation_id = c.id and m.profile_id = auth.uid();
  perform private.hint_v1(auth.uid(), 'receipt', jsonb_build_object('conversationId', c.id));
end;
$$;

create function private.clear_conversation_v1(target uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  c private.conversations := private.require_conversation_v1(target, true);
begin
  update private.conversation_members m set cleared_seq = c.last_seq, read_seq = c.last_seq, delivered_seq = c.last_seq
  where m.conversation_id = c.id and m.profile_id = auth.uid();
  perform private.hint_v1(auth.uid(), 'receipt', jsonb_build_object('conversationId', c.id));
end;
$$;

-- The receiver accepts or declines, the sender withdraws. An accepted price lasts seven days.
create function private.respond_to_offer_v1(offer_id uuid, answer text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_profile_v1();
  o private.offers;
  m private.messages;
  c private.conversations;
begin
  select * into o from private.offers x where x.id = offer_id and actor in (x.buyer_id, x.seller_id) for update;
  if o.id is null then raise no_data_found using message = 'not_found'; end if;
  select * into strict m from private.messages x where x.id = o.message_id;
  c := private.require_conversation_v1(m.conversation_id, false);
  if m.removed_at is not null then raise no_data_found using message = 'not_found'; end if;
  if answer is null or answer not in ('accepted', 'declined', 'withdrawn') or (o.sender_id = actor) <> (answer = 'withdrawn') then
    raise invalid_parameter_value using message = 'invalid_answer';
  end if;
  if o.state = answer then return private.message_json_v1(m); end if;
  if private.offer_state_v1(o) <> 'pending' then raise invalid_parameter_value using message = 'offer_closed'; end if;
  if answer = 'accepted' and not exists (select from public.listings l
      join public.listing_options p on p.listing_id = l.id and p.option_key = o.option_key and p.enabled
      where l.id = o.listing_id and l.status = 'published' and l.removed_at is null) then
    raise invalid_parameter_value using message = 'offer_closed';
  end if;
  update private.offers x set state = answer, responded_at = statement_timestamp(),
    expires_at = case answer when 'accepted' then statement_timestamp() + interval '7 days' else x.expires_at end
  where x.id = o.id;
  if answer <> 'withdrawn' then
    perform private.notify_v1(o.sender_id, 'offer_' || answer, actor, 'conversation', c.id,
      private.money_v1(o.price_cents) || ' for ' || (m.attachment ->> 'title'));
  end if;
  perform private.hint_v1(x, 'offer', jsonb_build_object('conversationId', c.id, 'seq', m.seq))
  from unnest(array[c.low_id, c.high_id]) x;
  return private.message_json_v1(m);
end;
$$;

create function private.list_people_v1(search text, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.require_profile_v1();
  term text := lower(ltrim(btrim(coalesce(search, '')), '@'));
begin
  if page_limit is null or page_limit not between 1 and 50 or char_length(term) > 60 then
    raise no_data_found using message = 'not_found';
  end if;
  return (select coalesce(jsonb_agg(private.message_person_v1(found.id) order by found.rank, found.name), '[]'::jsonb) from (
    select p.id, lower(p.display_name) as name, case when starts_with(p.handle, term) then 0 else 1 end as rank
    from public.profiles p left join private.accounts a on a.user_id = p.id
    where p.id <> actor and a.status is distinct from 'suspended'
      and (position(term in p.handle) > 0 or position(term in lower(p.display_name)) > 0)
      and not private.sandbox_people_blocked_v1(actor, p.id)
    order by rank, name limit page_limit) found);
end;
$$;

-- 6. Push delivery ---------------------------------------------------------------------------

create function private.register_push_token_v1(token text, platform text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_profile_v1();
begin
  insert into private.push_tokens as t (token, profile_id, session_id, invite_id, platform)
  values ($1, actor, (auth.jwt() ->> 'session_id')::uuid, (auth.jwt() ->> 'sandbox_invite_id')::uuid, $2)
  -- One phone belongs to whoever signed in last.
  on conflict on constraint push_tokens_pkey do update set profile_id = excluded.profile_id, session_id = excluded.session_id,
    invite_id = excluded.invite_id, platform = excluded.platform, updated_at = statement_timestamp();
  delete from private.push_tokens old where old.profile_id = actor and old.token not in (
    select x.token from private.push_tokens x where x.profile_id = actor order by x.updated_at desc limit 10);
exception when check_violation then
  raise invalid_parameter_value using message = 'invalid_token';
end;
$$;

create function private.unregister_push_token_v1(token text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := private.require_profile_v1();
begin
  delete from private.push_tokens t where t.token = $1 and t.profile_id = actor;
end;
$$;

-- For the push-dispatch function only. Hands out waiting pushes for two minutes, and drops the ones
-- that no longer matter: already read, muted, blocked, switched off, or without a signed-in phone.
create function public.claim_push_v1(batch integer default 50)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  result jsonb;
begin
  delete from private.push_tokens t where not exists (select from auth.sessions s where s.id = t.session_id and s.user_id = t.profile_id);
  delete from private.push_outbox o where o.attempts >= 5 or o.created_at < statement_timestamp() - interval '1 day';
  delete from private.push_outbox o where o.available_at <= statement_timestamp() and (
    not exists (select from private.push_tokens t where t.profile_id = o.recipient_id
      and private.account_session_error_v1(t.profile_id, t.session_id, t.invite_id, true) is null)
    or private.sandbox_people_blocked_v1(o.recipient_id, o.actor_id)
    or exists (select from private.conversation_members m where m.conversation_id = o.conversation_id
      and m.profile_id = o.recipient_id and (m.muted or m.read_seq >= o.seq))
    or exists (select from private.messages m where m.conversation_id = o.conversation_id and m.seq = o.seq and m.removed_at is not null)
    or exists (select from private.notification_preferences p where p.profile_id = o.recipient_id
      and not case o.category when 'messages' then p.messages when 'offers' then p.offers
        when 'activity' then p.activity when 'sales' then p.sales else true end));
  with picked as (
    select o.id from private.push_outbox o where o.available_at <= statement_timestamp()
    order by o.id limit least(greatest(batch, 1), 100) for update skip locked
  ), taken as (
    update private.push_outbox o set attempts = o.attempts + 1, available_at = statement_timestamp() + interval '2 minutes'
    from picked where o.id = picked.id returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'body', t.body, 'data', t.data,
    'badge', private.unread_messages_v1(t.recipient_id) + private.unread_notifications_v1(t.recipient_id),
    'tokens', (select jsonb_agg(p.token) from private.push_tokens p where p.profile_id = t.recipient_id
      and private.account_session_error_v1(p.profile_id, p.session_id, p.invite_id, true) is null)) order by t.id), '[]'::jsonb)
  into result from taken t;
  return result;
end;
$$;

-- done: outbox ids to forget. tickets: [{id, token}] to check later. dead: tokens of removed apps.
create function public.finish_push_v1(done bigint[], tickets jsonb, dead text[])
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from private.push_outbox o where o.id = any (done);
  delete from private.push_tokens t where t.token = any (dead);
  insert into private.push_receipts (id, token)
  select x.id, x.token from jsonb_to_recordset(coalesce(tickets, '[]'::jsonb)) x(id text, token text)
  join private.push_tokens t on t.token = x.token on conflict do nothing;
end;
$$;

create function public.claim_push_receipts_v1()
returns jsonb language sql volatile security definer set search_path = '' as $$
  with old as (
    delete from private.push_receipts r where r.created_at < statement_timestamp() - interval '1 day'
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'token', r.token)), '[]'::jsonb) from (
    select x.id, x.token from private.push_receipts x where x.created_at between statement_timestamp() - interval '1 day'
      and statement_timestamp() - interval '15 minutes' order by x.created_at limit 300) r;
$$;

create function public.finish_push_receipts_v1(checked text[], dead text[])
returns void language sql volatile security definer set search_path = '' as $$
  delete from private.push_receipts r where r.id = any (checked);
  delete from private.push_tokens t where t.token = any (dead);
$$;

-- 7. For other features ----------------------------------------------------------------------

create function private.accepted_offer_v1(offer_id uuid, buyer uuid)
returns table (listing_id uuid, option_key text, price_cents integer, currency text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.listing_id, o.option_key, o.price_cents, o.currency, o.expires_at from private.offers o
  where o.id = $1 and o.buyer_id = $2 and private.offer_state_v1(o) = 'accepted';
$$;

-- Records the paid order even if the seven days ran out while the payment went through.
create function private.mark_offer_used_v1(offer_id uuid, order_id uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  place record;
begin
  update private.offers o set order_id = $2, used_at = statement_timestamp()
  where o.id = $1 and o.state = 'accepted' and o.used_at is null and $2 is not null;
  if not found then return exists (select from private.offers o where o.id = $1 and o.order_id = $2); end if;
  select c.low_id, c.high_id, c.id, m.seq into place from private.offers o
  join private.messages m on m.id = o.message_id join private.conversations c on c.id = m.conversation_id where o.id = $1;
  perform private.hint_v1(x, 'offer', jsonb_build_object('conversationId', place.id, 'seq', place.seq))
  from unnest(array[place.low_id, place.high_id]) x;
  return true;
end;
$$;

create function private.safety_target_message_v1(target uuid, as_viewer boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('authorId', m.sender_id, 'text', coalesce(m.body, 'Shared: ' || (m.attachment ->> 'title')))
  from private.messages m join private.conversations c on c.id = m.conversation_id
  where m.id = target and (as_viewer is false or auth.uid() in (c.low_id, c.high_id));
$$;

create function private.safety_remove_message_v1(target uuid, removed boolean)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  m private.messages;
begin
  update private.messages x set removed_at = case when removed then coalesce(x.removed_at, statement_timestamp()) end
  where x.id = target returning * into m;
  if m.id is null then return false; end if;
  perform private.hint_v1(x, 'offer', jsonb_build_object('conversationId', c.id, 'seq', m.seq))
  from private.conversations c, unnest(array[c.low_id, c.high_id]) x where c.id = m.conversation_id;
  return true;
end;
$$;

-- 8. Public functions and grants -------------------------------------------------------------

create function public.list_conversations_v1(cursor text default null, page_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = '' return private.list_conversations_v1(cursor, page_limit);
create function public.get_conversation_v1(conversation_id uuid)
returns jsonb language sql volatile security invoker set search_path = '' return private.get_conversation_v1(conversation_id);
create function public.open_conversation_v1(profile_id uuid)
returns jsonb language sql volatile security invoker set search_path = '' return private.open_conversation_v1(profile_id);
create function public.list_messages_v1(conversation_id uuid, before_seq bigint default null, after_seq bigint default null, page_limit integer default 40)
returns jsonb language sql volatile security invoker set search_path = ''
return private.list_messages_v1(conversation_id, before_seq, after_seq, page_limit);
create function public.send_message_v1(conversation_id uuid, client_id uuid, body text default null, attachment jsonb default null)
returns jsonb language sql volatile security invoker set search_path = ''
return private.send_message_v1(conversation_id, client_id, body, attachment);
create function public.mark_conversation_v1(conversation_id uuid, up_to bigint, opened boolean default true)
returns void language sql volatile security invoker set search_path = '' return private.mark_conversation_v1(conversation_id, up_to, opened);
create function public.set_conversation_muted_v1(conversation_id uuid, muted boolean)
returns void language sql volatile security invoker set search_path = '' return private.set_conversation_muted_v1(conversation_id, muted);
create function public.clear_conversation_v1(conversation_id uuid)
returns void language sql volatile security invoker set search_path = '' return private.clear_conversation_v1(conversation_id);
create function public.respond_to_offer_v1(offer_id uuid, answer text)
returns jsonb language sql volatile security invoker set search_path = '' return private.respond_to_offer_v1(offer_id, answer);
create function public.list_people_v1(search text default '', page_limit integer default 30)
returns jsonb language sql stable security invoker set search_path = '' return private.list_people_v1(search, page_limit);
create function public.list_notifications_v1(cursor text default null, page_limit integer default 30)
returns jsonb language sql stable security invoker set search_path = '' return private.list_notifications_v1(cursor, page_limit);
create function public.mark_notifications_read_v1(up_to timestamptz)
returns void language sql volatile security invoker set search_path = '' return private.mark_notifications_read_v1(up_to);
create function public.inbox_counts_v1()
returns jsonb language sql stable security invoker set search_path = '' return private.inbox_counts_v1();
create function public.notification_preferences_v1()
returns jsonb language sql stable security invoker set search_path = '' return private.notification_preferences_v1();
create function public.set_notification_preferences_v1(messages boolean default null, offers boolean default null,
  activity boolean default null, sales boolean default null)
returns jsonb language sql volatile security invoker set search_path = ''
return private.set_notification_preferences_v1(messages, offers, activity, sales);
create function public.register_push_token_v1(token text, platform text)
returns void language sql volatile security invoker set search_path = '' return private.register_push_token_v1(token, platform);
create function public.unregister_push_token_v1(token text)
returns void language sql volatile security invoker set search_path = '' return private.unregister_push_token_v1(token);

do $$
declare
  callable text[] := array['list_conversations_v1', 'get_conversation_v1', 'open_conversation_v1', 'list_messages_v1',
    'send_message_v1', 'mark_conversation_v1', 'set_conversation_muted_v1', 'clear_conversation_v1', 'respond_to_offer_v1',
    'list_people_v1', 'list_notifications_v1', 'mark_notifications_read_v1', 'inbox_counts_v1', 'notification_preferences_v1',
    'set_notification_preferences_v1', 'register_push_token_v1', 'unregister_push_token_v1', 'realtime_allowed_v1'];
  worker text[] := array['claim_push_v1', 'finish_push_v1', 'claim_push_receipts_v1', 'finish_push_receipts_v1'];
  internal text[] := array['utc_v1', 'require_profile_v1', 'message_person_v1', 'conversation_peer_v1', 'require_conversation_v1',
    'hint_v1', 'kick_push_v1', 'kick_push_trigger_v1', 'queue_push_v1', 'unread_messages_v1', 'unread_notifications_v1',
    'money_v1', 'push_text_v1', 'notify_v1', 'unnotify_v1', 'notify_reaction_v1', 'notify_demo_v1', 'notification_json_v1',
    'offer_state_v1', 'message_json_v1', 'conversation_json_v1', 'attachment_card_v1', 'accepted_offer_v1',
    'mark_offer_used_v1', 'safety_target_message_v1', 'safety_remove_message_v1'];
  f record;
begin
  for f in select p.oid::regprocedure as signature, p.proname::text as name from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.proname::text = any (callable || worker || internal) loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.signature);
    if f.name = any (callable) then execute format('grant execute on function %s to authenticated', f.signature); end if;
    if f.name = any (worker) then execute format('grant execute on function %s to service_role', f.signature); end if;
  end loop;
end;
$$;
