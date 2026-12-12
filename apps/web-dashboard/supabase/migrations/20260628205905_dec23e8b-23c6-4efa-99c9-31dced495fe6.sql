
-- 1. Move has_role into a private schema (not exposed via PostgREST)
CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
  )
$$;

REVOKE ALL ON FUNCTION private.has_role(uuid, public.app_role) FROM PUBLIC, anon, authenticated;
-- Policies execute as the table owner context for the function call; grant to postgres only (default).

-- 2. Recreate policies to use private.has_role
DROP POLICY IF EXISTS "Admins can view artist waitlist" ON public.artist_waitlist;
DROP POLICY IF EXISTS "Admins can delete artist waitlist" ON public.artist_waitlist;
DROP POLICY IF EXISTS "Admins can update artist waitlist" ON public.artist_waitlist;
DROP POLICY IF EXISTS "Admins can view producer waitlist" ON public.producer_waitlist;
DROP POLICY IF EXISTS "Admins can delete producer waitlist" ON public.producer_waitlist;
DROP POLICY IF EXISTS "Admins can update producer waitlist" ON public.producer_waitlist;
DROP POLICY IF EXISTS "Admins manage beta invites" ON public.beta_invites;

CREATE POLICY "Admins can view artist waitlist" ON public.artist_waitlist
  FOR SELECT TO authenticated USING (private.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete artist waitlist" ON public.artist_waitlist
  FOR DELETE TO authenticated USING (private.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update artist waitlist" ON public.artist_waitlist
  FOR UPDATE TO authenticated USING (private.has_role(auth.uid(), 'admin')) WITH CHECK (private.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can view producer waitlist" ON public.producer_waitlist
  FOR SELECT TO authenticated USING (private.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete producer waitlist" ON public.producer_waitlist
  FOR DELETE TO authenticated USING (private.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update producer waitlist" ON public.producer_waitlist
  FOR UPDATE TO authenticated USING (private.has_role(auth.uid(), 'admin')) WITH CHECK (private.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins manage beta invites" ON public.beta_invites
  FOR ALL TO authenticated USING (private.has_role(auth.uid(), 'admin')) WITH CHECK (private.has_role(auth.uid(), 'admin'));

-- 3. Drop the public.has_role to remove API exposure
DROP FUNCTION IF EXISTS public.has_role(uuid, public.app_role);

-- 4. Lock down rls_auto_enable (event trigger function — not needed by anon/authenticated)
DO $$ BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
  END IF;
END $$;

-- 5. Replace WITH CHECK (true) on waitlist insert policies with light validation
DROP POLICY IF EXISTS "Anyone can submit artist waitlist" ON public.artist_waitlist;
CREATE POLICY "Anyone can submit artist waitlist" ON public.artist_waitlist
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    email IS NOT NULL
    AND length(email) BETWEEN 5 AND 320
    AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    AND name IS NOT NULL
    AND length(name) BETWEEN 1 AND 200
  );

DROP POLICY IF EXISTS "Anyone can submit producer waitlist" ON public.producer_waitlist;
CREATE POLICY "Anyone can submit producer waitlist" ON public.producer_waitlist
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    email IS NOT NULL
    AND length(email) BETWEEN 5 AND 320
    AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    AND name IS NOT NULL
    AND length(name) BETWEEN 1 AND 200
  );
