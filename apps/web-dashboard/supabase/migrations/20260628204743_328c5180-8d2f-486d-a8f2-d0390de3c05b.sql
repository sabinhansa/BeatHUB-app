
-- Roles infrastructure
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own roles" ON public.user_roles;
CREATE POLICY "Users can read own roles" ON public.user_roles
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
  )
$$;

-- Artist waitlist
CREATE TABLE public.artist_waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  artist_name text NOT NULL,
  genre text,
  location text,
  links text,
  currently_buys_beats boolean,
  platforms text,
  would_test_beta boolean,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT INSERT ON public.artist_waitlist TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.artist_waitlist TO authenticated;
GRANT ALL ON public.artist_waitlist TO service_role;

ALTER TABLE public.artist_waitlist ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can submit artist waitlist" ON public.artist_waitlist
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Admins can view artist waitlist" ON public.artist_waitlist
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete artist waitlist" ON public.artist_waitlist
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Producer waitlist
CREATE TABLE public.producer_waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  producer_name text NOT NULL,
  genres text,
  links text,
  beats_for_beta integer,
  currently_sells_beats boolean,
  platform text,
  biggest_problem text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT INSERT ON public.producer_waitlist TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.producer_waitlist TO authenticated;
GRANT ALL ON public.producer_waitlist TO service_role;

ALTER TABLE public.producer_waitlist ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can submit producer waitlist" ON public.producer_waitlist
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Admins can view producer waitlist" ON public.producer_waitlist
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete producer waitlist" ON public.producer_waitlist
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
