-- =============================================================================
-- KRYPTO d7 (zpevnění): seznam nevyřízených vratek + automatické rušení nezaplacených rezervací
--
--   H6  admin_open_refunds: dobropis krytý kryptem jen zčásti zůstává mezi „vrátit na účet“ se ZBYTKEM částky
--       (i po zrušení krypto vratky); řádky krypto vratek nesou platnost odkazu a nekrytou část
--   L17 přeplatek = i část platby, kterou cíl už nepotřeboval (result.overpaid_czk)
--   H3  auto_cancel_expired_pending: CELÉ aktuální tělo z 20261214c, jediná změna = rezervaci, jejíž krypto platba
--       čeká na rozhodnutí obsluhy (review) a peníze už přišly, 48 h neruší
-- Potřebuje d1. Idempotentní. STATE 3, 6.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.admin_open_refunds()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  RETURN COALESCE((SELECT jsonb_agg(x ORDER BY x->>'since') FROM (
    SELECT jsonb_build_object('kind', 'manual_bank', 'booking_id', b.id, 'order_id', NULL, 'method', b.payment_method,
             'amount_czk', abs(cn.total) - cr.live, 'credit_note_id', cn.id, 'crypto_part_czk', cr.live,
             'since', cn.created_at, 'due_at', NULL, 'overdue', cn.created_at < now() - interval '14 days') AS x
      FROM bookings b
      CROSS JOIN LATERAL (SELECT i.id, i.total, i.created_at FROM invoices i
         WHERE i.booking_id = b.id AND i.type = 'credit_note' AND i.status <> 'cancelled' AND i.stripe_refund_id IS NULL
         ORDER BY i.created_at DESC LIMIT 1) cn
      -- H6: dobropis krytý kryptem jen zčásti (nebo se zrušenou krypto vratkou) zůstává vidět se zbytkem k vrácení převodem
      CROSS JOIN LATERAL (SELECT count(*) AS n, COALESCE(sum(f.amount_czk) FILTER (WHERE f.status <> 'cancelled'), 0) AS live
                            FROM crypto_refunds f WHERE f.credit_note_id = cn.id) cr
     WHERE b.payment_status = 'refund_pending'
       AND (cr.n = 0 OR abs(cn.total) - cr.live > 1)
       AND NOT EXISTS (SELECT 1 FROM fio_payment_orders o WHERE o.credit_note_id = cn.id AND o.status = 'submitted')
    UNION ALL
    SELECT jsonb_build_object('kind', 'manual_crypto', 'booking_id', f.booking_id, 'order_id', f.order_id, 'method', 'crypto',
             'amount_czk', f.amount_czk, 'amount_crypto', f.amount_crypto, 'asset', f.asset, 'address', f.address,
             'refund_id', f.id, 'status', f.status, 'since', f.created_at, 'due_at', f.due_at, 'overdue', f.due_at < now(),
             'credit_note_id', f.credit_note_id, 'request_id', f.request_id, 'uncovered_czk', f.uncovered_czk,
             'address_set_by', f.address_set_by, 'address_set_at', f.address_set_at, 'token_expires_at', f.token_expires_at,
             'token_expired', COALESCE(f.token_expires_at < now(), false))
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
             -- L17: přeplatek = mince navíc + část platby, kterou cíl už nepotřeboval (cena mezitím klesla)
             'amount_czk', GREATEST(round((r.received_crypto - r.amount_crypto) * r.rate_czk, 2), 0)
                           + CASE WHEN r.result->>'overpaid_czk' ~ '^[0-9]+(\.[0-9]+)?$' THEN (r.result->>'overpaid_czk')::numeric ELSE 0 END,
             'asset', r.asset, 'amount_crypto', GREATEST(r.received_crypto - r.amount_crypto, 0), 'request_id', r.id,
             'since', COALESCE(r.paid_at, r.created_at), 'due_at', NULL, 'overdue', false)
      FROM crypto_payment_requests r WHERE r.followup = 'overpaid' AND r.followup_done_at IS NULL
  ) s), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.auto_cancel_expired_pending()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
DECLARE
  v_url text;
  v_key text;
  v_row record;
