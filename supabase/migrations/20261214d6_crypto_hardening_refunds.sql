-- =============================================================================
-- KRYPTO d6 (zpevnění): vratky — skutečná částka a zbytek, adresa, „odesláno“, zrušení, platnost odkazu
--
-- Nahrazuje těla z b4 (crypto_refund_open, crypto_refund_set_address, admin_crypto_refund_set_address);
-- „odesláno“ / zrušení / obnovení odkazu / get_booking_crypto_refund jsou v d6b, admin_open_refunds a
-- auto_cancel_expired_pending v d7.
--   H6  vratka se rozdělí mezi zaplacené krypto platby (od nejnovější, každá SVÝM kurzem, strop = přijato − vratky
--       TÉŽE platby); uloží se skutečná částka v Kč a vrátí capped / uncovered_czk — zbytek jde převodem (process-refund)
--   M14 adresa od obsluhy s kontrolou sítě a formátu (vlastní adresa peněženky se odmítne)
--   M15 e-mail zákazníkovi při každé změně adresy (edge crypto-sync, akce refund_addr_notice), odkaz platí 60 dnů
-- Potřebuje d1. Idempotentní. STATE 3, 6.
-- =============================================================================

-- Rozdělení částky mezi zaplacené krypto platby cíle. p_amount_czk NULL = jen kapacita (co ještě lze vrátit kryptem).
CREATE OR REPLACE FUNCTION public._crypto_refund_plan(p_booking_id uuid, p_order_id uuid, p_amount_czk numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE q record; v_left numeric := round(abs(COALESCE(p_amount_czk, 0)), 2); v_cap numeric; v_want numeric; v_amt numeric; v_czk numeric;
  v_tol numeric := public._crypto_setting('underpay_tolerance_pct', 1); v_parts jsonb := '[]'::jsonb; v_cov numeric := 0;
BEGIN
  FOR q IN SELECT r.id, r.asset, r.rate_czk, r.received_crypto, r.amount_czk FROM crypto_payment_requests r
            WHERE r.status = 'paid' AND r.rate_czk > 0
              AND ((p_booking_id IS NOT NULL AND r.booking_id = p_booking_id) OR (p_order_id IS NOT NULL AND r.order_id = p_order_id))
            ORDER BY r.paid_at DESC NULLS LAST, r.created_at DESC LOOP
    v_cap := q.received_crypto - COALESCE((SELECT sum(f.amount_crypto) FROM crypto_refunds f
                                            WHERE f.request_id = q.id AND f.status <> 'cancelled'), 0);
    CONTINUE WHEN v_cap <= 0;
    IF p_amount_czk IS NULL THEN
      v_amt := v_cap; v_czk := round(v_cap * q.rate_czk, 2);
    ELSE
      EXIT WHEN v_left <= 0;
      v_want := trunc(v_left / q.rate_czk, public._crypto_decimals(q.asset));
      IF v_want <= v_cap THEN v_amt := v_want; v_czk := v_left;
      -- nedoplatek v toleranci (zákazník poslal o chlup méně): vrací se vše přijaté, v Kč se bere jako celá částka
      ELSIF v_left - round(v_cap * q.rate_czk, 2) <= GREATEST(1, q.amount_czk * v_tol / 100) THEN v_amt := v_cap; v_czk := v_left;
      ELSE v_amt := v_cap; v_czk := round(v_cap * q.rate_czk, 2);
      END IF;
      v_left := v_left - v_czk;
    END IF;
    CONTINUE WHEN v_amt <= 0 OR v_czk <= 0;
    v_cov := v_cov + v_czk;
    v_parts := v_parts || jsonb_build_object('request_id', q.id, 'asset', q.asset, 'rate_czk', q.rate_czk,
                                             'amount_crypto', v_amt, 'amount_czk', v_czk);
  END LOOP;
  RETURN jsonb_build_object('parts', v_parts, 'covered_czk', v_cov,
    'uncovered_czk', CASE WHEN p_amount_czk IS NULL THEN 0 ELSE GREATEST(round(abs(p_amount_czk), 2) - v_cov, 0) END);
END $$;

-- Kolik lze cíli ještě vrátit kryptem (p_amount_czk: jak by se rozdělila konkrétní částka). Server a obsluha.
CREATE OR REPLACE FUNCTION public.crypto_refund_capacity(p_booking_id uuid, p_order_id uuid DEFAULT NULL, p_amount_czk numeric DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.role() IS NOT NULL AND auth.role() <> 'service_role' AND NOT COALESCE(public.is_admin(), false) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  IF (p_booking_id IS NULL) = (p_order_id IS NULL) THEN RETURN jsonb_build_object('error', 'bad_input'); END IF;
  RETURN public._crypto_refund_plan(p_booking_id, p_order_id, p_amount_czk);
END $$;

-- Otevření vratky k dobropisu (process-refund; idempotentní dle dobropisu). Jeden řádek na každou krytou platbu;
-- odpověď = první řádek + capped / uncovered_czk / covered_czk / refunds[].
CREATE OR REPLACE FUNCTION public.crypto_refund_open(p_booking_id uuid, p_order_id uuid, p_credit_note_id uuid, p_amount_czk numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f crypto_refunds%ROWTYPE; v_first crypto_refunds%ROWTYPE; v_plan jsonb; e jsonb; n integer := 0;
  v_czk numeric := round(abs(COALESCE(p_amount_czk, 0)), 2); v_unc numeric; v_all jsonb; v_ids uuid[] := '{}';
BEGIN
  IF auth.role() IS NOT NULL AND auth.role() <> 'service_role' THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF v_czk <= 0 OR (p_booking_id IS NULL) = (p_order_id IS NULL) THEN RETURN jsonb_build_object('success', false, 'error', 'bad_input'); END IF;
  -- zámek: souběžné vratky téhož cíle čekají na sebe
  PERFORM 1 FROM crypto_payment_requests
    WHERE status = 'paid' AND ((p_booking_id IS NOT NULL AND booking_id = p_booking_id) OR (p_order_id IS NOT NULL AND order_id = p_order_id))
    ORDER BY id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'no_crypto_payment'); END IF;
  IF p_credit_note_id IS NOT NULL THEN
    SELECT * INTO f FROM crypto_refunds WHERE credit_note_id = p_credit_note_id ORDER BY (status = 'cancelled'), created_at, id LIMIT 1;
    IF FOUND THEN
      SELECT COALESCE(max(uncovered_czk), 0), jsonb_agg(to_jsonb(x) ORDER BY x.created_at, x.id) INTO v_unc, v_all
        FROM crypto_refunds x WHERE x.credit_note_id = p_credit_note_id;
      RETURN to_jsonb(f) || jsonb_build_object('success', true, 'reused', true, 'capped', v_unc > 0, 'uncovered_czk', v_unc, 'refunds', v_all);
    END IF;
  END IF;
  v_plan := public._crypto_refund_plan(p_booking_id, p_order_id, v_czk);
  v_unc := (v_plan->>'uncovered_czk')::numeric;
  IF jsonb_array_length(v_plan->'parts') = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'nothing_to_refund', 'uncovered_czk', v_czk);
  END IF;
  FOR e IN SELECT * FROM jsonb_array_elements(v_plan->'parts') LOOP
    INSERT INTO crypto_refunds (booking_id, order_id, credit_note_id, request_id, asset, amount_czk, rate_czk, amount_crypto, due_at,
                                token_expires_at, uncovered_czk, created_at)
    VALUES (p_booking_id, p_order_id, p_credit_note_id, (e->>'request_id')::uuid, e->>'asset', (e->>'amount_czk')::numeric,
            (e->>'rate_czk')::numeric, (e->>'amount_crypto')::numeric,
            now() + make_interval(days => public._crypto_setting('refund_days', 30)::integer), now() + interval '60 days',
            CASE WHEN n = 0 THEN v_unc ELSE 0 END, now() + n * interval '1 millisecond')
    RETURNING * INTO f;
    IF n = 0 THEN v_first := f; END IF;
    v_ids := v_ids || f.id;
    n := n + 1;
  END LOOP;
  SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at, x.id) INTO v_all FROM crypto_refunds x WHERE x.id = ANY (v_ids);
  RETURN to_jsonb(v_first) || jsonb_build_object('success', true, 'reused', false, 'capped', v_unc > 0, 'uncovered_czk', v_unc,
    'covered_czk', (v_plan->>'covered_czk')::numeric, 'refunds', v_all);
