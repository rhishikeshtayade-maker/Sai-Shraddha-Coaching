-- ============================================================================
-- Phase 5: Fees & Payments Module (Admin-only recording, Flexible Structures,
-- Installments, Partial Payments, PDF Receipts, Audit Logs, Student Retention)
-- ============================================================================

-- 1. Enums
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fee_frequency') THEN
    CREATE TYPE public.fee_frequency AS ENUM (
      'monthly',
      'quarterly',
      'half_yearly',
      'annual',
      'one_time',
      'custom'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fee_account_status') THEN
    CREATE TYPE public.fee_account_status AS ENUM (
      'active',
      'partially_paid',
      'paid',
      'cancelled'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'installment_status') THEN
    CREATE TYPE public.installment_status AS ENUM (
      'pending',
      'partial',
      'paid',
      'overdue',
      'cancelled'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_method') THEN
    CREATE TYPE public.payment_method AS ENUM (
      'cash',
      'upi',
      'bank_transfer',
      'cheque',
      'other'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_status') THEN
    CREATE TYPE public.payment_status AS ENUM (
      'confirmed',
      'reversed',
      'corrected'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'adjustment_type') THEN
    CREATE TYPE public.adjustment_type AS ENUM (
      'discount',
      'waiver',
      'penalty',
      'reversal',
      'refund',
      'correction'
    );
  END IF;
END $$;

-- 2. Fee Settings (per-institute receipt numbering & defaults)
CREATE TABLE IF NOT EXISTS public.fee_settings (
  institute_id UUID PRIMARY KEY REFERENCES public.institutes(id) ON DELETE CASCADE,
  receipt_prefix TEXT NOT NULL DEFAULT 'SSC',
  next_receipt_number INTEGER NOT NULL DEFAULT 1 CHECK (next_receipt_number >= 1),
  currency TEXT NOT NULL DEFAULT 'INR',
  default_payment_instructions TEXT,
  receipt_footer TEXT NOT NULL DEFAULT 'Thank you for your payment. This is a computer-generated receipt.',
  authorized_signatory TEXT NOT NULL DEFAULT 'Authorized Signatory',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_fee_settings_updated_at ON public.fee_settings;
CREATE TRIGGER trg_fee_settings_updated_at
  BEFORE UPDATE ON public.fee_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Fee Structures
CREATE TABLE IF NOT EXISTS public.fee_structures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  subject TEXT,
  total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount > 0),
  payment_frequency public.fee_frequency NOT NULL DEFAULT 'one_time',
  installment_count INTEGER NOT NULL DEFAULT 1 CHECK (installment_count >= 1 AND installment_count <= 24),
  installment_configuration JSONB NOT NULL DEFAULT '[]'::jsonb,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fee_structures_institute_active
  ON public.fee_structures(institute_id, is_active);

DROP TRIGGER IF EXISTS trg_fee_structures_updated_at ON public.fee_structures;
CREATE TRIGGER trg_fee_structures_updated_at
  BEFORE UPDATE ON public.fee_structures
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Student Fee Accounts
CREATE TABLE IF NOT EXISTS public.student_fee_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  student_label_snapshot TEXT,
  fee_structure_id UUID NOT NULL REFERENCES public.fee_structures(id) ON DELETE RESTRICT,
  total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  final_amount NUMERIC(12,2) NOT NULL CHECK (final_amount >= 0),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status public.fee_account_status NOT NULL DEFAULT 'active',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_fee_account_active
  ON public.student_fee_accounts(student_id, fee_structure_id)
  WHERE student_id IS NOT NULL AND status <> 'cancelled';

CREATE INDEX IF NOT EXISTS idx_student_fee_accounts_institute_student
  ON public.student_fee_accounts(institute_id, student_id);

DROP TRIGGER IF EXISTS trg_student_fee_accounts_updated_at ON public.student_fee_accounts;
CREATE TRIGGER trg_student_fee_accounts_updated_at
  BEFORE UPDATE ON public.student_fee_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. Fee Installments
CREATE TABLE IF NOT EXISTS public.fee_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  fee_account_id UUID NOT NULL REFERENCES public.student_fee_accounts(id) ON DELETE CASCADE,
  installment_number INTEGER NOT NULL CHECK (installment_number >= 1),
  amount_due NUMERIC(12,2) NOT NULL CHECK (amount_due >= 0),
  amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  due_date DATE NOT NULL,
  status public.installment_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (fee_account_id, installment_number)
);

CREATE INDEX IF NOT EXISTS idx_fee_installments_account
  ON public.fee_installments(fee_account_id, installment_number);

CREATE INDEX IF NOT EXISTS idx_fee_installments_institute_due
  ON public.fee_installments(institute_id, due_date, status);

DROP TRIGGER IF EXISTS trg_fee_installments_updated_at ON public.fee_installments;
CREATE TRIGGER trg_fee_installments_updated_at
  BEFORE UPDATE ON public.fee_installments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 6. Payments
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  fee_account_id UUID NOT NULL REFERENCES public.student_fee_accounts(id) ON DELETE RESTRICT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_method public.payment_method NOT NULL,
  transaction_reference TEXT,
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status public.payment_status NOT NULL DEFAULT 'confirmed',
  remarks TEXT,
  proof_path TEXT,
  proof_metadata JSONB,
  idempotency_key TEXT,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_idempotency
  ON public.payments(institute_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_institute_date
  ON public.payments(institute_id, payment_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payments_student
  ON public.payments(student_id);

DROP TRIGGER IF EXISTS trg_payments_updated_at ON public.payments;
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 7. Payment Allocations
CREATE TABLE IF NOT EXISTS public.payment_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  installment_id UUID NOT NULL REFERENCES public.fee_installments(id) ON DELETE RESTRICT,
  allocated_amount NUMERIC(12,2) NOT NULL CHECK (allocated_amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_allocations_payment
  ON public.payment_allocations(payment_id);

-- 8. Payment Receipts
CREATE TABLE IF NOT EXISTS public.payment_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT,
  receipt_number TEXT NOT NULL,
  storage_path TEXT,
  previous_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  remaining_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  generated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  receipt_status TEXT NOT NULL DEFAULT 'generated' CHECK (receipt_status IN ('generated', 'regenerated', 'void')),
  UNIQUE (institute_id, receipt_number)
);

CREATE INDEX IF NOT EXISTS idx_payment_receipts_institute_gen
  ON public.payment_receipts(institute_id, generated_at DESC);

-- 9. Fee Adjustments (Discounts, Waivers, Reversals, Corrections)
CREATE TABLE IF NOT EXISTS public.fee_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  fee_account_id UUID NOT NULL REFERENCES public.student_fee_accounts(id) ON DELETE RESTRICT,
  payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  adjustment_type public.adjustment_type NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  reason TEXT NOT NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Immutable Financial Audit Logs
CREATE TABLE IF NOT EXISTS public.financial_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  change_reason TEXT,
  old_values JSONB,
  new_values JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_financial_audit_logs_institute_created
  ON public.financial_audit_logs(institute_id, created_at DESC);

-- 11. Row Level Security Policies (Admin full, Teacher NONE, Student own read-only)
ALTER TABLE public.fee_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_fee_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_audit_logs ENABLE ROW LEVEL SECURITY;

-- Admin policies
DROP POLICY IF EXISTS "Admins manage fee_settings" ON public.fee_settings;
CREATE POLICY "Admins manage fee_settings" ON public.fee_settings
  FOR ALL TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Admins manage fee_structures" ON public.fee_structures;
CREATE POLICY "Admins manage fee_structures" ON public.fee_structures
  FOR ALL TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Admins manage student_fee_accounts" ON public.student_fee_accounts;
CREATE POLICY "Admins manage student_fee_accounts" ON public.student_fee_accounts
  FOR ALL TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Admins manage fee_installments" ON public.fee_installments;
CREATE POLICY "Admins manage fee_installments" ON public.fee_installments
  FOR ALL TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Admins manage payments" ON public.payments;
CREATE POLICY "Admins manage payments" ON public.payments
  FOR ALL TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Admins manage payment_allocations" ON public.payment_allocations;
CREATE POLICY "Admins manage payment_allocations" ON public.payment_allocations
  FOR ALL TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Admins manage payment_receipts" ON public.payment_receipts;
CREATE POLICY "Admins manage payment_receipts" ON public.payment_receipts
  FOR ALL TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Admins manage fee_adjustments" ON public.fee_adjustments;
CREATE POLICY "Admins manage fee_adjustments" ON public.fee_adjustments
  FOR ALL TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin')
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Admins read and insert financial_audit_logs" ON public.financial_audit_logs;
CREATE POLICY "Admins read and insert financial_audit_logs" ON public.financial_audit_logs
  FOR SELECT TO authenticated
  USING (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

DROP POLICY IF EXISTS "Admins insert financial_audit_logs" ON public.financial_audit_logs;
CREATE POLICY "Admins insert financial_audit_logs" ON public.financial_audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (institute_id = public.auth_institute_id() AND public.auth_user_role() = 'admin');

-- Student read-only policies (own records only)
DROP POLICY IF EXISTS "Students view own fee_accounts" ON public.student_fee_accounts;
CREATE POLICY "Students view own fee_accounts" ON public.student_fee_accounts
  FOR SELECT TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND student_id IS NOT NULL
    AND public.is_own_student_record(student_id)
  );

DROP POLICY IF EXISTS "Students view own fee_structures" ON public.fee_structures;
CREATE POLICY "Students view own fee_structures" ON public.fee_structures
  FOR SELECT TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND EXISTS (
      SELECT 1 FROM public.student_fee_accounts sfa
      WHERE sfa.fee_structure_id = id
        AND sfa.student_id IS NOT NULL
        AND public.is_own_student_record(sfa.student_id)
    )
  );

DROP POLICY IF EXISTS "Students view own fee_installments" ON public.fee_installments;
CREATE POLICY "Students view own fee_installments" ON public.fee_installments
  FOR SELECT TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND EXISTS (
      SELECT 1 FROM public.student_fee_accounts sfa
      WHERE sfa.id = fee_account_id
        AND sfa.student_id IS NOT NULL
        AND public.is_own_student_record(sfa.student_id)
    )
  );

DROP POLICY IF EXISTS "Students view own confirmed payments" ON public.payments;
CREATE POLICY "Students view own confirmed payments" ON public.payments
  FOR SELECT TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND student_id IS NOT NULL
    AND public.is_own_student_record(student_id)
    AND status IN ('confirmed', 'corrected')
  );

DROP POLICY IF EXISTS "Students view own payment_receipts" ON public.payment_receipts;
CREATE POLICY "Students view own payment_receipts" ON public.payment_receipts
  FOR SELECT TO authenticated
  USING (
    institute_id = public.auth_institute_id()
    AND public.auth_user_role() = 'student'
    AND receipt_status <> 'void'
    AND EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.id = payment_id
        AND p.student_id IS NOT NULL
        AND public.is_own_student_record(p.student_id)
        AND p.status IN ('confirmed', 'corrected')
    )
  );

