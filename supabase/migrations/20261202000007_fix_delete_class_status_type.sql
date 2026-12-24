-- ============================================================================
-- Corrective Migration: Fix classes.status type in delete_class_safely
-- classes.status is TEXT CHECK (status IN ('active', 'archived')), not an enum.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.delete_class_safely(
  p_class_id UUID,
  p_confirmation_name TEXT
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
  v_class RECORD;
  v_active_batch_count INTEGER := 0;
  v_total_batch_count INTEGER := 0;
  v_enrolled_student_count INTEGER := 0;
  v_historical_student_count INTEGER := 0;
  v_attendance_count INTEGER := 0;
  v_tests_count INTEGER := 0;
  v_fee_structure_count INTEGER := 0;
  v_mode TEXT := 'soft_delete';
BEGIN
  -- Strict authorization check
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  IF p_class_id IS NULL THEN
    RAISE EXCEPTION 'Class ID is required';
  END IF;

  -- Lock target class scoped to the authenticated admin's institute
  SELECT *
  INTO v_class
  FROM public.classes
  WHERE id = p_class_id
    AND institute_id = v_institute_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Class not found or already deleted';
  END IF;

  -- Require exact class name confirmation
  IF trim(COALESCE(p_confirmation_name, '')) <> trim(v_class.name) THEN
    RAISE EXCEPTION 'Confirmation class name does not match';
  END IF;

  -- Inspect dependencies
  SELECT COUNT(*)::INTEGER
  INTO v_active_batch_count
  FROM public.batches
  WHERE class_id = p_class_id
    AND institute_id = v_institute_id
    AND status = 'active'
    AND deleted_at IS NULL;

  IF v_active_batch_count > 0 THEN
    RAISE EXCEPTION 'Cannot delete class with % active batch(es). Please archive, reassign, or delete the active batches first.', v_active_batch_count;
  END IF;

  SELECT COUNT(*)::INTEGER
  INTO v_total_batch_count
  FROM public.batches
  WHERE class_id = p_class_id
    AND institute_id = v_institute_id;

  SELECT COUNT(*)::INTEGER
  INTO v_enrolled_student_count
  FROM public.class_students
  WHERE class_id = p_class_id
    AND institute_id = v_institute_id
    AND status = 'active';

  SELECT COUNT(*)::INTEGER
  INTO v_historical_student_count
  FROM public.class_students
  WHERE class_id = p_class_id
    AND institute_id = v_institute_id;

  SELECT COUNT(*)::INTEGER
  INTO v_attendance_count
  FROM public.attendance_sessions att
  JOIN public.batches b ON b.id = att.batch_id
  WHERE b.class_id = p_class_id
    AND att.institute_id = v_institute_id;

  SELECT COUNT(*)::INTEGER
  INTO v_tests_count
  FROM public.tests
  WHERE class_id = p_class_id
    AND institute_id = v_institute_id;

  SELECT COUNT(*)::INTEGER
  INTO v_fee_structure_count
  FROM public.fee_structures
  WHERE class_id = p_class_id
    AND institute_id = v_institute_id;

  IF v_total_batch_count = 0
     AND v_historical_student_count = 0
     AND v_attendance_count = 0
     AND v_tests_count = 0
     AND v_fee_structure_count = 0 THEN
    -- Empty class with zero dependencies or historical records: safe to hard delete
    DELETE FROM public.classes
    WHERE id = p_class_id
      AND institute_id = v_institute_id;

    v_mode := 'hard_delete';
  ELSE
    -- End active class_students memberships without deleting student accounts or enrollment history
    UPDATE public.class_students
    SET status = 'removed'::public.enrollment_status
    WHERE class_id = p_class_id
      AND institute_id = v_institute_id
      AND status = 'active';

    -- Soft-delete and archive the class (classes.status is TEXT CHECK (status IN ('active', 'archived')))
    UPDATE public.classes
    SET
      deleted_at = NOW(),
      status = 'archived'
    WHERE id = p_class_id
      AND institute_id = v_institute_id;

    v_mode := 'soft_delete';
  END IF;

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
    'class.deleted',
    'classes',
    p_class_id,
    jsonb_build_object(
      'class_name', v_class.name,
      'section', v_class.section,
      'academic_year', v_class.academic_year,
      'mode', v_mode,
      'removed_class_enrollments', v_enrolled_student_count,
      'preserved_batches', v_total_batch_count,
      'preserved_attendance_sessions', v_attendance_count,
      'preserved_tests', v_tests_count,
      'preserved_fee_structures', v_fee_structure_count
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'mode', v_mode,
    'removed_enrollments', v_enrolled_student_count,
    'preserved_batches', v_total_batch_count,
    'preserved_attendance_sessions', v_attendance_count,
    'preserved_tests', v_tests_count,
    'preserved_fee_structures', v_fee_structure_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_class_safely(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_class_safely(UUID, TEXT) TO authenticated;
