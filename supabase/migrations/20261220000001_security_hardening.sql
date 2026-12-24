-- ============================================================================
-- Forward-only Security Hardening Migration (Prepared — Do Not Auto-Execute)
-- Addresses production-readiness audit findings:
--   1. Revoke direct execute on next_student_code(UUID) from PUBLIC/anon/authenticated
--   2. Set profiles.role column default to 'pending' instead of 'admin'
--   3. Lock profiles.is_active in self-update RLS policy
--   4. Block student/tutor/parent profiles from create_institute_onboarding
--   5. Scope student storage access on test-question-images via can_student_access_test
--   6. Restrict fee_settings SELECT policy to admin and student roles
--   7. Pin search_path on set_updated_at()
-- ============================================================================

-- 1. Revoke direct client execution of sequence-incrementing helper
REVOKE ALL ON FUNCTION public.next_student_code(UUID) FROM PUBLIC, anon, authenticated;

-- 2. Ensure profiles.role column default is 'pending' (never 'admin')
ALTER TABLE public.profiles
  ALTER COLUMN role SET DEFAULT 'pending';

-- 3. Lock is_active on self-update policy via SECURITY DEFINER helper (avoids RLS recursion)
CREATE OR REPLACE FUNCTION public.auth_user_is_active()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.is_active
  FROM public.profiles p
  WHERE p.id = auth.uid()
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.auth_user_is_active() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_user_is_active() TO authenticated;

DROP POLICY IF EXISTS "Users can update their own basic profile" ON public.profiles;
CREATE POLICY "Users can update their own basic profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role = public.auth_user_role()
    AND institute_id IS NOT DISTINCT FROM public.auth_institute_id()
    AND is_active IS NOT DISTINCT FROM public.auth_user_is_active()
  );

-- 4. Harden create_institute_onboarding against non-admin roles
CREATE OR REPLACE FUNCTION public.create_institute_onboarding(
  p_name TEXT,
  p_slug TEXT,
  p_phone TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_timezone TEXT DEFAULT 'Asia/Kolkata',
  p_academic_year TEXT DEFAULT '2026-2027'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_account_intent TEXT;
  v_caller_role public.user_role;
  v_existing_institute UUID;
  v_valid_institute UUID;
  v_owned_institute UUID;
  v_institute_id UUID;
  v_clean_slug TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT raw_user_meta_data ->> 'account_intent'
  INTO v_account_intent
  FROM auth.users
  WHERE id = v_user_id;

  IF v_account_intent IN ('student', 'tutor', 'parent') THEN
    RAISE EXCEPTION 'Only pending or admin accounts can create an institute';
  END IF;

  PERFORM public.ensure_user_profile();

  SELECT role, institute_id
  INTO v_caller_role, v_existing_institute
  FROM public.profiles
  WHERE id = v_user_id;

  IF v_caller_role IS NULL OR v_caller_role NOT IN ('pending', 'admin') THEN
    RAISE EXCEPTION 'Only pending or admin accounts can create an institute';
  END IF;

  IF v_existing_institute IS NOT NULL THEN
    SELECT id INTO v_valid_institute
    FROM public.institutes
    WHERE id = v_existing_institute
      AND deleted_at IS NULL;

    IF v_valid_institute IS NOT NULL THEN
      RETURN v_valid_institute;
    END IF;

    UPDATE public.profiles
    SET institute_id = NULL
    WHERE id = v_user_id;
  END IF;

  SELECT id INTO v_owned_institute
  FROM public.institutes
  WHERE owner_id = v_user_id
    AND deleted_at IS NULL
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_owned_institute IS NOT NULL THEN
    UPDATE public.profiles
    SET institute_id = v_owned_institute,
        role = 'admin'
    WHERE id = v_user_id;

    RETURN v_owned_institute;
  END IF;

  v_clean_slug := lower(regexp_replace(trim(p_slug), '[^a-z0-9-]+', '-', 'g'));
  v_clean_slug := trim(both '-' from v_clean_slug);

  IF char_length(v_clean_slug) < 2 THEN
    v_clean_slug := 'institute-' || substr(replace(v_user_id::text, '-', ''), 1, 8);
  END IF;

  IF EXISTS (SELECT 1 FROM public.institutes WHERE slug = v_clean_slug) THEN
    v_clean_slug := v_clean_slug || '-' || substr(gen_random_uuid()::text, 1, 6);
  END IF;

  INSERT INTO public.institutes (
    owner_id,
    name,
    slug,
    phone,
    email,
    address,
    city,
    timezone,
    academic_year
  )
  VALUES (
    v_user_id,
    trim(p_name),
    v_clean_slug,
    NULLIF(trim(COALESCE(p_phone, '')), ''),
    NULLIF(trim(COALESCE(p_email, '')), ''),
    NULLIF(trim(COALESCE(p_address, '')), ''),
    NULLIF(trim(COALESCE(p_city, '')), ''),
    COALESCE(NULLIF(trim(COALESCE(p_timezone, '')), ''), 'Asia/Kolkata'),
    COALESCE(NULLIF(trim(COALESCE(p_academic_year, '')), ''), '2026-2027')
  )
  RETURNING id INTO v_institute_id;

  UPDATE public.profiles
  SET institute_id = v_institute_id,
      role = 'admin'
  WHERE id = v_user_id;

  INSERT INTO public.audit_logs (institute_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_institute_id,
    v_user_id,
    'institute.created',
    'institutes',
    v_institute_id,
    jsonb_build_object('name', trim(p_name), 'slug', v_clean_slug)
  );

  RETURN v_institute_id;
END;
$$;

-- 5. Scope student storage access on test-question-images to accessible tests
DROP POLICY IF EXISTS "Institute students read test question images" ON storage.objects;
CREATE POLICY "Institute students read test question images"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'test-question-images'
    AND (storage.foldername(name))[1] = public.auth_institute_id()::text
    AND public.auth_user_role() = 'student'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.can_student_access_test(((storage.foldername(name))[2])::uuid)
  );

-- 6. Restrict fee_settings SELECT policy to admin and student roles
DROP POLICY IF EXISTS "Students view own fee_settings" ON public.fee_settings;
CREATE POLICY "Students view own fee_settings" ON public.fee_settings
  FOR SELECT TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() IN ('admin', 'student')
  );

-- 7. Pin search_path on set_updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;
