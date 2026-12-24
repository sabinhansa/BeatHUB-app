-- Orders, exclusive sales, licences, refunds and seller payouts. Contract: docs/payments.md.
-- Clients have no access to these tables. They call the functions in section 7 with their own
-- session. The payments Edge Function is the only caller of section 8, with the secret key.

-- 1. Settings and sellers ---------------------------------------------------------------------

create table private.commerce_settings (
  singleton boolean primary key default true check (singleton),
  checkout_enabled boolean not null default true,
  -- BeatHUB's share of each sale in basis points (1000 is 10%). Copied to every order line, so a
  -- change never touches past sales.
  fee_bps integer not null default 1000 check (fee_bps between 0 and 5000),
  -- Platforms where the app may not sell and points to the website instead.
  web_only_platforms text[] not null default '{}' check (web_only_platforms <@ array['ios', 'android']),
  -- How long a digital sale waits before the seller is paid, and a delivered service before it
  -- counts as accepted.
  payout_hold interval not null default '7 days' check (payout_hold between '0' and '60 days'),
  accept_after interval not null default '7 days' check (accept_after between '1 day' and '30 days'),
  -- How long a buyer can cancel a digital item they never downloaded.
  cancel_window interval not null default '14 days' check (cancel_window between '0' and '60 days')
);
insert into private.commerce_settings default values;

create table private.commerce_sellers (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  stripe_account_id text not null unique,
  -- Stripe lets this account receive transfers.
  ready boolean not null default false,
  updated_at timestamptz not null default statement_timestamp()
);

-- The full files behind a listing. The path points into the private masters bucket.
create table private.listing_files (
  listing_id uuid not null references public.listings(id) on delete cascade,
  kind text not null check (kind in ('MP3', 'WAV', 'Stems', 'Tagged', 'Package')),
  master_path text not null,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  content_type text not null,
  bytes bigint not null check (bytes > 0),
  primary key (listing_id, kind)
);

-- 2. Orders -----------------------------------------------------------------------------------
-- Orders keep their own copy of names, prices and terms. They outlive the listing and both
-- accounts, because a licence stays valid after either person leaves.

create table private.commerce_orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid references public.profiles(id) on delete set null,
  licensee text not null check (char_length(btrim(licensee)) between 1 and 200),
  client_key uuid not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'canceled')),
  platform text not null check (platform in ('ios', 'android', 'web')),
  currency text not null default 'usd' check (currency = 'usd'),
  subtotal_cents integer not null check (subtotal_cents >= 0),
  total_cents integer not null check (total_cents >= 0),
  -- What the card was charged. The part above total_cents is tax.
  charged_cents integer check (charged_cents >= total_cents),
  stripe_session_id text unique,
  stripe_payment_intent_id text unique,
  stripe_charge_id text,
  dispute_id text,
  dispute_status text check (dispute_status in ('open', 'won', 'lost')),
  created_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null,
  paid_at timestamptz,
  unique (buyer_id, client_key),
  check ((status = 'paid') = (paid_at is not null))
);
create index commerce_orders_open_idx on private.commerce_orders (expires_at) where status = 'pending';

create table private.commerce_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references private.commerce_orders(id) on delete cascade,
  position smallint not null,
  listing_id uuid references public.listings(id) on delete set null,
  seller_id uuid references public.profiles(id) on delete set null,
  seller_name text not null,
  seller_handle text not null,
  seller_account text,
  listing_title text not null,
  listing_type text not null,
  bpm numeric,
  musical_key text,
  option_key text not null,
  option_name text not null,
  files text[] not null,
  terms jsonb,
  delivery_days smallint,
  revisions smallint,
  offer_id uuid,
  list_cents integer not null check (list_cents >= 0),
  paid_cents integer not null check (paid_cents >= 0),
  fee_cents integer not null check (fee_cents between 0 and paid_cents),
  status text not null default 'pending' check (status in ('pending', 'paid', 'refunding', 'refunded')),
  downloaded_at timestamptz,
  service_due_at timestamptz,
  service_delivered_at timestamptz,
  service_accepted_at timestamptz,
  service_note text check (char_length(service_note) <= 2000),
  unique (order_id, position)
);
create index commerce_items_listing_idx on private.commerce_items (listing_id) where listing_id is not null;
create index commerce_items_seller_idx on private.commerce_items (seller_id) where seller_id is not null;
-- The last line of defence for exclusives: one live sale per listing, whatever the code above does.
create unique index commerce_items_exclusive_idx on private.commerce_items (listing_id)
  where option_key = 'exclusive' and listing_type = 'beat' and status in ('paid', 'refunding');

create table private.commerce_item_files (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references private.commerce_items(id) on delete cascade,
  kind text not null,
  master_path text not null,
  name text not null,
  content_type text not null,
  bytes bigint not null,
  unique (item_id, kind)
);
create index commerce_item_files_path_idx on private.commerce_item_files (master_path);

create table private.commerce_licences (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null unique references private.commerce_items(id) on delete cascade,
  number text not null unique,
  -- Everything the PDF says. The file is rendered from this once and then kept.
  document jsonb not null,
  issued_at timestamptz not null default statement_timestamp(),
  voided_at timestamptz,
  pdf_path text,
  pdf_sha256 text
);

create table private.commerce_transfers (
  item_id uuid primary key references private.commerce_items(id) on delete cascade,
  share_cents integer not null check (share_cents > 0),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'reversed', 'canceled')),
  due_at timestamptz not null,
  stripe_transfer_id text unique,
  stripe_reversal_id text,
  -- Stripe transfers in the currency the charge settled in.
  sent_amount integer,
  sent_currency text,
  attempts integer not null default 0,
  leased_until timestamptz,
  last_error text
);
create index commerce_transfers_due_idx on private.commerce_transfers (due_at) where status = 'pending';

create table private.commerce_refunds (
  item_id uuid primary key references private.commerce_items(id) on delete cascade,
  amount_cents integer not null check (amount_cents >= 0),
  reason text not null check (reason in ('buyer_canceled', 'seller_refunded', 'service_overdue', 'sold_out',
    'offer_used', 'listing_removed', 'seller_left', 'buyer_left', 'dispute', 'support')),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  stripe_refund_id text,
  attempts integer not null default 0,
  leased_until timestamptz,
  last_error text,
  created_at timestamptz not null default statement_timestamp()
);
create index commerce_refunds_open_idx on private.commerce_refunds (created_at) where status = 'pending';

-- Webhook deliveries, for support. Correctness does not depend on this table.
create table private.commerce_events (
  id text primary key,
  type text not null,
  handled_at timestamptz not null default statement_timestamp()
);

