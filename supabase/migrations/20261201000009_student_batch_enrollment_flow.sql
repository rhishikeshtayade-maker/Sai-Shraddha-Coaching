-- ============================================================================
-- Student Batch Self-Enrollment Flow & Role Isolation Hardening
-- ============================================================================
-- Supports:
--   1. Batch-level student enrollment codes (multi-use up to max_uses)
--   2. Atomic student profile + student record + batch_students enrollment
--   3. Strict prevention of students redeeming teacher ('tutor') codes
--   4. Batch capacity enforcement with row-level locking
-- ============================================================================

-- 1. Add usage tracking columns to enrollment_codes
ALTER TABLE public.enrollment_codes
  ADD COLUMN IF NOT EXISTS max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses >= 1),
  ADD COLUMN IF NOT EXISTS uses_count INTEGER NOT NULL DEFAULT 0 CHECK (uses_count >= 0);

-- 2. Generate Batch-Level Student Enrollment Code (Admin only)
CREATE OR REPLACE FUNCTION public.generate_student_batch_code(
  p_batch_id UUID,
  p_expires_days INTEGER DEFAULT 30,
  p_max_uses INTEGER DEFAULT 100
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_institute_id UUID := public.auth_institute_id();
  v_role public.user_role := public.auth_user_role();
  v_batch RECORD;
  v_raw TEXT;
  v_code TEXT;
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: institute admin access required';
  END IF;

  SELECT id, name, status INTO v_batch
  FROM public.batches
  WHERE id = p_batch_id
    AND institute_id = v_institute_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch not found in your institute';
  END IF;

  IF v_batch.status <> 'active' THEN
    RAISE EXCEPTION 'Cannot generate an enrollment code for an inactive batch';
  END IF;

  v_raw := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_code := 'STU-' || substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4);

  INSERT INTO public.enrollment_codes (
    institute_id,
    target_role,
    batch_id,
    code,
    created_by,
    expires_at,
    max_uses,
    uses_count
  )
  VALUES (
    v_institute_id,
    'student'::public.user_role,
    p_batch_id,
    v_code,
    v_actor_id,
    NOW() + make_interval(days => GREATEST(1, LEAST(COALESCE(p_expires_days, 30), 365))),
    GREATEST(1, LEAST(COALESCE(p_max_uses, 100), 1000)),
    0
  );

  INSERT INTO public.audit_logs (institute_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_institute_id,
    v_actor_id,
    'batch.student_code_created',
    'batches',
    p_batch_id,
    jsonb_build_object('batch_name', v_batch.name)
  );

  RETURN v_code;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_student_batch_code(UUID, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_student_batch_code(UUID, INTEGER, INTEGER) TO authenticated;

-- 3. Atomic Student Registration + Batch Enrollment RPC
CREATE OR REPLACE FUNCTION public.redeem_student_batch_enrollment(
  p_code TEXT,
  p_full_name TEXT,
  p_class_grade TEXT,
  p_phone TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_profile public.profiles;
  v_code_row public.enrollment_codes;
  v_normalized TEXT;
  v_clean_name TEXT;
  v_clean_class TEXT;
  v_clean_phone TEXT;
  v_batch public.batches;
  v_active_count INTEGER;
  v_student_id UUID;
  v_student_code TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_clean_name := trim(COALESCE(p_full_name, ''));
  v_clean_class := trim(COALESCE(p_class_grade, ''));
  v_clean_phone := trim(COALESCE(p_phone, ''));

  IF char_length(v_clean_name) < 2 THEN
    RAISE EXCEPTION 'Full name must be at least 2 characters';
  END IF;
  IF char_length(v_clean_class) < 1 THEN
    RAISE EXCEPTION 'Class / Grade is required';
  END IF;
  IF char_length(v_clean_phone) < 7 THEN
    RAISE EXCEPTION 'Valid phone number is required';
  END IF;

  v_profile := public.ensure_user_profile();

  IF v_profile.role IN ('admin', 'tutor') THEN
    RAISE EXCEPTION 'Admin and teacher accounts cannot enroll as students';
  END IF;

  v_normalized := upper(trim(COALESCE(p_code, '')));
  IF char_length(v_normalized) < 6 THEN
    RAISE EXCEPTION 'Enter a valid enrollment code';
  END IF;

  SELECT * INTO v_code_row
  FROM public.enrollment_codes
  WHERE code = v_normalized
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid enrollment code. Please check with your institute.';
  END IF;

  IF v_code_row.target_role <> 'student' THEN
    RAISE EXCEPTION 'This code is not a student enrollment code.';
  END IF;

  IF v_code_row.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'This enrollment code has been revoked.';
  END IF;

  IF v_code_row.expires_at <= NOW() THEN
    RAISE EXCEPTION 'This enrollment code has expired.';
  END IF;

  IF v_code_row.uses_count >= v_code_row.max_uses OR v_code_row.used_at IS NOT NULL THEN
    RAISE EXCEPTION 'This enrollment code has reached its usage limit.';
  END IF;

  IF v_profile.institute_id IS NOT NULL AND v_profile.institute_id <> v_code_row.institute_id THEN
    RAISE EXCEPTION 'Your account already belongs to another institute.';
  END IF;

  -- Case A: Pre-created student-specific code (student_id IS NOT NULL)
  IF v_code_row.student_id IS NOT NULL THEN
    SELECT id INTO v_student_id
    FROM public.students
    WHERE id = v_code_row.student_id
      AND institute_id = v_code_row.institute_id
      AND deleted_at IS NULL
      AND status <> 'archived'
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The student record for this code is no longer active.';
    END IF;

    UPDATE public.students
    SET profile_id = v_user_id,
        full_name = v_clean_name,
        class_grade = v_clean_class,
        student_phone = v_clean_phone
    WHERE id = v_student_id;

  -- Case B: Batch-level student enrollment code (batch_id IS NOT NULL)
  ELSIF v_code_row.batch_id IS NOT NULL THEN
    SELECT * INTO v_batch
    FROM public.batches
    WHERE id = v_code_row.batch_id
      AND institute_id = v_code_row.institute_id
      AND deleted_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The batch for this enrollment code no longer exists.';
    END IF;

    IF v_batch.status <> 'active' THEN
      RAISE EXCEPTION 'This batch is currently inactive and not accepting enrollments.';
    END IF;

    -- Find or create student record linked to this user in this institute
    SELECT id INTO v_student_id
    FROM public.students
    WHERE profile_id = v_user_id
      AND institute_id = v_code_row.institute_id
      AND deleted_at IS NULL
    FOR UPDATE;

    IF v_student_id IS NULL THEN
      v_student_code := public.next_student_code(v_code_row.institute_id);

      INSERT INTO public.students (
        institute_id,
        profile_id,
        student_code,
        full_name,
        class_grade,
        student_phone,
        parent_name,
        parent_phone,
        status
      )
      VALUES (
        v_code_row.institute_id,
        v_user_id,
        v_student_code,
        v_clean_name,
        v_clean_class,
        v_clean_phone,
        v_clean_name,
        v_clean_phone,
        'active'
      )
      RETURNING id INTO v_student_id;
    ELSE
      UPDATE public.students
      SET full_name = v_clean_name,
          class_grade = v_clean_class,
          student_phone = v_clean_phone
      WHERE id = v_student_id;
    END IF;

    -- Check if already enrolled in this batch
    IF NOT EXISTS (
      SELECT 1 FROM public.batch_students
      WHERE batch_id = v_batch.id
        AND student_id = v_student_id
        AND status = 'active'
    ) THEN
      IF v_batch.capacity IS NOT NULL THEN
        SELECT COUNT(*) INTO v_active_count
        FROM public.batch_students
        WHERE batch_id = v_batch.id
          AND status = 'active';

        IF v_active_count >= v_batch.capacity THEN
          RAISE EXCEPTION 'This batch has reached maximum capacity (%).', v_batch.capacity;
        END IF;
      END IF;

      INSERT INTO public.batch_students (institute_id, batch_id, student_id, status, enrolled_at)
      VALUES (v_code_row.institute_id, v_batch.id, v_student_id, 'active', CURRENT_DATE)
      ON CONFLICT (batch_id, student_id)
      DO UPDATE SET status = 'active', enrolled_at = CURRENT_DATE;
    END IF;
  ELSE
    RAISE EXCEPTION 'Enrollment code is missing batch or student target.';
  END IF;

  -- Update profile safely to 'student' (never admin/tutor)
  UPDATE public.profiles
  SET institute_id = v_code_row.institute_id,
      role = 'student'::public.user_role,
      full_name = v_clean_name,
      phone = v_clean_phone
  WHERE id = v_user_id;

  -- Track code usage
  UPDATE public.enrollment_codes
  SET uses_count = uses_count + 1,
      used_at = CASE WHEN uses_count + 1 >= max_uses THEN NOW() ELSE used_at END,
      used_by = CASE WHEN uses_count + 1 >= max_uses THEN v_user_id ELSE used_by END
  WHERE id = v_code_row.id;

  INSERT INTO public.audit_logs (institute_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_code_row.institute_id,
    v_user_id,
    'student.batch_enrolled',
    'students',
    v_student_id,
    jsonb_build_object('batch_id', v_code_row.batch_id, 'code_id', v_code_row.id)
  );

  RETURN jsonb_build_object(
    'role', 'student',
    'institute_id', v_code_row.institute_id,
    'student_id', v_student_id,
    'batch_id', v_code_row.batch_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_student_batch_enrollment(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_student_batch_enrollment(TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 4. Harden redeem_enrollment_code() so student-intent accounts cannot redeem tutor codes
CREATE OR REPLACE FUNCTION public.redeem_enrollment_code(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_account_intent TEXT;
  v_profile public.profiles;
  v_code_row public.enrollment_codes;
  v_normalized TEXT;
  v_student public.students;
  v_batch public.batches;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT raw_user_meta_data ->> 'account_intent'
  INTO v_account_intent
  FROM auth.users
  WHERE id = v_user_id;

  v_profile := public.ensure_user_profile();

  v_normalized := upper(trim(COALESCE(p_code, '')));
  IF char_length(v_normalized) < 6 THEN
    RAISE EXCEPTION 'Enter a valid enrollment code';
  END IF;

  SELECT * INTO v_code_row
  FROM public.enrollment_codes
  WHERE code = v_normalized
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid enrollment code. Please check with your institute.';
  END IF;

  IF v_code_row.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'This enrollment code has been revoked.';
  END IF;

  IF v_code_row.uses_count >= v_code_row.max_uses OR v_code_row.used_at IS NOT NULL THEN
    RAISE EXCEPTION 'This enrollment code has already been used.';
  END IF;

  IF v_code_row.expires_at <= NOW() THEN
    RAISE EXCEPTION 'This enrollment code has expired. Ask your institute for a new code.';
  END IF;

  -- Prevent students from redeeming teacher ('tutor') codes
  IF (v_account_intent = 'student' OR v_profile.role = 'student') AND v_code_row.target_role = 'tutor' THEN
    RAISE EXCEPTION 'Student accounts cannot redeem teacher invitation codes.';
  END IF;

  IF v_profile.institute_id IS NOT NULL AND v_profile.role <> 'pending' THEN
    IF v_profile.institute_id <> v_code_row.institute_id THEN
      RAISE EXCEPTION 'Your account already belongs to another institute.';
    END IF;

    IF NOT (v_profile.role = 'tutor' AND v_code_row.target_role = 'tutor') THEN
      RAISE EXCEPTION 'Your account is already linked to this institute.';
    END IF;
  END IF;

  IF v_code_row.target_role = 'student' THEN
    IF v_code_row.student_id IS NULL THEN
      RAISE EXCEPTION 'Use the student enrollment setup to join a batch with this code.';
    END IF;

    SELECT * INTO v_student
    FROM public.students
    WHERE id = v_code_row.student_id
      AND institute_id = v_code_row.institute_id
      AND deleted_at IS NULL
    FOR UPDATE;

    IF NOT FOUND OR v_student.status = 'archived' THEN
      RAISE EXCEPTION 'The student record for this code is no longer active.';
    END IF;

    IF v_student.profile_id IS NOT NULL AND v_student.profile_id <> v_user_id THEN
      RAISE EXCEPTION 'This student record is already linked to another account.';
    END IF;

    UPDATE public.students
    SET profile_id = v_user_id
    WHERE id = v_student.id;
  ELSIF v_code_row.target_role = 'tutor' THEN
    IF v_code_row.batch_id IS NULL THEN
      RAISE EXCEPTION 'Teacher enrollment code is missing a batch assignment.';
    END IF;

    SELECT * INTO v_batch
    FROM public.batches
    WHERE id = v_code_row.batch_id
      AND institute_id = v_code_row.institute_id
      AND deleted_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The batch for this invitation code no longer exists.';
    END IF;

    INSERT INTO public.batch_teachers (
      institute_id,
      batch_id,
      teacher_id,
      assigned_by,
      status,
      assigned_at
    )
    VALUES (
      v_code_row.institute_id,
      v_batch.id,
      v_user_id,
      v_code_row.created_by,
      'active',
      NOW()
    )
    ON CONFLICT (batch_id, teacher_id)
    DO UPDATE SET status = 'active', assigned_at = NOW(), assigned_by = v_code_row.created_by;
  END IF;

  UPDATE public.profiles
  SET institute_id = v_code_row.institute_id,
      role = v_code_row.target_role
  WHERE id = v_user_id;

  UPDATE public.enrollment_codes
  SET uses_count = uses_count + 1,
      used_at = CASE WHEN uses_count + 1 >= max_uses THEN NOW() ELSE used_at END,
      used_by = CASE WHEN uses_count + 1 >= max_uses THEN v_user_id ELSE used_by END
  WHERE id = v_code_row.id;

  INSERT INTO public.audit_logs (institute_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_code_row.institute_id,
    v_user_id,
    'enrollment.redeemed',
    'enrollment_codes',
    v_code_row.id,
    jsonb_build_object(
      'role', v_code_row.target_role,
      'student_id', v_code_row.student_id,
      'batch_id', v_code_row.batch_id
    )
  );

  RETURN jsonb_build_object(
    'role', v_code_row.target_role,
    'institute_id', v_code_row.institute_id,
    'batch_id', v_code_row.batch_id
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
