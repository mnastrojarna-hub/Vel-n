-- Marketing: „zaplacená rezervace“ jen jedním způsobem — stejně jako v celém Velínu (nezrušená, zaplacená, ne zkušební,
-- ne výpůjčka z předplatného). Dnes to čtyři funkce počítají třemi způsoby a započítávají i zrušené rezervace, takže
-- dlaždice a tabulka zdrojů nemusí sedět. Hlášení do Google a Facebooku se nemění. Těla funkcí se berou z živé databáze,
-- mění se jen uvedená podmínka; nenajde-li se přesně, nic se neprovede. Bezpečné spustit opakovaně.
CREATE OR REPLACE FUNCTION public.booking_is_realized(b public.bookings) RETURNS boolean
  LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT COALESCE(b.status::text, '') <> 'cancelled'
     AND COALESCE(b.payment_status::text, 'unpaid') IN ('paid', 'partial_refund', 'refund_pending', 'refunded')
     AND NOT COALESCE(b.is_test, false) AND b.subscription_id IS NULL
$$;
REVOKE ALL ON FUNCTION public.booking_is_realized(public.bookings) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.booking_is_realized(public.bookings) TO authenticated, service_role;

DO $do$
DECLARE
  f text; x record; d text; o text;
  ok constant text := 'public.booking_is_realized(b)';
  pay constant text := $q$b.payment_status::text IN ('paid', 'partial_refund')$q$;
BEGIN
  FOREACH f IN ARRAY ARRAY['mkt_day_summary', 'mkt_sources_ads', 'mkt_sources_summary', 'heard_from_summary'] LOOP
    o := pg_get_functiondef(format('public.%I(date, date)', f)::regprocedure);
    CONTINUE WHEN position('booking_is_realized' IN o) > 0;   -- už upraveno
    d := o;
    FOR x IN SELECT * FROM (VALUES
      ('mkt_day_summary', 1, $q$payment_status::text <> 'unpaid')::integer$q$, ok || ')::integer'),
      ('mkt_day_summary', 1, $q$payment_status::text IN ('paid', 'partial_refund')$q$, ok),
      ('mkt_day_summary', 1, E'AS revenue_czk\n      FROM bookings\n', E'AS revenue_czk\n      FROM bookings b\n'),
      ('mkt_day_summary', 1, 'min(created_at) AS first_at FROM bookings', 'min(created_at) AS first_at FROM bookings b'),
      ('mkt_day_summary', 1, $q$COALESCE(is_test, false) = false AND payment_status::text <> 'unpaid' AND user_id$q$, ok || ' AND user_id'),
      ('mkt_sources_ads', 2, pay, ok),
      ('mkt_sources_summary', 2, pay, ok),
      ('heard_from_summary', 1, pay, ok),
      ('heard_from_summary', 1, $q$b.payment_status::text IN ('paid', 'partial_refund', 'refunded')$q$, ok)
    ) v(fn, n, a, b) WHERE v.fn = f LOOP
      IF (length(d) - length(replace(d, x.a, ''))) / length(x.a) <> x.n THEN
        RAISE EXCEPTION '% má jiné tělo, než se čekalo („%“) — nic se nemění', f, x.a;
      END IF;
      d := replace(d, x.a, x.b);
    END LOOP;
    EXECUTE d;
  END LOOP;
END $do$;

-- Uložená denní čísla starší než 35 dní denní úloha sama nepřepočítá → jednou přepsat.
UPDATE public.mkt_daily_facts f
   SET bookings_paid = s.bookings_paid, revenue_czk = s.revenue_czk, new_customers = s.new_customers
  FROM public.mkt_day_summary((SELECT min(day) FROM public.mkt_daily_facts), (SELECT max(day) FROM public.mkt_daily_facts)) s
 WHERE s.day = f.day
   AND (f.bookings_paid, f.revenue_czk, f.new_customers) IS DISTINCT FROM (s.bookings_paid, s.revenue_czk, s.new_customers);