do $$ declare t text; begin
  foreach t in array array['commerce_settings', 'commerce_sellers', 'listing_files', 'commerce_orders',
    'commerce_items', 'commerce_item_files', 'commerce_licences', 'commerce_transfers', 'commerce_refunds',
    'commerce_events'] loop
    execute format('alter table private.%I enable row level security', t);
    execute format('revoke all on private.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- No storage policy names this bucket, so only the secret key can read or write it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('licence-documents', 'licence-documents', false, 2097152, array['application/pdf'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 3. Seams to messages ------------------------------------------------------------------------
-- That migration can land before or after this one, so its functions are looked up when needed.

create function private.commerce_notify_v1(recipient uuid, kind text, actor uuid, order_id uuid, preview text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if recipient is not null and to_regprocedure('private.notify_v1(uuid,text,uuid,text,uuid,text)') is not null then
    execute 'select private.notify_v1($1, $2, $3, ''order'', $4, $5)' using recipient, kind, actor, order_id, preview;
  end if;
end;
$$;

create function private.commerce_offer_v1(offer_id uuid, buyer uuid)
returns table(listing_id uuid, option_key text, price_cents integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if to_regprocedure('private.accepted_offer_v1(uuid,uuid)') is not null then
    return query execute 'select o.listing_id, o.option_key, o.price_cents from private.accepted_offer_v1($1, $2) o
      where o.currency = ''usd'' and o.price_cents >= 50' using offer_id, buyer;
  end if;
end;
$$;

create function private.commerce_use_offer_v1(offer_id uuid, order_id uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  used boolean;
begin
  if to_regprocedure('private.mark_offer_used_v1(uuid,uuid)') is null then return false; end if;
  execute 'select private.mark_offer_used_v1($1, $2)' into used using offer_id, order_id;
  return coalesce(used, false);
end;
$$;

-- 4. Pricing ----------------------------------------------------------------------------------

-- What a cart costs right now, line by line, with the reason a line cannot be bought. The app sends
-- ids only. Bulk deals follow priceCart in frontend/src/data/shopPricing.ts: per seller, for every
-- full group of buy + free lines, from the most expensive down, the cheapest lines are free.
create function private.commerce_lines_v1(buyer uuid, items jsonb)
returns table(line_no integer, listing_id uuid, option_key text, offer_id uuid, option_name text, files text[],
  terms jsonb, delivery_days smallint, revisions smallint, list_cents integer, paid_cents integer,
  bulk_free boolean, problem text)
language sql stable security definer set search_path = '' as $$
  with wanted as (
    select ordinal::integer as line_no, (item ->> 'listingId')::uuid as listing_id, item ->> 'optionId' as option_key,
      (item ->> 'offerId')::uuid as offer_id
    from jsonb_array_elements(items) with ordinality entry(item, ordinal)
  ), found as (
    select w.*, l as listing, coalesce(o.name, free.name) as option_name, coalesce(o.files, free.files, '{}') as files,
      coalesce(o.terms, free.terms) as terms, o.delivery_days, o.revisions,
      coalesce(o.price_cents, free.price_cents) as list_cents, offer.price_cents as offer_cents,
      s.ready as seller_ready
    from wanted w
    left join public.listings l on l.id = w.listing_id and l.status in ('published', 'sold')
      and private.listing_visible_v1(l, false)
    left join public.listing_options o on o.listing_id = l.id and o.option_key = w.option_key and o.enabled
    -- A beat marked as a free download also gives away its tagged MP3.
    left join lateral (
      select 'Free download (tagged MP3)' as name, array['Tagged'] as files, 0 as price_cents,
        '{"streams": 0, "copies": 0, "musicVideos": 0, "radio": false, "performances": 0, "stems": false,
          "creditRequired": true}'::jsonb as terms
      where l.type = 'beat' and l.free_download and w.option_key = 'free'
    ) free on true
    left join lateral private.commerce_offer_v1(w.offer_id, buyer) offer
      on w.offer_id is not null and offer.listing_id = l.id and offer.option_key = w.option_key
    left join private.commerce_sellers s on s.profile_id = l.seller_id
  ), checked as (
    select f.*, case when l.type in ('beat', 'service') then f.files else array['Package'] end as needs,
      case when f.offer_id is not null then f.offer_cents else f.list_cents end as asked_cents,
      f.offer_id is null and f.option_key <> 'exclusive' and l.bulk_buy is not null and f.list_cents > 0 as in_deal
    from found f left join lateral (select (f.listing).*) l on true
  ), deals as (
    select c.line_no, first_value((c.listing).bulk_buy) over seller as buy,
      first_value((c.listing).bulk_buy + (c.listing).bulk_free) over seller as size,
      count(*) over (partition by (c.listing).seller_id) as total,
      row_number() over (partition by (c.listing).seller_id order by c.list_cents desc, c.line_no) - 1 as rank
    from checked c where c.in_deal
    window seller as (partition by (c.listing).seller_id order by c.line_no)
  ), priced as (
    select c.*, coalesce(d.rank < (d.total / d.size) * d.size and d.rank % d.size >= d.buy, false) as bulk_free
    from checked c left join deals d on d.line_no = c.line_no
  )
  select p.line_no, p.listing_id, p.option_key, p.offer_id, p.option_name,
    case when (p.listing).type = 'service' then '{}'::text[] else p.needs end, p.terms, p.delivery_days, p.revisions,
    p.list_cents, case when p.bulk_free then 0 else p.asked_cents end, p.bulk_free,
    case
      when (p.listing).id is null then 'not_found'
      when (p.listing).status = 'sold' then 'listing_sold'
      when (p.listing).seller_id = buyer then 'own_listing'
      when p.list_cents is null then 'option_unavailable'
      when p.asked_cents is null then 'offer_invalid'
      when exists (select from private.commerce_items i join private.commerce_orders held on held.id = i.order_id
        where i.listing_id = p.listing_id and i.option_key = 'exclusive' and i.listing_type = 'beat'
          and held.status = 'pending' and held.expires_at > statement_timestamp()
          and held.buyer_id is distinct from buyer) then 'listing_reserved'
      when p.asked_cents > 0 and not coalesce(p.seller_ready, false) then 'seller_not_ready'
      when (p.listing).type <> 'service' and exists (select from unnest(p.needs) need where not exists (
        select from private.listing_files f where f.listing_id = p.listing_id and f.kind = need)) then 'files_missing'
    end
  from priced p order by p.line_no;
$$;

create function private.commerce_check_cart_v1(items jsonb)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  if not exists (select from public.profiles where id = auth.uid()) then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  if items is null or jsonb_typeof(items) <> 'array' or jsonb_array_length(items) not between 1 and 20
    or exists (select from jsonb_array_elements(items) item where jsonb_typeof(item) <> 'object'
      or coalesce(item ->> 'listingId', '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or coalesce(item ->> 'optionId', '') !~ '^[a-z]{1,20}$'
      or coalesce(item ->> 'offerId', '00000000-0000-0000-0000-000000000000') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
    or (select count(distinct item ->> 'listingId') from jsonb_array_elements(items) item) <> jsonb_array_length(items) then
    raise invalid_parameter_value using message = 'cart_invalid';
  end if;
end;
$$;

-- 5. Results ----------------------------------------------------------------------------------

create function private.commerce_time_v1(at timestamptz)
returns text language sql stable set search_path = ''
return to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"');

create function private.commerce_can_cancel_v1(item private.commerce_items, placed private.commerce_orders)
returns boolean language sql stable security definer set search_path = '' as $$
  select item.status = 'paid' and item.paid_cents > 0 and placed.dispute_status is distinct from 'open'
    and case when item.listing_type = 'service'
      then item.service_delivered_at is null and item.service_due_at < statement_timestamp()
      else item.downloaded_at is null and placed.paid_at > statement_timestamp() - s.cancel_window end
  from private.commerce_settings s;
$$;

-- One bought line, for its buyer or its seller. The seller sees no files, and the buyer no fee.
create function private.commerce_item_json_v1(item private.commerce_items, seller_view boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', item.id, 'orderId', item.order_id, 'status', item.status, 'listingId', item.listing_id,
    'listingTitle', item.listing_title, 'listingType', item.listing_type,
    'optionId', item.option_key, 'optionName', item.option_name, 'terms', item.terms,
    'listCents', item.list_cents, 'paidCents', item.paid_cents, 'currency', o.currency,
    'deliveryDays', item.delivery_days,
    'purchasedAt', private.commerce_time_v1(coalesce(o.paid_at, o.created_at)),
    'refundReason', (select r.reason from private.commerce_refunds r where r.item_id = item.id),
    'service', case when item.listing_type = 'service' then jsonb_build_object(
      'dueAt', private.commerce_time_v1(item.service_due_at),
      'deliveredAt', private.commerce_time_v1(item.service_delivered_at),
      'acceptedAt', private.commerce_time_v1(item.service_accepted_at), 'note', item.service_note) end
  ) || case when seller_view then jsonb_build_object(
    'buyer', (select jsonb_build_object('id', b.id, 'handle', b.handle, 'displayName', b.display_name)
      from public.profiles b where b.id = o.buyer_id),
    'feeCents', item.fee_cents, 'shareCents', item.paid_cents - item.fee_cents,
    'payout', (select case when t.status = 'pending' and o.dispute_status = 'open' then 'on_hold' else t.status end
      from private.commerce_transfers t where t.item_id = item.id),
    'payoutDueAt', (select private.commerce_time_v1(t.due_at) from private.commerce_transfers t where t.item_id = item.id)
  ) else jsonb_build_object(
    'seller', jsonb_build_object('id', item.seller_id, 'handle', item.seller_handle, 'displayName', item.seller_name),
    'canCancel', private.commerce_can_cancel_v1(item, o),
    'files', case when item.status = 'paid' then coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind,
      'name', f.name, 'bytes', f.bytes) order by f.kind) from private.commerce_item_files f where f.item_id = item.id), '[]') else '[]' end,
    'licence', (select jsonb_build_object('number', l.number, 'voided', l.voided_at is not null)
      from private.commerce_licences l where l.item_id = item.id)
  ) end
  from private.commerce_orders o where o.id = item.order_id;
$$;

create function private.commerce_order_json_v1(placed private.commerce_orders)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', placed.id, 'status', placed.status, 'currency', placed.currency,
    'subtotalCents', placed.subtotal_cents, 'discountCents', placed.subtotal_cents - placed.total_cents,
    'totalCents', placed.total_cents, 'chargedCents', placed.charged_cents,
    'createdAt', private.commerce_time_v1(placed.created_at), 'expiresAt', private.commerce_time_v1(placed.expires_at),
    'items', (select jsonb_agg(private.commerce_item_json_v1(i, false) order by i.position)
      from private.commerce_items i where i.order_id = placed.id));
