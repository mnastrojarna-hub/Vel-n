-- =============================================================================
-- KRYPTO d3 (zpevnění): založení požadavku — stropy zakládání, držení termínu od prvního požadavku
--
-- Nahrazuje těla z b1 (create_crypto_payment_request, get_crypto_payment_request).
--   H2  strop zakládání: na minci za hodinu, na cíl za den (+ crypto_request_guard: IP / e-mail) → too_many_requests;
--       nezaplacený požadavek se sleduje 7 dní po lhůtě (s penězi 30 — d2)
--   H5  držení termínu se počítá od PRVNÍHO krypto požadavku rezervace (opakováním / změnou mince se neprodlouží);
--       rezervace z appky drží 30 min od prvního požadavku, déle jen se zachycenými penězi
--   M13 jedinečná částka napříč mincemi na téže pevné adrese;  L16 adresa s jakýmkoli převodem se už nepřidělí
-- Potřebuje d1, d2. Idempotentní. STATE 1, 3, 6.
-- =============================================================================

-- Pokusy o založení (jen otisky IP / e-mailu; řádky starší 2 dnů se mažou při dalším volání).
CREATE TABLE IF NOT EXISTS public.crypto_request_log (
  id         bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  asset      text,
  ip_hash    text,
  email_hash text,
  target     text
);
CREATE INDEX IF NOT EXISTS idx_crypto_request_log_ip ON public.crypto_request_log (ip_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_crypto_request_log_email ON public.crypto_request_log (email_hash, created_at);
ALTER TABLE public.crypto_request_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crypto_request_log FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.crypto_request_log_id_seq FROM anon, authenticated;

-- Strop podle IP a e-mailu PŘED založením objednávky / požadavku (volá edge; admin / server ho nevolá).
CREATE OR REPLACE FUNCTION public.crypto_request_guard(p_asset text, p_ip text DEFAULT NULL, p_email text DEFAULT NULL, p_target text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ip text := CASE WHEN COALESCE(btrim(p_ip), '') NOT IN ('', 'unknown') THEN md5(btrim(p_ip)) END;
  v_mail text := CASE WHEN COALESCE(btrim(p_email), '') <> '' THEN md5(lower(btrim(p_email))) END;
  v_max integer := public._crypto_setting('max_requests_per_client_hour', 8)::integer; v_n integer;
BEGIN
  DELETE FROM crypto_request_log WHERE created_at < now() - interval '2 days';
  IF v_ip IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('crypto_guard_' || v_ip));
    SELECT count(*) INTO v_n FROM crypto_request_log WHERE ip_hash = v_ip AND created_at > now() - interval '1 hour';
    IF v_n >= v_max THEN RETURN jsonb_build_object('allowed', false, 'error', 'too_many_requests', 'scope', 'ip'); END IF;
  END IF;
  IF v_mail IS NOT NULL THEN
    SELECT count(*) INTO v_n FROM crypto_request_log WHERE email_hash = v_mail AND created_at > now() - interval '1 hour';
    IF v_n >= v_max THEN RETURN jsonb_build_object('allowed', false, 'error', 'too_many_requests', 'scope', 'email'); END IF;
  END IF;
  INSERT INTO crypto_request_log (asset, ip_hash, email_hash, target) VALUES (left(p_asset, 20), v_ip, v_mail, left(p_target, 60));
  RETURN jsonb_build_object('allowed', true);
END $$;
REVOKE ALL ON FUNCTION public.crypto_request_guard(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crypto_request_guard(text, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.create_crypto_payment_request(
  p_kind text, p_asset text, p_amount_czk numeric, p_booking_id uuid DEFAULT NULL, p_order_id uuid DEFAULT NULL,
  p_hold_minutes integer DEFAULT NULL, p_chg text DEFAULT NULL, p_srv text DEFAULT NULL, p_change_kind text DEFAULT NULL,
  p_language text DEFAULT NULL, p_source text DEFAULT NULL, p_created_by uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_czk numeric := round(COALESCE(p_amount_czk, 0), 2); v_hash text := CASE WHEN p_chg IS NOT NULL THEN md5(p_chg) END;
  w crypto_wallets%ROWTYPE; v_rate crypto_rates%ROWTYPE; r crypto_payment_requests%ROWTYPE;
  v_st text; v_pay text; v_due numeric; v_dec integer; v_step numeric; v_amt numeric; v_addr text; v_idx integer;
  v_min integer; v_tries integer := 0; v_app boolean := false; v_first timestamptz; v_exp timestamptz; v_hold timestamptz;
BEGIN
  IF auth.role() IS NOT NULL AND auth.role() <> 'service_role' THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  IF v_czk <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_amount'); END IF;
  IF v_czk < public._crypto_setting('min_czk', 50) THEN RETURN jsonb_build_object('success', false, 'error', 'below_minimum'); END IF;
  SELECT * INTO w FROM crypto_wallets WHERE asset = p_asset;
  IF NOT FOUND OR NOT w.enabled THEN RETURN jsonb_build_object('success', false, 'error', 'asset_disabled'); END IF;
  SELECT * INTO v_rate FROM crypto_rates WHERE asset = p_asset;
  IF NOT FOUND OR v_rate.fetched_at <= now() - make_interval(mins => public._crypto_setting('rate_max_age_minutes', 15)::integer) THEN
    RETURN jsonb_build_object('success', false, 'error', 'rate_stale');
  END IF;

  -- cíl (zamčený řádek = souběžná volání téhož cíle čekají na sebe)
  IF p_kind = 'shop_order' AND p_order_id IS NOT NULL AND p_booking_id IS NULL THEN
    SELECT status, payment_status INTO v_st, v_pay FROM shop_orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
    IF v_pay = 'paid' THEN RETURN jsonb_build_object('success', false, 'error', 'already_paid'); END IF;
    IF v_st IN ('cancelled', 'refunded', 'returned') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    SELECT * INTO r FROM crypto_payment_requests WHERE order_id = p_order_id AND status IN ('pending','detected') FOR UPDATE;
  ELSIF p_kind IN ('booking','surcharge','booking_change') AND p_booking_id IS NOT NULL AND p_order_id IS NULL THEN
    SELECT status::text, payment_status::text, mod_surcharge_due, (booking_source = 'app' OR restored_by_source = 'app')
      INTO v_st, v_pay, v_due, v_app FROM bookings WHERE id = p_booking_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
    IF p_kind = 'booking' THEN
      IF v_pay = 'paid' THEN RETURN jsonb_build_object('success', false, 'error', 'already_paid'); END IF;
      IF v_st NOT IN ('pending', 'reserved') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    ELSIF p_kind = 'surcharge' THEN
      IF COALESCE(v_due, 0) <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'already_paid'); END IF;
      IF v_st NOT IN ('pending', 'reserved', 'active') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    ELSE
      IF COALESCE(p_chg, '') = '' THEN RETURN jsonb_build_object('success', false, 'error', 'missing_change'); END IF;
      IF v_st NOT IN ('reserved', 'active') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    END IF;
    SELECT * INTO r FROM crypto_payment_requests WHERE kind = p_kind AND booking_id = p_booking_id
       AND status IN ('pending','detected') FOR UPDATE;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'bad_target');
  END IF;

  IF r.id IS NOT NULL AND (r.status = 'detected' OR (r.asset = p_asset AND r.amount_czk = v_czk AND r.chg_hash IS NOT DISTINCT FROM v_hash
                                                    AND r.expires_at > now())) THEN
    RETURN (to_jsonb(r) - 'chg' - 'srv' - 'chg_hash' - 'rate_sources') || jsonb_build_object('success', true, 'reused', true);
  END IF;
  -- H2: stropy zakládání (obsluha z Velínu bez stropu). Kontrola PŘED zrušením starého požadavku.
  IF COALESCE(p_source, '') <> 'velin' THEN
    IF (SELECT count(*) FROM crypto_payment_requests WHERE asset = p_asset AND created_at > now() - interval '1 hour')
         >= public._crypto_setting('max_requests_per_hour', 60) THEN
      RETURN jsonb_build_object('success', false, 'error', 'too_many_requests', 'scope', 'asset');
    END IF;
    IF (SELECT count(*) FROM crypto_payment_requests WHERE created_at > now() - interval '24 hours'
          AND ((p_booking_id IS NOT NULL AND booking_id = p_booking_id) OR (p_order_id IS NOT NULL AND order_id = p_order_id)))
         >= public._crypto_setting('max_requests_per_target_day', 12) THEN
      RETURN jsonb_build_object('success', false, 'error', 'too_many_requests', 'scope', 'target');
    END IF;
  END IF;
  IF r.id IS NOT NULL THEN
    UPDATE crypto_payment_requests
       SET status = CASE WHEN expires_at <= now() THEN 'expired' ELSE 'cancelled' END,
           note = COALESCE(note || ' · ', '') || 'nahrazeno novým požadavkem'
     WHERE id = r.id;
  END IF;

  -- jedna mince = jedna fronta přidělování (souběh nedostane stejnou adresu ani částku)
  PERFORM pg_advisory_xact_lock(hashtext('crypto_' || p_asset));
  v_dec := public._crypto_decimals(p_asset);
  v_step := power(10::numeric, -v_dec);
  v_amt := ceil(v_czk / v_rate.czk * power(10::numeric, v_dec)) / power(10::numeric, v_dec);   -- nahoru
  IF w.mode = 'static' THEN
    v_addr := w.address;
    -- M13: částka jedinečná mezi VŠEMI mincemi, které sdílejí tuto adresu (i prošlé, dokud se sledují)
    PERFORM pg_advisory_xact_lock(hashtext('crypto_addr_' || lower(v_addr)));
    WHILE EXISTS (SELECT 1 FROM crypto_payment_requests WHERE match_mode = 'amount' AND lower(address) = lower(v_addr)
                   AND amount_crypto = v_amt AND (watch_until > now() OR status IN ('pending','detected'))) LOOP
      v_tries := v_tries + 1;
      IF v_tries > 200 THEN RETURN jsonb_build_object('success', false, 'error', 'no_free_amount'); END IF;
      v_amt := v_amt + v_step;
    END LOOP;
  ELSE
    -- L16: adresa, na kterou kdy cokoli přišlo (nebo patří rozjetému / uzavřenému požadavku), se už nepřidělí
    SELECT a.idx, a.address INTO v_idx, v_addr FROM crypto_addresses a
     WHERE a.asset = p_asset AND NOT a.funded
       AND NOT EXISTS (SELECT 1 FROM crypto_transactions t WHERE t.asset = a.asset AND t.address = a.address)
       AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests q WHERE q.asset = a.asset AND q.address = a.address
                        AND (q.watch_until > now() OR q.status IN ('pending','detected','review','paid','failed')
                             OR q.detected_at IS NOT NULL OR q.received_crypto > 0))
     ORDER BY a.idx LIMIT 1;
    IF v_idx IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'no_free_address'); END IF;
  END IF;

  v_min := COALESCE(p_hold_minutes, CASE WHEN p_kind = 'booking' THEN public._crypto_setting('quote_minutes_booking', 180)
                                         ELSE public._crypto_setting('quote_minutes_other', 1440) END::integer);
  v_min := GREATEST(10, LEAST(v_min, 10080));    -- 10 min … 7 dní
  v_exp := now() + make_interval(mins => v_min);
  v_hold := v_exp;
  IF p_kind = 'booking' THEN
    -- H5: termín drží nejdéle lhůta PRVNÍHO krypto požadavku této rezervace (appka: 30 min od něj)
    SELECT min(created_at) INTO v_first FROM crypto_payment_requests WHERE booking_id = p_booking_id AND kind = 'booking';
    v_first := COALESCE(v_first, now());
    v_hold := LEAST(v_exp, v_first + make_interval(mins => v_min),
                    CASE WHEN COALESCE(v_app, false) THEN v_first + interval '30 minutes' ELSE 'infinity'::timestamptz END);
    -- lhůta zobrazená zákazníkovi = skutečné držení termínu (nejméně 10 min na odeslání)
    v_exp := LEAST(v_exp, GREATEST(v_hold, now() + interval '10 minutes'));
  END IF;
  INSERT INTO crypto_payment_requests (kind, booking_id, order_id, chg, srv, chg_hash, change_kind, asset, match_mode,
    address, address_idx, amount_czk, rate_czk, rate_sources, amount_crypto, min_confirmations,
    expires_at, hold_until, watch_until, source, language, created_by)
  VALUES (p_kind, p_booking_id, p_order_id, p_chg, p_srv, v_hash, NULLIF(left(COALESCE(p_change_kind, ''), 20), ''),
    p_asset, CASE WHEN w.mode = 'static' THEN 'amount' ELSE 'address' END, v_addr, v_idx, v_czk, v_rate.czk,
    v_rate.sources, v_amt, w.min_confirmations, v_exp, v_hold, v_exp + interval '7 days',
    CASE WHEN p_source IN ('web','app','velin') THEN p_source END, NULLIF(left(COALESCE(p_language, ''), 5), ''), p_created_by)
  RETURNING * INTO r;
  RETURN (to_jsonb(r) - 'chg' - 'srv' - 'chg_hash' - 'rate_sources') || jsonb_build_object('success', true, 'reused', false);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('success', false, 'error', 'request_conflict');