DROP POLICY IF EXISTS "Students view own fee_settings" ON public.fee_settings;
CREATE POLICY "Students view own fee_settings" ON public.fee_settings
  FOR SELECT TO authenticated
  USING (institute_id = public.auth_institute_id());

GRANT SELECT, INSERT, UPDATE ON TABLE public.fee_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.fee_structures TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.student_fee_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.fee_installments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.payments TO authenticated;
GRANT SELECT, INSERT ON TABLE public.payment_allocations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.payment_receipts TO authenticated;
GRANT SELECT, INSERT ON TABLE public.fee_adjustments TO authenticated;
GRANT SELECT, INSERT ON TABLE public.financial_audit_logs TO authenticated;

-- 12. Private Storage Bucket for Fee Receipts & Payment Proofs
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'fee-documents',
  'fee-documents',
  false,
  5242880,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Institute admins manage fee documents" ON storage.objects;
CREATE POLICY "Institute admins manage fee documents"
  ON storage.objects
  FOR ALL
  TO authenticated
  USING (
    bucket_id = 'fee-documents'
    AND (storage.foldername(name))[1] = public.auth_institute_id()::text
    AND public.auth_user_role() = 'admin'
  )
  WITH CHECK (
    bucket_id = 'fee-documents'
    AND (storage.foldername(name))[1] = public.auth_institute_id()::text
    AND public.auth_user_role() = 'admin'
  );