$$;

-- 6. State changes ----------------------------------------------------------------------------
-- Lock order everywhere: the order row first, then listings by id.

create function private.commerce_refund_item_v1(target uuid, why text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  item private.commerce_items;
  placed private.commerce_orders;
  taken integer;
  amount integer;
begin
  select o.* into placed from private.commerce_orders o join private.commerce_items i on i.order_id = o.id
    where i.id = target for update of o;
  select * into item from private.commerce_items i where i.id = target for update;
  if item.status is distinct from 'paid' then return; end if;

  -- The buyer gets back the price and the tax on it. The last refund takes what is left of the
  -- charge, so rounding never strands a cent.
  select coalesce(sum(r.amount_cents), 0) into taken from private.commerce_refunds r
    join private.commerce_items i on i.id = r.item_id where i.order_id = placed.id;
  if exists (select from private.commerce_items i where i.order_id = placed.id and i.id <> item.id
      and i.paid_cents > 0 and i.status in ('pending', 'paid')) then
    amount := item.paid_cents + case when placed.total_cents > 0 then
      ((placed.charged_cents - placed.total_cents)::bigint * item.paid_cents / placed.total_cents)::integer else 0 end;
  else
    amount := case when item.paid_cents > 0 then placed.charged_cents - taken else 0 end;
  end if;

  insert into private.commerce_refunds (item_id, amount_cents, reason, status)
  values (item.id, amount, why, case when amount = 0 or why = 'dispute' then 'succeeded' else 'pending' end);
  update private.commerce_items i set status = case when amount = 0 or why = 'dispute' then 'refunded' else 'refunding' end
    where i.id = item.id;
  update private.commerce_licences l set voided_at = statement_timestamp() where l.item_id = item.id;
  -- A transfer that is being sent right now is reversed after it lands.
  update private.commerce_transfers t set status = 'canceled' where t.item_id = item.id and t.status = 'pending'
    and (t.leased_until is null or t.leased_until < statement_timestamp()) and t.attempts = 0;
  -- The seller decides whether an exclusive that fell through goes back on sale.
  if item.option_key = 'exclusive' and item.listing_type = 'beat' then
    update public.listings l set status = 'archived', updated_at = statement_timestamp()
      where l.id = item.listing_id and l.status = 'sold' and not exists (select from private.commerce_items other
        where other.listing_id = l.id and other.id <> item.id and other.option_key = 'exclusive'
          and other.status in ('paid', 'refunding'));
  end if;
  perform private.commerce_notify_v1(placed.buyer_id, 'order_refunded', item.seller_id, placed.id, item.listing_title);
  perform private.commerce_notify_v1(item.seller_id, 'order_refunded', placed.buyer_id, placed.id, item.listing_title);
end;
$$;

create function private.commerce_schedule_payout_v1(item private.commerce_items, due timestamptz)
returns void language sql volatile security definer set search_path = '' as $$
  insert into private.commerce_transfers (item_id, share_cents, due_at)
  select item.id, item.paid_cents - item.fee_cents, due where item.paid_cents > item.fee_cents
  on conflict (item_id) do nothing;
$$;

-- Turns a paid order into purchases. A line that can no longer be sold, because somebody else's
-- exclusive was paid first or the listing was taken down, is refunded instead.
create function private.commerce_fulfil_v1(target uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  placed private.commerce_orders;
  item private.commerce_items;
  listing public.listings;
  settings private.commerce_settings;
  problem text;
begin
  select * into settings from private.commerce_settings;
  select * into placed from private.commerce_orders o where o.id = target for update;
  perform from public.listings l where l.id in (select i.listing_id from private.commerce_items i where i.order_id = target)
    order by l.id for update;
  for item in select * from private.commerce_items i where i.order_id = target order by i.position loop
    select * into listing from public.listings l where l.id = item.listing_id;
    problem := case
      when placed.buyer_id is null then 'buyer_left'
      when item.seller_id is null then 'seller_left'
      when listing.removed_at is not null then 'listing_removed'
      when listing.status = 'sold' then 'sold_out'
      when item.offer_id is not null and not private.commerce_use_offer_v1(item.offer_id, placed.id) then 'offer_used'
    end;
    update private.commerce_items i set status = 'paid',
      service_due_at = case when i.listing_type = 'service' then placed.paid_at + make_interval(days => i.delivery_days) end
      -- An unsellable exclusive never becomes a second live sale, not even for a moment.
      , option_key = case when problem is not null and i.option_key = 'exclusive' then 'exclusive_unsold' else i.option_key end
      where i.id = item.id returning * into item;
    if problem is not null then
      perform private.commerce_refund_item_v1(item.id, problem);
      continue;
    end if;
    if item.option_key = 'exclusive' and item.listing_type = 'beat' then
      update public.listings l set status = 'sold', updated_at = statement_timestamp() where l.id = item.listing_id;
    end if;
    if item.listing_type <> 'service' then
      perform private.commerce_schedule_payout_v1(item, placed.paid_at + settings.payout_hold);
      insert into private.commerce_licences (item_id, number, issued_at, document)
      select item.id, issued.number, placed.paid_at, jsonb_build_object(
        'template', case when item.listing_type <> 'beat' then 'kit-v1' when item.option_key = 'exclusive' then 'exclusive-v1'
          when item.option_key = 'free' then 'free-v1' else 'lease-v1' end,
        'number', issued.number, 'issuedAt', private.commerce_time_v1(placed.paid_at), 'orderId', placed.id,
        'licensor', jsonb_build_object('name', item.seller_name, 'handle', item.seller_handle),
        'licensee', placed.licensee, 'title', item.listing_title, 'type', item.listing_type, 'bpm', item.bpm,
        'musicalKey', item.musical_key, 'option', item.option_name, 'files', item.files, 'terms', item.terms,
        'priceCents', item.paid_cents, 'currency', placed.currency)
      from (select 'BH-' || to_char(placed.paid_at at time zone 'UTC', 'YYYY') || '-'
        || upper(encode(extensions.gen_random_bytes(6), 'hex')) as number) issued;
    end if;
    perform private.commerce_notify_v1(item.seller_id, 'sale', placed.buyer_id, placed.id, item.listing_title);
    perform private.commerce_notify_v1(placed.buyer_id, 'order_paid', item.seller_id, placed.id, item.listing_title);
  end loop;
end;
$$;

-- When somebody deletes their account, unfinished services are refunded and open checkouts close.
-- Finished sales keep their snapshot, without the account.
create function private.commerce_profile_deleted_v1()
returns trigger language plpgsql volatile security definer set search_path = '' as $$
declare
  target uuid;
begin
  update private.commerce_orders o set status = 'canceled' where o.buyer_id = old.id and o.status = 'pending';
  for target in select i.id from private.commerce_items i join private.commerce_orders o on o.id = i.order_id
    where i.status = 'paid' and i.listing_type = 'service' and i.service_delivered_at is null
      and old.id in (i.seller_id, o.buyer_id) order by o.id, i.id loop
    perform private.commerce_refund_item_v1(target, case when exists (select from private.commerce_items i
      where i.id = target and i.seller_id = old.id) then 'seller_left' else 'buyer_left' end);
  end loop;
  -- Paths start with the owner's account id. Only the files somebody can still download keep them.
  delete from private.commerce_item_files f where starts_with(f.master_path, old.id::text || '/')
    and not private.account_media_retained_v1('beat-masters', f.master_path);
  return old;
end;
$$;
create trigger commerce_profile_deleted before delete on public.profiles
  for each row execute function private.commerce_profile_deleted_v1();

create or replace function private.account_media_retained_v1(bucket text, path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select bucket = 'beat-masters' and exists (select from private.commerce_item_files f
    join private.commerce_items i on i.id = f.item_id join private.commerce_orders o on o.id = i.order_id
    where f.master_path = path and i.status = 'paid' and o.buyer_id is not null);
$$;

-- 7. For the app ------------------------------------------------------------------------------

create function private.quote_cart_v1(items jsonb, platform text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.commerce_check_cart_v1(items);
  return (select jsonb_build_object('currency', 'usd',
    'lines', jsonb_agg(jsonb_build_object('listingId', l.listing_id, 'optionId', l.option_key, 'offerId', l.offer_id,
      'listCents', l.list_cents, 'paidCents', l.paid_cents, 'bulkFree', l.bulk_free, 'problem', l.problem) order by l.line_no),
    'subtotalCents', coalesce(sum(l.list_cents), 0), 'discountCents', coalesce(sum(l.list_cents - l.paid_cents), 0),
    'totalCents', coalesce(sum(l.paid_cents), 0),
    'checkout', case when not s.checkout_enabled then 'closed' when platform = any (s.web_only_platforms) then 'web_only' else 'open' end)
    from private.commerce_lines_v1(auth.uid(), items) l, private.commerce_settings s
    group by s.checkout_enabled, s.web_only_platforms);
end;
$$;

-- Prices the cart, reserves an exclusive and stores the order. Repeating the same key returns the
-- same order. A cart that costs nothing is complete at once.
create function private.create_order_v1(items jsonb, client_key uuid, licensee text, platform text, expected_cents integer)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  buyer uuid := auth.uid();
  settings private.commerce_settings;
  placed private.commerce_orders;
  superseded jsonb;
  broken record;
  subtotal integer;
  total integer;
begin
  perform private.commerce_check_cart_v1(items);
  if client_key is null or platform is null or platform not in ('ios', 'android', 'web') then
    raise invalid_parameter_value using message = 'cart_invalid';
  end if;
  -- One checkout at a time per buyer.
  perform pg_advisory_xact_lock(hashtextextended(buyer::text, 160));
  select * into placed from private.commerce_orders o where o.buyer_id = buyer and o.client_key = create_order_v1.client_key;
  if found then return private.commerce_order_json_v1(placed) || '{"superseded": []}'; end if;

  -- Starting a new checkout closes the buyer's earlier one, which also releases its reservation.
  with closed as (
    update private.commerce_orders o set status = 'canceled' where o.buyer_id = buyer and o.status = 'pending'
    returning o.stripe_session_id
  ) select coalesce(jsonb_agg(stripe_session_id) filter (where stripe_session_id is not null), '[]') into superseded from closed;

  perform from public.listings l where l.id in (select (item ->> 'listingId')::uuid from jsonb_array_elements(items) item)
    order by l.id for update;
  select l.problem, l.listing_id into broken from private.commerce_lines_v1(buyer, items) l
    where l.problem is not null order by l.line_no limit 1;
  if found then
    raise invalid_parameter_value using message = broken.problem, detail = broken.listing_id::text;
  end if;
  select sum(l.list_cents), sum(l.paid_cents) into subtotal, total from private.commerce_lines_v1(buyer, items) l;
  if expected_cents is distinct from total then raise invalid_parameter_value using message = 'price_changed'; end if;

  select * into settings from private.commerce_settings;
  if total > 0 then
    if not settings.checkout_enabled then raise invalid_parameter_value using message = 'checkout_closed'; end if;
    if platform = any (settings.web_only_platforms) then raise invalid_parameter_value using message = 'web_only'; end if;
  else
    -- Taking the same free item again opens the first copy.
    select o.* into placed from private.commerce_orders o join private.commerce_items i on i.order_id = o.id
      where o.buyer_id = buyer and i.status = 'paid' and jsonb_array_length(items) = 1
        and i.listing_id = (items -> 0 ->> 'listingId')::uuid and i.option_key = items -> 0 ->> 'optionId'
      limit 1;
    if found then return private.commerce_order_json_v1(placed) || jsonb_build_object('superseded', superseded); end if;
  end if;

  insert into private.commerce_orders (buyer_id, licensee, client_key, platform, subtotal_cents, total_cents, expires_at)
  select buyer, left(coalesce(nullif(btrim(licensee), ''), p.display_name), 200), create_order_v1.client_key, platform,
    subtotal, total, statement_timestamp() + interval '40 minutes'
  from public.profiles p where p.id = buyer returning * into placed;

  insert into private.commerce_items (order_id, position, listing_id, seller_id, seller_name, seller_handle, seller_account,
    listing_title, listing_type, bpm, musical_key, option_key, option_name, files, terms, delivery_days, revisions,
    offer_id, list_cents, paid_cents, fee_cents)
  select placed.id, line.line_no, l.id, l.seller_id, seller.display_name, seller.handle, account.stripe_account_id,
    l.title, l.type, l.bpm, l.musical_key, line.option_key, line.option_name, line.files, line.terms, line.delivery_days,
    line.revisions, line.offer_id, line.list_cents, line.paid_cents, round(line.paid_cents * settings.fee_bps / 10000.0)
  from private.commerce_lines_v1(buyer, items) line
  join public.listings l on l.id = line.listing_id join public.profiles seller on seller.id = l.seller_id
  left join private.commerce_sellers account on account.profile_id = l.seller_id;
  -- The buyer gets the files as they are now, even if the seller replaces them later.
  insert into private.commerce_item_files (item_id, kind, master_path, name, content_type, bytes)
  select i.id, f.kind, f.master_path, f.name, f.content_type, f.bytes from private.commerce_items i
  join private.listing_files f on f.listing_id = i.listing_id and f.kind = any (i.files) where i.order_id = placed.id;

  if total = 0 then
    update private.commerce_orders o set status = 'paid', paid_at = statement_timestamp(), charged_cents = 0
      where o.id = placed.id returning * into placed;
    perform private.commerce_fulfil_v1(placed.id);
  end if;
  return private.commerce_order_json_v1(placed) || jsonb_build_object('superseded', superseded);
end;
$$;

create function private.get_order_v1(target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  perform private.sandbox_require_tester_v1();
  select private.commerce_order_json_v1(o) into result from private.commerce_orders o where o.id = target and o.buyer_id = auth.uid();
  if result is null then raise no_data_found using message = 'not_found'; end if;
  return result;
end;
$$;

create function private.commerce_page_v1(seller_view boolean, cursor text, page_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  boundary record;
begin
  perform private.sandbox_require_tester_v1();
  if page_limit is null or page_limit not between 1 and 50 then raise no_data_found using message = 'not_found'; end if;
  select * into boundary from private.read_cursor_v1(cursor, 'item-v1');
  return (
    with candidates as materialized (
      select i as item, i.id, o.paid_at from private.commerce_items i join private.commerce_orders o on o.id = i.order_id
      where o.status = 'paid' and auth.uid() = case when seller_view then i.seller_id else o.buyer_id end
        and (boundary.at is null or (o.paid_at, i.id) < (boundary.at, boundary.id))
      order by o.paid_at desc, i.id desc limit page_limit + 1
    ), page as (select * from candidates order by paid_at desc, id desc limit page_limit)
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(private.commerce_item_json_v1(item, seller_view) order by paid_at desc, id desc)
        from page), '[]'),
      'nextCursor', case when (select count(*) from candidates) > page_limit then
        (select private.write_cursor_v1('item-v1', paid_at, id) from page order by paid_at, id limit 1) end));
end;
$$;

-- Where a bought file is stored. Knowing the path opens nothing: only the secret key can read the
-- bucket. Asking for it counts as the download, which ends the right to cancel.
create function private.purchase_file_v1(target uuid, file uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  result jsonb;
begin
  perform private.sandbox_require_tester_v1();
  perform from private.commerce_items i join private.commerce_orders o on o.id = i.order_id
    where i.id = target and i.status = 'paid' and o.buyer_id = auth.uid() for update of i;
  if found then
    select jsonb_build_object('bucket', 'beat-masters', 'path', f.master_path, 'name', f.name) into result
      from private.commerce_item_files f where f.item_id = target and f.id = file;
  end if;
  if result is null then raise no_data_found using message = 'not_found'; end if;
  update private.commerce_items i set downloaded_at = coalesce(i.downloaded_at, statement_timestamp()) where i.id = target;
  return result;
end;
$$;

create function private.cancel_purchase_v1(target uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  item private.commerce_items;
  placed private.commerce_orders;
begin
  perform private.sandbox_require_tester_v1();
  select o.* into placed from private.commerce_orders o join private.commerce_items i on i.order_id = o.id
    where i.id = target and o.buyer_id = auth.uid() for update of o;
  if not found then raise no_data_found using message = 'not_found'; end if;
  select * into item from private.commerce_items i where i.id = target for update;
  if item.status = 'paid' then
    if not private.commerce_can_cancel_v1(item, placed) then
      raise invalid_parameter_value using message = 'not_cancelable';
    end if;
    perform private.commerce_refund_item_v1(target, case when item.listing_type = 'service' then 'service_overdue' else 'buyer_canceled' end);
    select * into item from private.commerce_items i where i.id = target;
  end if;
  return private.commerce_item_json_v1(item, false);
end;
$$;

create function private.accept_delivery_v1(target uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  item private.commerce_items;
begin
  perform private.sandbox_require_tester_v1();
  select i.* into item from private.commerce_items i join private.commerce_orders o on o.id = i.order_id
    where i.id = target and o.buyer_id = auth.uid() and i.status = 'paid' and i.service_delivered_at is not null for update of i;
  if not found then raise no_data_found using message = 'not_found'; end if;
  update private.commerce_items i set service_accepted_at = coalesce(i.service_accepted_at, statement_timestamp())
    where i.id = target returning * into item;
  perform private.commerce_schedule_payout_v1(item, statement_timestamp());
  return private.commerce_item_json_v1(item, false);
end;
$$;

create function private.deliver_service_v1(target uuid, note text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  item private.commerce_items;
  buyer uuid;
begin
  perform private.sandbox_require_tester_v1();
  if coalesce(char_length(btrim(note)), 0) not between 1 and 2000 then
    raise invalid_parameter_value using message = 'invalid_note';
  end if;
  select * into item from private.commerce_items i where i.id = target and i.seller_id = auth.uid()
    and i.listing_type = 'service' and i.status = 'paid' for update;
  if not found then raise no_data_found using message = 'not_found'; end if;
  if item.service_accepted_at is not null then raise invalid_parameter_value using message = 'already_accepted'; end if;
  update private.commerce_items i set service_delivered_at = statement_timestamp(), service_note = btrim(note)
    where i.id = target returning * into item;
  select o.buyer_id into buyer from private.commerce_orders o where o.id = item.order_id;
  perform private.commerce_notify_v1(buyer, 'order_delivered', item.seller_id, item.order_id, item.listing_title);
  return private.commerce_item_json_v1(item, true);
end;
$$;

create function private.refund_sale_v1(target uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  item private.commerce_items;
  placed private.commerce_orders;
begin
  perform private.sandbox_require_tester_v1();
  select o.* into placed from private.commerce_orders o join private.commerce_items i on i.order_id = o.id
    where i.id = target and i.seller_id = auth.uid() and o.status = 'paid' for update of o;
  if not found then raise no_data_found using message = 'not_found'; end if;
  if placed.dispute_status = 'open' then raise invalid_parameter_value using message = 'disputed'; end if;
  select * into item from private.commerce_items i where i.id = target;
  if item.paid_cents = 0 then raise invalid_parameter_value using message = 'not_refundable'; end if;
  perform private.commerce_refund_item_v1(target, 'seller_refunded');
  select * into item from private.commerce_items i where i.id = target;
  return private.commerce_item_json_v1(item, true);
end;
$$;

create function private.payout_summary_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  if not exists (select from public.profiles where id = auth.uid()) then
    raise insufficient_privilege using message = 'forbidden';
  end if;
  return (select jsonb_build_object(
    'state', case when s.profile_id is null then 'none' when s.ready then 'ready' else 'incomplete' end,
    'currency', 'usd', 'feeBps', c.fee_bps,
    'pendingCents', (select coalesce(sum(i.paid_cents - i.fee_cents), 0) from private.commerce_items i
      left join private.commerce_transfers t on t.item_id = i.id
      where i.seller_id = auth.uid() and i.status = 'paid' and coalesce(t.status, 'pending') = 'pending'),
    'sentCents', (select coalesce(sum(t.share_cents), 0) from private.commerce_items i
      join private.commerce_transfers t on t.item_id = i.id where i.seller_id = auth.uid() and t.status = 'succeeded'))
    from private.commerce_settings c left join private.commerce_sellers s on s.profile_id = auth.uid());
end;
$$;

-- Attaches an uploaded master to a listing, as the file a buyer gets for that format.
create function private.attach_listing_file_v1(target uuid, kind text, master_path text, name text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  listing public.listings;
  master record;
begin
  perform private.sandbox_require_tester_v1();
  select * into listing from public.listings l where l.id = target and l.seller_id = auth.uid() and l.removed_at is null for update;
  if not found then raise no_data_found using message = 'not_found'; end if;
  if listing.status = 'sold' then raise invalid_parameter_value using message = 'listing_sold'; end if;
  if kind is null or name is null or listing.type = 'service'
    or (listing.type = 'beat') <> (kind in ('MP3', 'WAV', 'Stems', 'Tagged')) then
    raise invalid_parameter_value using message = 'invalid_file';
  end if;
  select m.owner_id, m.content_type, m.bytes into master from public.media_master_v1(master_path) m;
  if master.owner_id is distinct from auth.uid() or (kind in ('MP3', 'Tagged') and master.content_type <> 'audio/mpeg')
    or (kind = 'WAV' and master.content_type <> 'audio/wav') or (kind = 'Stems' and master.content_type <> 'application/zip') then
    raise invalid_parameter_value using message = 'invalid_file';
  end if;
  insert into private.listing_files as f (listing_id, kind, master_path, name, content_type, bytes)
  values (target, attach_listing_file_v1.kind, attach_listing_file_v1.master_path, btrim(attach_listing_file_v1.name), master.content_type, master.bytes)
  on conflict on constraint listing_files_pkey do update set master_path = excluded.master_path, name = excluded.name,
    content_type = excluded.content_type, bytes = excluded.bytes;
  return private.listing_files_json_v1(target);
exception when check_violation then
  raise invalid_parameter_value using message = 'invalid_file';
end;
$$;

create function private.listing_files_json_v1(target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.sandbox_require_tester_v1();
  if not exists (select from public.listings l where l.id = target and l.seller_id = auth.uid()) then
    raise no_data_found using message = 'not_found';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('kind', f.kind, 'name', f.name, 'bytes', f.bytes) order by f.kind)
    from private.listing_files f where f.listing_id = target), '[]');
end;
$$;

create function public.quote_cart_v1(items jsonb, platform text) returns jsonb
language sql stable security invoker set search_path = '' return private.quote_cart_v1(items, platform);
create function public.create_order_v1(items jsonb, client_key uuid, licensee text, platform text, expected_cents integer) returns jsonb
language sql volatile security invoker set search_path = '' return private.create_order_v1(items, client_key, licensee, platform, expected_cents);
create function public.get_order_v1(order_id uuid) returns jsonb
language sql stable security invoker set search_path = '' return private.get_order_v1(order_id);
create function public.list_purchases_v1(cursor text default null, page_limit integer default 20) returns jsonb
language sql stable security invoker set search_path = '' return private.commerce_page_v1(false, cursor, page_limit);
create function public.list_sales_v1(cursor text default null, page_limit integer default 20) returns jsonb
language sql stable security invoker set search_path = '' return private.commerce_page_v1(true, cursor, page_limit);
create function public.purchase_file_v1(item_id uuid, file_id uuid) returns jsonb
language sql volatile security invoker set search_path = '' return private.purchase_file_v1(item_id, file_id);
create function public.cancel_purchase_v1(item_id uuid) returns jsonb
language sql volatile security invoker set search_path = '' return private.cancel_purchase_v1(item_id);
create function public.accept_delivery_v1(item_id uuid) returns jsonb
language sql volatile security invoker set search_path = '' return private.accept_delivery_v1(item_id);
create function public.deliver_service_v1(item_id uuid, note text) returns jsonb
language sql volatile security invoker set search_path = '' return private.deliver_service_v1(item_id, note);
create function public.refund_sale_v1(item_id uuid) returns jsonb
language sql volatile security invoker set search_path = '' return private.refund_sale_v1(item_id);
create function public.payout_summary_v1() returns jsonb
language sql stable security invoker set search_path = '' return private.payout_summary_v1();
create function public.attach_listing_file_v1(listing_id uuid, kind text, master_path text, name text) returns jsonb
language sql volatile security invoker set search_path = '' return private.attach_listing_file_v1(listing_id, kind, master_path, name);
create function public.list_listing_files_v1(listing_id uuid) returns jsonb
language sql stable security invoker set search_path = '' return private.listing_files_json_v1(listing_id);

-- 8. For the payments function ----------------------------------------------------------------

create function public.commerce_open_checkout_v1(order_id uuid, session_id text)
returns boolean language sql volatile security definer set search_path = '' as $$
  with opened as (update private.commerce_orders o set stripe_session_id = session_id
    where o.id = order_id and o.status = 'pending' and (o.stripe_session_id is null or o.stripe_session_id = session_id)
    returning 1) select exists (select from opened);
$$;

create function public.commerce_session_v1(order_id uuid)
returns text language sql stable security definer set search_path = ''
return (select o.stripe_session_id from private.commerce_orders o where o.id = order_id);

-- A payment for a closed checkout still counts: the money was taken, so the order is completed, and
-- lines that are no longer for sale are refunded.
create function public.commerce_mark_paid_v1(order_id uuid, session_id text, payment_intent text, charge text,
  goods_cents integer, charged_cents integer, currency text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  placed private.commerce_orders;
begin
  select * into placed from private.commerce_orders o where o.id = order_id for update;
  if not found then raise no_data_found using message = 'not_found'; end if;
  if placed.status = 'paid' then return 'already_paid'; end if;
  -- No stored session means the reply that carried it was lost after Stripe opened the checkout.
  if coalesce(placed.stripe_session_id, session_id) is distinct from session_id or placed.total_cents <> goods_cents
    or placed.currency <> lower(commerce_mark_paid_v1.currency) or commerce_mark_paid_v1.charged_cents < goods_cents then
    raise invalid_parameter_value using message = 'payment_mismatch';
  end if;
  update private.commerce_orders o set status = 'paid', paid_at = statement_timestamp(), charged_cents = commerce_mark_paid_v1.charged_cents,
    stripe_session_id = session_id, stripe_payment_intent_id = payment_intent, stripe_charge_id = charge where o.id = placed.id;
  perform private.commerce_fulfil_v1(placed.id);
  return 'paid';
end;
$$;

create function public.commerce_close_checkout_v1(order_id uuid)
returns boolean language sql volatile security definer set search_path = '' as $$
  with closed as (update private.commerce_orders o set status = 'canceled' where o.id = order_id and o.status = 'pending' returning 1)
  select exists (select from closed);
$$;

create function public.commerce_seller_v1(profile_id uuid)
returns text language sql stable security definer set search_path = ''
return (select s.stripe_account_id from private.commerce_sellers s where s.profile_id = commerce_seller_v1.profile_id);

create function public.commerce_save_seller_v1(profile_id uuid, account_id text)
returns void language sql volatile security definer set search_path = '' as $$
  insert into private.commerce_sellers (profile_id, stripe_account_id) values (profile_id, account_id)
  on conflict on constraint commerce_sellers_pkey do nothing;
$$;

create function public.commerce_seller_ready_v1(account_id text, ready boolean)
returns void language sql volatile security definer set search_path = '' as $$
  update private.commerce_sellers s set ready = commerce_seller_ready_v1.ready, updated_at = statement_timestamp()
  where s.stripe_account_id = account_id;
$$;

create function public.commerce_dispute_v1(payment_intent text, dispute text, outcome text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  placed private.commerce_orders;
  target uuid;
begin
  if outcome is null or outcome not in ('open', 'won', 'lost') then raise invalid_parameter_value using message = 'invalid_dispute'; end if;
  select * into placed from private.commerce_orders o where o.stripe_payment_intent_id = payment_intent for update;
  if not found then return; end if;
  -- Stripe can deliver "opened" after "closed". A closed dispute stays closed.
  if placed.dispute_id = dispute and placed.dispute_status <> 'open' then return; end if;
  update private.commerce_orders o set dispute_id = dispute, dispute_status = outcome where o.id = placed.id;
  if outcome = 'lost' then
    for target in select i.id from private.commerce_items i where i.order_id = placed.id and i.status = 'paid' and i.paid_cents > 0 loop
      perform private.commerce_refund_item_v1(target, 'dispute');
    end loop;
  end if;
end;
$$;

-- A full refund made by hand in the Stripe dashboard. The money is already back.
create function public.commerce_refunded_elsewhere_v1(payment_intent text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  target uuid;
begin
  for target in select i.id from private.commerce_items i join private.commerce_orders o on o.id = i.order_id
    where o.stripe_payment_intent_id = payment_intent and i.status = 'paid' and i.paid_cents > 0 order by i.id loop
    perform private.commerce_refund_item_v1(target, 'support');
  end loop;
  update private.commerce_refunds r set status = 'succeeded' from private.commerce_items i, private.commerce_orders o
    where r.item_id = i.id and i.order_id = o.id and o.stripe_payment_intent_id = payment_intent and r.status = 'pending';
  update private.commerce_items i set status = 'refunded' from private.commerce_orders o
    where i.order_id = o.id and o.stripe_payment_intent_id = payment_intent and i.status = 'refunding';
end;
$$;

-- Money that has to move now: refunds first, then reversals of payouts for refunded lines, then
-- payouts that are due. A claimed job is hidden for five minutes. Failures back off up to a day.
create function public.commerce_claim_work_v1(job_limit integer default 20)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  result jsonb;
  item private.commerce_items;
begin
  update private.commerce_orders o set status = 'canceled' where o.status = 'pending' and o.expires_at < statement_timestamp();
  for item in update private.commerce_items i set service_accepted_at = statement_timestamp() from private.commerce_settings s
    where i.status = 'paid' and i.listing_type = 'service' and i.service_accepted_at is null
      and i.service_delivered_at < statement_timestamp() - s.accept_after returning i.* loop
    perform private.commerce_schedule_payout_v1(item, statement_timestamp());
  end loop;

  with refunds as (
    update private.commerce_refunds r set leased_until = statement_timestamp() + interval '5 minutes', attempts = r.attempts + 1
    where r.item_id in (select r2.item_id from private.commerce_refunds r2 join private.commerce_items i on i.id = r2.item_id
      join private.commerce_orders o on o.id = i.order_id
      where r2.status = 'pending' and coalesce(r2.leased_until, '-infinity') < statement_timestamp()
        and o.dispute_status is distinct from 'open'
      order by r2.created_at limit job_limit for update of r2 skip locked) returning r.*
  ), transfers as (
    update private.commerce_transfers t set leased_until = statement_timestamp() + interval '5 minutes', attempts = t.attempts + 1
    where t.item_id in (select t2.item_id from private.commerce_transfers t2 join private.commerce_items i on i.id = t2.item_id
      join private.commerce_orders o on o.id = i.order_id
      where coalesce(t2.leased_until, '-infinity') < statement_timestamp()
        and ((t2.status = 'succeeded' and i.status = 'refunded')
          -- An attempt whose answer was lost is settled first, even if the line was refunded meanwhile.
          or (t2.status = 'pending' and i.status <> 'paid' and t2.attempts > 0)
          or (t2.status = 'pending' and i.status = 'paid' and t2.due_at <= statement_timestamp()
            and o.dispute_status is distinct from 'open'
            and not exists (select from private.accounts a where a.user_id = i.seller_id and a.status = 'suspended')))
      order by t2.due_at limit job_limit for update of t2 skip locked) returning t.*
  )
  select coalesce(jsonb_agg(job), '[]') into result from (
    select jsonb_build_object('kind', 'refund', 'itemId', i.id, 'orderId', o.id, 'paymentIntent', o.stripe_payment_intent_id,
      'amountCents', r.amount_cents, 'attempts', r.attempts) as job
    from refunds r join private.commerce_items i on i.id = r.item_id join private.commerce_orders o on o.id = i.order_id
    union all
    select jsonb_build_object('kind', case when t.status = 'succeeded' then 'reversal' when i.status = 'paid' then 'transfer' else 'settle' end,
      'itemId', i.id, 'orderId', o.id, 'charge', o.stripe_charge_id, 'chargedCents', o.charged_cents, 'shareCents', t.share_cents,
      'destination', i.seller_account, 'transferId', t.stripe_transfer_id, 'attempts', t.attempts)
    from transfers t join private.commerce_items i on i.id = t.item_id join private.commerce_orders o on o.id = i.order_id
  ) jobs;
  return result;
end;
$$;

create function public.commerce_finish_work_v1(kind text, item_id uuid, stripe_id text, amount integer default null,
  currency text default null, error text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  target uuid := item_id;
  retry interval;
begin
  if error is not null then
    select least(interval '1 minute' * power(2, least(greatest(coalesce(r.attempts, t.attempts, 1), 1), 11)), interval '1 day') into retry
      from (select 1) one left join private.commerce_refunds r on kind = 'refund' and r.item_id = target
      left join private.commerce_transfers t on kind <> 'refund' and t.item_id = target;
    if kind = 'refund' then
      update private.commerce_refunds r set last_error = left(error, 500), leased_until = statement_timestamp() + retry where r.item_id = target;
    else
      update private.commerce_transfers t set last_error = left(error, 500), leased_until = statement_timestamp() + retry where t.item_id = target;
    end if;
  elsif kind = 'refund' then
    update private.commerce_refunds r set status = 'succeeded', stripe_refund_id = stripe_id, last_error = null, leased_until = null
      where r.item_id = target and r.stripe_refund_id is null;
    update private.commerce_items i set status = 'refunded' where i.id = target and i.status = 'refunding';
  elsif kind = 'reversal' then
    update private.commerce_transfers t set status = 'reversed', stripe_reversal_id = stripe_id, last_error = null, leased_until = null
      where t.item_id = target and t.status = 'succeeded';
  elsif kind in ('transfer', 'settle') then
    -- "settle" without an id means Stripe never made the transfer.
    update private.commerce_transfers t set status = case when stripe_id is null then 'canceled' else 'succeeded' end,
      stripe_transfer_id = stripe_id, sent_amount = amount, sent_currency = currency, last_error = null, leased_until = null
      where t.item_id = target and t.status = 'pending' and (stripe_id is not null or kind = 'settle');
  end if;
end;
$$;

-- Stripe accepted a refund and the bank later sent the money back. Somebody has to pay the buyer by hand.
create function public.commerce_refund_failed_v1(refund_id text, error text)
returns void language sql volatile security definer set search_path = '' as $$
  update private.commerce_refunds r set status = 'failed', last_error = left(error, 500) where r.stripe_refund_id = refund_id;
$$;

create function public.commerce_licence_v1(item_id uuid, buyer uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'number', l.number, 'document', l.document, 'path', l.pdf_path, 'voided', l.voided_at is not null)
  from private.commerce_licences l join private.commerce_items i on i.id = l.item_id join private.commerce_orders o on o.id = i.order_id
  where i.id = commerce_licence_v1.item_id and o.buyer_id = buyer;
$$;

create function public.commerce_save_licence_v1(licence_id uuid, path text, sha256 text)
returns text language sql volatile security definer set search_path = '' as $$
  update private.commerce_licences l set pdf_path = coalesce(l.pdf_path, path), pdf_sha256 = coalesce(l.pdf_sha256, sha256)
  where l.id = licence_id returning l.pdf_path;
$$;

create function public.commerce_record_event_v1(event_id text, event_type text)
returns void language sql volatile security definer set search_path = '' as $$
  insert into private.commerce_events (id, type) values (event_id, event_type) on conflict do nothing;
$$;

create function public.commerce_master_in_use_v1(master_path text)
returns boolean language sql stable security definer set search_path = ''
return exists (select from private.listing_files f where f.master_path = commerce_master_in_use_v1.master_path)
  or exists (select from private.commerce_item_files f join private.commerce_items i on i.id = f.item_id
    where f.master_path = commerce_master_in_use_v1.master_path and i.status in ('pending', 'paid'));

-- 9. Privileges -------------------------------------------------------------------------------

do $$
declare
  fn record;
  app text[] := array['quote_cart_v1', 'create_order_v1', 'get_order_v1', 'list_purchases_v1', 'list_sales_v1',
    'purchase_file_v1', 'cancel_purchase_v1', 'accept_delivery_v1', 'deliver_service_v1', 'refund_sale_v1',
    'payout_summary_v1', 'attach_listing_file_v1', 'list_listing_files_v1', 'listing_files_json_v1', 'commerce_page_v1'];
begin
  for fn in select p.oid::regprocedure as signature, p.proname::text as name, n.nspname as space
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and (p.proname = any (app) or p.proname like 'commerce\_%'
      or p.proname = 'account_media_retained_v1') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn.signature);
    if fn.name = any (app) then execute format('grant execute on function %s to authenticated', fn.signature);
    elsif fn.space = 'public' then execute format('grant execute on function %s to service_role', fn.signature); end if;
  end loop;
end $$;
