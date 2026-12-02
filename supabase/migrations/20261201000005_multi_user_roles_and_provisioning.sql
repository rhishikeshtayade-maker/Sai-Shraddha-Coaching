-- ============================================================================
-- Step 2 of 2: Multi-User Google Auth, Role Separation, & Student Provisioning
-- ============================================================================
-- PREREQUISITE: Run 20261201000004_enum_user_role_extend.sql FIRST and let it
-- commit before executing this migration.
-- ============================================================================

-- 1. Link students to authenticated user profiles (1-to-1)
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_students_profile_id
  ON public.students(profile_id)
  WHERE profile_id IS NOT NULL;

-- 3. Institute-issued Enrollment / Invitation Codes
CREATE TABLE IF NOT EXISTS public.enrollment_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  target_role public.user_role NOT NULL DEFAULT 'student'
    CHECK (target_role IN ('student', 'parent', 'tutor')),
  student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE CHECK (char_length(trim(code)) >= 6),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  used_at TIMESTAMPTZ,
  used_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_enrollment_codes_institute
  ON public.enrollment_codes(institute_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_enrollment_codes_student
  ON public.enrollment_codes(student_id)
  WHERE student_id IS NOT NULL AND used_at IS NULL AND revoked_at IS NULL;

ALTER TABLE public.enrollment_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage institute enrollment codes" ON public.enrollment_codes;
CREATE POLICY "Admins manage institute enrollment codes"
  ON public.enrollment_codes
  FOR ALL
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() IN ('admin', 'tutor')
  )
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() IN ('admin', 'tutor')
  );

GRANT SELECT, INSERT, UPDATE ON TABLE public.enrollment_codes TO authenticated;

-- 4. Update handle_new_user() & ensure_user_profile()
-- Newly registered users ALWAYS default to unprivileged 'pending' role.
-- Existing profiles are never overwritten.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone, avatar_url, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(
      NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), ''),
      NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'name', '')), ''),
      ''
    ),
    NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), ''),
    COALESCE(
      NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '')), ''),
      NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'picture', '')), '')
    ),
    'pending'::public.user_role
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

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

  INSERT INTO public.profiles (id, email, full_name, phone, avatar_url, role)
  SELECT
    u.id,
    COALESCE(u.email, ''),
    COALESCE(
      NULLIF(trim(COALESCE(u.raw_user_meta_data ->> 'full_name', '')), ''),
      NULLIF(trim(COALESCE(u.raw_user_meta_data ->> 'name', '')), ''),
      ''
    ),
    NULLIF(trim(COALESCE(u.raw_user_meta_data ->> 'phone', '')), ''),
    COALESCE(
      NULLIF(trim(COALESCE(u.raw_user_meta_data ->> 'avatar_url', '')), ''),
      NULLIF(trim(COALESCE(u.raw_user_meta_data ->> 'picture', '')), '')
    ),
    'pending'::public.user_role
  FROM auth.users u
  WHERE u.id = v_user_id
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id;

  RETURN v_profile;
END;
$$;

