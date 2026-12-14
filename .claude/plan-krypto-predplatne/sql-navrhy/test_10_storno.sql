-- T200–T219: storno 100 % pro předplatitele (P13 A1, B2, C1) — jeden pomocník na všech místech výpočtu procenta
DO $$
DECLARE u uuid := pg_temp.mku(10); n uuid := pg_temp.mku(11); g uuid := pg_temp.mku(12); s uuid; t date := public._sub_today();
  b1 uuid; b2 uuid; b3 uuid; b4 uuid; b5 uuid; v jsonb; r bookings; m1 uuid := pg_temp.mkm(101); m2 uuid := pg_temp.mkm(102, 1500);
  m4 uuid := pg_temp.mkm(104, 1200); m5 uuid := pg_temp.mkm(105);
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'bank');
  -- běžně placená rezervace předplatitele, začíná DNES (pásma by dala 0 %)
  b1 := pg_temp.mkpaid(u, m1, t, t + 2, 3000);
  -- stejná rezervace zákazníka bez předplatného
  b2 := pg_temp.mkpaid(n, m2, t, t + 2, 4500);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.get_booking_cancel_terms(b1);
  PERFORM pg_temp.ok('T200 náhled storna: předplatitel 100 % i v den začátku (reason subscriber)',
    (v->>'refund_pct')::int = 100 AND (v->>'free_cancel')::boolean AND v->>'reason' = 'subscriber' AND (v->>'refund_amount')::numeric = 3000, v::text);
  v := public.get_booking_cancel_terms(b2);
  PERFORM pg_temp.ok('T200b cizí rezervaci náhled neukáže', v->>'error' = 'not_found', v::text);
  PERFORM pg_temp.as_(n, 'authenticated');
  v := public.get_booking_cancel_terms(b2);
  PERFORM pg_temp.ok('T201 náhled storna: bez předplatného platí pásma (dnes 0 %)',
    (v->>'refund_pct')::int = 0 AND NOT (v->>'free_cancel')::boolean AND v->>'reason' = 'bands' AND (v->>'refund_amount')::numeric = 0, v::text);
  v := public.cancel_booking_tracked(b2, 'test');
  PERFORM pg_temp.ok('T201b storno bez předplatného v den začátku = 0 % (beze změny)', (v->>'refund_percent')::int = 0 AND NOT (v ? 'free_cancel'), v::text);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.cancel_booking_tracked(b1, 'test');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T202 storno předplatitele v den začátku = 100 %, v auditu free_cancel',
    (v->>'refund_percent')::int = 100 AND (v->>'refund_amount')::numeric = 3000 AND (v->>'free_cancel')::boolean
    AND (SELECT refund_percent FROM booking_cancellations WHERE booking_id = b1 ORDER BY created_at DESC LIMIT 1) = 100
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s AND type = 'free_cancel' AND booking_id = b1), v::text);
  -- zkrácení běžné rezervace předplatitele zítra (pásma < 100 %)
  b3 := pg_temp.mkpaid(u, m5, t + 1, t + 4, 4000);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.shorten_booking_with_refund(b3, t + 1, t + 2, 'test');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM bookings WHERE id = b3;
  PERFORM pg_temp.ok('T203 zkrácení předplatitele: 100 % ceny odebraných dnů, v historii free_cancel',
    COALESCE((v->>'refund_percent')::int, (v->>'storno_pct')::int) = 100 AND (v->>'refund_amount')::numeric = 2000
    AND (r.modification_history->-1->>'free_cancel')::boolean, v::text || ' ' || COALESCE((r.modification_history->-1)::text, ''));
  b4 := pg_temp.mkpaid(n, m2, t + 5, t + 8, 6000);
  PERFORM pg_temp.as_(n, 'authenticated');
  v := public.shorten_booking_with_refund(b4, t + 5, t + 6, 'test');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T203b zkrácení bez předplatného: pásma (za 5 dní < 100 %), bez free_cancel',
    COALESCE((v->>'refund_percent')::int, (v->>'storno_pct')::int) < 100
    AND NOT COALESCE(((SELECT modification_history->-1 FROM bookings WHERE id = b4)->>'free_cancel')::boolean, false), v::text);
  -- jádro změn (apply_booking_changes): zkrácení konce u předplatitele
  b5 := pg_temp.mkpaid(u, m4, t + 6, t + 9, 4800);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.apply_booking_changes(b5, NULL, t + 7, p_dry_run := true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T204 jádro změn (náhled zkrácení): předplatitel 100 %',
    (v->'breakdown'->>'storno_pct')::int = 100 AND (v->>'net_diff')::numeric = -2400, left(v::text, 300));
  -- převzatá (aktivní) rezervace: dnešní pravidla
  PERFORM pg_temp.ok('T205 aktivní (převzatá) rezervace není „zdarma“',
    NOT public._sub_free_cancel((SELECT b FROM bookings b WHERE id = (SELECT pg_temp.mkb(u, m1, t + 20, t + 21, 'active', 'paid', 3000)))), NULL);
  -- pozastavené předplatné → běžná rezervace podle pásem; výpůjčka z předplatného zdarma vždy
  UPDATE subscriptions SET status = 'suspended' WHERE id = s;
  PERFORM pg_temp.ok('T206 pozastavené předplatné: běžná rezervace podle pásem',
    NOT public._sub_free_cancel((SELECT b FROM bookings b WHERE id = b5)), NULL);
  UPDATE subscriptions SET status = 'active' WHERE id = s;
  PERFORM pg_temp.ok('T206b po obnovení zase 100 %', public._sub_free_cancel((SELECT b FROM bookings b WHERE id = b5)), NULL);
  -- výpůjčka jen výbavy předplatitele: pravidlo neplatí (pozná se VÝHRADNĚ podle booking_kind)
  SELECT b.* INTO r FROM bookings b WHERE b.id = b5;
  r.booking_kind := 'gear'; r.moto_id := NULL;
  PERFORM pg_temp.ok('T207 výpůjčka jen výbavy: bez storna zdarma', NOT public._sub_free_cancel(r), NULL);
  r.booking_kind := 'moto'; r.subscription_id := s; r.user_id := NULL;
  PERFORM pg_temp.ok('T207b výpůjčka z předplatného: zdarma vždy (i bez vazby na účet)', public._sub_free_cancel(r), NULL);
  r.status := 'cancelled';
  PERFORM pg_temp.ok('T207c zrušená / dokončená: ne', NOT public._sub_free_cancel(r), NULL);
  -- anon náhled nedostane
  PERFORM pg_temp.as_(NULL, 'anon');
  BEGIN v := public.get_booking_cancel_terms(b5); EXCEPTION WHEN insufficient_privilege THEN v := '{"error":"forbidden"}'; END;
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T208 nepřihlášený náhled storna nedostane', v ? 'error', v::text);
END $$;

