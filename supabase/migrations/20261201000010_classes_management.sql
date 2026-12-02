-- ============================================================================
-- Class-wise Student Management: classes & class_students with Strict RLS
-- ============================================================================

-- 1. Academic Classes Table
CREATE TABLE IF NOT EXISTS public.classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 1),
  section TEXT,
  academic_year TEXT NOT NULL DEFAULT '2026-2027',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_classes_institute_name_section_year
  ON public.classes(
    institute_id,
    lower(trim(name)),
    COALESCE(lower(trim(section)), ''),
    lower(trim(academic_year))
  )
  WHERE deleted_at IS NULL AND status <> 'archived';

CREATE INDEX IF NOT EXISTS idx_classes_institute_status
  ON public.classes(institute_id, status)
  WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_classes_updated_at ON public.classes;
CREATE TRIGGER trg_classes_updated_at
  BEFORE UPDATE ON public.classes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. Class-Students Membership Table
-- Enforces at most ONE active academic class per student per academic_year
-- without affecting batch_students enrollments.
CREATE TABLE IF NOT EXISTS public.class_students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  academic_year TEXT NOT NULL,
  status public.enrollment_status NOT NULL DEFAULT 'active',
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (class_id, student_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_class_students_one_per_year
  ON public.class_students(institute_id, student_id, lower(trim(academic_year)))
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_class_students_class_active
  ON public.class_students(class_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_class_students_student_active
  ON public.class_students(student_id)
  WHERE status = 'active';

DROP TRIGGER IF EXISTS trg_class_students_updated_at ON public.class_students;
CREATE TRIGGER trg_class_students_updated_at
  BEFORE UPDATE ON public.class_students
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Row Level Security (RLS)
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_students ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage institute classes" ON public.classes;
CREATE POLICY "Admins manage institute classes"
  ON public.classes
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

DROP POLICY IF EXISTS "Admins manage institute class_students" ON public.class_students;
CREATE POLICY "Admins manage institute class_students"
  ON public.class_students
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

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.classes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.class_students TO authenticated;

NOTIFY pgrst, 'reload schema';
