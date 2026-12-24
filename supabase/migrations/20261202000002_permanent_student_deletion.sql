-- ============================================================================
-- Permanent Student Deletion RPC (Admin-only, Institute-isolated, Atomic)
-- Deletes a single student and all student-specific records (links, classes,
-- batches, enrollment codes, attendance records, notification logs, test
-- attempts/answers/results, orphaned parents, and linked student profile),
-- while leaving shared classes, batches, tests, teachers, and other students
-- untouched. Records a minimal non-identifying audit event.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.permanently_delete_student(
  p_student_id UUID,
  p_expected_student_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_institute_id UUID := public.auth_institute_id();
  v_role public.user_role := public.auth_user_role();
  v_student RECORD;
  v_profile_role public.user_role;
  v_profile_inst UUID;
  v_parent_ids UUID[];
  v_deletion_event_id UUID := gen_random_uuid();
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: institute admin access required';
  END IF;

  IF p_student_id IS NULL OR NULLIF(trim(COALESCE(p_expected_student_code, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Student ID and confirmation code are required';
  END IF;

  -- Lock target student row and enforce tenant isolation
  SELECT id, institute_id, student_code, profile_id
  INTO v_student
  FROM public.students
  WHERE id = p_student_id
    AND institute_id = v_institute_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found in your institute';
  END IF;

  IF trim(p_expected_student_code) <> v_student.student_code THEN
    RAISE EXCEPTION 'Confirmation Student ID does not match';
  END IF;

  -- Collect linked parent IDs before cascade removes parent_student_links
  SELECT COALESCE(array_agg(DISTINCT parent_id), ARRAY[]::UUID[])
  INTO v_parent_ids
  FROM public.parent_student_links
  WHERE student_id = p_student_id
    AND institute_id = v_institute_id;

  -- Delete the student row; ON DELETE CASCADE removes:
  -- parent_student_links, batch_students, class_students, enrollment_codes,
  -- attendance_records, parent_notification_logs, test_attempts (-> test_answers),
  -- and test_results.
  DELETE FROM public.students
  WHERE id = p_student_id
    AND institute_id = v_institute_id;

  -- Remove parent rows that were linked ONLY to this student (no remaining links)
  IF array_length(v_parent_ids, 1) IS NOT NULL THEN
    DELETE FROM public.parents p
    WHERE p.id = ANY(v_parent_ids)
      AND p.institute_id = v_institute_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.parent_student_links psl
        WHERE psl.parent_id = p.id
      );
  END IF;

  -- If a student profile still exists (e.g. if auth deletion already ran or not),
  -- remove ONLY if role = 'student' in the same institute and not linked elsewhere.
  IF v_student.profile_id IS NOT NULL THEN
    SELECT role, institute_id
    INTO v_profile_role, v_profile_inst
    FROM public.profiles
    WHERE id = v_student.profile_id;

    IF FOUND
       AND v_profile_role = 'student'
       AND v_profile_inst = v_institute_id
       AND NOT EXISTS (
         SELECT 1 FROM public.students s WHERE s.profile_id = v_student.profile_id
       )
    THEN
      DELETE FROM public.profiles WHERE id = v_student.profile_id;
    END IF;
  END IF;

  -- Record minimal non-identifying audit event (no PII: no name, phone, email, or code)
  INSERT INTO public.audit_logs (
    institute_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    v_institute_id,
    v_actor_id,
    'student.permanently_deleted',
    'students',
    v_deletion_event_id,
    jsonb_build_object(
      'deletion_event_id', v_deletion_event_id,
      'deleted_at', NOW()
    )
  );

  RETURN jsonb_build_object(
    'deleted', true,
    'deletion_event_id', v_deletion_event_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.permanently_delete_student(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.permanently_delete_student(UUID, TEXT) TO authenticated;
