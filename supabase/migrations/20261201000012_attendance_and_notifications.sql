-- ============================================================================
-- Phase 3: Attendance System & Automatic Parent Notifications
-- ============================================================================

-- 1. Enums
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'attendance_status') THEN
    CREATE TYPE public.attendance_status AS ENUM ('present', 'absent');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_delivery_status') THEN
    CREATE TYPE public.notification_delivery_status AS ENUM (
      'pending',
      'queued',
      'sent',
      'delivered',
      'failed',
      'no_parent_contact',
      'provider_not_configured'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_channel') THEN
    CREATE TYPE public.notification_channel AS ENUM ('whatsapp', 'sms');
  END IF;
END $$;

-- 2. Attendance Sessions
CREATE TABLE IF NOT EXISTS public.attendance_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  marked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'corrected')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (batch_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_sessions_institute_date
  ON public.attendance_sessions(institute_id, attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_attendance_sessions_batch_date
  ON public.attendance_sessions(batch_id, attendance_date DESC);

DROP TRIGGER IF EXISTS trg_attendance_sessions_updated_at ON public.attendance_sessions;
CREATE TRIGGER trg_attendance_sessions_updated_at
  BEFORE UPDATE ON public.attendance_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Attendance Records
CREATE TABLE IF NOT EXISTS public.attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  attendance_session_id UUID NOT NULL REFERENCES public.attendance_sessions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  status public.attendance_status NOT NULL,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (attendance_session_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_attendance_records_session
  ON public.attendance_records(attendance_session_id);

CREATE INDEX IF NOT EXISTS idx_attendance_records_student
  ON public.attendance_records(student_id);

DROP TRIGGER IF EXISTS trg_attendance_records_updated_at ON public.attendance_records;
CREATE TRIGGER trg_attendance_records_updated_at
  BEFORE UPDATE ON public.attendance_records
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Parent Notification Logs
CREATE TABLE IF NOT EXISTS public.parent_notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  attendance_session_id UUID NOT NULL REFERENCES public.attendance_sessions(id) ON DELETE CASCADE,
  attendance_record_id UUID NOT NULL REFERENCES public.attendance_records(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.parents(id) ON DELETE SET NULL,
  phone_number TEXT,
  channel public.notification_channel NOT NULL DEFAULT 'sms',
  message_type public.attendance_status NOT NULL,
  message_body TEXT NOT NULL,
  delivery_status public.notification_delivery_status NOT NULL DEFAULT 'pending',
  provider_name TEXT,
  provider_message_id TEXT,
  error_message TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate notifications for the same attendance record & phone number
CREATE UNIQUE INDEX IF NOT EXISTS uq_parent_notif_record_phone
  ON public.parent_notification_logs(attendance_record_id, COALESCE(phone_number, ''));

CREATE INDEX IF NOT EXISTS idx_parent_notif_session
  ON public.parent_notification_logs(attendance_session_id);

CREATE INDEX IF NOT EXISTS idx_parent_notif_institute_status
  ON public.parent_notification_logs(institute_id, delivery_status);

DROP TRIGGER IF EXISTS trg_parent_notification_logs_updated_at ON public.parent_notification_logs;
CREATE TRIGGER trg_parent_notification_logs_updated_at
  BEFORE UPDATE ON public.parent_notification_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. Non-Recursive RLS Helpers (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.can_access_attendance_session(p_session_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.attendance_sessions s
    WHERE s.id = p_session_id
      AND s.institute_id = public.auth_institute_id()
      AND (
        public.auth_user_role() = 'admin'
        OR (
          public.auth_user_role() = 'tutor'
          AND public.is_tutor_assigned_to_batch(s.batch_id)
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_student_in_attendance_session(p_session_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.attendance_records ar
    JOIN public.students st ON st.id = ar.student_id
    WHERE ar.attendance_session_id = p_session_id
      AND ar.institute_id = public.auth_institute_id()
      AND st.profile_id = auth.uid()
      AND st.institute_id = public.auth_institute_id()
      AND st.deleted_at IS NULL
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_attendance_session(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_student_in_attendance_session(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_attendance_session(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_student_in_attendance_session(UUID) TO authenticated;

-- 6. Row Level Security (RLS)
ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parent_notification_logs ENABLE ROW LEVEL SECURITY;

-- attendance_sessions
DROP POLICY IF EXISTS "Admins manage institute attendance_sessions" ON public.attendance_sessions;
CREATE POLICY "Admins manage institute attendance_sessions"
  ON public.attendance_sessions
  FOR ALL
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  )
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  );

DROP POLICY IF EXISTS "Tutors view assigned batch attendance_sessions" ON public.attendance_sessions;
CREATE POLICY "Tutors view assigned batch attendance_sessions"
  ON public.attendance_sessions
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.is_tutor_assigned_to_batch(batch_id)
  );

DROP POLICY IF EXISTS "Students view own attendance_sessions" ON public.attendance_sessions;
CREATE POLICY "Students view own attendance_sessions"
  ON public.attendance_sessions
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND public.is_student_in_attendance_session(id)
  );

-- attendance_records
DROP POLICY IF EXISTS "Admins manage institute attendance_records" ON public.attendance_records;
CREATE POLICY "Admins manage institute attendance_records"
  ON public.attendance_records
  FOR ALL
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  )
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  );

DROP POLICY IF EXISTS "Tutors view assigned batch attendance_records" ON public.attendance_records;
CREATE POLICY "Tutors view assigned batch attendance_records"
  ON public.attendance_records
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'tutor'
    AND public.can_access_attendance_session(attendance_session_id)
  );

DROP POLICY IF EXISTS "Students view own attendance_records" ON public.attendance_records;
CREATE POLICY "Students view own attendance_records"
  ON public.attendance_records
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND public.is_own_student_record(student_id)
  );

-- parent_notification_logs (Admin only; teachers never query raw parent phone numbers)
DROP POLICY IF EXISTS "Admins manage institute parent_notification_logs" ON public.parent_notification_logs;
CREATE POLICY "Admins manage institute parent_notification_logs"
  ON public.parent_notification_logs
  FOR ALL
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  )
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  );

GRANT SELECT, INSERT, UPDATE ON TABLE public.attendance_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.attendance_records TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.parent_notification_logs TO authenticated;

-- 7. Atomic Attendance Submission RPC
-- Saves attendance_sessions, attendance_records, and pending parent_notification_logs
-- in a single transaction, preventing duplicates and unauthorized submissions.
CREATE OR REPLACE FUNCTION public.submit_batch_attendance(
  p_batch_id UUID,
  p_attendance_date DATE,
  p_records JSONB,
  p_channel public.notification_channel DEFAULT 'sms'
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
  v_institute_name TEXT;
  v_subject_name TEXT;
  v_session_id UUID;
  v_enrolled_count INTEGER;
  v_submitted_count INTEGER;
  v_present_count INTEGER := 0;
  v_absent_count INTEGER := 0;
  v_rec RECORD;
  v_record_id UUID;
  v_student RECORD;
  v_parent_id UUID;
  v_parent_phone TEXT;
  v_has_linked_parent BOOLEAN;
  v_msg_body TEXT;
  v_date_label TEXT;
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role NOT IN ('admin', 'tutor') THEN
    RAISE EXCEPTION 'Unauthorized: admin or assigned teacher access required';
  END IF;

  IF p_attendance_date IS NULL THEN
    RAISE EXCEPTION 'Attendance date is required';
  END IF;

  IF p_records IS NULL OR jsonb_typeof(p_records) <> 'array' THEN
    RAISE EXCEPTION 'Attendance records must be a valid array';
  END IF;

  -- Lock batch row and verify institute ownership
  SELECT b.id, b.name, b.status, b.subject_id, i.name AS inst_name
  INTO v_batch
  FROM public.batches b
  JOIN public.institutes i ON i.id = b.institute_id
  WHERE b.id = p_batch_id
    AND b.institute_id = v_institute_id
    AND b.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch not found in your institute';
  END IF;

  IF v_batch.status <> 'active' THEN
    RAISE EXCEPTION 'Cannot mark attendance for an inactive batch';
  END IF;

  -- If caller is a teacher, verify assignment to this specific batch
  IF v_role = 'tutor' AND NOT public.is_tutor_assigned_to_batch(p_batch_id) THEN
    RAISE EXCEPTION 'Unauthorized: you are not assigned to this batch';
  END IF;

  -- Prevent duplicate attendance for same batch & date
  IF EXISTS (
    SELECT 1 FROM public.attendance_sessions
    WHERE batch_id = p_batch_id
      AND attendance_date = p_attendance_date
  ) THEN
    RAISE EXCEPTION 'Attendance for this batch and date has already been submitted';
  END IF;

  SELECT name INTO v_subject_name
  FROM public.subjects
  WHERE id = v_batch.subject_id;

  v_institute_name := v_batch.inst_name;
  v_subject_name := COALESCE(v_subject_name, 'Class');
  v_date_label := to_char(p_attendance_date, 'DD Mon YYYY');

  -- Verify enrolled student count matches submitted unique student records
  SELECT COUNT(*) INTO v_enrolled_count
  FROM public.batch_students bs
  JOIN public.students s ON s.id = bs.student_id
  WHERE bs.batch_id = p_batch_id
    AND bs.institute_id = v_institute_id
    AND bs.status = 'active'
    AND s.deleted_at IS NULL
    AND s.status <> 'archived';

  IF v_enrolled_count = 0 THEN
    RAISE EXCEPTION 'Cannot submit attendance for a batch with no enrolled students';
  END IF;

  SELECT COUNT(DISTINCT (elem ->> 'student_id')::UUID) INTO v_submitted_count
  FROM jsonb_array_elements(p_records) AS elem
  WHERE (elem ->> 'status') IN ('present', 'absent');

  IF v_submitted_count <> v_enrolled_count THEN
    RAISE EXCEPTION 'Every enrolled student (%) must have a valid Present or Absent status (received %)', v_enrolled_count, v_submitted_count;
  END IF;

  -- Verify all submitted student_ids are actually enrolled in this batch
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_records) AS elem
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.batch_students bs
      JOIN public.students s ON s.id = bs.student_id
      WHERE bs.batch_id = p_batch_id
        AND bs.institute_id = v_institute_id
        AND bs.status = 'active'
        AND s.id = (elem ->> 'student_id')::UUID
        AND s.deleted_at IS NULL
        AND s.status <> 'archived'
    )
  ) THEN
    RAISE EXCEPTION 'One or more students are not actively enrolled in this batch';
  END IF;

  -- Create attendance session
  INSERT INTO public.attendance_sessions (
    institute_id,
    batch_id,
    attendance_date,
    marked_by,
    status,
    submitted_at
  )
  VALUES (
    v_institute_id,
    p_batch_id,
    p_attendance_date,
    v_actor_id,
    'submitted',
    NOW()
  )
  RETURNING id INTO v_session_id;

  -- Insert attendance records and queue parent notification logs
  FOR v_rec IN
    SELECT DISTINCT ON ((elem ->> 'student_id')::UUID)
      (elem ->> 'student_id')::UUID AS student_id,
      (elem ->> 'status')::public.attendance_status AS att_status,
      NULLIF(trim(COALESCE(elem ->> 'remarks', '')), '') AS remarks
    FROM jsonb_array_elements(p_records) AS elem
  LOOP
    IF v_rec.att_status = 'present' THEN
      v_present_count := v_present_count + 1;
    ELSE
      v_absent_count := v_absent_count + 1;
    END IF;

    INSERT INTO public.attendance_records (
      institute_id,
      attendance_session_id,
      student_id,
      status,
      remarks
    )
    VALUES (
      v_institute_id,
      v_session_id,
      v_rec.student_id,
      v_rec.att_status,
      v_rec.remarks
    )
    RETURNING id INTO v_record_id;

    SELECT id, full_name, parent_phone
    INTO v_student
    FROM public.students
    WHERE id = v_rec.student_id;

    IF v_rec.att_status = 'present' THEN
      v_msg_body := format(
        'Dear Parent, your child %s is marked PRESENT for %s at %s on %s. – %s',
        v_student.full_name,
        v_batch.name,
        v_institute_name,
        v_date_label,
        v_institute_name
      );
    ELSE
      v_msg_body := format(
        'Dear Parent, your child %s is marked ABSENT for %s at %s on %s. If this is unexpected, please contact the institute. – %s',
        v_student.full_name,
        v_batch.name,
        v_institute_name,
        v_date_label,
        v_institute_name
      );
    END IF;

    v_has_linked_parent := FALSE;

    -- Insert notification logs for linked parents (deduplicated by phone per record)
    FOR v_parent_id, v_parent_phone IN
      SELECT DISTINCT ON (COALESCE(NULLIF(trim(p.phone), ''), p.id::text))
        p.id,
        NULLIF(trim(p.phone), '')
      FROM public.parent_student_links psl
      JOIN public.parents p ON p.id = psl.parent_id
      WHERE psl.student_id = v_rec.student_id
        AND psl.institute_id = v_institute_id
        AND p.deleted_at IS NULL
      ORDER BY COALESCE(NULLIF(trim(p.phone), ''), p.id::text), psl.is_primary DESC
    LOOP
      v_has_linked_parent := TRUE;
      INSERT INTO public.parent_notification_logs (
        institute_id,
        attendance_session_id,
        attendance_record_id,
        student_id,
        parent_id,
        phone_number,
        channel,
        message_type,
        message_body,
        delivery_status
      )
      VALUES (
        v_institute_id,
        v_session_id,
        v_record_id,
        v_rec.student_id,
        v_parent_id,
        v_parent_phone,
        p_channel,
        v_rec.att_status,
        v_msg_body,
        CASE WHEN v_parent_phone IS NULL THEN 'no_parent_contact'::public.notification_delivery_status ELSE 'pending'::public.notification_delivery_status END
      )
      ON CONFLICT DO NOTHING;
    END LOOP;

    -- Fallback to students.parent_phone if no parent_student_links exist
    IF NOT v_has_linked_parent THEN
      v_parent_phone := NULLIF(trim(COALESCE(v_student.parent_phone, '')), '');
      INSERT INTO public.parent_notification_logs (
        institute_id,
        attendance_session_id,
        attendance_record_id,
        student_id,
        parent_id,
        phone_number,
        channel,
        message_type,
        message_body,
        delivery_status
      )
      VALUES (
        v_institute_id,
        v_session_id,
        v_record_id,
        v_rec.student_id,
        NULL,
        v_parent_phone,
        p_channel,
        v_rec.att_status,
        v_msg_body,
        CASE WHEN v_parent_phone IS NULL THEN 'no_parent_contact'::public.notification_delivery_status ELSE 'pending'::public.notification_delivery_status END
      )
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  INSERT INTO public.audit_logs (institute_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_institute_id,
    v_actor_id,
    'attendance.submitted',
    'attendance_sessions',
    v_session_id,
    jsonb_build_object(
      'batch_id', p_batch_id,
      'attendance_date', p_attendance_date,
      'total_students', v_enrolled_count,
      'present_count', v_present_count,
      'absent_count', v_absent_count
    )
  );

  RETURN jsonb_build_object(
    'session_id', v_session_id,
    'total_students', v_enrolled_count,
    'present_count', v_present_count,
    'absent_count', v_absent_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_batch_attendance(UUID, DATE, JSONB, public.notification_channel) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_batch_attendance(UUID, DATE, JSONB, public.notification_channel) TO authenticated;

-- 8. Server-side Notification Dispatch Helpers (never expose raw phones to teacher browser)
CREATE OR REPLACE FUNCTION public.get_notifications_for_dispatch(
  p_session_id UUID,
  p_log_id UUID DEFAULT NULL
)
RETURNS TABLE (
  log_id UUID,
  phone_number TEXT,
  channel public.notification_channel,
  message_type public.attendance_status,
  message_body TEXT,
  student_name TEXT,
  batch_name TEXT,
  subject_name TEXT,
  institute_name TEXT,
  attendance_date TEXT,
  last_attempt_at TIMESTAMPTZ,
  delivery_status public.notification_delivery_status
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_institute_id UUID := public.auth_institute_id();
  v_role public.user_role := public.auth_user_role();
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role NOT IN ('admin', 'tutor') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF NOT public.can_access_attendance_session(p_session_id) THEN
    RAISE EXCEPTION 'Unauthorized access to attendance session';
  END IF;

  RETURN QUERY
  SELECT
    pnl.id AS log_id,
    pnl.phone_number,
    pnl.channel,
    pnl.message_type,
    pnl.message_body,
    st.full_name AS student_name,
    b.name AS batch_name,
    COALESCE(sub.name, 'Class') AS subject_name,
    i.name AS institute_name,
    to_char(s.attendance_date, 'DD Mon YYYY') AS attendance_date,
    pnl.last_attempt_at,
    pnl.delivery_status
  FROM public.parent_notification_logs pnl
  JOIN public.attendance_sessions s ON s.id = pnl.attendance_session_id
  JOIN public.batches b ON b.id = s.batch_id
  JOIN public.institutes i ON i.id = s.institute_id
  JOIN public.students st ON st.id = pnl.student_id
  LEFT JOIN public.subjects sub ON sub.id = b.subject_id
  WHERE pnl.attendance_session_id = p_session_id
    AND pnl.institute_id = v_institute_id
    AND (p_log_id IS NULL OR pnl.id = p_log_id)
    AND pnl.delivery_status IN ('pending', 'failed', 'provider_not_configured');
END;
$$;

CREATE OR REPLACE FUNCTION public.record_notification_dispatch_result(
  p_log_id UUID,
  p_status public.notification_delivery_status,
  p_provider_name TEXT DEFAULT NULL,
  p_provider_message_id TEXT DEFAULT NULL,
  p_error_message TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_institute_id UUID := public.auth_institute_id();
  v_session_id UUID;
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT attendance_session_id INTO v_session_id
  FROM public.parent_notification_logs
  WHERE id = p_log_id
    AND institute_id = v_institute_id;

  IF NOT FOUND OR NOT public.can_access_attendance_session(v_session_id) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  UPDATE public.parent_notification_logs
  SET
    delivery_status = p_status,
    provider_name = COALESCE(p_provider_name, provider_name),
    provider_message_id = COALESCE(p_provider_message_id, provider_message_id),
    error_message = p_error_message,
    attempt_count = attempt_count + 1,
    last_attempt_at = NOW(),
    sent_at = CASE WHEN p_status IN ('sent', 'delivered') THEN COALESCE(sent_at, NOW()) ELSE sent_at END,
    delivered_at = CASE WHEN p_status = 'delivered' THEN COALESCE(delivered_at, NOW()) ELSE delivered_at END
  WHERE id = p_log_id
    AND institute_id = v_institute_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_notifications_for_dispatch(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_notification_dispatch_result(UUID, public.notification_delivery_status, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_notifications_for_dispatch(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_notification_dispatch_result(UUID, public.notification_delivery_status, TEXT, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