END $$;

-- Společné uložení adresy vratky. Přísná kontrola podle mince (d1); e-mail zákazníkovi při KAŽDÉM nastavení / změně.
CREATE OR REPLACE FUNCTION public._crypto_refund_address(p_refund_id uuid, p_address text, p_by text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f crypto_refunds%ROWTYPE; v_addr text;
BEGIN
  SELECT * INTO f FROM crypto_refunds WHERE id = p_refund_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF f.status NOT IN ('awaiting_address','ready') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', f.status); END IF;
  v_addr := public._crypto_address_norm(f.asset, p_address, true);
  IF v_addr IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'bad_address'); END IF;
  -- vratka nesmí mířit na naši vlastní příjmovou adresu
  IF EXISTS (SELECT 1 FROM crypto_wallets w WHERE lower(w.address) = lower(v_addr))
     OR EXISTS (SELECT 1 FROM crypto_addresses a WHERE a.asset = f.asset AND a.address = v_addr) THEN
    RETURN jsonb_build_object('success', false, 'error', 'own_address');
  END IF;
  IF f.address IS NOT DISTINCT FROM v_addr AND f.status = 'ready' THEN
    RETURN jsonb_build_object('success', true, 'refund_id', f.id, 'asset', f.asset, 'amount_crypto', f.amount_crypto, 'changed', false);
  END IF;
  UPDATE crypto_refunds SET address = v_addr, address_set_at = now(), status = 'ready',
         address_set_by = CASE WHEN p_by = 'admin' THEN 'admin' ELSE 'customer' END WHERE id = f.id;
  RETURN jsonb_build_object('success', true, 'refund_id', f.id, 'asset', f.asset, 'amount_crypto', f.amount_crypto,
    'changed', f.address IS NOT NULL, 'booking_id', f.booking_id, 'old_status', f.status,
    'mail_queued', public._crypto_edge_call('crypto-sync', jsonb_build_object('action', 'refund_addr_notice', 'refund_id', f.id,
                     'first', f.address IS NULL, 'by', CASE WHEN p_by = 'admin' THEN 'admin' ELSE 'customer' END)));
