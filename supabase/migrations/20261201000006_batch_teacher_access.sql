-- ============================================================================
-- Batch-Specific Teacher Enrollment Codes, batch_teachers, & Strict Role RLS
-- ============================================================================

-- 1. Add batch_id to enrollment_codes for batch-specific teacher invitations
ALTER TABLE public.enrollment_codes
  ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES public.batches(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_enrollment_codes_batch
  ON public.enrollment_codes(batch_id)
  WHERE batch_id IS NOT NULL AND used_at IS NULL AND revoked_at IS NULL;

-- Ensure any tutor code is tied to a specific batch
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_enrollment_codes_tutor_batch'
  ) THEN
    ALTER TABLE public.enrollment_codes
      ADD CONSTRAINT chk_enrollment_codes_tutor_batch
      CHECK (target_role <> 'tutor' OR batch_id IS NOT NULL);
  END IF;
END $$;

-- Restrict enrollment_codes management strictly to institute admins
DROP POLICY IF EXISTS "Admins manage institute enrollment codes" ON public.enrollment_codes;
CREATE POLICY "Admins manage institute enrollment codes"
  ON public.enrollment_codes
  FOR ALL
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  )
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  );

-- 2. Create batch_teachers membership table
CREATE TABLE IF NOT EXISTS public.batch_teachers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status public.enrollment_status NOT NULL DEFAULT 'active',
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (batch_id, teacher_id)
);

CREATE INDEX IF NOT EXISTS idx_batch_teachers_batch_active
  ON public.batch_teachers(batch_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_batch_teachers_teacher_active
  ON public.batch_teachers(teacher_id)
  WHERE status = 'active';

DROP TRIGGER IF EXISTS trg_batch_teachers_updated_at ON public.batch_teachers;
CREATE TRIGGER trg_batch_teachers_updated_at
  BEFORE UPDATE ON public.batch_teachers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.batch_teachers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage institute batch_teachers" ON public.batch_teachers;
CREATE POLICY "Admins manage institute batch_teachers"
  ON public.batch_teachers
  FOR ALL
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  )
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  );

DROP POLICY IF EXISTS "Tutors can view their own batch assignments" ON public.batch_teachers;
CREATE POLICY "Tutors can view their own batch assignments"
  ON public.batch_teachers
  FOR SELECT
  TO authenticated
  USING (
    teacher_id = auth.uid()
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
  );

GRANT SELECT, INSERT, UPDATE ON TABLE public.batch_teachers TO authenticated;

-- 3. Tighten RLS on batches, batch_students, and students for tutors & students
DROP POLICY IF EXISTS "Institute members can view active batches" ON public.batches;

DROP POLICY IF EXISTS "Tutors can view assigned batches" ON public.batches;
CREATE POLICY "Tutors can view assigned batches"
  ON public.batches
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND EXISTS (
      SELECT 1 FROM public.batch_teachers bt
      WHERE bt.batch_id = batches.id
        AND bt.teacher_id = auth.uid()
        AND bt.status = 'active'
    )
  );

DROP POLICY IF EXISTS "Students can view enrolled batches" ON public.batches;
CREATE POLICY "Students can view enrolled batches"
  ON public.batches
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND EXISTS (
      SELECT 1
      FROM public.batch_students bs
      JOIN public.students s ON s.id = bs.student_id
      WHERE bs.batch_id = batches.id
        AND bs.status = 'active'
        AND s.profile_id = auth.uid()
        AND s.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS "Tutors can view students in assigned batches" ON public.batch_students;
CREATE POLICY "Tutors can view students in assigned batches"
  ON public.batch_students
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND EXISTS (
      SELECT 1 FROM public.batch_teachers bt
      WHERE bt.batch_id = batch_students.batch_id
        AND bt.teacher_id = auth.uid()
        AND bt.status = 'active'
    )
  );

DROP POLICY IF EXISTS "Tutors can view student profiles in assigned batches" ON public.students;
CREATE POLICY "Tutors can view student profiles in assigned batches"
  ON public.students
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND EXISTS (
      SELECT 1
      FROM public.batch_students bs
      JOIN public.batch_teachers bt ON bt.batch_id = bs.batch_id
      WHERE bs.student_id = students.id
        AND bs.status = 'active'
        AND bt.teacher_id = auth.uid()
        AND bt.status = 'active'
    )
  );

-- 4. Block student-intent accounts from creating institutes at DB level too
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

  IF v_account_intent = 'student' THEN
    RAISE EXCEPTION 'Student accounts cannot create an institute';
  END IF;

  PERFORM public.ensure_user_profile();

  SELECT institute_id INTO v_existing_institute
  FROM public.profiles
  WHERE id = v_user_id;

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

-- 5. Generate Batch-Specific Teacher Enrollment Code RPC (Admin only)
CREATE OR REPLACE FUNCTION public.generate_teacher_enrollment_code(
  p_batch_id UUID,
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

  v_raw := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_code := 'GD-' || substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4);

  INSERT INTO public.enrollment_codes (
    institute_id,
    target_role,
    batch_id,
    code,
    created_by,
    expires_at
  )
  VALUES (
    v_institute_id,
    'tutor'::public.user_role,
    p_batch_id,
    v_code,
    v_actor_id,
    NOW() + make_interval(days => GREATEST(1, LEAST(COALESCE(p_expires_days, 7), 30)))
  );

  INSERT INTO public.audit_logs (institute_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_institute_id,
    v_actor_id,
    'batch.teacher_code_created',
    'batches',
    p_batch_id,
    jsonb_build_object('batch_name', v_batch.name)
  );

  RETURN v_code;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_teacher_enrollment_code(UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_teacher_enrollment_code(UUID, INTEGER) TO authenticated;

-- 6. Update redeem_enrollment_code() to support batch-specific tutor enrollment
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
  v_batch public.batches;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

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

  IF v_code_row.used_at IS NOT NULL THEN
    RAISE EXCEPTION 'This enrollment code has already been used.';
  END IF;

  IF v_code_row.expires_at <= NOW() THEN
    RAISE EXCEPTION 'This enrollment code has expired. Ask your institute for a new code.';
  END IF;

  -- Enforce role & cross-institute safety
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

-- Refresh PostgREST schema cache so new RPCs and tables are immediately callable
NOTIFY pgrst, 'reload schema';
