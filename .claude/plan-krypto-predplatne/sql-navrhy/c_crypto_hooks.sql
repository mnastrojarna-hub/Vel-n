-- =============================================================================
-- KRYPTO c (6/6): zásahy do EXISTUJÍCÍCH funkcí + nová set_booking_crypto_payment
--
-- 1) auto_cancel_expired_pending: CELÉ živé tělo (shodné s 20261130c_qr_hold_from_request.sql), změny jen dvě:
--    a) nezruší rezervaci s čekající / rozjetou krypto platbou (crypto_payment_requests.hold_until > now());
--    b) storno e-mail dostane i webová rezervace čekající na krypto (jako u QR — zákazník nesmí platit zrušenou).
-- 2) set_booking_crypto_payment (jen server): obdoba set_booking_qr_payment — pay_channel / chosen_payment_method
--    = 'crypto', potlačí e-mail „nedokončená rezervace“. payment_method NEMĚNÍ (nastaví ho až confirm_payment).
-- set_web_booking_chosen_method beze změny — 'crypto' už přijímá (bere libovolný text, zkrácený na 20 znaků).
-- Potřebuje a. Idempotentní. STATE 3, 6.
-- =============================================================================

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
        -- KRYPTO: čekající / rozjetá platba kryptoměnou drží termín do hold_until (u příchozích peněz ≥ 24 h)
        AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests r
                         WHERE r.booking_id = bookings.id AND r.kind = 'booking'
                           AND r.status IN ('pending','detected') AND r.hold_until > now())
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

CREATE OR REPLACE FUNCTION public.set_booking_crypto_payment(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_b bookings%ROWTYPE;
BEGIN
  IF auth.role() IS NOT NULL AND auth.role() <> 'service_role' THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  SELECT * INTO v_b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF v_b.payment_status = 'paid' THEN RETURN jsonb_build_object('success', false, 'error', 'already_paid'); END IF;
  IF v_b.status::text NOT IN ('pending', 'reserved') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
  UPDATE bookings
     SET pay_channel             = 'crypto',
         chosen_payment_method   = 'crypto',
         abandoned_email_sent_at = COALESCE(abandoned_email_sent_at, now()),   -- potlač „nedokončená rezervace“
         updated_at              = now()
   WHERE id = p_booking_id;
  RETURN jsonb_build_object('success', true, 'booking_id', p_booking_id);
END $$;
REVOKE ALL ON FUNCTION public.set_booking_crypto_payment(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_booking_crypto_payment(uuid) TO service_role;