-- výpůjčka z předplatného: zkrácení s placenými dny navíc = 100 % zpět i těsně před začátkem
DO $$
DECLARE u uuid := pg_temp.mku(13); s uuid; t date := public._sub_today(); b uuid; v jsonb; m1 uuid := pg_temp.mkm(106);
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'bank');
  b := pg_temp.mkb(u, m1, t + 1, t + 2);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.apply_subscription_to_booking(b);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_change_booking(b, NULL, t + 4, NULL, false, NULL, 2000, 'pi_t210');
  PERFORM pg_temp.ok('T210 příprava: 2 dny navíc zaplaceny', (v->>'success')::boolean AND (v->>'extra_days')::int = 2, v::text);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_change_booking(b, NULL, t + 2, NULL, true);
  PERFORM pg_temp.ok('T210b zkrácení výpůjčky z předplatného den předem: 100 % za dny navíc',
    (v->>'storno_pct')::int = 100 AND (v->>'refund_amount')::numeric = 2000, v::text);
  v := public.get_booking_cancel_terms(b);
  PERFORM pg_temp.ok('T210c náhled storna výpůjčky z předplatného: 100 %, subscriber', (v->>'refund_pct')::int = 100 AND v->>'reason' = 'subscriber', v::text);
  PERFORM pg_temp.as_(NULL, NULL);
END $$;