END $$;

-- Adresa od zákazníka (odkaz z e-mailu / appka přes edge crypto-payment). Odkaz platí do token_expires_at.
CREATE OR REPLACE FUNCTION public.crypto_refund_set_address(p_token uuid, p_address text, p_by text DEFAULT 'customer')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f crypto_refunds%ROWTYPE;
BEGIN
  IF auth.role() IS NOT NULL AND auth.role() <> 'service_role' THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO f FROM crypto_refunds WHERE address_token = p_token;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF f.token_expires_at IS NOT NULL AND f.token_expires_at < now() AND COALESCE(p_by, 'customer') <> 'admin' THEN
    RETURN jsonb_build_object('success', false, 'error', 'token_expired');
  END IF;
  RETURN public._crypto_refund_address(f.id, p_address, p_by) - 'booking_id' - 'old_status';
END $$;

CREATE OR REPLACE FUNCTION public.admin_crypto_refund_set_address(p_refund_id uuid, p_address text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  v := public._crypto_refund_address(p_refund_id, p_address, 'admin');
  IF (v->>'success')::boolean AND v->>'old_status' IS NOT NULL THEN
    INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
    VALUES (auth.uid(), 'crypto_refund_address_set', 'booking', (v->>'booking_id')::uuid,
            jsonb_build_object('refund_id', p_refund_id, 'status', v->>'old_status'),
            jsonb_build_object('refund_id', p_refund_id, 'asset', v->>'asset', 'amount_crypto', v->'amount_crypto', 'changed', v->'changed'));
  END IF;
  RETURN v - 'booking_id' - 'old_status';
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_crypto_refund_plan(uuid, uuid, numeric)', '_crypto_refund_address(uuid, text, text)',
    'crypto_refund_open(uuid, uuid, uuid, numeric)', 'crypto_refund_set_address(uuid, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['crypto_refund_capacity(uuid, uuid, numeric)', 'admin_crypto_refund_set_address(uuid, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
