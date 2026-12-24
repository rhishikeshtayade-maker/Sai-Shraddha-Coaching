-- ============================================================================
-- Safe Batch Deletion RPC (Admin-only, Transactional, Preserves History)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.delete_batch_safely(
  p_batch_id UUID,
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
  v_batch RECORD;
  v_enrolled_count INTEGER := 0;
  v_attendance_count INTEGER := 0;
  v_tests_count INTEGER := 0;
  v_fee_structure_count INTEGER := 0;
  v_mode TEXT := 'soft_delete';
BEGIN
  -- Strict authorization check
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  IF p_batch_id IS NULL THEN
    RAISE EXCEPTION 'Batch ID is required';
  END IF;

  -- Lock target batch scoped to the authenticated admin's institute
  SELECT *
  INTO v_batch
  FROM public.batches
  WHERE id = p_batch_id
    AND institute_id = v_institute_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch not found or already deleted';
  END IF;

  -- Require exact batch name confirmation
  IF trim(COALESCE(p_confirmation_name, '')) <> trim(v_batch.name) THEN
    RAISE EXCEPTION 'Confirmation batch name does not match';
  END IF;

  -- Inspect dependencies before taking action
  SELECT COUNT(*)::INTEGER
  INTO v_enrolled_count
  FROM public.batch_students
  WHERE batch_id = p_batch_id
    AND institute_id = v_institute_id
    AND status = 'active';

  SELECT COUNT(*)::INTEGER
  INTO v_attendance_count
  FROM public.attendance_sessions
  WHERE batch_id = p_batch_id
    AND institute_id = v_institute_id;

  SELECT COUNT(*)::INTEGER
  INTO v_tests_count
  FROM public.tests
  WHERE batch_id = p_batch_id
    AND institute_id = v_institute_id;

  SELECT COUNT(*)::INTEGER
  INTO v_fee_structure_count
  FROM public.fee_structures
  WHERE batch_id = p_batch_id
    AND institute_id = v_institute_id;

  -- End active student enrollments safely without deleting student accounts or class memberships
  UPDATE public.batch_students
  SET status = 'removed'::public.enrollment_status
  WHERE batch_id = p_batch_id
    AND institute_id = v_institute_id
    AND status = 'active';

  -- End active teacher assignments for this batch
  UPDATE public.batch_teachers
  SET status = 'removed'::public.enrollment_status
  WHERE batch_id = p_batch_id
    AND institute_id = v_institute_id
    AND status = 'active';

  -- Revoke unused batch-specific enrollment codes
  UPDATE public.enrollment_codes
  SET revoked_at = NOW()
  WHERE batch_id = p_batch_id
    AND institute_id = v_institute_id
    AND used_at IS NULL
    AND revoked_at IS NULL;

  IF v_attendance_count = 0 AND v_tests_count = 0 AND v_fee_structure_count = 0 THEN
    -- No historical attendance, tests, or fee structures depend on this batch: safe to hard delete
    DELETE FROM public.batch_students
    WHERE batch_id = p_batch_id
      AND institute_id = v_institute_id;

    DELETE FROM public.batch_teachers
    WHERE batch_id = p_batch_id
      AND institute_id = v_institute_id;

    DELETE FROM public.batches
    WHERE id = p_batch_id
      AND institute_id = v_institute_id;

    v_mode := 'hard_delete';
  ELSE
    -- Preserve attendance history, tests, and fee structures via soft-delete & unlink class association
    UPDATE public.batches
    SET
      deleted_at = NOW(),
      status = 'inactive'::public.batch_status,
      class_id = NULL
    WHERE id = p_batch_id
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
    'batch.deleted',
    'batches',
    p_batch_id,
    jsonb_build_object(
      'batch_name', v_batch.name,
      'class_id', v_batch.class_id,
      'class_grade', v_batch.class_grade,
      'mode', v_mode,
      'removed_enrollments', v_enrolled_count,
      'preserved_attendance_sessions', v_attendance_count,
      'preserved_tests', v_tests_count,
      'preserved_fee_structures', v_fee_structure_count
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'mode', v_mode,
    'removed_enrollments', v_enrolled_count,
    'preserved_attendance_sessions', v_attendance_count,
    'preserved_tests', v_tests_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_batch_safely(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_batch_safely(UUID, TEXT) TO authenticated;
