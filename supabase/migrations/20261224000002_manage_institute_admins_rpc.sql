-- ============================================================================
-- Manage Institute Admins RPC (Additive, Least-Privilege)
-- Allows an active institute admin to promote an existing user (by email)
-- to role = 'admin' within the same institute_id (or a pending user with no
-- institute yet). Never allows modifying another institute's users or self.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.promote_user_to_institute_admin(p_email TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role public.user_role;
  v_caller_active BOOLEAN;
  v_caller_institute_id UUID;
  v_clean_email TEXT;
  v_target public.profiles%ROWTYPE;
  v_already_admin BOOLEAN := FALSE;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, is_active, institute_id
  INTO v_caller_role, v_caller_active, v_caller_institute_id
  FROM public.profiles
  WHERE id = v_caller_id;

  IF v_caller_role IS DISTINCT FROM 'admin'
     OR v_caller_active IS DISTINCT FROM TRUE
     OR v_caller_institute_id IS NULL THEN
    RAISE EXCEPTION 'Admin authorization required';
  END IF;

  v_clean_email := LOWER(TRIM(COALESCE(p_email, '')));
  IF v_clean_email = '' OR v_clean_email NOT LIKE '%_@%_._%' THEN
    RAISE EXCEPTION 'Please enter a valid email address';
  END IF;

  SELECT *
  INTO v_target
  FROM public.profiles
  WHERE LOWER(TRIM(email)) = v_clean_email
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No user account found with that email. Ask them to sign up first.';
  END IF;

  IF v_target.id = v_caller_id THEN
    RAISE EXCEPTION 'You cannot modify or demote your own admin account here.';
  END IF;

  IF v_target.institute_id IS NOT NULL
     AND v_target.institute_id <> v_caller_institute_id THEN
    RAISE EXCEPTION 'Access denied. That user belongs to another institute.';
  END IF;

  -- Only allow promoting users already in this institute or currently pending with no institute
  IF v_target.institute_id IS NULL AND v_target.role IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'Only users in your institute or pending users without an institute can be promoted.';
  END IF;

  IF v_target.institute_id = v_caller_institute_id
     AND v_target.role = 'admin'
     AND v_target.is_active = TRUE THEN
    v_already_admin := TRUE;
  ELSE
    UPDATE public.profiles
    SET
      role = 'admin',
      institute_id = v_caller_institute_id,
      is_active = TRUE,
      updated_at = NOW()
    WHERE id = v_target.id
    RETURNING * INTO v_target;

    INSERT INTO public.audit_logs (
      institute_id,
      actor_id,
      action,
      entity_type,
      entity_id,
      metadata
    ) VALUES (
      v_caller_institute_id,
      v_caller_id,
      'admin.promote',
      'profile',
      v_target.id,
      jsonb_build_object(
        'email', v_target.email,
        'promoted_to', 'admin'
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'already_admin', v_already_admin,
    'profile', jsonb_build_object(
      'id', v_target.id,
      'email', v_target.email,
      'full_name', v_target.full_name,
      'role', v_target.role,
      'is_active', v_target.is_active,
      'institute_id', v_target.institute_id
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.promote_user_to_institute_admin(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.promote_user_to_institute_admin(TEXT) TO authenticated;
