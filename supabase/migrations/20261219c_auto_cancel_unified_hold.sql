-- =====================================================================
-- 20261219c — auto_cancel_expired_pending: lhůta z nastavení + vyžádané okno na zaplacení
-- =====================================================================
-- Schváleno majitelem 2026-12-18. Vyžaduje 20261219a + b. Celé znění funkce = dnešní znění (20261214d7) s těmito úpravami:
--   1) lhůta webu z _pay_hold_minutes('booking') (bez nastavení 240 min = dnes), appka 30 min jako dnes;
--   2) rezervaci s platným pay_hold_until cron neruší dřív, než okno skončí;
--   3) důvod zrušení nese skutečnou lhůtu („… do 3 hodin“);
--   4) rezervace z appky, která dostala mail „nedokončená rezervace“, nedostane ještě storno mail (jako web).
-- Bez nastavení a bez vyžádaných oken se chová přesně jako dnes. Cron job se nemění. Idempotentní.

CREATE OR REPLACE FUNCTION public.auto_cancel_expired_pending()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_key text;
  v_row record;
  v_web integer := public._pay_hold_minutes('booking');       -- 240, s jednotnou lhůtou hodnota z nastavení
  v_app integer := public._pay_hold_minutes('booking_app');   -- 30 (appka bez vyžádaného okna)
BEGIN
  SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
  SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';

  FOR v_row IN
    WITH cancelled AS (
      UPDATE bookings SET
        status               = 'cancelled',
        cancellation_reason  = CASE
          WHEN pay_hold_until IS NULL AND (booking_source = 'app' OR restored_by_source = 'app')   -- D3
            THEN 'Automaticky zrušeno — nezaplaceno do ' || public._pay_hold_label(v_app)
          ELSE  'Automaticky zrušeno — nezaplaceno do ' || public._pay_hold_label(v_web)
        END,
        cancelled_at         = now(),
        cancelled_by_source  = 'auto'
      WHERE status = 'pending'
        AND payment_status = 'unpaid'
        AND (                                                                       -- D3
          -- běžné (neobnovené) rezervace jako dosud
          (restored_at IS NULL AND (
            (booking_source = 'app' AND created_at < now() - make_interval(mins => v_app))
            -- QR: u platby převodem běží 4 h od zvolení QR (qr_requested_at), jinak od založení
            OR (booking_source = 'web'
                AND GREATEST(created_at, COALESCE(qr_requested_at, created_at)) < now() - make_interval(mins => v_web))
          ))
          -- obnovené zákazníkem v appce: 30 min od obnovení
          OR (restored_by_source = 'app' AND restored_at < now() - make_interval(mins => v_app))
          -- obnovené ve Velínu (restored_by_source NULL) cron neruší — řeší admin
        )
        -- 2026-12-19: vyžádané okno na zaplacení (appka: booking_pay_window; QR: set_booking_qr_payment)
        -- drží rezervaci do pay_hold_until; okno z doby před obnovením neplatí
        AND (pay_hold_until IS NULL OR pay_hold_until < now()
             OR pay_hold_until <= COALESCE(restored_at, created_at))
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
                booking_source, cancellation_reason, pay_channel,
                pay_hold_until, abandoned_email_sent_at
    )
    SELECT c.id, c.user_id, c.moto_id, c.start_date, c.end_date,
           c.booking_source, c.cancellation_reason, c.pay_channel,
           c.pay_hold_until, c.abandoned_email_sent_at,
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
    -- 2026-12-19: totéž pro rezervaci z appky s vyžádaným oknem, která už mail „nedokončená“ dostala
    IF v_row.booking_source = 'app' AND v_row.pay_hold_until IS NOT NULL AND v_row.abandoned_email_sent_at IS NOT NULL
       AND COALESCE(v_row.pay_channel, '') NOT IN ('qr', 'crypto') THEN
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
