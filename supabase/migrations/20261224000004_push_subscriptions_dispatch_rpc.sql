-- ============================================================================
-- Additive Migration: Institute-Scoped Push Subscription Dispatch RPC
-- ============================================================================
-- Allows active institute admins and tutors to fetch Web Push endpoints for
-- specific users strictly within their OWN institute_id so attendance, fee,
-- and test-result notifications can trigger lock-screen alerts without
-- requiring SUPABASE_SERVICE_ROLE_KEY or broadening push_subscriptions SELECT.
--
-- Safety:
--   - Additive only. Does NOT modify or drop any existing tables.
--   - Rejects callers who are not active 'admin' or 'tutor' in an institute.
--   - Never returns subscriptions belonging to another institute.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_institute_push_subscriptions_for_users(
  p_user_ids UUID[]
)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  endpoint TEXT,
  p256dh TEXT,
  auth TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role public.user_role;
  v_caller_active BOOLEAN;
  v_caller_institute_id UUID;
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

  IF p_user_ids IS NULL OR array_length(p_user_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    ps.id,
    ps.user_id,
    ps.endpoint,
    ps.p256dh,
    ps.auth
  FROM public.push_subscriptions ps
  WHERE ps.institute_id = v_caller_institute_id
    AND ps.user_id = ANY(p_user_ids);
END;
$$;

REVOKE ALL ON FUNCTION public.get_institute_push_subscriptions_for_users(UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_institute_push_subscriptions_for_users(UUID[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
