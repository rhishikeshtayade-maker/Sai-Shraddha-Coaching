-- ============================================================================
-- Phase 1 Core Schema: Institutes, Profiles, Audit Logs & RLS
-- Coaching Institute Management System
-- ============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- Enums
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM ('admin', 'parent', 'student');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'institute_status') THEN
    CREATE TYPE public.institute_status AS ENUM ('active', 'suspended');
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- Updated-At Trigger Function
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. Institutes Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.institutes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  phone TEXT,
  email TEXT,
  address TEXT,
  city TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  currency TEXT NOT NULL DEFAULT 'INR',
  academic_year TEXT NOT NULL DEFAULT '2026-2027',
  status public.institute_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_institutes_owner_id ON public.institutes(owner_id);
CREATE INDEX IF NOT EXISTS idx_institutes_status ON public.institutes(status) WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_institutes_updated_at ON public.institutes;
CREATE TRIGGER trg_institutes_updated_at
  BEFORE UPDATE ON public.institutes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Profiles Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  institute_id UUID REFERENCES public.institutes(id) ON DELETE SET NULL,
  role public.user_role NOT NULL DEFAULT 'admin',
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT,
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_institute_id ON public.profiles(institute_id);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Audit Logs Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID REFERENCES public.institutes(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_institute_created
  ON public.audit_logs(institute_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id
  ON public.audit_logs(actor_id);

-- ----------------------------------------------------------------------------
-- 4. Auth Trigger: Auto-create profile on signup
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    NEW.raw_user_meta_data ->> 'phone',
    'admin'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 5. RLS Helper Functions (SECURITY DEFINER to prevent recursion)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_institute_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT institute_id FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.auth_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

-- ----------------------------------------------------------------------------
-- 6. Atomic Institute Onboarding RPC
-- Creates institute, links current user as admin, and records audit log.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_institute_onboarding(
  p_name TEXT,
  p_slug TEXT,
  p_phone TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_timezone TEXT DEFAULT 'Asia/Kolkata',
  p_academic_year TEXT DEFAULT '2026-2027'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing_institute UUID;
  v_institute_id UUID;
  v_clean_slug TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT institute_id INTO v_existing_institute
  FROM public.profiles
  WHERE id = v_user_id;

  IF v_existing_institute IS NOT NULL THEN
    RAISE EXCEPTION 'User already belongs to an institute';
  END IF;

  v_clean_slug := lower(regexp_replace(trim(p_slug), '[^a-z0-9-]+', '-', 'g'));
  v_clean_slug := trim(both '-' from v_clean_slug);

  IF char_length(v_clean_slug) < 2 THEN
    v_clean_slug := 'institute-' || substr(replace(v_user_id::text, '-', ''), 1, 8);
  END IF;

  -- Ensure unique slug if collision occurs
  IF EXISTS (SELECT 1 FROM public.institutes WHERE slug = v_clean_slug) THEN
    v_clean_slug := v_clean_slug || '-' || substr(gen_random_uuid()::text, 1, 6);
  END IF;

  INSERT INTO public.institutes (
    owner_id,
    name,
    slug,
    phone,
    email,
    address,
    city,
    timezone,
    academic_year
  )
  VALUES (
    v_user_id,
    trim(p_name),
    v_clean_slug,
    NULLIF(trim(COALESCE(p_phone, '')), ''),
    NULLIF(trim(COALESCE(p_email, '')), ''),
    NULLIF(trim(COALESCE(p_address, '')), ''),
    NULLIF(trim(COALESCE(p_city, '')), ''),
    COALESCE(NULLIF(trim(COALESCE(p_timezone, '')), ''), 'Asia/Kolkata'),
    COALESCE(NULLIF(trim(COALESCE(p_academic_year, '')), ''), '2026-2027')
  )
  RETURNING id INTO v_institute_id;

  UPDATE public.profiles
  SET institute_id = v_institute_id,
      role = 'admin'
  WHERE id = v_user_id;

  INSERT INTO public.audit_logs (institute_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_institute_id,
    v_user_id,
    'institute.created',
    'institutes',
    v_institute_id,
    jsonb_build_object('name', trim(p_name), 'slug', v_clean_slug)
  );

  RETURN v_institute_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. Row Level Security (RLS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.institutes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Institutes Policies
DROP POLICY IF EXISTS "Users can view their own institute" ON public.institutes;
CREATE POLICY "Users can view their own institute"
  ON public.institutes
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND (id = public.auth_institute_id() OR owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Admins can update their own institute" ON public.institutes;
CREATE POLICY "Admins can update their own institute"
  ON public.institutes
  FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  )
  WITH CHECK (
    id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  );

-- Profiles Policies
DROP POLICY IF EXISTS "Users can view profiles in their institute or self" ON public.profiles;
CREATE POLICY "Users can view profiles in their institute or self"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR (
      institute_id IS NOT NULL
      AND institute_id = public.auth_institute_id()
      AND public.auth_user_role() = 'admin'
    )
  );

DROP POLICY IF EXISTS "Users can update their own basic profile" ON public.profiles;
CREATE POLICY "Users can update their own basic profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role = public.auth_user_role()
    AND institute_id IS NOT DISTINCT FROM public.auth_institute_id()
  );

-- Audit Logs Policies
DROP POLICY IF EXISTS "Admins can view institute audit logs" ON public.audit_logs;
CREATE POLICY "Admins can view institute audit logs"
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  );

DROP POLICY IF EXISTS "Admins can insert institute audit logs" ON public.audit_logs;
CREATE POLICY "Admins can insert institute audit logs"
  ON public.audit_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND actor_id = auth.uid()
    AND public.auth_user_role() = 'admin'
  );
