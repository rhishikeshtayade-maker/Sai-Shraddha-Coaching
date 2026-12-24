-- ============================================================================
-- Forward-only RLS Hardening: Prevent Tutor Hard-Delete on Tests & Questions
-- (Prepared — Do Not Auto-Execute)
--
-- Rationale:
--   - `20261202000001_tests_and_results.sql` granted `FOR ALL` to assigned
--     tutors on `public.tests` and `public.test_questions`.
--   - The application uses soft-delete (`UPDATE tests SET deleted_at = ...`)
--     and `replace_test_questions_atomic(...)` (SECURITY DEFINER).
--   - Replacing tutor `FOR ALL` with explicit `SELECT`, `INSERT`, `UPDATE`
--     policies blocks direct PostgREST `DELETE` by tutors while preserving
--     all admin `FOR ALL` permissions and all tutor/test workflows.
-- ============================================================================

-- 1. public.tests: split tutor FOR ALL -> SELECT, INSERT, UPDATE
DROP POLICY IF EXISTS "Tutors manage assigned batch tests" ON public.tests;
DROP POLICY IF EXISTS "Tutors view assigned batch tests" ON public.tests;
DROP POLICY IF EXISTS "Tutors insert assigned batch tests" ON public.tests;
DROP POLICY IF EXISTS "Tutors update assigned batch tests" ON public.tests;

CREATE POLICY "Tutors view assigned batch tests"
  ON public.tests
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.is_tutor_assigned_to_batch(batch_id)
  );

CREATE POLICY "Tutors insert assigned batch tests"
  ON public.tests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.is_tutor_assigned_to_batch(batch_id)
  );

CREATE POLICY "Tutors update assigned batch tests"
  ON public.tests
  FOR UPDATE
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.is_tutor_assigned_to_batch(batch_id)
  )
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.is_tutor_assigned_to_batch(batch_id)
  );

-- 2. public.test_questions: split tutor FOR ALL -> SELECT, INSERT, UPDATE
DROP POLICY IF EXISTS "Tutors manage assigned test_questions" ON public.test_questions;
DROP POLICY IF EXISTS "Tutors view assigned test_questions" ON public.test_questions;
DROP POLICY IF EXISTS "Tutors insert assigned test_questions" ON public.test_questions;
DROP POLICY IF EXISTS "Tutors update assigned test_questions" ON public.test_questions;

CREATE POLICY "Tutors view assigned test_questions"
  ON public.test_questions
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.can_tutor_access_test(test_id)
  );

CREATE POLICY "Tutors insert assigned test_questions"
  ON public.test_questions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.can_tutor_access_test(test_id)
  );

CREATE POLICY "Tutors update assigned test_questions"
  ON public.test_questions
  FOR UPDATE
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.can_tutor_access_test(test_id)
  )
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.can_tutor_access_test(test_id)
  );
