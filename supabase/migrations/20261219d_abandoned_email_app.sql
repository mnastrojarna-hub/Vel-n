-- =====================================================================
-- 20261219d — E-mail „nedokončená rezervace“ i pro rezervace z appky
-- =====================================================================
-- Schváleno majitelem 2026-12-18. Vyžaduje 20261219a + b. Celé znění funkce = dnešní znění (20261023c) s úpravami:
--   1) větev AB bere i rezervace z appky, ale JEN s vyžádaným oknem na zaplacení (pay_hold_until) — tedy
--      jen z nové appky při zapnutém kanálu; nikdy ne rezervaci čekající na převod / krypto;
--   2) odkaz „Dokončit“ u rezervace z appky = https://www.motogo24.cz/app/reservations?pay=<id> (v appce už
--      dnes existuje přesměrování /app/… → stejná obrazovka; web potřebuje stránku /app/* — WEB_SPEC);
--   3) do těla mailu navíc booking_kind a expires_at (text lhůty má edge skládat z expires_at);
--   4) doplněn SET search_path (funkce ho neměla).
-- Web rezervace beze změny. Zákazník, který rezervaci v appce sám zruší, mail nedostane (status není pending).
-- Idempotentní.

CREATE OR REPLACE FUNCTION public.send_abandoned_booking_emails()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url         text;
  v_key         text;
  v_row         record;
  v_sent_ab     int := 0;
  v_sent_docs   int := 0;
  v_pay_url     text;
  v_docs_url    text;
  v_site_url    text := 'https://www.motogo24.cz';
  v_app_url     text := 'https://www.motogo24.cz/app/reservations';   -- App Link (Android) / stránka webu s návodem
BEGIN
  SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
  SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';

  IF v_url IS NULL OR v_url = '' OR v_key IS NULL OR v_key = '' THEN
    RAISE WARNING 'send_abandoned_booking_emails: app_settings missing — abort';
    RETURN jsonb_build_object('error', 'app_settings_missing');
  END IF;

  -- PATH AB: pending + unpaid (web) — 15 min od created_at. Obnovené rezervace
  -- (restored_at) se přeskakují — obnovil je admin, „nedokončená" nejsou.
  FOR v_row IN
    SELECT b.id, b.user_id, b.moto_id, b.start_date, b.end_date, b.total_price,
           b.stripe_checkout_url, b.checkout_started_at, b.created_at, b.booking_kind, b.booking_source,
           p.email AS customer_email, p.full_name AS customer_name,
           COALESCE(NULLIF(b.language, ''), p.language) AS customer_language,
           m.model AS motorcycle_model
      FROM bookings b
      LEFT JOIN profiles    p ON p.id = b.user_id
      LEFT JOIN motorcycles m ON m.id = b.moto_id
     WHERE (b.booking_source = 'web'
            -- 2026-12-19: rezervace z appky s vyžádaným oknem na zaplacení (booking_pay_window), kterému
            -- zbývá aspoň 15 min; bez okna (stará appka, 30 min) se neposílá nic — jako dosud
            OR (b.booking_source = 'app' AND b.pay_hold_until IS NOT NULL
                AND b.pay_hold_until > now() + interval '15 minutes'
                AND COALESCE(b.pay_channel, '') NOT IN ('qr', 'crypto')
                AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests r
                                 WHERE r.booking_id = b.id AND r.status IN ('pending', 'detected', 'review'))))
       AND b.status                = 'pending'
       AND b.payment_status        = 'unpaid'
       AND b.restored_at           IS NULL
       AND b.abandoned_email_sent_at IS NULL
       AND b.created_at < now() - interval '15 minutes'
  LOOP
    IF v_row.customer_email IS NULL OR v_row.customer_email = '' THEN CONTINUE; END IF;

    v_pay_url := COALESCE(NULLIF(v_row.stripe_checkout_url, ''), v_site_url || '/rezervace?resume=' || v_row.id::text);
    -- 2026-10-23: výpůjčka výbavy se dokončuje na své stránce (pending → znovu platba; Stripe odkaz může být prošlý)
    IF v_row.booking_kind = 'gear' THEN
      v_pay_url := v_site_url || '/pujceni-obleceni?resume=' || v_row.id::text;
    END IF;
    -- 2026-12-19: rezervace z appky se dokončuje v appce (panel „Dokončit platbu“)
    IF v_row.booking_source = 'app' THEN
      v_pay_url := v_app_url || '?pay=' || v_row.id::text;
    END IF;

    BEGIN
      PERFORM net.http_post(
        url     := v_url || '/functions/v1/send-booking-email',
        headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
        body    := jsonb_build_object(
          'type','booking_abandoned','source',v_row.booking_source,'booking_id',v_row.id,
          'customer_email',v_row.customer_email,'customer_name',COALESCE(v_row.customer_name,''),
          'motorcycle',COALESCE(v_row.motorcycle_model,''),'start_date',v_row.start_date,
          'end_date',v_row.end_date,'total_price',v_row.total_price,
          'pay_url',v_pay_url,'resume_link',v_pay_url,'language',COALESCE(v_row.customer_language,'cs'),
          'booking_kind',v_row.booking_kind,
          'expires_at',public._booking_pay_expires_at((SELECT x FROM bookings x WHERE x.id = v_row.id))
        )
      );
      UPDATE bookings SET abandoned_email_sent_at = now() WHERE id = v_row.id;
      v_sent_ab := v_sent_ab + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'send_abandoned_booking_emails AB: mail call failed for %: %', v_row.id, SQLERRM;
    END;
  END LOOP;

  -- PATH C: paid + reserved/active + NEDOKONČIL krok dokladů (docs_completed_at IS NULL),
  -- 30 min od confirmed_at. Jen samoobslužné vyzvednutí (obslužná/delivery = doklady
  -- nepovinné, ověří obsluha → žádná připomínka). Dětská motorka: docs_completed_at
  -- se stejně nastaví při „Hotovo", takže nezacyklí.
  FOR v_row IN
    SELECT b.id, b.user_id, b.moto_id, b.start_date, b.end_date, b.confirmed_at, b.booking_kind,
           p.email AS customer_email, p.full_name AS customer_name,
           COALESCE(NULLIF(b.language, ''), p.language) AS customer_language,
           m.model AS motorcycle_model
      FROM bookings b
      LEFT JOIN profiles    p  ON p.id  = b.user_id
      LEFT JOIN motorcycles m  ON m.id  = b.moto_id
      -- 2026-10-23: výpůjčka výbavy = pobočka z rezervace (obslužná Mezná → bez připomínky jako motorka)
      LEFT JOIN branches    br ON br.id = CASE WHEN b.booking_kind = 'gear' THEN b.branch_id ELSE m.branch_id END
     WHERE b.booking_source             = 'web'
       AND b.status                     IN ('reserved','active')
       AND b.payment_status             = 'paid'
       AND b.docs_completed_at          IS NULL
       AND b.docs_reminder_sent_at      IS NULL
       AND b.confirmed_at < now() - interval '30 minutes'
       AND COALESCE(br.type, '')         <> 'obslužná'
       AND COALESCE(b.pickup_method, '') <> 'delivery'
       -- výbava: krok dokladů web ukáže jen když opravdu chybí (doklad totožnosti + 18+) → připomínka jen tehdy
       AND (b.booking_kind IS DISTINCT FROM 'gear' OR public.booking_docs_gate(b.id) IS NOT NULL)
  LOOP
    IF v_row.customer_email IS NULL OR v_row.customer_email = '' THEN CONTINUE; END IF;

    v_docs_url := v_site_url || '/rezervace?resume=' || v_row.id::text;
    IF v_row.booking_kind = 'gear' THEN
      v_docs_url := v_site_url || '/pujceni-obleceni?resume=' || v_row.id::text || '&docs=1';
    END IF;

    BEGIN
      PERFORM net.http_post(
        url     := v_url || '/functions/v1/send-booking-email',
        headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
        body    := jsonb_build_object(
          'type','booking_missing_docs','source','web','booking_id',v_row.id,
          'customer_email',v_row.customer_email,'customer_name',COALESCE(v_row.customer_name,''),
          'motorcycle',COALESCE(v_row.motorcycle_model,''),'start_date',v_row.start_date,
          'end_date',v_row.end_date,'docs_url',v_docs_url,'language',COALESCE(v_row.customer_language,'cs')
        )
      );
      UPDATE bookings SET docs_reminder_sent_at = now() WHERE id = v_row.id;
      v_sent_docs := v_sent_docs + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'send_abandoned_booking_emails C: mail call failed for %: %', v_row.id, SQLERRM;
    END;
  END LOOP;

  RETURN jsonb_build_object('sent_abandoned', v_sent_ab, 'sent_missing_docs', v_sent_docs);
END;
$function$;

REVOKE ALL ON FUNCTION public.send_abandoned_booking_emails() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_abandoned_booking_emails() TO service_role;
