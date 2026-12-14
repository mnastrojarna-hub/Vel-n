-- =============================================================================
-- PŘEDPLATNÉ p12b: jednotný přehled vratek (P2b §6 — admin_open_refunds z 20261214b4 + druh `subscription`)
-- a smazání účtu (P11b 5.8). Těla = kopie z živé DB + krypto migrace (pg_get_functiondef 2026-12-14);
-- změny jen v blocích „PŘEDPLATNÉ“.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.admin_open_refunds()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  RETURN COALESCE((SELECT jsonb_agg(x ORDER BY x->>'since') FROM (
    SELECT jsonb_build_object('kind', 'manual_bank', 'booking_id', b.id, 'order_id', NULL, 'method', b.payment_method,
             'amount_czk', abs(cn.total), 'since', cn.created_at, 'due_at', NULL, 'overdue', cn.created_at < now() - interval '14 days') AS x
      FROM bookings b
      CROSS JOIN LATERAL (SELECT i.id, i.total, i.created_at FROM invoices i
         WHERE i.booking_id = b.id AND i.type = 'credit_note' AND i.status <> 'cancelled' AND i.stripe_refund_id IS NULL
         ORDER BY i.created_at DESC LIMIT 1) cn
     WHERE b.payment_status = 'refund_pending'
       AND NOT EXISTS (SELECT 1 FROM crypto_refunds f WHERE f.credit_note_id = cn.id)
       AND NOT EXISTS (SELECT 1 FROM fio_payment_orders o WHERE o.credit_note_id = cn.id AND o.status = 'submitted')
    UNION ALL
    SELECT jsonb_build_object('kind', 'manual_crypto', 'booking_id', f.booking_id, 'order_id', f.order_id, 'method', 'crypto',
             'amount_czk', f.amount_czk, 'amount_crypto', f.amount_crypto, 'asset', f.asset, 'address', f.address,
             'refund_id', f.id, 'status', f.status, 'since', f.created_at, 'due_at', f.due_at, 'overdue', f.due_at < now())
      FROM crypto_refunds f WHERE f.status IN ('awaiting_address','ready')
    UNION ALL
    SELECT jsonb_build_object('kind', 'card_pending', 'booking_id', b.id, 'order_id', NULL, 'method', 'card',
             'amount_czk', (SELECT abs(i.total) FROM invoices i WHERE i.booking_id = b.id AND i.type = 'credit_note'
                             AND i.status <> 'cancelled' AND i.stripe_refund_id IS NOT NULL ORDER BY i.created_at DESC LIMIT 1),
             'since', COALESCE((SELECT max(i.created_at) FROM invoices i WHERE i.booking_id = b.id AND i.type = 'credit_note'
                             AND i.status <> 'cancelled' AND i.stripe_refund_id IS NOT NULL), b.updated_at),
             'due_at', NULL, 'overdue', COALESCE((SELECT max(i.created_at) FROM invoices i WHERE i.booking_id = b.id
                             AND i.type = 'credit_note' AND i.stripe_refund_id IS NOT NULL), b.updated_at) < now() - interval '10 days')
      FROM bookings b WHERE b.payment_status = 'refund_pending' AND b.stripe_refund_id IS NOT NULL
    UNION ALL
    SELECT jsonb_build_object('kind', 'undecided', 'booking_id', b.id, 'order_id', NULL, 'method', b.payment_method,
             'amount_czk', c.refund_amount, 'since', COALESCE(b.cancelled_at, b.updated_at), 'due_at', NULL,
             'overdue', COALESCE(b.cancelled_at, b.updated_at) < now() - interval '3 days')
      FROM bookings b
      LEFT JOIN LATERAL (SELECT refund_amount FROM booking_cancellations WHERE booking_id = b.id ORDER BY created_at DESC LIMIT 1) c ON true
     WHERE b.status = 'cancelled' AND b.payment_status = 'paid' AND COALESCE(c.refund_amount, -1) <> 0
    UNION ALL
    SELECT jsonb_build_object('kind', 'overpaid', 'booking_id', t.booking_id, 'order_id', t.order_id, 'method', 'bank_transfer',
             'amount_czk', GREATEST(t.amount - COALESCE(t.expected_amount, t.amount), 0), 'fio_id', t.fio_id,
             'since', COALESCE(t.processed_at, t.created_at), 'due_at', NULL, 'overdue', false)
      FROM fio_transactions t WHERE t.followup = 'overpaid' AND t.followup_done_at IS NULL
    UNION ALL
    SELECT jsonb_build_object('kind', 'overpaid', 'booking_id', r.booking_id, 'order_id', r.order_id, 'method', 'crypto',
             'amount_czk', round((r.received_crypto - r.amount_crypto) * r.rate_czk, 2), 'asset', r.asset,
             'amount_crypto', r.received_crypto - r.amount_crypto, 'request_id', r.id,
             'since', COALESCE(r.paid_at, r.created_at), 'due_at', NULL, 'overdue', false)
      FROM crypto_payment_requests r WHERE r.followup = 'overpaid' AND r.followup_done_at IS NULL
    UNION ALL   -- PŘEDPLATNÉ: vratky předplatného (odstoupení, pozdní platba, obsluha) čekající na odeslání
    SELECT jsonb_build_object('kind', 'subscription', 'booking_id', NULL, 'order_id', sr.order_id, 'method', sr.method,
             'amount_czk', sr.amount, 'subscription_id', sr.subscription_id, 'refund_id', sr.id, 'reason', sr.reason,
             'bank_account', sr.bank_account, 'crypto_refund_id', sr.crypto_refund_id, 'status', sr.status,
             'since', sr.created_at, 'due_at', sr.created_at + interval '14 days', 'overdue', sr.created_at < now() - interval '14 days')
      FROM subscription_refunds sr WHERE sr.status IN ('pending','failed')
  ) s), '[]'::jsonb);
END $function$
;

CREATE OR REPLACE FUNCTION public.delete_customer_account(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_active int;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('error', 'missing_user_id');
  END IF;

  IF NOT (public.is_admin() OR auth.uid() = p_user_id) THEN
    RETURN jsonb_build_object('error', 'not_authorized');
  END IF;

  SELECT count(*) INTO v_active
    FROM bookings
    WHERE user_id = p_user_id
      AND status IN ('pending','reserved','active');
  IF v_active > 0 THEN
    RETURN jsonb_build_object('error','active_bookings','count',v_active);
  END IF;
  -- PŘEDPLATNÉ (P11b 5.8): živé předplatné nebo otevřený dluh → nejdřív „Spravovat předplatné“
  IF public._sub_blocks_account_delete(p_user_id) THEN
    RETURN jsonb_build_object('error', 'active_subscription');
  END IF;

  DELETE FROM auth.users WHERE id = p_user_id;

  RETURN jsonb_build_object('success', true, 'user_id', p_user_id);
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('error', SQLERRM);
END;
$function$
;
