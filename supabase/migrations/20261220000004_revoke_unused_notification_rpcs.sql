-- ============================================================================
-- Forward-only Least-Privilege Hardening: Revoke Unused Notification RPCs
-- (Prepared — Do Not Auto-Execute)
--
-- Rationale:
--   - `get_notifications_for_dispatch` and `record_notification_dispatch_result`
--     (from `20261201000012_attendance_and_notifications.sql`) are not called
--     by any Next.js route, server action, RLS policy, trigger, or function.
--   - Live production grants EXECUTE to `authenticated` and `postgres` (not
--     `service_role`). Because no notification worker is deployed, we revoke
--     EXECUTE from PUBLIC, anon, and authenticated while retaining `postgres`
--     access only (do not grant unnecessary `service_role` privileges).
-- ============================================================================

REVOKE ALL ON FUNCTION public.get_notifications_for_dispatch(UUID, UUID)
  FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.record_notification_dispatch_result(
  UUID,
  public.notification_delivery_status,
  TEXT,
  TEXT,
  TEXT
) FROM PUBLIC, anon, authenticated;
