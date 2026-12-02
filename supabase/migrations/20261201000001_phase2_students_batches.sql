-- ============================================================================
-- Phase 2 Schema: Students, Parents, Parent-Student Links, Subjects, Batches,
-- Batch-Students, Atomic RPCs, and Strict Institute-Scoped RLS
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'student_status') THEN
    CREATE TYPE public.student_status AS ENUM ('active', 'inactive', 'archived');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'batch_status') THEN
    CREATE TYPE public.batch_status AS ENUM ('active', 'inactive');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enrollment_status') THEN
    CREATE TYPE public.enrollment_status AS ENUM ('active', 'removed');
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Subjects Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 1),
  code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_subjects_institute_name
  ON public.subjects(institute_id, lower(trim(name)))
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_subjects_institute_id
  ON public.subjects(institute_id)
  WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_subjects_updated_at ON public.subjects;
CREATE TRIGGER trg_subjects_updated_at
  BEFORE UPDATE ON public.subjects
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Parents Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.parents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  phone TEXT NOT NULL CHECK (char_length(trim(phone)) >= 7),
  email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_parents_institute_phone
  ON public.parents(institute_id, phone)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_parents_institute_id
  ON public.parents(institute_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_parents_profile_id
  ON public.parents(profile_id)
  WHERE profile_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_parents_updated_at ON public.parents;
CREATE TRIGGER trg_parents_updated_at
  BEFORE UPDATE ON public.parents
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Student Code Counter (Atomic per-institute sequential IDs)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.institute_counters (
  institute_id UUID PRIMARY KEY REFERENCES public.institutes(id) ON DELETE CASCADE,
  student_seq INTEGER NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION public.next_student_code(p_institute_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq INTEGER;
  v_year TEXT;
BEGIN
  INSERT INTO public.institute_counters (institute_id, student_seq)
  VALUES (p_institute_id, 1)
  ON CONFLICT (institute_id)
  DO UPDATE SET student_seq = public.institute_counters.student_seq + 1
  RETURNING student_seq INTO v_seq;

  v_year := to_char(NOW(), 'YYYY');
  RETURN 'STU-' || v_year || '-' || lpad(v_seq::text, 4, '0');
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Students Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  student_code TEXT NOT NULL,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  class_grade TEXT NOT NULL CHECK (char_length(trim(class_grade)) >= 1),
  school TEXT,
  student_phone TEXT,
  parent_name TEXT NOT NULL CHECK (char_length(trim(parent_name)) >= 2),
  parent_phone TEXT NOT NULL CHECK (char_length(trim(parent_phone)) >= 7),
  parent_email TEXT,
  address TEXT,
  admission_date DATE NOT NULL DEFAULT CURRENT_DATE,
  photo_url TEXT,
  notes TEXT,
  status public.student_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_students_institute_code
  ON public.students(institute_id, student_code);

CREATE UNIQUE INDEX IF NOT EXISTS uq_students_prevent_duplicate_active
  ON public.students(institute_id, lower(trim(full_name)), parent_phone)
  WHERE status <> 'archived' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_students_institute_status
  ON public.students(institute_id, status)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_students_institute_class
  ON public.students(institute_id, class_grade)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_students_parent_phone
  ON public.students(institute_id, parent_phone)
  WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_students_updated_at ON public.students;
CREATE TRIGGER trg_students_updated_at
  BEFORE UPDATE ON public.students
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Parent-Student Links Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.parent_student_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  parent_id UUID NOT NULL REFERENCES public.parents(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL DEFAULT 'guardian',
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (parent_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_parent_student_links_student
  ON public.parent_student_links(student_id);

CREATE INDEX IF NOT EXISTS idx_parent_student_links_parent
  ON public.parent_student_links(parent_id);

-- ----------------------------------------------------------------------------
-- 6. Batches Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  class_grade TEXT NOT NULL CHECK (char_length(trim(class_grade)) >= 1),
  days_of_week TEXT[] NOT NULL CHECK (
    array_length(days_of_week, 1) >= 1
    AND days_of_week <@ ARRAY['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']::TEXT[]
  ),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  room TEXT,
  capacity INTEGER CHECK (capacity IS NULL OR capacity > 0),
  status public.batch_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT chk_batches_time_order CHECK (end_time > start_time)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_batches_institute_name
  ON public.batches(institute_id, lower(trim(name)))
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_batches_institute_status
  ON public.batches(institute_id, status)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_batches_subject_id
  ON public.batches(subject_id);

DROP TRIGGER IF EXISTS trg_batches_updated_at ON public.batches;
CREATE TRIGGER trg_batches_updated_at
  BEFORE UPDATE ON public.batches
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. Batch-Students Table (Many-to-Many: student can join multiple batches)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.batch_students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  enrolled_at DATE NOT NULL DEFAULT CURRENT_DATE,
  status public.enrollment_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (batch_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_batch_students_batch_active
  ON public.batch_students(batch_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_batch_students_student_active
  ON public.batch_students(student_id)
  WHERE status = 'active';

DROP TRIGGER IF EXISTS trg_batch_students_updated_at ON public.batch_students;
CREATE TRIGGER trg_batch_students_updated_at
  BEFORE UPDATE ON public.batch_students
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. Atomic Transaction RPCs
-- ----------------------------------------------------------------------------

-- Create student + parent + link + audit log atomically
CREATE OR REPLACE FUNCTION public.create_student_with_parent(
  p_full_name TEXT,
  p_class_grade TEXT,
  p_parent_name TEXT,
  p_parent_phone TEXT,
  p_admission_date DATE,
  p_school TEXT DEFAULT NULL,
  p_student_phone TEXT DEFAULT NULL,
  p_parent_email TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_photo_url TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_status public.student_status DEFAULT 'active'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_institute_id UUID := public.auth_institute_id();
  v_role public.user_role := public.auth_user_role();
  v_student_code TEXT;
  v_student_id UUID;
  v_parent_id UUID;
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: admin institute access required';
  END IF;

  v_student_code := public.next_student_code(v_institute_id);

  INSERT INTO public.students (
    institute_id,
    student_code,
    full_name,
    class_grade,
    school,
    student_phone,
    parent_name,
    parent_phone,
    parent_email,
    address,
    admission_date,
    photo_url,
    notes,
    status
  )
  VALUES (
    v_institute_id,
    v_student_code,
    trim(p_full_name),
    trim(p_class_grade),
    NULLIF(trim(COALESCE(p_school, '')), ''),
    NULLIF(trim(COALESCE(p_student_phone, '')), ''),
    trim(p_parent_name),
    trim(p_parent_phone),
    NULLIF(trim(COALESCE(p_parent_email, '')), ''),
    NULLIF(trim(COALESCE(p_address, '')), ''),
    p_admission_date,
    NULLIF(trim(COALESCE(p_photo_url, '')), ''),
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    p_status
  )
  RETURNING id INTO v_student_id;

  -- Upsert parent by (institute_id, phone)
  SELECT id INTO v_parent_id
  FROM public.parents
  WHERE institute_id = v_institute_id
    AND phone = trim(p_parent_phone)
    AND deleted_at IS NULL
  LIMIT 1;

  IF v_parent_id IS NULL THEN
    INSERT INTO public.parents (institute_id, full_name, phone, email)
    VALUES (
      v_institute_id,
      trim(p_parent_name),
      trim(p_parent_phone),
      NULLIF(trim(COALESCE(p_parent_email, '')), '')
    )
    RETURNING id INTO v_parent_id;
  ELSE
    UPDATE public.parents
    SET full_name = trim(p_parent_name),
        email = COALESCE(NULLIF(trim(COALESCE(p_parent_email, '')), ''), email)
    WHERE id = v_parent_id;
  END IF;

  INSERT INTO public.parent_student_links (institute_id, parent_id, student_id, is_primary)
  VALUES (v_institute_id, v_parent_id, v_student_id, TRUE)
  ON CONFLICT (parent_id, student_id) DO NOTHING;

  INSERT INTO public.audit_logs (institute_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_institute_id,
    v_actor_id,
    'student.created',
    'students',
    v_student_id,
    jsonb_build_object('student_code', v_student_code, 'full_name', trim(p_full_name))
  );

  RETURN v_student_id;
END;
$$;

-- Enroll student in batch with row-level lock & capacity check
CREATE OR REPLACE FUNCTION public.enroll_student_in_batch(
  p_batch_id UUID,
  p_student_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_institute_id UUID := public.auth_institute_id();
  v_role public.user_role := public.auth_user_role();
  v_capacity INTEGER;
  v_batch_status public.batch_status;
  v_student_status public.student_status;
  v_active_count INTEGER;
  v_enrollment_id UUID;
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: admin institute access required';
  END IF;

  -- Lock batch row for capacity check
  SELECT capacity, status INTO v_capacity, v_batch_status
  FROM public.batches
  WHERE id = p_batch_id
    AND institute_id = v_institute_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch not found';
  END IF;

  IF v_batch_status <> 'active' THEN
    RAISE EXCEPTION 'Cannot enroll students into an inactive batch';
  END IF;

  SELECT status INTO v_student_status
  FROM public.students
  WHERE id = p_student_id
    AND institute_id = v_institute_id
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found';
  END IF;

  IF v_student_status = 'archived' THEN
    RAISE EXCEPTION 'Cannot enroll an archived student';
  END IF;

  -- Check if already actively enrolled
  SELECT id INTO v_enrollment_id
  FROM public.batch_students
  WHERE batch_id = p_batch_id
    AND student_id = p_student_id
    AND status = 'active';

  IF v_enrollment_id IS NOT NULL THEN
    RAISE EXCEPTION 'Student is already enrolled in this batch';
  END IF;

  IF v_capacity IS NOT NULL THEN
    SELECT COUNT(*) INTO v_active_count
    FROM public.batch_students
    WHERE batch_id = p_batch_id
      AND status = 'active';

    IF v_active_count >= v_capacity THEN
      RAISE EXCEPTION 'Batch has reached maximum capacity (%)', v_capacity;
    END IF;
  END IF;

  INSERT INTO public.batch_students (institute_id, batch_id, student_id, status, enrolled_at)
  VALUES (v_institute_id, p_batch_id, p_student_id, 'active', CURRENT_DATE)
  ON CONFLICT (batch_id, student_id)
  DO UPDATE SET status = 'active', enrolled_at = CURRENT_DATE
  RETURNING id INTO v_enrollment_id;

  INSERT INTO public.audit_logs (institute_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_institute_id,
    v_actor_id,
    'batch.student_enrolled',
    'batch_students',
    v_enrollment_id,
    jsonb_build_object('batch_id', p_batch_id, 'student_id', p_student_id)
  );

  RETURN v_enrollment_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. Row Level Security (RLS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parent_student_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batch_students ENABLE ROW LEVEL SECURITY;

-- Subjects RLS
DROP POLICY IF EXISTS "Admins manage institute subjects" ON public.subjects;
CREATE POLICY "Admins manage institute subjects"
  ON public.subjects
  FOR ALL
  TO authenticated
  USING (
    deleted_at IS NULL
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  )
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  );

-- Parents RLS
DROP POLICY IF EXISTS "Admins manage institute parents" ON public.parents;
CREATE POLICY "Admins manage institute parents"
  ON public.parents
  FOR ALL
  TO authenticated
  USING (
    deleted_at IS NULL
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  )
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  );

-- Students RLS
DROP POLICY IF EXISTS "Admins manage institute students" ON public.students;
CREATE POLICY "Admins manage institute students"
  ON public.students
  FOR ALL
  TO authenticated
  USING (
    deleted_at IS NULL
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  )
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  );

-- Parent-Student Links RLS
DROP POLICY IF EXISTS "Admins manage institute parent_student_links" ON public.parent_student_links;
CREATE POLICY "Admins manage institute parent_student_links"
  ON public.parent_student_links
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

-- Batches RLS
DROP POLICY IF EXISTS "Admins manage institute batches" ON public.batches;
CREATE POLICY "Admins manage institute batches"
  ON public.batches
  FOR ALL
  TO authenticated
  USING (
    deleted_at IS NULL
    AND institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  )
  WITH CHECK (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'admin'
  );

-- Batch-Students RLS
DROP POLICY IF EXISTS "Admins manage institute batch_students" ON public.batch_students;
CREATE POLICY "Admins manage institute batch_students"
  ON public.batch_students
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
