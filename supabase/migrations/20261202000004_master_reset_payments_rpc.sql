-- ============================================================================
-- Phase 5 Extension: Master Reset All Payment Records (Admin-only, Atomic RPC)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.reset_all_institute_payments(
  p_confirmation_text TEXT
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
  v_payment_count INTEGER := 0;
  v_receipt_count INTEGER := 0;
  v_allocation_count INTEGER := 0;
  v_total_confirmed_amount NUMERIC(12,2) := 0;
BEGIN
  -- Strict server/DB authorization check
  IF v_actor_id IS NULL OR v_institute_id IS NULL OR v_role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  -- Strict confirmation phrase check
  IF trim(COALESCE(p_confirmation_text, '')) <> 'RESET ALL PAYMENTS' THEN
    RAISE EXCEPTION 'Confirmation phrase must be RESET ALL PAYMENTS';
  END IF;

  -- Concurrency lock: serialize against record_student_payment & correct_student_payment
  PERFORM 1
  FROM public.institutes
  WHERE id = v_institute_id
  FOR UPDATE;

  PERFORM 1
  FROM public.fee_settings
  WHERE institute_id = v_institute_id
  FOR UPDATE;

  PERFORM 1
  FROM public.student_fee_accounts
  WHERE institute_id = v_institute_id
  FOR UPDATE;

  PERFORM 1
  FROM public.fee_installments
  WHERE institute_id = v_institute_id
  FOR UPDATE;

  PERFORM 1
  FROM public.payments
  WHERE institute_id = v_institute_id
  FOR UPDATE;

  -- Snapshot counts and totals for audit log before deletion
  SELECT
    COUNT(*)::INTEGER,
    COALESCE(SUM(CASE WHEN status IN ('confirmed', 'corrected') THEN amount ELSE 0 END), 0)
  INTO v_payment_count, v_total_confirmed_amount
  FROM public.payments
  WHERE institute_id = v_institute_id;

  SELECT COUNT(*)::INTEGER
  INTO v_receipt_count
  FROM public.payment_receipts
  WHERE institute_id = v_institute_id;

  SELECT COUNT(*)::INTEGER
  INTO v_allocation_count
  FROM public.payment_allocations
  WHERE institute_id = v_institute_id;

  -- Delete receipts and allocations first (respecting ON DELETE RESTRICT FKs)
  DELETE FROM public.payment_receipts
  WHERE institute_id = v_institute_id;

  DELETE FROM public.payment_allocations
  WHERE institute_id = v_institute_id;

  -- Unlink any fee_adjustments referencing deleted payments
  UPDATE public.fee_adjustments
  SET payment_id = NULL
  WHERE institute_id = v_institute_id
    AND payment_id IS NOT NULL;

  -- Delete all payment transactions for this institute only
  DELETE FROM public.payments
  WHERE institute_id = v_institute_id;

  -- Recalculate installment balances and statuses consistently
  UPDATE public.fee_installments
  SET
    amount_paid = 0,
    status = CASE
      WHEN due_date < CURRENT_DATE THEN 'overdue'::public.installment_status
      ELSE 'pending'::public.installment_status
    END
  WHERE institute_id = v_institute_id
    AND status <> 'cancelled';

  -- Recalculate student fee account statuses consistently
  UPDATE public.student_fee_accounts
  SET status = 'active'::public.fee_account_status
  WHERE institute_id = v_institute_id
    AND status <> 'cancelled';

  -- Preserve and append to financial_audit_logs (never delete audit history)
  INSERT INTO public.financial_audit_logs (
    institute_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    change_reason,
    old_values,
    new_values
  )
  VALUES (
    v_institute_id,
    v_actor_id,
    'payments.master_reset',
    'institutes',
    v_institute_id,
    'Admin confirmed master reset of all payment records',
    jsonb_build_object(
      'payment_count', v_payment_count,
      'receipt_count', v_receipt_count,
      'allocation_count', v_allocation_count,
      'total_confirmed_amount', v_total_confirmed_amount
    ),
    jsonb_build_object(
      'payment_count', 0,
      'receipt_count', 0,
      'allocation_count', 0,
      'reset_at', NOW()
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'deleted_payments', v_payment_count,
    'deleted_receipts', v_receipt_count,
    'deleted_allocations', v_allocation_count,
    'previous_confirmed_total', v_total_confirmed_amount
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reset_all_institute_payments(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_all_institute_payments(TEXT) TO authenticated;
