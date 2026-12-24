-- ============================================================================
-- Phase 4: Tests & Results Module (Online MCQ, Excel/Image Import, Offline Exams)
-- ============================================================================

-- 1. Enums
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'test_type') THEN
    CREATE TYPE public.test_type AS ENUM ('online_mcq', 'offline_exam');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'test_status') THEN
    CREATE TYPE public.test_status AS ENUM ('draft', 'scheduled', 'published', 'completed');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'result_publish_mode') THEN
    CREATE TYPE public.result_publish_mode AS ENUM ('manual', 'immediate_after_submit');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'attempt_status') THEN
    CREATE TYPE public.attempt_status AS ENUM ('in_progress', 'submitted', 'auto_submitted');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'result_status') THEN
    CREATE TYPE public.result_status AS ENUM ('pass', 'fail');
  END IF;
END $$;

-- 2. Tests Table
CREATE TABLE IF NOT EXISTS public.tests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  instructions TEXT,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE RESTRICT,
  subject TEXT NOT NULL,
  chapter TEXT,
  test_type public.test_type NOT NULL DEFAULT 'online_mcq',
  duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes > 0 AND duration_minutes <= 600),
  total_questions INTEGER NOT NULL DEFAULT 0 CHECK (total_questions >= 0),
  total_marks NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (total_marks >= 0),
  passing_marks NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (passing_marks >= 0),
  negative_marking_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  negative_marks NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (negative_marks >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 1 CHECK (max_attempts >= 1 AND max_attempts <= 10),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  exam_date DATE,
  result_publish_mode public.result_publish_mode NOT NULL DEFAULT 'manual',
  status public.test_status NOT NULL DEFAULT 'draft',
  published_at TIMESTAMPTZ,
  result_published_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_tests_institute_status
  ON public.tests(institute_id, status) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tests_batch
  ON public.tests(batch_id) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tests_class
  ON public.tests(class_id) WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_tests_updated_at ON public.tests;
CREATE TRIGGER trg_tests_updated_at
  BEFORE UPDATE ON public.tests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Test Questions Table
CREATE TABLE IF NOT EXISTS public.test_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  test_id UUID NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  external_question_id TEXT,
  question_text TEXT NOT NULL,
  options JSONB NOT NULL,
  correct_answer TEXT NOT NULL CHECK (correct_answer IN ('A', 'B', 'C', 'D')),
  marks NUMERIC(8,2) NOT NULL DEFAULT 1 CHECK (marks > 0),
  negative_marks NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (negative_marks >= 0),
  explanation TEXT,
  image_path TEXT,
  image_metadata JSONB,
  position INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_test_questions_external_id
  ON public.test_questions(test_id, external_question_id)
  WHERE external_question_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_test_questions_test_pos
  ON public.test_questions(test_id, position);

DROP TRIGGER IF EXISTS trg_test_questions_updated_at ON public.test_questions;
CREATE TRIGGER trg_test_questions_updated_at
  BEFORE UPDATE ON public.test_questions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Test Attempts Table
CREATE TABLE IF NOT EXISTS public.test_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  test_id UUID NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL DEFAULT 1 CHECK (attempt_number >= 1),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  status public.attempt_status NOT NULL DEFAULT 'in_progress',
  score NUMERIC(8,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (test_id, student_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS idx_test_attempts_test_student
  ON public.test_attempts(test_id, student_id);

DROP TRIGGER IF EXISTS trg_test_attempts_updated_at ON public.test_attempts;
CREATE TRIGGER trg_test_attempts_updated_at
  BEFORE UPDATE ON public.test_attempts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. Test Answers Table
CREATE TABLE IF NOT EXISTS public.test_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  attempt_id UUID NOT NULL REFERENCES public.test_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.test_questions(id) ON DELETE CASCADE,
  selected_answer TEXT CHECK (selected_answer IN ('A', 'B', 'C', 'D') OR selected_answer IS NULL),
  marked_for_review BOOLEAN NOT NULL DEFAULT FALSE,
  is_correct BOOLEAN,
  awarded_marks NUMERIC(8,2),
  answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (attempt_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_test_answers_attempt
  ON public.test_answers(attempt_id);

-- 6. Test Results Table (Online MCQ + Offline Examinations)
CREATE TABLE IF NOT EXISTS public.test_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  test_id UUID NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  attempt_id UUID REFERENCES public.test_attempts(id) ON DELETE SET NULL,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  obtained_marks NUMERIC(8,2) NOT NULL,
  total_marks NUMERIC(8,2) NOT NULL,
  percentage NUMERIC(5,2) NOT NULL,
  result_status public.result_status NOT NULL,
  remarks TEXT,
  adjustment_reason TEXT,
  adjusted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (test_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_test_results_test
  ON public.test_results(test_id);

CREATE INDEX IF NOT EXISTS idx_test_results_student_published
  ON public.test_results(student_id, published_at);

DROP TRIGGER IF EXISTS trg_test_results_updated_at ON public.test_results;
CREATE TRIGGER trg_test_results_updated_at
  BEFORE UPDATE ON public.test_results
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 7. Non-Recursive RLS Helpers (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.can_tutor_access_test(p_test_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tests t
    WHERE t.id = p_test_id
      AND t.institute_id = public.auth_institute_id()
      AND t.deleted_at IS NULL
      AND public.is_tutor_assigned_to_batch(t.batch_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.can_student_access_test(p_test_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tests t
    JOIN public.batch_students bs ON bs.batch_id = t.batch_id
    JOIN public.students s ON s.id = bs.student_id
    WHERE t.id = p_test_id
      AND t.institute_id = public.auth_institute_id()
      AND t.deleted_at IS NULL
      AND t.status IN ('scheduled', 'published', 'completed')
      AND bs.institute_id = t.institute_id
      AND bs.status = 'active'
      AND s.profile_id = auth.uid()
      AND s.deleted_at IS NULL
      AND s.status <> 'archived'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_own_test_attempt(p_attempt_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.test_attempts ta
    JOIN public.students s ON s.id = ta.student_id
    WHERE ta.id = p_attempt_id
      AND ta.institute_id = public.auth_institute_id()
      AND s.profile_id = auth.uid()
      AND s.deleted_at IS NULL
  );
$$;

REVOKE ALL ON FUNCTION public.can_tutor_access_test(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_tutor_access_test(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.can_student_access_test(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_student_access_test(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.is_own_test_attempt(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_own_test_attempt(UUID) TO authenticated;

-- 8. Row Level Security Policies
ALTER TABLE public.tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_results ENABLE ROW LEVEL SECURITY;

-- tests
DROP POLICY IF EXISTS "Admins manage institute tests" ON public.tests;
CREATE POLICY "Admins manage institute tests"
  ON public.tests
  FOR ALL
  TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Tutors manage assigned batch tests" ON public.tests;
CREATE POLICY "Tutors manage assigned batch tests"
  ON public.tests
  FOR ALL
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

DROP POLICY IF EXISTS "Students view assigned batch tests" ON public.tests;
CREATE POLICY "Students view assigned batch tests"
  ON public.tests
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND public.can_student_access_test(id)
  );

-- test_questions (Admin & assigned Teacher ONLY; students use SECURITY DEFINER RPC without answer keys)
DROP POLICY IF EXISTS "Admins manage institute test_questions" ON public.test_questions;
CREATE POLICY "Admins manage institute test_questions"
  ON public.test_questions
  FOR ALL
  TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Tutors manage assigned test_questions" ON public.test_questions;
CREATE POLICY "Tutors manage assigned test_questions"
  ON public.test_questions
  FOR ALL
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

-- test_attempts
DROP POLICY IF EXISTS "Admins manage institute test_attempts" ON public.test_attempts;
CREATE POLICY "Admins manage institute test_attempts"
  ON public.test_attempts
  FOR ALL
  TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Tutors view assigned test_attempts" ON public.test_attempts;
CREATE POLICY "Tutors view assigned test_attempts"
  ON public.test_attempts
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.can_tutor_access_test(test_id)
  );

DROP POLICY IF EXISTS "Students view own test_attempts" ON public.test_attempts;
CREATE POLICY "Students view own test_attempts"
  ON public.test_attempts
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND public.is_own_student_record(student_id)
  );

-- test_answers
DROP POLICY IF EXISTS "Admins manage institute test_answers" ON public.test_answers;
CREATE POLICY "Admins manage institute test_answers"
  ON public.test_answers
  FOR ALL
  TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Tutors view assigned test_answers" ON public.test_answers;
CREATE POLICY "Tutors view assigned test_answers"
  ON public.test_answers
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND EXISTS (
      SELECT 1 FROM public.test_attempts ta
      WHERE ta.id = attempt_id
        AND public.can_tutor_access_test(ta.test_id)
    )
  );

DROP POLICY IF EXISTS "Students view own test_answers" ON public.test_answers;
CREATE POLICY "Students view own test_answers"
  ON public.test_answers
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND public.is_own_test_attempt(attempt_id)
  );

-- test_results
DROP POLICY IF EXISTS "Admins manage institute test_results" ON public.test_results;
CREATE POLICY "Admins manage institute test_results"
  ON public.test_results
  FOR ALL
  TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Tutors manage assigned test_results" ON public.test_results;
CREATE POLICY "Tutors manage assigned test_results"
  ON public.test_results
  FOR ALL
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

DROP POLICY IF EXISTS "Students view own published test_results" ON public.test_results;
CREATE POLICY "Students view own published test_results"
  ON public.test_results
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND public.is_own_student_record(student_id)
    AND published_at IS NOT NULL
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tests TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.test_questions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.test_attempts TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.test_answers TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.test_results TO authenticated;

-- 9. Private Storage Bucket for Question Images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'test-question-images',
  'test-question-images',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Institute staff manage test question images" ON storage.objects;
CREATE POLICY "Institute staff manage test question images"
  ON storage.objects
  FOR ALL
  TO authenticated
  USING (
    bucket_id = 'test-question-images'
    AND (storage.foldername(name))[1] = public.auth_institute_id()::text
    AND public.auth_user_role() IN ('admin', 'tutor')
  )
  WITH CHECK (
    bucket_id = 'test-question-images'
    AND (storage.foldername(name))[1] = public.auth_institute_id()::text
    AND public.auth_user_role() IN ('admin', 'tutor')
  );

DROP POLICY IF EXISTS "Institute students read test question images" ON storage.objects;
CREATE POLICY "Institute students read test question images"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'test-question-images'
    AND (storage.foldername(name))[1] = public.auth_institute_id()::text
    AND public.auth_user_role() = 'student'
  );

-- 10. Atomic Question Sync / Bulk Import RPC
CREATE OR REPLACE FUNCTION public.replace_test_questions_atomic(
  p_test_id UUID,
  p_questions JSONB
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
  v_test RECORD;
  v_attempt_count INTEGER;
  v_elem JSONB;
  v_pos INTEGER := 0;
  v_total_marks NUMERIC(8,2) := 0;
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role NOT IN ('admin', 'tutor') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_test
  FROM public.tests
  WHERE id = p_test_id
    AND institute_id = v_institute_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Test not found in your institute';
  END IF;

  IF v_role = 'tutor' AND NOT public.is_tutor_assigned_to_batch(v_test.batch_id) THEN
    RAISE EXCEPTION 'Unauthorized: you are not assigned to this batch';
  END IF;

  SELECT COUNT(*) INTO v_attempt_count
  FROM public.test_attempts
  WHERE test_id = p_test_id;

  IF v_attempt_count > 0 THEN
    RAISE EXCEPTION 'Cannot replace questions after students have already attempted this test';
  END IF;

  IF p_questions IS NULL OR jsonb_typeof(p_questions) <> 'array' THEN
    RAISE EXCEPTION 'Questions payload must be a JSON array';
  END IF;

  DELETE FROM public.test_questions WHERE test_id = p_test_id;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_questions)
  LOOP
    v_pos := v_pos + 1;
    v_total_marks := v_total_marks + COALESCE((v_elem ->> 'marks')::NUMERIC(8,2), 1);

    INSERT INTO public.test_questions (
      institute_id,
      test_id,
      external_question_id,
      question_text,
      options,
      correct_answer,
      marks,
      negative_marks,
      explanation,
      image_path,
      image_metadata,
      position
    )
    VALUES (
      v_institute_id,
      p_test_id,
      NULLIF(trim(COALESCE(v_elem ->> 'external_question_id', '')), ''),
      trim(v_elem ->> 'question_text'),
      v_elem -> 'options',
      upper(trim(v_elem ->> 'correct_answer')),
      COALESCE((v_elem ->> 'marks')::NUMERIC(8,2), 1),
      COALESCE((v_elem ->> 'negative_marks')::NUMERIC(8,2), 0),
      NULLIF(trim(COALESCE(v_elem ->> 'explanation', '')), ''),
      NULLIF(trim(COALESCE(v_elem ->> 'image_path', '')), ''),
      CASE WHEN v_elem ? 'image_metadata' AND jsonb_typeof(v_elem -> 'image_metadata') = 'object'
           THEN v_elem -> 'image_metadata' ELSE NULL END,
      v_pos
    );
  END LOOP;

  UPDATE public.tests
  SET total_questions = v_pos,
      total_marks = v_total_marks
  WHERE id = p_test_id;

  RETURN jsonb_build_object(
    'total_questions', v_pos,
    'total_marks', v_total_marks
  );
END;
$$;

REVOKE ALL ON FUNCTION public.replace_test_questions_atomic(UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.replace_test_questions_atomic(UUID, JSONB) TO authenticated;

-- 11. Server-Authoritative Student Attempt & Grading RPCs
CREATE OR REPLACE FUNCTION public.submit_student_test_attempt(
  p_attempt_id UUID,
  p_is_auto BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_institute_id UUID := public.auth_institute_id();
  v_attempt RECORD;
  v_test RECORD;
  v_student_id UUID;
  v_q RECORD;
  v_ans TEXT;
  v_is_correct BOOLEAN;
  v_awarded NUMERIC(8,2);
  v_obtained NUMERIC(8,2) := 0;
  v_total NUMERIC(8,2) := 0;
  v_pct NUMERIC(5,2) := 0;
  v_res_status public.result_status;
  v_publish_ts TIMESTAMPTZ := NULL;
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT id INTO v_student_id
  FROM public.students
  WHERE profile_id = v_actor_id
    AND institute_id = v_institute_id
    AND deleted_at IS NULL
  LIMIT 1;

  SELECT * INTO v_attempt
  FROM public.test_attempts
  WHERE id = p_attempt_id
    AND institute_id = v_institute_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt not found';
  END IF;

  IF v_student_id IS NULL OR v_attempt.student_id <> v_student_id THEN
    RAISE EXCEPTION 'Unauthorized: attempt belongs to another student';
  END IF;

  -- Idempotent return if already submitted
  IF v_attempt.status IN ('submitted', 'auto_submitted') THEN
    RETURN jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'submitted_at', v_attempt.submitted_at,
      'already_submitted', true
    );
  END IF;

  SELECT * INTO v_test
  FROM public.tests
  WHERE id = v_attempt.test_id
    AND institute_id = v_institute_id;

  -- Grade every question against saved answer key
  FOR v_q IN
    SELECT id, correct_answer, marks, negative_marks
    FROM public.test_questions
    WHERE test_id = v_test.id
    ORDER BY position ASC
  LOOP
    v_total := v_total + v_q.marks;

    SELECT selected_answer INTO v_ans
    FROM public.test_answers
    WHERE attempt_id = v_attempt.id
      AND question_id = v_q.id;

    IF v_ans IS NULL THEN
      v_is_correct := NULL;
      v_awarded := 0;
    ELSIF upper(v_ans) = upper(v_q.correct_answer) THEN
      v_is_correct := TRUE;
      v_awarded := v_q.marks;
    ELSE
      v_is_correct := FALSE;
      IF v_test.negative_marking_enabled THEN
        v_awarded := -1 * COALESCE(NULLIF(v_q.negative_marks, 0), v_test.negative_marks, 0);
      ELSE
        v_awarded := 0;
      END IF;
    END IF;

    v_obtained := v_obtained + v_awarded;

    UPDATE public.test_answers
    SET is_correct = v_is_correct,
        awarded_marks = v_awarded
    WHERE attempt_id = v_attempt.id
      AND question_id = v_q.id;
  END LOOP;

  IF v_total > 0 THEN
    v_pct := ROUND((GREATEST(v_obtained, 0) / v_total) * 100.0, 2);
  END IF;

  v_res_status := CASE WHEN v_obtained >= v_test.passing_marks THEN 'pass'::public.result_status ELSE 'fail'::public.result_status END;

  IF v_test.result_publish_mode = 'immediate_after_submit' THEN
    v_publish_ts := NOW();
  END IF;

  UPDATE public.test_attempts
  SET status = CASE WHEN p_is_auto OR NOW() >= v_attempt.expires_at THEN 'auto_submitted'::public.attempt_status ELSE 'submitted'::public.attempt_status END,
      submitted_at = NOW(),
      score = v_obtained
  WHERE id = v_attempt.id;

  INSERT INTO public.test_results (
    institute_id,
    test_id,
    attempt_id,
    student_id,
    obtained_marks,
    total_marks,
    percentage,
    result_status,
    published_at
  )
  VALUES (
    v_institute_id,
    v_test.id,
    v_attempt.id,
    v_student_id,
    v_obtained,
    v_total,
    v_pct,
    v_res_status,
    v_publish_ts
  )
  ON CONFLICT (test_id, student_id)
  DO UPDATE SET
    attempt_id = EXCLUDED.attempt_id,
    obtained_marks = EXCLUDED.obtained_marks,
    total_marks = EXCLUDED.total_marks,
    percentage = EXCLUDED.percentage,
    result_status = EXCLUDED.result_status,
    published_at = COALESCE(public.test_results.published_at, EXCLUDED.published_at);

  RETURN jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', CASE WHEN p_is_auto OR NOW() >= v_attempt.expires_at THEN 'auto_submitted' ELSE 'submitted' END,
    'submitted_at', NOW(),
    'already_submitted', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.start_test_attempt(p_test_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_institute_id UUID := public.auth_institute_id();
  v_student_id UUID;
  v_test RECORD;
  v_existing RECORD;
  v_attempt_count INTEGER;
  v_new_id UUID;
  v_expires TIMESTAMPTZ;
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR public.auth_user_role() <> 'student' THEN
    RAISE EXCEPTION 'Unauthorized: student access required';
  END IF;

  SELECT id INTO v_student_id
  FROM public.students
  WHERE profile_id = v_actor_id
    AND institute_id = v_institute_id
    AND deleted_at IS NULL
    AND status <> 'archived'
  LIMIT 1;

  IF v_student_id IS NULL THEN
    RAISE EXCEPTION 'Student profile not found';
  END IF;

  SELECT * INTO v_test
  FROM public.tests
  WHERE id = p_test_id
    AND institute_id = v_institute_id
    AND deleted_at IS NULL
    AND test_type = 'online_mcq';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Online test not found';
  END IF;

  IF NOT public.can_student_access_test(p_test_id) THEN
    RAISE EXCEPTION 'You are not enrolled in the batch assigned to this test';
  END IF;

  -- Check if an active in-progress attempt already exists
  SELECT * INTO v_existing
  FROM public.test_attempts
  WHERE test_id = p_test_id
    AND student_id = v_student_id
    AND status = 'in_progress'
  ORDER BY attempt_number DESC
  LIMIT 1;

  IF FOUND THEN
    IF NOW() < v_existing.expires_at THEN
      RETURN jsonb_build_object(
        'attempt_id', v_existing.id,
        'started_at', v_existing.started_at,
        'expires_at', v_existing.expires_at,
        'resumed', true
      );
    ELSE
      -- Auto-submit expired attempt on the server
      PERFORM public.submit_student_test_attempt(v_existing.id, TRUE);
    END IF;
  END IF;

  IF v_test.status <> 'published' THEN
    RAISE EXCEPTION 'This test is not currently open for attempts';
  END IF;

  IF v_test.starts_at IS NOT NULL AND NOW() < v_test.starts_at THEN
    RAISE EXCEPTION 'This test has not started yet';
  END IF;

  IF v_test.ends_at IS NOT NULL AND NOW() >= v_test.ends_at THEN
    RAISE EXCEPTION 'The test window has closed';
  END IF;

  SELECT COUNT(*) INTO v_attempt_count
  FROM public.test_attempts
  WHERE test_id = p_test_id
    AND student_id = v_student_id;

  IF v_attempt_count >= v_test.max_attempts THEN
    RAISE EXCEPTION 'Maximum attempts (%) reached for this test', v_test.max_attempts;
  END IF;

  v_expires := NOW() + make_interval(mins => v_test.duration_minutes);
  IF v_test.ends_at IS NOT NULL AND v_test.ends_at < v_expires THEN
    v_expires := v_test.ends_at;
  END IF;

  INSERT INTO public.test_attempts (
    institute_id,
    test_id,
    student_id,
    attempt_number,
    started_at,
    expires_at,
    status
  )
  VALUES (
    v_institute_id,
    p_test_id,
    v_student_id,
    v_attempt_count + 1,
    NOW(),
    v_expires,
    'in_progress'
  )
  RETURNING id INTO v_new_id;

  RETURN jsonb_build_object(
    'attempt_id', v_new_id,
    'started_at', NOW(),
    'expires_at', v_expires,
    'resumed', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_student_test_questions(p_test_id UUID)
RETURNS TABLE (
  id UUID,
  question_text TEXT,
  options JSONB,
  marks NUMERIC(8,2),
  negative_marks NUMERIC(8,2),
  image_path TEXT,
  "position" INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.auth_user_role() <> 'student' OR NOT public.can_student_access_test(p_test_id) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  -- Require that the student has at least started an attempt before reading questions
  IF NOT EXISTS (
    SELECT 1
    FROM public.test_attempts ta
    JOIN public.students s ON s.id = ta.student_id
    WHERE ta.test_id = p_test_id
      AND s.profile_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Start the test before viewing questions';
  END IF;

  RETURN QUERY
  SELECT
    tq.id,
    tq.question_text,
    tq.options,
    tq.marks,
    tq.negative_marks,
    tq.image_path,
    tq.position
  FROM public.test_questions tq
  WHERE tq.test_id = p_test_id
    AND tq.institute_id = public.auth_institute_id()
  ORDER BY tq.position ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_student_test_answer(
  p_attempt_id UUID,
  p_question_id UUID,
  p_selected_answer TEXT DEFAULT NULL,
  p_marked_for_review BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt RECORD;
BEGIN
  IF NOT public.is_own_test_attempt(p_attempt_id) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_attempt
  FROM public.test_attempts
  WHERE id = p_attempt_id
  FOR UPDATE;

  IF v_attempt.status <> 'in_progress' THEN
    RETURN jsonb_build_object('saved', false, 'expired', true, 'status', v_attempt.status);
  END IF;

  IF NOW() >= v_attempt.expires_at THEN
    PERFORM public.submit_student_test_attempt(p_attempt_id, TRUE);
    RETURN jsonb_build_object('saved', false, 'expired', true, 'status', 'auto_submitted');
  END IF;

  IF p_selected_answer IS NOT NULL AND upper(p_selected_answer) NOT IN ('A', 'B', 'D', 'C') THEN
    RAISE EXCEPTION 'Invalid answer option';
  END IF;

  INSERT INTO public.test_answers (
    institute_id,
    attempt_id,
    question_id,
    selected_answer,
    marked_for_review,
    answered_at
  )
  VALUES (
    v_attempt.institute_id,
    p_attempt_id,
    p_question_id,
    CASE WHEN p_selected_answer IS NULL THEN NULL ELSE upper(p_selected_answer) END,
    COALESCE(p_marked_for_review, FALSE),
    NOW()
  )
  ON CONFLICT (attempt_id, question_id)
  DO UPDATE SET
    selected_answer = EXCLUDED.selected_answer,
    marked_for_review = EXCLUDED.marked_for_review,
    answered_at = NOW();

  RETURN jsonb_build_object('saved', true, 'expired', false);
END;
$$;

-- 12. Controlled Answer-Key Recalculation & Audit RPC
CREATE OR REPLACE FUNCTION public.recalculate_test_results(
  p_test_id UUID,
  p_reason TEXT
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
  v_test RECORD;
  v_attempt RECORD;
  v_q RECORD;
  v_ans TEXT;
  v_is_correct BOOLEAN;
  v_awarded NUMERIC(8,2);
  v_obtained NUMERIC(8,2);
  v_total NUMERIC(8,2);
  v_pct NUMERIC(5,2);
  v_res_status public.result_status;
  v_recalc_count INTEGER := 0;
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role NOT IN ('admin', 'tutor') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_test
  FROM public.tests
  WHERE id = p_test_id
    AND institute_id = v_institute_id
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Test not found';
  END IF;

  IF v_role = 'tutor' AND NOT public.is_tutor_assigned_to_batch(v_test.batch_id) THEN
    RAISE EXCEPTION 'Unauthorized: not assigned to this batch';
  END IF;

  FOR v_attempt IN
    SELECT * FROM public.test_attempts
    WHERE test_id = p_test_id
      AND status IN ('submitted', 'auto_submitted')
  LOOP
    v_obtained := 0;
    v_total := 0;

    FOR v_q IN
      SELECT id, correct_answer, marks, negative_marks
      FROM public.test_questions
      WHERE test_id = p_test_id
    LOOP
      v_total := v_total + v_q.marks;
      SELECT selected_answer INTO v_ans
      FROM public.test_answers
      WHERE attempt_id = v_attempt.id
        AND question_id = v_q.id;

      IF v_ans IS NULL THEN
        v_is_correct := NULL;
        v_awarded := 0;
      ELSIF upper(v_ans) = upper(v_q.correct_answer) THEN
        v_is_correct := TRUE;
        v_awarded := v_q.marks;
      ELSE
        v_is_correct := FALSE;
        IF v_test.negative_marking_enabled THEN
          v_awarded := -1 * COALESCE(NULLIF(v_q.negative_marks, 0), v_test.negative_marks, 0);
        ELSE
          v_awarded := 0;
        END IF;
      END IF;

      v_obtained := v_obtained + v_awarded;

      UPDATE public.test_answers
      SET is_correct = v_is_correct,
          awarded_marks = v_awarded
      WHERE attempt_id = v_attempt.id
        AND question_id = v_q.id;
    END LOOP;

    v_pct := CASE WHEN v_total > 0 THEN ROUND((GREATEST(v_obtained, 0) / v_total) * 100.0, 2) ELSE 0 END;
    v_res_status := CASE WHEN v_obtained >= v_test.passing_marks THEN 'pass'::public.result_status ELSE 'fail'::public.result_status END;

    UPDATE public.test_attempts SET score = v_obtained WHERE id = v_attempt.id;

    UPDATE public.test_results
    SET obtained_marks = v_obtained,
        total_marks = v_total,
        percentage = v_pct,
        result_status = v_res_status,
        adjustment_reason = p_reason,
        adjusted_by = v_actor_id
    WHERE test_id = p_test_id
      AND student_id = v_attempt.student_id;

    v_recalc_count := v_recalc_count + 1;
  END LOOP;

  INSERT INTO public.audit_logs (institute_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_institute_id,
    v_actor_id,
    'test.results_recalculated',
    'tests',
    p_test_id,
    jsonb_build_object('reason', p_reason, 'recalculated_attempts', v_recalc_count)
  );

  RETURN jsonb_build_object('recalculated', v_recalc_count);
END;
$$;

REVOKE ALL ON FUNCTION public.start_test_attempt(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_test_attempt(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.get_student_test_questions(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_test_questions(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.save_student_test_answer(UUID, UUID, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_student_test_answer(UUID, UUID, TEXT, BOOLEAN) TO authenticated;
REVOKE ALL ON FUNCTION public.submit_student_test_attempt(UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_student_test_attempt(UUID, BOOLEAN) TO authenticated;
REVOKE ALL ON FUNCTION public.recalculate_test_results(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recalculate_test_results(UUID, TEXT) TO authenticated;
