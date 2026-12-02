-- ============================================================================
-- Fix RLS Infinite Recursion on batch_students / students / batches
-- ============================================================================
-- Cause:
--   "batches" SELECT policy queried "batch_students" JOIN "students";
--   "students" SELECT policy queried "batch_students";
--   "batch_students" SELECT policy queried "students" -> circular RLS loop!
--
-- Fix:
--   Move cross-table membership checks into SECURITY DEFINER helper functions
--   with fixed search_path = public, keeping strict institute & auth.uid()
--   isolation and RLS enabled on every table.
-- ============================================================================

-- 1. Helper: Is current authenticated user an active tutor for p_batch_id?
CREATE OR REPLACE FUNCTION public.is_tutor_assigned_to_batch(p_batch_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.batch_teachers bt
    WHERE bt.batch_id = p_batch_id
      AND bt.teacher_id = auth.uid()
      AND bt.institute_id = public.auth_institute_id()
      AND bt.status = 'active'
  );
$$;

-- 2. Helper: Is current authenticated student actively enrolled in p_batch_id?
CREATE OR REPLACE FUNCTION public.is_student_enrolled_in_batch(p_batch_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.batch_students bs
    JOIN public.students s ON s.id = bs.student_id
    WHERE bs.batch_id = p_batch_id
      AND bs.status = 'active'
      AND bs.institute_id = public.auth_institute_id()
      AND s.profile_id = auth.uid()
      AND s.institute_id = public.auth_institute_id()
      AND s.deleted_at IS NULL
  );
$$;

-- 3. Helper: Does p_student_id belong to the current authenticated student?
CREATE OR REPLACE FUNCTION public.is_own_student_record(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = p_student_id
      AND s.profile_id = auth.uid()
      AND s.institute_id = public.auth_institute_id()
      AND s.deleted_at IS NULL
  );
$$;

-- 4. Helper: Is p_student_id enrolled in any batch assigned to current tutor?
CREATE OR REPLACE FUNCTION public.is_student_in_tutors_batches(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.batch_students bs
    JOIN public.batch_teachers bt ON bt.batch_id = bs.batch_id
    WHERE bs.student_id = p_student_id
      AND bs.status = 'active'
      AND bs.institute_id = public.auth_institute_id()
      AND bt.teacher_id = auth.uid()
      AND bt.institute_id = public.auth_institute_id()
      AND bt.status = 'active'
  );
$$;

REVOKE ALL ON FUNCTION public.is_tutor_assigned_to_batch(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_student_enrolled_in_batch(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_own_student_record(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_student_in_tutors_batches(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_tutor_assigned_to_batch(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_student_enrolled_in_batch(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_own_student_record(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_student_in_tutors_batches(UUID) TO authenticated;

-- 5. Replace recursive policies with non-recursive helper-backed policies

-- batches
DROP POLICY IF EXISTS "Tutors can view assigned batches" ON public.batches;
CREATE POLICY "Tutors can view assigned batches"
  ON public.batches
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.is_tutor_assigned_to_batch(batches.id)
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
    AND public.is_student_enrolled_in_batch(batches.id)
  );

-- batch_students
DROP POLICY IF EXISTS "Students can view their own batch enrollments" ON public.batch_students;
CREATE POLICY "Students can view their own batch enrollments"
  ON public.batch_students
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND public.is_own_student_record(batch_students.student_id)
  );

DROP POLICY IF EXISTS "Tutors can view students in assigned batches" ON public.batch_students;
CREATE POLICY "Tutors can view students in assigned batches"
  ON public.batch_students
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.is_tutor_assigned_to_batch(batch_students.batch_id)
  );

-- students
DROP POLICY IF EXISTS "Tutors can view student profiles in assigned batches" ON public.students;
CREATE POLICY "Tutors can view student profiles in assigned batches"
  ON public.students
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.is_student_in_tutors_batches(students.id)
  );

NOTIFY pgrst, 'reload schema';
