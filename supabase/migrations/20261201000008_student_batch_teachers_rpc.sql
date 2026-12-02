-- ============================================================================
-- Safe Teacher Name Lookup for Enrolled Student Batches
-- ============================================================================
-- Allows an authenticated student to see ONLY the full_name of teachers
-- actively assigned to batches the student is actively enrolled in,
-- without exposing profiles emails/phones or unrelated batches.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_student_batch_teachers(p_batch_ids UUID[])
RETURNS TABLE (
  batch_id UUID,
  teacher_name TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT
    bt.batch_id,
    NULLIF(trim(p.full_name), '') AS teacher_name
  FROM public.batch_teachers bt
  JOIN public.profiles p ON p.id = bt.teacher_id
  JOIN public.batch_students bs ON bs.batch_id = bt.batch_id
  JOIN public.students s ON s.id = bs.student_id
  WHERE bt.batch_id = ANY(COALESCE(p_batch_ids, ARRAY[]::UUID[]))
    AND bt.status = 'active'
    AND bt.institute_id = public.auth_institute_id()
    AND bs.status = 'active'
    AND bs.institute_id = public.auth_institute_id()
    AND s.profile_id = auth.uid()
    AND s.institute_id = public.auth_institute_id()
    AND s.deleted_at IS NULL
    AND public.auth_user_role() = 'student';
$$;

REVOKE ALL ON FUNCTION public.get_student_batch_teachers(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_batch_teachers(UUID[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
