-- ============================================================================
-- Link Batches to Academic Classes (Academic Class -> Batches -> Students)
-- ============================================================================

-- 1. Add nullable class_id on public.batches (preserves all existing batches)
ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_batches_institute_class
  ON public.batches(institute_id, class_id)
  WHERE deleted_at IS NULL;

-- 2. Trigger to enforce batch.class_id belongs to the exact same institute_id
CREATE OR REPLACE FUNCTION public.enforce_batch_class_same_institute()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_class_institute UUID;
BEGIN
  IF NEW.class_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT institute_id INTO v_class_institute
  FROM public.classes
  WHERE id = NEW.class_id
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected academic class does not exist';
  END IF;

  IF v_class_institute <> NEW.institute_id THEN
    RAISE EXCEPTION 'Cross-institute class assignment is not permitted';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_batches_class_same_institute ON public.batches;
CREATE TRIGGER trg_batches_class_same_institute
  BEFORE INSERT OR UPDATE OF class_id, institute_id ON public.batches
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_batch_class_same_institute();

NOTIFY pgrst, 'reload schema';
