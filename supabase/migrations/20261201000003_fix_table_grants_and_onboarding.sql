-- ============================================================================
-- Phase 2 Repair: Table-Level GRANTs for Authenticated Role & Idempotent Onboarding
-- ============================================================================
-- Fixes 42501 "permission denied for table profiles" (and other public tables)
-- when tables are created without default authenticated grants, while keeping
-- strict Row Level Security (RLS) active on every table.
-- ============================================================================

-- 1. Ensure schema usage and table-level privileges (RLS enforces row isolation)
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, UPDATE ON TABLE public.institutes TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT ON TABLE public.audit_logs TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.subjects TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.parents TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.students TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.parent_student_links TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.batches TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.batch_students TO authenticated;

-- 2. Harden create_institute_onboarding() for incomplete/stale states & idempotency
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
  v_existing_institute UUID;
  v_valid_institute UUID;
  v_owned_institute UUID;
  v_institute_id UUID;
  v_clean_slug TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Ensure profile row exists before linking
  PERFORM public.ensure_user_profile();

  SELECT institute_id INTO v_existing_institute
  FROM public.profiles
  WHERE id = v_user_id;

  -- Verify if existing institute_id actually points to an active institute
  IF v_existing_institute IS NOT NULL THEN
    SELECT id INTO v_valid_institute
    FROM public.institutes
    WHERE id = v_existing_institute
      AND deleted_at IS NULL;

    IF v_valid_institute IS NOT NULL THEN
      RETURN v_valid_institute;
    END IF;

    -- Clear stale/deleted institute reference so user can complete setup
    UPDATE public.profiles
    SET institute_id = NULL
    WHERE id = v_user_id;
  END IF;

  -- Recover incomplete onboarding if user already owns an active institute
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

GRANT EXECUTE ON FUNCTION public.create_institute_onboarding(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
