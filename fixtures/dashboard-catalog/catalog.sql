-- Apply only to the disposable dashboard fixture after the waitlist migrations.
begin;

-- The imported RLS policies call this helper as the requesting role.
grant execute on function private.has_role(uuid, public.app_role) to authenticated;

create table public.beats (
  id uuid primary key,
  producer_id uuid,
  title text not null,
  description text,
  bpm integer,
  musical_key text,
  genre text,
  mood text,
  tags text[],
  cover_url text,
  preview_url text,
  original_url text,
  price_cents integer,
  license_type text,
  status text,
  created_at timestamptz not null
);

alter table public.beats enable row level security;
revoke all on public.beats from public, anon, authenticated;
grant select, update (status) on public.beats to authenticated;

create policy "Fixture admins can read catalog" on public.beats
  for select to authenticated using (private.has_role(auth.uid(), 'admin'));
create policy "Fixture admins can update status" on public.beats
  for update to authenticated
  using (private.has_role(auth.uid(), 'admin'))
  with check (private.has_role(auth.uid(), 'admin'));

insert into public.beats (
  id, title, description, bpm, musical_key, genre, mood, tags,
  price_cents, license_type, status, created_at
) values
  ('00000000-0000-4000-8000-000000000001', 'Copper Steps', 'Catalog fixture',
   92, 'A minor', 'Hip-hop', 'Warm', array['sample', 'chill'],
   2500, 'lease', 'approved', '2026-06-01T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', 'Paper Lantern', 'Review fixture',
   108, 'D minor', 'Afrobeats', 'Bright', array['sample', 'upbeat'],
   3000, 'lease', 'pending', '2026-06-02T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000003', 'Quiet Static', 'Sparse metadata fixture',
   null, null, 'R&B', null, null, null, null, 'rejected', '2026-06-03T12:00:00Z');

commit;