-- 13. Atomic Fee Assignment RPC
CREATE OR REPLACE FUNCTION public.assign_fee_structure_to_students(
  p_fee_structure_id UUID,
  p_student_ids UUID[],
  p_discount_amount NUMERIC DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_institute_id UUID := public.auth_institute_id();
  v_role public.user_role := public.auth_user_role();
  v_fs RECORD;
  v_stu_id UUID;
  v_stu RECORD;
  v_final NUMERIC(12,2);
  v_account_id UUID;
  v_inst JSONB;
  v_assigned_count INTEGER := 0;
  v_skipped_count INTEGER := 0;
  v_disc NUMERIC(12,2) := COALESCE(p_discount_amount, 0);
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  SELECT * INTO v_fs
  FROM public.fee_structures
  WHERE id = p_fee_structure_id
    AND institute_id = v_institute_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fee structure not found';
  END IF;

  IF v_disc < 0 OR v_disc > v_fs.total_amount THEN
    RAISE EXCEPTION 'Invalid discount amount';
  END IF;

  v_final := v_fs.total_amount - v_disc;

  FOREACH v_stu_id IN ARRAY p_student_ids
  LOOP
    SELECT id, full_name, student_code
    INTO v_stu
    FROM public.students
    WHERE id = v_stu_id
      AND institute_id = v_institute_id
      AND deleted_at IS NULL
      AND status <> 'archived';

    IF NOT FOUND THEN
      v_skipped_count := v_skipped_count + 1;
      CONTINUE;
    END IF;

    -- Prevent duplicate assignment
    IF EXISTS (
      SELECT 1 FROM public.student_fee_accounts
      WHERE student_id = v_stu_id
        AND fee_structure_id = p_fee_structure_id
        AND status <> 'cancelled'
    ) THEN
      v_skipped_count := v_skipped_count + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.student_fee_accounts (
      institute_id,
      student_id,
      student_label_snapshot,
      fee_structure_id,
      total_amount,
      discount_amount,
      final_amount,
      status,
      created_by
    )
    VALUES (
      v_institute_id,
      v_stu_id,
      format('%s (%s)', v_stu.full_name, v_stu.student_code),
      p_fee_structure_id,
      v_fs.total_amount,
      v_disc,
      v_final,
      CASE WHEN v_final = 0 THEN 'paid'::public.fee_account_status ELSE 'active'::public.fee_account_status END,
      v_actor_id
    )
    RETURNING id INTO v_account_id;

    -- Create installments proportional to final_amount
    IF jsonb_typeof(v_fs.installment_configuration) = 'array' AND jsonb_array_length(v_fs.installment_configuration) > 0 THEN
      DECLARE
        v_idx INTEGER := 0;
        v_count INTEGER := jsonb_array_length(v_fs.installment_configuration);
        v_running NUMERIC(12,2) := 0;
        v_inst_amt NUMERIC(12,2);
        v_due DATE;
      BEGIN
        FOR v_inst IN SELECT * FROM jsonb_array_elements(v_fs.installment_configuration)
        LOOP
          v_idx := v_idx + 1;
          IF v_idx = v_count THEN
            v_inst_amt := GREATEST(v_final - v_running, 0);
          ELSE
            v_inst_amt := ROUND((COALESCE((v_inst ->> 'amount')::NUMERIC, 0) / v_fs.total_amount) * v_final, 2);
            v_running := v_running + v_inst_amt;
          END IF;

          v_due := COALESCE(NULLIF(v_inst ->> 'due_date', '')::DATE, CURRENT_DATE + ((v_idx - 1) * 30));

          INSERT INTO public.fee_installments (
            institute_id,
            fee_account_id,
            installment_number,
            amount_due,
            amount_paid,
            due_date,
            status
          )
          VALUES (
            v_institute_id,
            v_account_id,
            COALESCE((v_inst ->> 'installment_number')::INTEGER, v_idx),
            v_inst_amt,
            0,
            v_due,
            CASE WHEN v_inst_amt = 0 THEN 'paid'::public.installment_status ELSE 'pending'::public.installment_status END
          );
        END LOOP;
      END;
    ELSE
      INSERT INTO public.fee_installments (
        institute_id,
        fee_account_id,
        installment_number,
        amount_due,
        amount_paid,
        due_date,
        status
      )
      VALUES (
        v_institute_id,
        v_account_id,
        1,
        v_final,
        0,
        CURRENT_DATE + 7,
        CASE WHEN v_final = 0 THEN 'paid'::public.installment_status ELSE 'pending'::public.installment_status END
      );
    END IF;

    v_assigned_count := v_assigned_count + 1;
  END LOOP;

  INSERT INTO public.financial_audit_logs (
    institute_id, actor_id, action, entity_type, entity_id, new_values
  )
  VALUES (
    v_institute_id,
    v_actor_id,
    'fee.assigned',
    'fee_structures',
    p_fee_structure_id,
    jsonb_build_object('assigned', v_assigned_count, 'skipped', v_skipped_count, 'discount', v_disc)
  );

  RETURN jsonb_build_object('assigned', v_assigned_count, 'skipped', v_skipped_count);
END;
$$;

-- 14. Atomic Payment Recording & Receipt Generation RPC
CREATE OR REPLACE FUNCTION public.record_student_payment(
  p_fee_account_id UUID,
  p_amount NUMERIC,
  p_payment_method public.payment_method,
  p_payment_date DATE DEFAULT CURRENT_DATE,
  p_transaction_reference TEXT DEFAULT NULL,
  p_remarks TEXT DEFAULT NULL,
  p_installment_id UUID DEFAULT NULL,
  p_allow_advance BOOLEAN DEFAULT FALSE,
  p_idempotency_key TEXT DEFAULT NULL,
  p_proof_path TEXT DEFAULT NULL,
  p_proof_metadata JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_institute_id UUID := public.auth_institute_id();
  v_role public.user_role := public.auth_user_role();
  v_existing_payment RECORD;
  v_account RECORD;
  v_total_paid NUMERIC(12,2);
  v_prev_balance NUMERIC(12,2);
  v_remaining_balance NUMERIC(12,2);
  v_payment_id UUID;
  v_remaining_to_allocate NUMERIC(12,2);
  v_inst RECORD;
  v_inst_gap NUMERIC(12,2);
  v_alloc NUMERIC(12,2);
  v_settings RECORD;
  v_receipt_no TEXT;
  v_receipt_id UUID;
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  -- Idempotency check
  IF p_idempotency_key IS NOT NULL AND trim(p_idempotency_key) <> '' THEN
    SELECT p.id, pr.id AS receipt_id, pr.receipt_number
    INTO v_existing_payment
    FROM public.payments p
    LEFT JOIN public.payment_receipts pr ON pr.payment_id = p.id
    WHERE p.institute_id = v_institute_id
      AND p.idempotency_key = trim(p_idempotency_key);

    IF FOUND THEN
      RETURN jsonb_build_object(
        'payment_id', v_existing_payment.id,
        'receipt_id', v_existing_payment.receipt_id,
        'receipt_number', v_existing_payment.receipt_number,
        'idempotent_replay', true
      );
    END IF;
  END IF;

  -- Lock fee account row
  SELECT * INTO v_account
  FROM public.student_fee_accounts
  WHERE id = p_fee_account_id
    AND institute_id = v_institute_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student fee account not found';
  END IF;

  IF v_account.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot record payment for a cancelled fee account';
  END IF;

  -- Lock installments & compute authoritative total paid
  PERFORM 1 FROM public.fee_installments WHERE fee_account_id = p_fee_account_id FOR UPDATE;

  SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
  FROM public.payments
  WHERE fee_account_id = p_fee_account_id
    AND status IN ('confirmed', 'corrected');

  v_prev_balance := GREATEST(v_account.final_amount - v_total_paid, 0);

  IF p_amount > v_prev_balance AND NOT COALESCE(p_allow_advance, FALSE) THEN
    RAISE EXCEPTION 'Payment amount (%) exceeds outstanding balance (%)', p_amount, v_prev_balance;
  END IF;

  -- Insert payment
  INSERT INTO public.payments (
    institute_id,
    student_id,
    fee_account_id,
    amount,
    payment_method,
    transaction_reference,
    payment_date,
    status,
    remarks,
    proof_path,
    proof_metadata,
    idempotency_key,
    recorded_by
  )
  VALUES (
    v_institute_id,
    v_account.student_id,
    p_fee_account_id,
    p_amount,
    p_payment_method,
    NULLIF(trim(COALESCE(p_transaction_reference, '')), ''),
    COALESCE(p_payment_date, CURRENT_DATE),
    'confirmed',
    NULLIF(trim(COALESCE(p_remarks, '')), ''),
    NULLIF(trim(COALESCE(p_proof_path, '')), ''),
    p_proof_metadata,
    NULLIF(trim(COALESCE(p_idempotency_key, '')), ''),
    v_actor_id
  )
  RETURNING id INTO v_payment_id;

  -- Allocate across selected installment first, then remaining unpaid installments FIFO
  v_remaining_to_allocate := p_amount;

  IF p_installment_id IS NOT NULL THEN
    SELECT * INTO v_inst
    FROM public.fee_installments
    WHERE id = p_installment_id
      AND fee_account_id = p_fee_account_id;

    IF FOUND AND v_inst.status <> 'cancelled' THEN
      v_inst_gap := GREATEST(v_inst.amount_due - v_inst.amount_paid, 0);
      v_alloc := LEAST(v_remaining_to_allocate, v_inst_gap);
      IF v_alloc > 0 THEN
        INSERT INTO public.payment_allocations (institute_id, payment_id, installment_id, allocated_amount)
        VALUES (v_institute_id, v_payment_id, v_inst.id, v_alloc);

        UPDATE public.fee_installments
        SET amount_paid = amount_paid + v_alloc,
            status = CASE WHEN amount_paid + v_alloc >= amount_due THEN 'paid'::public.installment_status ELSE 'partial'::public.installment_status END
        WHERE id = v_inst.id;

        v_remaining_to_allocate := v_remaining_to_allocate - v_alloc;
      END IF;
    END IF;
  END IF;

  IF v_remaining_to_allocate > 0 THEN
    FOR v_inst IN
      SELECT * FROM public.fee_installments
      WHERE fee_account_id = p_fee_account_id
        AND status IN ('pending', 'partial', 'overdue')
        AND amount_paid < amount_due
      ORDER BY installment_number ASC
    LOOP
      EXIT WHEN v_remaining_to_allocate <= 0;
      v_inst_gap := GREATEST(v_inst.amount_due - v_inst.amount_paid, 0);
      v_alloc := LEAST(v_remaining_to_allocate, v_inst_gap);
      IF v_alloc > 0 THEN
        INSERT INTO public.payment_allocations (institute_id, payment_id, installment_id, allocated_amount)
        VALUES (v_institute_id, v_payment_id, v_inst.id, v_alloc);

        UPDATE public.fee_installments
        SET amount_paid = amount_paid + v_alloc,
            status = CASE WHEN amount_paid + v_alloc >= amount_due THEN 'paid'::public.installment_status ELSE 'partial'::public.installment_status END
        WHERE id = v_inst.id;

        v_remaining_to_allocate := v_remaining_to_allocate - v_alloc;
      END IF;
    END LOOP;
  END IF;

  -- Update fee account status
  v_remaining_balance := GREATEST(v_prev_balance - p_amount, 0);

  UPDATE public.student_fee_accounts
  SET status = CASE
    WHEN v_remaining_balance <= 0 THEN 'paid'::public.fee_account_status
    ELSE 'partially_paid'::public.fee_account_status
  END
  WHERE id = p_fee_account_id;

  -- Ensure fee_settings row exists and lock for sequential receipt numbering
  INSERT INTO public.fee_settings (institute_id)
  VALUES (v_institute_id)
  ON CONFLICT (institute_id) DO NOTHING;

  SELECT * INTO v_settings
  FROM public.fee_settings
  WHERE institute_id = v_institute_id
  FOR UPDATE;

  v_receipt_no := format(
    '%s-%s-%s',
    v_settings.receipt_prefix,
    to_char(CURRENT_DATE, 'YYYY'),
    lpad(v_settings.next_receipt_number::text, 4, '0')
  );

  UPDATE public.fee_settings
  SET next_receipt_number = next_receipt_number + 1
  WHERE institute_id = v_institute_id;

  INSERT INTO public.payment_receipts (
    institute_id,
    payment_id,
    receipt_number,
    previous_balance,
    remaining_balance,
    generated_by,
    receipt_status
  )
  VALUES (
    v_institute_id,
    v_payment_id,
    v_receipt_no,
    v_prev_balance,
    v_remaining_balance,
    v_actor_id,
    'generated'
  )
  RETURNING id INTO v_receipt_id;

  INSERT INTO public.financial_audit_logs (
    institute_id, actor_id, action, entity_type, entity_id, new_values
  )
  VALUES (
    v_institute_id,
    v_actor_id,
    'payment.recorded',
    'payments',
    v_payment_id,
    jsonb_build_object(
      'fee_account_id', p_fee_account_id,
      'amount', p_amount,
      'method', p_payment_method,
      'receipt_number', v_receipt_no
    )
  );

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'receipt_id', v_receipt_id,
    'receipt_number', v_receipt_no,
    'previous_balance', v_prev_balance,
    'remaining_balance', v_remaining_balance,
    'idempotent_replay', false
  );
END;
$$;

-- 15. Controlled Payment Correction / Reversal RPC (Never deletes historical payment)
CREATE OR REPLACE FUNCTION public.correct_student_payment(
  p_payment_id UUID,
  p_action TEXT,
  p_new_amount NUMERIC DEFAULT NULL,
  p_reason TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_institute_id UUID := public.auth_institute_id();
  v_role public.user_role := public.auth_user_role();
  v_payment RECORD;
  v_account RECORD;
  v_reason TEXT := trim(COALESCE(p_reason, ''));
  v_alloc RECORD;
  v_recalc_paid NUMERIC(12,2);
  v_inst RECORD;
  v_rem NUMERIC(12,2);
  v_gap NUMERIC(12,2);
  v_put NUMERIC(12,2);
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  IF length(v_reason) < 3 THEN
    RAISE EXCEPTION 'A correction or reversal reason is required';
  END IF;

  IF p_action NOT IN ('reverse', 'correct') THEN
    RAISE EXCEPTION 'Invalid correction action';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id
    AND institute_id = v_institute_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  IF v_payment.status = 'reversed' THEN
    RAISE EXCEPTION 'Payment is already reversed';
  END IF;

  SELECT * INTO v_account
  FROM public.student_fee_accounts
  WHERE id = v_payment.fee_account_id
  FOR UPDATE;

  -- Reverse existing allocations for this payment first
  FOR v_alloc IN
    SELECT * FROM public.payment_allocations WHERE payment_id = p_payment_id
  LOOP
    UPDATE public.fee_installments
    SET amount_paid = GREATEST(amount_paid - v_alloc.allocated_amount, 0),
        status = CASE
          WHEN GREATEST(amount_paid - v_alloc.allocated_amount, 0) <= 0 THEN 'pending'::public.installment_status
          WHEN GREATEST(amount_paid - v_alloc.allocated_amount, 0) < amount_due THEN 'partial'::public.installment_status
          ELSE 'paid'::public.installment_status
        END
    WHERE id = v_alloc.installment_id;
  END LOOP;

  DELETE FROM public.payment_allocations WHERE payment_id = p_payment_id;

  IF p_action = 'reverse' THEN
    UPDATE public.payments
    SET status = 'reversed',
        remarks = COALESCE(remarks || ' | ', '') || 'Reversed: ' || v_reason
    WHERE id = p_payment_id;

    UPDATE public.payment_receipts
    SET receipt_status = 'void'
    WHERE payment_id = p_payment_id;

    INSERT INTO public.fee_adjustments (
      institute_id, student_id, fee_account_id, payment_id, adjustment_type, amount, reason, created_by
    )
    VALUES (
      v_institute_id, v_payment.student_id, v_payment.fee_account_id, p_payment_id, 'reversal', -1 * v_payment.amount, v_reason, v_actor_id
    );

    INSERT INTO public.financial_audit_logs (
      institute_id, actor_id, action, entity_type, entity_id, change_reason, old_values, new_values
    )
    VALUES (
      v_institute_id, v_actor_id, 'payment.reversed', 'payments', p_payment_id, v_reason,
      jsonb_build_object('amount', v_payment.amount, 'status', v_payment.status),
      jsonb_build_object('amount', v_payment.amount, 'status', 'reversed')
    );
  ELSE
    IF p_new_amount IS NULL OR p_new_amount <= 0 THEN
      RAISE EXCEPTION 'Corrected amount must be greater than zero';
    END IF;

    UPDATE public.payments
    SET amount = p_new_amount,
        status = 'corrected',
        remarks = COALESCE(remarks || ' | ', '') || 'Corrected: ' || v_reason
    WHERE id = p_payment_id;

    -- Re-allocate corrected amount FIFO
    v_rem := p_new_amount;
    FOR v_inst IN
      SELECT * FROM public.fee_installments
      WHERE fee_account_id = v_payment.fee_account_id
        AND status <> 'cancelled'
        AND amount_paid < amount_due
      ORDER BY installment_number ASC
    LOOP
      EXIT WHEN v_rem <= 0;
      v_gap := GREATEST(v_inst.amount_due - v_inst.amount_paid, 0);
      v_put := LEAST(v_rem, v_gap);
      IF v_put > 0 THEN
        INSERT INTO public.payment_allocations (institute_id, payment_id, installment_id, allocated_amount)
        VALUES (v_institute_id, p_payment_id, v_inst.id, v_put);

        UPDATE public.fee_installments
        SET amount_paid = amount_paid + v_put,
            status = CASE WHEN amount_paid + v_put >= amount_due THEN 'paid'::public.installment_status ELSE 'partial'::public.installment_status END
        WHERE id = v_inst.id;
        v_rem := v_rem - v_put;
      END IF;
    END LOOP;

    INSERT INTO public.fee_adjustments (
      institute_id, student_id, fee_account_id, payment_id, adjustment_type, amount, reason, created_by
    )
    VALUES (
      v_institute_id, v_payment.student_id, v_payment.fee_account_id, p_payment_id, 'correction', p_new_amount - v_payment.amount, v_reason, v_actor_id
    );

    INSERT INTO public.financial_audit_logs (
      institute_id, actor_id, action, entity_type, entity_id, change_reason, old_values, new_values
    )
    VALUES (
      v_institute_id, v_actor_id, 'payment.corrected', 'payments', p_payment_id, v_reason,
      jsonb_build_object('amount', v_payment.amount, 'status', v_payment.status),
      jsonb_build_object('amount', p_new_amount, 'status', 'corrected')
    );
  END IF;

  -- Recalculate fee account status
  SELECT COALESCE(SUM(amount), 0) INTO v_recalc_paid
  FROM public.payments
  WHERE fee_account_id = v_payment.fee_account_id
    AND status IN ('confirmed', 'corrected');

  UPDATE public.student_fee_accounts
  SET status = CASE
    WHEN v_recalc_paid >= final_amount THEN 'paid'::public.fee_account_status
    WHEN v_recalc_paid > 0 THEN 'partially_paid'::public.fee_account_status
    ELSE 'active'::public.fee_account_status
  END
  WHERE id = v_payment.fee_account_id;

  RETURN jsonb_build_object('ok', true, 'total_paid', v_recalc_paid);
END;
$$;

-- 16. Update Permanent Student Deletion RPC to Preserve & Anonymize Financial Records
CREATE OR REPLACE FUNCTION public.permanently_delete_student(
  p_student_id UUID,
  p_expected_student_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_institute_id UUID := public.auth_institute_id();
  v_role public.user_role := public.auth_user_role();
  v_student RECORD;
  v_profile_role public.user_role;
  v_profile_inst UUID;
  v_parent_ids UUID[];
  v_deletion_event_id UUID := gen_random_uuid();
BEGIN
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: institute admin access required';
  END IF;

  IF p_student_id IS NULL OR NULLIF(trim(COALESCE(p_expected_student_code, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Student ID and confirmation code are required';
  END IF;

  SELECT id, institute_id, student_code, profile_id
  INTO v_student
  FROM public.students
  WHERE id = p_student_id
    AND institute_id = v_institute_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found in your institute';
  END IF;

  IF trim(p_expected_student_code) <> v_student.student_code THEN
    RAISE EXCEPTION 'Confirmation Student ID does not match';
  END IF;

  -- Financial retention:
  -- 1. Remove fee accounts that have ZERO payments/adjustments
  DELETE FROM public.student_fee_accounts sfa
  WHERE sfa.student_id = p_student_id
    AND sfa.institute_id = v_institute_id
    AND NOT EXISTS (SELECT 1 FROM public.payments p WHERE p.fee_account_id = sfa.id)
    AND NOT EXISTS (SELECT 1 FROM public.fee_adjustments fa WHERE fa.fee_account_id = sfa.id);

  -- 2. For fee accounts with historical financial transactions, anonymize PII & cancel unpaid future installments
  UPDATE public.student_fee_accounts
  SET student_id = NULL,
      student_label_snapshot = 'Deleted Student',
      status = CASE WHEN status = 'paid' THEN 'paid'::public.fee_account_status ELSE 'cancelled'::public.fee_account_status END
  WHERE student_id = p_student_id
    AND institute_id = v_institute_id;

  UPDATE public.fee_installments fi
  SET status = 'cancelled'::public.installment_status
  FROM public.student_fee_accounts sfa
  WHERE fi.fee_account_id = sfa.id
    AND sfa.institute_id = v_institute_id
    AND sfa.student_id IS NULL
    AND fi.status IN ('pending', 'partial', 'overdue');

  UPDATE public.payments
  SET student_id = NULL
  WHERE student_id = p_student_id
    AND institute_id = v_institute_id;

  UPDATE public.fee_adjustments
  SET student_id = NULL
  WHERE student_id = p_student_id
    AND institute_id = v_institute_id;

  -- Collect linked parent IDs before cascade removes parent_student_links
  SELECT COALESCE(array_agg(DISTINCT parent_id), ARRAY[]::UUID[])
  INTO v_parent_ids
  FROM public.parent_student_links
  WHERE student_id = p_student_id
    AND institute_id = v_institute_id;

  DELETE FROM public.students
  WHERE id = p_student_id
    AND institute_id = v_institute_id;

  IF array_length(v_parent_ids, 1) IS NOT NULL THEN
    DELETE FROM public.parents p
    WHERE p.id = ANY(v_parent_ids)
      AND p.institute_id = v_institute_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.parent_student_links psl
        WHERE psl.parent_id = p.id
      );
  END IF;

  IF v_student.profile_id IS NOT NULL THEN
    SELECT role, institute_id
    INTO v_profile_role, v_profile_inst
    FROM public.profiles
    WHERE id = v_student.profile_id;

    IF FOUND
       AND v_profile_role = 'student'
       AND v_profile_inst = v_institute_id
       AND NOT EXISTS (
         SELECT 1 FROM public.students s WHERE s.profile_id = v_student.profile_id
       )
    THEN
      DELETE FROM public.profiles WHERE id = v_student.profile_id;
    END IF;
  END IF;

  INSERT INTO public.audit_logs (
    institute_id, actor_id, action, entity_type, entity_id, metadata
  )
  VALUES (
    v_institute_id,
    v_actor_id,
    'student.permanently_deleted',
    'students',
    v_deletion_event_id,
    jsonb_build_object(
      'deletion_event_id', v_deletion_event_id,
      'deleted_at', NOW(),
      'financial_records_anonymized', true
    )
  );

  RETURN jsonb_build_object(
    'deleted', true,
    'deletion_event_id', v_deletion_event_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.assign_fee_structure_to_students(UUID, UUID[], NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assign_fee_structure_to_students(UUID, UUID[], NUMERIC) TO authenticated;
REVOKE ALL ON FUNCTION public.record_student_payment(UUID, NUMERIC, public.payment_method, DATE, TEXT, TEXT, UUID, BOOLEAN, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_student_payment(UUID, NUMERIC, public.payment_method, DATE, TEXT, TEXT, UUID, BOOLEAN, TEXT, TEXT, JSONB) TO authenticated;
REVOKE ALL ON FUNCTION public.correct_student_payment(UUID, TEXT, NUMERIC, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.correct_student_payment(UUID, TEXT, NUMERIC, TEXT) TO authenticated;
