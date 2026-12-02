-- ============================================================================
-- Step 1 of 2: Extend public.user_role Enum
-- ============================================================================
-- PostgreSQL requires new enum values to be committed in their own transaction
-- before any table constraint, function, or RLS policy references them.
-- Run this file FIRST in Supabase SQL Editor, then run:
--   20261201000005_multi_user_roles_and_provisioning.sql
-- ============================================================================

ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'pending';
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'tutor';
