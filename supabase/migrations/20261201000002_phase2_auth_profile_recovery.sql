-- ============================================================================
-- Phase 2 Auth Repair: Idempotent Profile Backfill & Safe Recovery RPC
-- ============================================================================
-- Ensures every authenticated user in auth.users has a corresponding row in
-- public.profiles, without overwriting existing profile data or allowing
-- self-assigned roles or institute membership via signup metadata.
-- ============================================================================

-- 1. Backfill any existing auth.users rows that lack a public.profiles row
INSERT INTO public.profiles (id, email, full_name, phone, role)
SELECT
  u.id,
  COALESCE(u.email, ''),
  COALESCE(u.raw_user_meta_data ->> 'full_name', ''),
  NULLIF(trim(COALESCE(u.raw_user_meta_data ->> 'phone', '')), ''),
  'admin'::public.user_role
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

-- 2. Harden handle_new_user() trigger function (idempotent, never trusts role/institute_id)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), ''),
    'admin'::public.user_role
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Ensure trigger exists on auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 3. Safe, idempotent profile recovery RPC for authenticated users
CREATE OR REPLACE FUNCTION public.ensure_user_profile()
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_profile public.profiles;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id;

  IF FOUND THEN
    RETURN v_profile;
  END IF;

  INSERT INTO public.profiles (id, email, full_name, phone, role)
  SELECT
    u.id,
    COALESCE(u.email, ''),
    COALESCE(u.raw_user_meta_data ->> 'full_name', ''),
    NULLIF(trim(COALESCE(u.raw_user_meta_data ->> 'phone', '')), ''),
    'admin'::public.user_role
  FROM auth.users u
  WHERE u.id = v_user_id
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id;

  RETURN v_profile;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_user_profile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ensure_user_profile() TO authenticated;

-- 4. Ensure RLS helper functions and onboarding RPC are executable by authenticated users
GRANT EXECUTE ON FUNCTION public.auth_institute_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.auth_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_institute_onboarding(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