-- 5. Generate Student Enrollment Code RPC (Admin/Tutor only)
CREATE OR REPLACE FUNCTION public.generate_student_enrollment_code(
  p_student_id UUID,
  p_expires_days INTEGER DEFAULT 7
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
  v_student RECORD;
  v_raw TEXT;
  v_code TEXT;
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role NOT IN ('admin', 'tutor') THEN
    RAISE EXCEPTION 'Unauthorized: institute admin or tutor access required';
  END IF;

  SELECT id, full_name, status, profile_id INTO v_student
  FROM public.students
  WHERE id = p_student_id
    AND institute_id = v_institute_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found in your institute';
  END IF;

  IF v_student.status = 'archived' THEN
    RAISE EXCEPTION 'Cannot generate an enrollment code for an archived student';
  END IF;

  IF v_student.profile_id IS NOT NULL THEN
    RAISE EXCEPTION 'This student already has a linked user account';
  END IF;

  -- Revoke any prior unused codes for this student
  UPDATE public.enrollment_codes
  SET revoked_at = NOW()
  WHERE student_id = p_student_id
    AND institute_id = v_institute_id
    AND used_at IS NULL
    AND revoked_at IS NULL;

  v_raw := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_code := 'GD-' || substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4);

  INSERT INTO public.enrollment_codes (
    institute_id,
    target_role,
    student_id,
    code,
    created_by,
    expires_at
  )
  VALUES (
    v_institute_id,
    'student'::public.user_role,
    p_student_id,
    v_code,
    v_actor_id,
    NOW() + make_interval(days => GREATEST(1, LEAST(COALESCE(p_expires_days, 7), 30)))
  );

  INSERT INTO public.audit_logs (institute_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_institute_id,
    v_actor_id,
    'student.enrollment_code_created',
    'students',
    p_student_id,
    jsonb_build_object('student_name', v_student.full_name)
  );

  RETURN v_code;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_student_enrollment_code(UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_student_enrollment_code(UUID, INTEGER) TO authenticated;

-- 6. Redeem Enrollment Code RPC (Any authenticated unlinked user)
CREATE OR REPLACE FUNCTION public.redeem_enrollment_code(p_code TEXT)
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
  v_student public.students;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_profile := public.ensure_user_profile();

  IF v_profile.institute_id IS NOT NULL AND v_profile.role <> 'pending' THEN
    RAISE EXCEPTION 'Your account is already linked to an institute';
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

  IF v_code_row.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'This enrollment code has been revoked.';
  END IF;

  IF v_code_row.used_at IS NOT NULL THEN
    RAISE EXCEPTION 'This enrollment code has already been used.';
  END IF;

  IF v_code_row.expires_at <= NOW() THEN
    RAISE EXCEPTION 'This enrollment code has expired. Ask your institute for a new code.';
  END IF;

  IF v_code_row.target_role = 'student' THEN
    IF v_code_row.student_id IS NULL THEN
      RAISE EXCEPTION 'Enrollment code is missing a student assignment.';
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

    IF EXISTS (
      SELECT 1 FROM public.students
      WHERE profile_id = v_user_id AND id <> v_student.id
    ) THEN
      RAISE EXCEPTION 'Your account is already linked to another student record.';
    END IF;

    UPDATE public.students
    SET profile_id = v_user_id
    WHERE id = v_student.id;
  END IF;

  UPDATE public.profiles
  SET institute_id = v_code_row.institute_id,
      role = v_code_row.target_role
  WHERE id = v_user_id;

  UPDATE public.enrollment_codes
  SET used_at = NOW(),
      used_by = v_user_id
  WHERE id = v_code_row.id;

  INSERT INTO public.audit_logs (institute_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_code_row.institute_id,
    v_user_id,
    'enrollment.redeemed',
    'enrollment_codes',
    v_code_row.id,
    jsonb_build_object('role', v_code_row.target_role, 'student_id', v_code_row.student_id)
  );

  RETURN jsonb_build_object(
    'role', v_code_row.target_role,
    'institute_id', v_code_row.institute_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_enrollment_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_enrollment_code(TEXT) TO authenticated;

-- 7. Student self-read RLS policies (strictly isolated to own linked records)
DROP POLICY IF EXISTS "Students can view their own student record" ON public.students;
CREATE POLICY "Students can view their own student record"
  ON public.students
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND profile_id = auth.uid()
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
  );

DROP POLICY IF EXISTS "Students can view their own batch enrollments" ON public.batch_students;
CREATE POLICY "Students can view their own batch enrollments"
  ON public.batch_students
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = batch_students.student_id
        AND s.profile_id = auth.uid()
        AND s.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS "Institute members can view active batches" ON public.batches;
CREATE POLICY "Institute members can view active batches"
  ON public.batches
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() IN ('tutor', 'student', 'parent')
  );

DROP POLICY IF EXISTS "Institute members can view subjects" ON public.subjects;
CREATE POLICY "Institute members can view subjects"
  ON public.subjects
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() IN ('tutor', 'student', 'parent')
  );
