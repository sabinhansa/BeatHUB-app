
-- Artist waitlist: rename + add columns
ALTER TABLE public.artist_waitlist RENAME COLUMN links TO music_links;
ALTER TABLE public.artist_waitlist RENAME COLUMN platforms TO current_platforms;
ALTER TABLE public.artist_waitlist RENAME COLUMN currently_buys_beats TO buys_beats;
ALTER TABLE public.artist_waitlist RENAME COLUMN would_test_beta TO wants_beta;
ALTER TABLE public.artist_waitlist
  ADD COLUMN notes text,
  ADD COLUMN status text NOT NULL DEFAULT 'new',
  ADD COLUMN contacted_at timestamptz;

-- Producer waitlist: rename + add columns
ALTER TABLE public.producer_waitlist RENAME COLUMN platform TO current_platforms;
ALTER TABLE public.producer_waitlist RENAME COLUMN currently_sells_beats TO sells_beats;
ALTER TABLE public.producer_waitlist RENAME COLUMN beats_for_beta TO beta_beat_count;
ALTER TABLE public.producer_waitlist
  ADD COLUMN notes text,
  ADD COLUMN status text NOT NULL DEFAULT 'new',
  ADD COLUMN contacted_at timestamptz;

-- Allow admins to update waitlist rows
CREATE POLICY "Admins can update artist waitlist" ON public.artist_waitlist
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update producer waitlist" ON public.producer_waitlist
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Beta invites
CREATE TABLE public.beta_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  role text NOT NULL CHECK (role IN ('artist','producer')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','accepted')),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.beta_invites TO authenticated;
GRANT ALL ON public.beta_invites TO service_role;

ALTER TABLE public.beta_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage beta invites" ON public.beta_invites
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
