-- ============================================================================
-- Forward-only RLS Hardening: Restrict Unpublished Student test_answers (L-7)
-- (Prepared — Do Not Auto-Execute)
--
-- Rationale:
--   - `submit_student_test_attempt` populates `test_answers.is_correct` and
--     `test_answers.awarded_marks` upon submission, even when
--     `tests.result_publish_mode = 'manual'` and `test_results.published_at`
--     is still NULL.
--   - Previously, `"Students view own test_answers"` allowed SELECT on all
--     columns whenever `is_own_test_attempt(attempt_id)` was true.
--   - Restricting student SELECT on `test_answers` to `in_progress` attempts
--     (used by StudentExamRunner resume) OR attempts whose `test_results` row
--     has `published_at IS NOT NULL` prevents premature disclosure of
--     `is_correct` / `awarded_marks` via direct PostgREST queries.
-- ============================================================================

DROP POLICY IF EXISTS "Students view own test_answers" ON public.test_answers;
CREATE POLICY "Students view own test_answers"
  ON public.test_answers
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND public.is_own_test_attempt(attempt_id)
    AND EXISTS (
      SELECT 1
      FROM public.test_attempts ta
      WHERE ta.id = attempt_id
        AND (
          ta.status = 'in_progress'
          OR EXISTS (
            SELECT 1
            FROM public.test_results tr
            WHERE tr.attempt_id = ta.id
              AND tr.published_at IS NOT NULL
          )
        )
    )
  );