BEGIN
  SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
  SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';

  FOR v_row IN
    WITH cancelled AS (
      UPDATE bookings SET
        status               = 'cancelled',
        cancellation_reason  = CASE
          WHEN booking_source = 'app' OR restored_by_source = 'app'                 -- D3
            THEN 'Automaticky zrušeno — nezaplaceno do 30 minut'
          ELSE  'Automaticky zrušeno — nezaplaceno do 4 hodin'
        END,
        cancelled_at         = now(),
        cancelled_by_source  = 'auto'
      WHERE status = 'pending'
        AND payment_status = 'unpaid'
        AND (                                                                       -- D3
          -- běžné (neobnovené) rezervace jako dosud
          (restored_at IS NULL AND (
            (booking_source = 'app' AND created_at < now() - interval '30 minutes')
            -- QR: u platby převodem běží 4 h od zvolení QR (qr_requested_at), jinak od založení
            OR (booking_source = 'web'
                AND GREATEST(created_at, COALESCE(qr_requested_at, created_at)) < now() - interval '4 hours')
          ))
          -- obnovené zákazníkem v appce: 30 min od obnovení
          OR (restored_by_source = 'app' AND restored_at < now() - interval '30 minutes')
          -- obnovené ve Velínu (restored_by_source NULL) cron neruší — řeší admin
        )
        -- D3: probíhající platba (process-payment zapsal checkout_started_at při
        -- vytvoření PaymentIntentu) → 10 min navíc, nejvýš 60 min od začátku okna
        AND NOT (checkout_started_at IS NOT NULL
                 AND checkout_started_at > now() - interval '10 minutes'
                 AND COALESCE(restored_at, created_at) > now() - interval '60 minutes')
        -- KRYPTO: čekající / rozjetá platba kryptoměnou drží termín do hold_until; platba čekající na rozhodnutí
        -- obsluhy (review) s přijatými penězi drží termín 48 h od předání obsluze (H3)
        AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests r
                         WHERE r.booking_id = bookings.id AND r.kind = 'booking'
                           AND ((r.status IN ('pending','detected') AND r.hold_until > now())
                             OR (r.status = 'review' AND r.received_crypto > 0
                                 AND COALESCE(r.review_at, r.detected_at, r.created_at) > now() - interval '48 hours')))
      RETURNING id, user_id, moto_id, start_date, end_date,
                booking_source, cancellation_reason, pay_channel
    )
    SELECT c.id, c.user_id, c.moto_id, c.start_date, c.end_date,
           c.booking_source, c.cancellation_reason, c.pay_channel,
           p.email AS customer_email, p.full_name AS customer_name,
           m.model AS motorcycle_model
      FROM cancelled c
      LEFT JOIN profiles p     ON p.id = c.user_id
      LEFT JOIN motorcycles m  ON m.id = c.moto_id
  LOOP
    -- Web rezervace už dostaly "Nedokončená rezervace" mail z
    -- send_abandoned_booking_emails() po 15 min — neposílej druhý "Storno" mail.
    -- QR i KRYPTO: výjimka = rezervace čekající na převod / krypto (volba mail „nedokončená“ potlačila) →
    -- storno mail dostane, aby zákazník neplatil rezervaci, která už neplatí.
    IF v_row.booking_source = 'web' AND COALESCE(v_row.pay_channel, '') NOT IN ('qr', 'crypto') THEN
      CONTINUE;
    END IF;

    IF v_row.customer_email IS NULL OR v_row.customer_email = '' THEN CONTINUE; END IF;
    IF v_url IS NULL OR v_url = '' OR v_key IS NULL OR v_key = '' THEN
      RAISE WARNING 'auto_cancel_expired_pending: app_settings missing — skipping mail for %', v_row.id;
      CONTINUE;
    END IF;

    BEGIN
      PERFORM net.http_post(
        url     := v_url || '/functions/v1/send-cancellation-email',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || v_key
        ),
        body    := jsonb_build_object(
          'booking_id',           v_row.id,
          'customer_email',       v_row.customer_email,
          'customer_name',        COALESCE(v_row.customer_name, ''),
          'motorcycle',           COALESCE(v_row.motorcycle_model, ''),
          'start_date',           v_row.start_date,
          'end_date',             v_row.end_date,
          'cancellation_reason',  v_row.cancellation_reason,
          'cancelled_by_source',  'auto',
          'refund_amount',        0,
          'refund_percent',       0,
          'source',               COALESCE(v_row.booking_source, 'app')
        )
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'auto_cancel_expired_pending: mail call failed for %: %', v_row.id, SQLERRM;
    END;
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION public.auto_cancel_expired_pending() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_cancel_expired_pending() TO service_role;

REVOKE ALL ON FUNCTION public.admin_open_refunds() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_open_refunds() TO authenticated, service_role;
