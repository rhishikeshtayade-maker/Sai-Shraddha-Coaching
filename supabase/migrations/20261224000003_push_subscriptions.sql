-- ============================================================================
-- Additive Migration: PWA Web Push Subscriptions (Prepared — Do Not Auto-Run)
-- ============================================================================
-- Stores optional browser Web Push subscriptions for lock-screen alerts on
-- student devices using standard VAPID Web Push (100% free, zero paid APIs).
--
-- Safety:
--   - Additive only. Does NOT modify or drop any existing tables.
--   - RLS strictly scopes SELECT, INSERT, UPDATE, and DELETE to auth.uid() = user_id.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL CHECK (char_length(trim(endpoint)) >= 10),
  p256dh TEXT NOT NULL CHECK (char_length(trim(p256dh)) >= 1),
  auth TEXT NOT NULL CHECK (char_length(trim(auth)) >= 1),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_push_subscriptions_user_endpoint UNIQUE (user_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id
  ON public.push_subscriptions(user_id);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_institute_user
  ON public.push_subscriptions(institute_id, user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users select own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users select own push subscriptions"
  ON public.push_subscriptions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users insert own push subscriptions"
  ON public.push_subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND institute_id = public.auth_institute_id()
  );

DROP POLICY IF EXISTS "Users update own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users update own push subscriptions"
  ON public.push_subscriptions
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND institute_id = public.auth_institute_id()
  );

DROP POLICY IF EXISTS "Users delete own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users delete own push subscriptions"
  ON public.push_subscriptions
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.push_subscriptions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO authenticated;

NOTIFY pgrst, 'reload schema';
