-- ============================================================================
-- Additive Migration: Notifications Insert RLS & Deduplicated Dispatch RPC
-- ============================================================================
-- Fixes error 42501 when admins/tutors call upsert(..., ignoreDuplicates: true)
-- on public.notifications for student recipients (whose rows admins/tutors
-- cannot SELECT under the private recipient_profile_id = auth.uid() policy).
--
-- Safety:
--   - Additive only. Does NOT broaden SELECT/UPDATE on private student rows.
--   - Only active 'admin' or 'tutor' users can call the RPC, and every row is
--     forced to institute_id = caller's institute_id.
--   - ON CONFLICT (recipient_profile_id, dedupe_key) DO NOTHING prevents spam.
-- ============================================================================

DROP POLICY IF EXISTS "Admins and tutors insert institute notifications" ON public.notifications;
CREATE POLICY "Admins and tutors insert institute notifications"
  ON public.notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() IN ('admin', 'tutor')
  );

CREATE OR REPLACE FUNCTION public.insert_institute_notifications(
  p_rows JSONB
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role public.user_role;
  v_caller_active BOOLEAN;
  v_caller_institute_id UUID;
  v_inserted_count INTEGER := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT p.role, p.is_active, p.institute_id
  INTO v_caller_role, v_caller_active, v_caller_institute_id
  FROM public.profiles p
  WHERE p.id = v_caller_id;

  IF v_caller_role NOT IN ('admin', 'tutor')
     OR v_caller_active IS DISTINCT FROM TRUE
     OR v_caller_institute_id IS NULL THEN
    RAISE EXCEPTION 'Staff authorization required';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RETURN 0;
  END IF;

  WITH inserted AS (
    INSERT INTO public.notifications (
      institute_id,
      recipient_profile_id,
      type,
      title,
      message,
      link_url,
      dedupe_key,
      metadata
    )
    SELECT
      v_caller_institute_id,
      (elem->>'recipient_profile_id')::UUID,
      COALESCE(NULLIF(trim(elem->>'type'), ''), 'general'),
      trim(elem->>'title'),
      trim(elem->>'message'),
      COALESCE(NULLIF(trim(elem->>'link_url'), ''), '/student/dashboard'),
      NULLIF(trim(elem->>'dedupe_key'), ''),
      COALESCE(elem->'metadata', '{}'::jsonb)
    FROM jsonb_array_elements(p_rows) AS elem
    INNER JOIN public.profiles rp
      ON rp.id = (elem->>'recipient_profile_id')::UUID
     AND rp.institute_id = v_caller_institute_id
    WHERE NULLIF(trim(elem->>'title'), '') IS NOT NULL
      AND NULLIF(trim(elem->>'message'), '') IS NOT NULL
    ON CONFLICT (recipient_profile_id, dedupe_key) DO NOTHING
    RETURNING 1
  )
  SELECT COUNT(*)::INTEGER INTO v_inserted_count FROM inserted;

  RETURN v_inserted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.insert_institute_notifications(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.insert_institute_notifications(JSONB) TO authenticated;

NOTIFY pgrst, 'reload schema';
