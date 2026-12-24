-- ============================================================================
-- Migration: Add Education Board (CBSE / STATE) to Academic Classes
-- Preserves existing class rows without guessing board for legacy records.
-- ============================================================================

ALTER TABLE public.classes
  ADD COLUMN IF NOT EXISTS board TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_classes_board_valid'
      AND conrelid = 'public.classes'::regclass
  ) THEN
    ALTER TABLE public.classes
      ADD CONSTRAINT chk_classes_board_valid
      CHECK (board IS NULL OR board IN ('CBSE', 'STATE'));
  END IF;
END $$;

-- Update uniqueness index so active classes are unique by (institute, name, board, academic_year),
-- falling back to legacy section when board IS NULL.
DROP INDEX IF EXISTS public.uq_classes_institute_name_section_year;
CREATE UNIQUE INDEX IF NOT EXISTS uq_classes_institute_name_board_year
  ON public.classes(
    institute_id,
    lower(trim(name)),
    COALESCE(board, COALESCE(lower(trim(section)), '')),
    lower(trim(academic_year))
  )
  WHERE deleted_at IS NULL AND status <> 'archived';

CREATE INDEX IF NOT EXISTS idx_classes_institute_board
  ON public.classes(institute_id, board)
  WHERE deleted_at IS NULL;

-- Update delete_class_safely audit metadata to include board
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
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  IF p_class_id IS NULL THEN
    RAISE EXCEPTION 'Class ID is required';
  END IF;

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

  IF trim(COALESCE(p_confirmation_name, '')) <> trim(v_class.name) THEN
    RAISE EXCEPTION 'Confirmation class name does not match';
  END IF;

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
    DELETE FROM public.classes
    WHERE id = p_class_id
      AND institute_id = v_institute_id;

    v_mode := 'hard_delete';
  ELSE
    UPDATE public.class_students
    SET status = 'removed'::public.enrollment_status
    WHERE class_id = p_class_id
      AND institute_id = v_institute_id
      AND status = 'active';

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
      'board', v_class.board,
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
