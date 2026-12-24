-- ============================================================================
-- Additive Migration: In-App Notifications Table (Prepared — Do Not Auto-Run)
-- ============================================================================
-- Supports in-app attendance notifications (`present`, `absent`, `late`, `excused`)
-- for students with linked auth profiles (`students.profile_id`).
--
-- Safety:
--   - Additive only. Does NOT drop or alter `parents`, `parent_student_links`,
--     or `parent_notification_logs`.
--   - RLS enabled: recipients can SELECT/UPDATE only their own rows; active
--     admins/tutors can INSERT notifications within their own institute.
--   - Unique constraint on (recipient_profile_id, dedupe_key) prevents
--     duplicate spam on re-saves while allowing the same `dedupe_key`
--     ("att:<sessionId>:<status>") across different students in a session.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  recipient_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'attendance',
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 1),
  message TEXT NOT NULL CHECK (char_length(trim(message)) >= 1),
  link_url TEXT DEFAULT '/student/attendance',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_notifications_recipient_dedupe
    UNIQUE (recipient_profile_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread_created
  ON public.notifications(recipient_profile_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_institute_created
  ON public.notifications(institute_id, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
CREATE POLICY "Users read own notifications"
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (
    recipient_profile_id = auth.uid()
    AND institute_id = public.auth_institute_id()
  );

DROP POLICY IF EXISTS "Users mark own notifications read" ON public.notifications;
CREATE POLICY "Users mark own notifications read"
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (
    recipient_profile_id = auth.uid()
    AND institute_id = public.auth_institute_id()
  )
  WITH CHECK (
    recipient_profile_id = auth.uid()
    AND institute_id = public.auth_institute_id()
  );

DROP POLICY IF EXISTS "Admins and tutors insert institute notifications" ON public.notifications;
CREATE POLICY "Admins and tutors insert institute notifications"
  ON public.notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() IN ('admin', 'tutor')
  );

REVOKE ALL ON TABLE public.notifications FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.notifications TO authenticated;

NOTIFY pgrst, 'reload schema';
