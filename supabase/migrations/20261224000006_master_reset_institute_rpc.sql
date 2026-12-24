-- ============================================================================
-- Master Reset (Factory Reset) Institute Data RPC
-- ============================================================================
-- Wipes ALL operational/testing data for the calling admin's institute in
-- exact FK-safe order while strictly keeping:
--   - public.institutes row
--   - the calling admin's public.profiles row (id = auth.uid(), role = 'admin')
--   - all tables, columns, RLS policies, triggers, and RPC functions
--
-- Security:
--   - SECURITY DEFINER with pinned search_path = public
--   - Requires authenticated, active admin with non-null institute_id
--   - Requires exact confirmation phrase 'RESET ALL DATA'
--   - Every DELETE is strictly scoped to institute_id = v_caller_institute_id
--   - Never touches another institute's data
-- ============================================================================

CREATE OR REPLACE FUNCTION public.master_reset_institute_data(
  p_confirmation TEXT
)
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

  v_notifications INTEGER := 0;
  v_attendance INTEGER := 0;
  v_fees INTEGER := 0;
  v_tests INTEGER := 0;
  v_students_people INTEGER := 0;
  v_structure INTEGER := 0;
  v_audit_logs INTEGER := 0;
  v_non_admin_profiles INTEGER := 0;
  v_row_count INTEGER := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT p.role, p.is_active, p.institute_id
  INTO v_caller_role, v_caller_active, v_caller_institute_id
  FROM public.profiles p
  WHERE p.id = v_caller_id;

  IF v_caller_role IS DISTINCT FROM 'admin'
     OR v_caller_active IS DISTINCT FROM TRUE
     OR v_caller_institute_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: active admin access required';
  END IF;

  IF trim(COALESCE(p_confirmation, '')) <> 'RESET ALL DATA' THEN
    RAISE EXCEPTION 'Confirmation phrase must be RESET ALL DATA';
  END IF;

  -- Lock the institute row to serialize concurrent mutations
  PERFORM 1
  FROM public.institutes
  WHERE id = v_caller_institute_id
  FOR UPDATE;

  -- 1. Notifications & Web Push
  DELETE FROM public.notifications WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_notifications := v_notifications + v_row_count;

  DELETE FROM public.push_subscriptions WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_notifications := v_notifications + v_row_count;

  DELETE FROM public.parent_notification_logs WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_notifications := v_notifications + v_row_count;

  -- 2. Attendance
  DELETE FROM public.attendance_records WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_attendance := v_attendance + v_row_count;

  DELETE FROM public.attendance_sessions WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_attendance := v_attendance + v_row_count;

  -- 3. Fees, Payments & Receipts (respecting ON DELETE RESTRICT FKs)
  DELETE FROM public.financial_audit_logs WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_fees := v_fees + v_row_count;

  DELETE FROM public.fee_adjustments WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_fees := v_fees + v_row_count;

  DELETE FROM public.payment_receipts WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_fees := v_fees + v_row_count;

  DELETE FROM public.payment_allocations WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_fees := v_fees + v_row_count;

  DELETE FROM public.payments WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_fees := v_fees + v_row_count;

  DELETE FROM public.fee_installments WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_fees := v_fees + v_row_count;

  DELETE FROM public.student_fee_accounts WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_fees := v_fees + v_row_count;

  DELETE FROM public.fee_structures WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_fees := v_fees + v_row_count;

  UPDATE public.fee_settings
  SET next_receipt_sequence = 1,
      updated_at = NOW()
  WHERE institute_id = v_caller_institute_id;

  -- 4. Tests & Results
  DELETE FROM public.test_answers WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_tests := v_tests + v_row_count;

  DELETE FROM public.test_results WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_tests := v_tests + v_row_count;

  DELETE FROM public.test_attempts WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_tests := v_tests + v_row_count;

  DELETE FROM public.test_questions WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_tests := v_tests + v_row_count;

  DELETE FROM public.tests WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_tests := v_tests + v_row_count;

  -- 5. Enrollment Codes, Rosters & People
  DELETE FROM public.enrollment_codes WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_students_people := v_students_people + v_row_count;

  DELETE FROM public.class_students WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_students_people := v_students_people + v_row_count;

  DELETE FROM public.batch_students WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_students_people := v_students_people + v_row_count;

  DELETE FROM public.batch_teachers WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_students_people := v_students_people + v_row_count;

  DELETE FROM public.parent_student_links WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_students_people := v_students_people + v_row_count;

  DELETE FROM public.students WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_students_people := v_students_people + v_row_count;

  DELETE FROM public.parents WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_students_people := v_students_people + v_row_count;

  -- 6. Academic Structure & Counters
  DELETE FROM public.batches WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_structure := v_structure + v_row_count;

  DELETE FROM public.classes WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_structure := v_structure + v_row_count;

  DELETE FROM public.subjects WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_structure := v_structure + v_row_count;

  DELETE FROM public.institute_counters WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_structure := v_structure + v_row_count;

  -- 7. Audit Logs
  DELETE FROM public.audit_logs WHERE institute_id = v_caller_institute_id;
  GET DIAGNOSTICS v_audit_logs = ROW_COUNT;

  -- 8. Non-admin profiles in the same institute (strictly keep caller admin)
  DELETE FROM public.profiles
  WHERE institute_id = v_caller_institute_id
    AND NOT (id = v_caller_id AND role = 'admin');
  GET DIAGNOSTICS v_non_admin_profiles = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'institute_id', v_caller_institute_id,
    'deleted', jsonb_build_object(
      'notifications', v_notifications,
      'attendance', v_attendance,
      'fees', v_fees,
      'tests', v_tests,
      'students_and_people', v_students_people,
      'academic_structure', v_structure,
      'audit_logs', v_audit_logs,
      'non_admin_profiles', v_non_admin_profiles
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.master_reset_institute_data(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.master_reset_institute_data(TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