END $$;

-- Stav pro čekací obrazovku: beze změny oprávnění, navíc pending_crypto (viděno, zatím nepotvrzeno sítí).
CREATE OR REPLACE FUNCTION public.get_crypto_payment_request(p_request_id uuid DEFAULT NULL, p_booking_id uuid DEFAULT NULL,
                                                             p_order_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r crypto_payment_requests%ROWTYPE; v_owner uuid;
BEGIN
  IF p_request_id IS NOT NULL THEN
    SELECT * INTO r FROM crypto_payment_requests WHERE id = p_request_id;
  ELSIF p_order_id IS NOT NULL THEN
    SELECT * INTO r FROM crypto_payment_requests WHERE order_id = p_order_id
     ORDER BY (status IN ('pending','detected')) DESC, created_at DESC LIMIT 1;
  ELSIF p_booking_id IS NOT NULL THEN
    SELECT user_id INTO v_owner FROM bookings WHERE id = p_booking_id;
    IF NOT (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role'
            OR (auth.uid() IS NOT NULL AND auth.uid() = v_owner)) THEN
      RETURN jsonb_build_object('error', 'login_required');
    END IF;
    SELECT * INTO r FROM crypto_payment_requests WHERE booking_id = p_booking_id
     ORDER BY (status IN ('pending','detected')) DESC, created_at DESC LIMIT 1;
  ELSE
    RETURN jsonb_build_object('error', 'missing_identifier');
  END IF;
  IF r.id IS NULL THEN RETURN jsonb_build_object('status', 'none'); END IF;
  RETURN jsonb_build_object(
    'request_id', r.id, 'kind', r.kind, 'booking_id', r.booking_id, 'order_id', r.order_id,
    'status', CASE WHEN r.status = 'pending' AND r.expires_at <= now() THEN 'expired' ELSE r.status END,
    'reason', CASE WHEN r.status IN ('review','failed') THEN r.reason END,
    'asset', r.asset, 'address', r.address, 'amount_crypto', r.amount_crypto, 'amount_czk', r.amount_czk,
    'rate_czk', r.rate_czk, 'expires_at', r.expires_at, 'received_crypto', r.received_crypto, 'pending_crypto', r.pending_crypto,
    'confirmations', COALESCE(r.confirmations, 0), 'min_confirmations', r.min_confirmations,
    'change_kind', r.change_kind, 'created_at', r.created_at, 'paid_at', r.paid_at);
END $$;


REVOKE ALL ON FUNCTION public.create_crypto_payment_request(text, text, numeric, uuid, uuid, integer, text, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_crypto_payment_request(text, text, numeric, uuid, uuid, integer, text, text, text, text, text, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.get_crypto_payment_request(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_crypto_payment_request(uuid, uuid, uuid) TO anon, authenticated, service_role;
