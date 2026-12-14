-- =============================================================================
-- KRYPTO b4 (5/6): vratky v kryptoměně + jednotný seznam nevyřízených vratek VŠECH způsobů platby + e-maily
--
-- Rozhodnutí majitele: vratka vždy ve stejné minci, vždy ručně z jeho peněženky, přepočet kurzem PŮVODNÍ platby,
-- strop = přijato − už vráceno; zákazník zadá adresu přes odkaz z e-mailu (edge ověří formát), obsluha pošle
-- a zadá ID transakce. admin_open_refunds = jediný zdroj červeného štítku „VRATKA“ ve Velínu (K4 §3).
-- Potřebuje a, b1. Idempotentní. STATE 3, 5 (šablony), 6.
-- =============================================================================

-- Otevření vratky k dobropisu (volá process-refund po vystavení dobropisu ke krypto platbě; idempotentní dle dobropisu).
CREATE OR REPLACE FUNCTION public.crypto_refund_open(p_booking_id uuid, p_order_id uuid, p_credit_note_id uuid, p_amount_czk numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f crypto_refunds%ROWTYPE; q crypto_payment_requests%ROWTYPE; v_cap numeric; v_amt numeric; v_dec integer;
  v_czk numeric := round(abs(COALESCE(p_amount_czk, 0)), 2);
BEGIN
  IF auth.role() IS NOT NULL AND auth.role() <> 'service_role' THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF v_czk <= 0 OR (p_booking_id IS NULL) = (p_order_id IS NULL) THEN RETURN jsonb_build_object('success', false, 'error', 'bad_input'); END IF;
  IF p_credit_note_id IS NOT NULL THEN
    SELECT * INTO f FROM crypto_refunds WHERE credit_note_id = p_credit_note_id;
    IF FOUND THEN RETURN to_jsonb(f) || jsonb_build_object('success', true, 'reused', true); END IF;
  END IF;
  -- poslední zaplacený krypto požadavek cíle (zámek: souběžné vratky téhož cíle čekají na sebe)
  SELECT * INTO q FROM crypto_payment_requests
   WHERE status = 'paid' AND ((p_booking_id IS NOT NULL AND booking_id = p_booking_id) OR (p_order_id IS NOT NULL AND order_id = p_order_id))
   ORDER BY paid_at DESC NULLS LAST LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'no_crypto_payment'); END IF;
  SELECT COALESCE(sum(received_crypto), 0) INTO v_cap FROM crypto_payment_requests
   WHERE status = 'paid' AND asset = q.asset AND ((p_booking_id IS NOT NULL AND booking_id = p_booking_id) OR (p_order_id IS NOT NULL AND order_id = p_order_id));
  v_cap := v_cap - COALESCE((SELECT sum(amount_crypto) FROM crypto_refunds WHERE asset = q.asset AND status <> 'cancelled'
            AND ((p_booking_id IS NOT NULL AND booking_id = p_booking_id) OR (p_order_id IS NOT NULL AND order_id = p_order_id))), 0);
  v_dec := public._crypto_decimals(q.asset);
  v_amt := LEAST(trunc(v_czk / q.rate_czk, v_dec), v_cap);          -- dolů, nejvýš co zbývá z přijatého
  IF v_amt <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'nothing_to_refund'); END IF;
  INSERT INTO crypto_refunds (booking_id, order_id, credit_note_id, request_id, asset, amount_czk, rate_czk, amount_crypto, due_at)
  VALUES (p_booking_id, p_order_id, p_credit_note_id, q.id, q.asset, v_czk, q.rate_czk, v_amt,
          now() + make_interval(days => public._crypto_setting('refund_days', 30)::integer))
  RETURNING * INTO f;
  RETURN to_jsonb(f) || jsonb_build_object('success', true, 'reused', false);
END $$;

-- Adresa od zákazníka (stránka z odkazu v e-mailu; formát ověřuje edge, adresu zadal dvakrát).
CREATE OR REPLACE FUNCTION public.crypto_refund_set_address(p_token uuid, p_address text, p_by text DEFAULT 'customer')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f crypto_refunds%ROWTYPE; v_addr text := NULLIF(btrim(COALESCE(p_address, '')), '');
BEGIN
  IF auth.role() IS NOT NULL AND auth.role() <> 'service_role' THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO f FROM crypto_refunds WHERE address_token = p_token FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF f.status NOT IN ('awaiting_address','ready') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', f.status); END IF;
  IF v_addr IS NULL OR v_addr !~ '^[A-Za-z0-9]{25,100}$' THEN RETURN jsonb_build_object('success', false, 'error', 'bad_address'); END IF;
  UPDATE crypto_refunds SET address = v_addr, address_set_at = now(), status = 'ready',
         address_set_by = CASE WHEN p_by = 'admin' THEN 'admin' ELSE 'customer' END WHERE id = f.id;
  RETURN jsonb_build_object('success', true, 'refund_id', f.id, 'asset', f.asset, 'amount_crypto', f.amount_crypto);
END $$;

CREATE OR REPLACE FUNCTION public.admin_crypto_refund_set_address(p_refund_id uuid, p_address text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f crypto_refunds%ROWTYPE; v_addr text := NULLIF(btrim(COALESCE(p_address, '')), '');
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO f FROM crypto_refunds WHERE id = p_refund_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF f.status NOT IN ('awaiting_address','ready') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', f.status); END IF;
  IF v_addr IS NULL OR v_addr !~ '^[A-Za-z0-9]{25,100}$' THEN RETURN jsonb_build_object('success', false, 'error', 'bad_address'); END IF;
  UPDATE crypto_refunds SET address = v_addr, address_set_at = now(), address_set_by = 'admin', status = 'ready' WHERE id = f.id;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_refund_address_set', 'booking', f.booking_id, jsonb_build_object('refund_id', f.id, 'status', f.status),
          jsonb_build_object('refund_id', f.id, 'asset', f.asset, 'amount_crypto', f.amount_crypto));
  RETURN jsonb_build_object('success', true);
END $$;

-- „Vratka odeslána“: stav vratky + payment_status rezervace (compare-and-set, stejný výpočet jako
-- manualRefundSentLive ve Velínu). Stav se mění jen když u rezervace nezbývá jiná otevřená krypto vratka.
CREATE OR REPLACE FUNCTION public.admin_crypto_refund_sent(p_refund_id uuid, p_txid text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f crypto_refunds%ROWTYPE; b record; v_paid numeric; v_back numeric; v_total numeric; v_new text;
  v_tx text := NULLIF(btrim(COALESCE(p_txid, '')), '');
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO f FROM crypto_refunds WHERE id = p_refund_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF f.status <> 'ready' THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', f.status); END IF;
  IF v_tx IS NULL OR v_tx !~ '^[A-Za-z0-9]{20,100}$' THEN RETURN jsonb_build_object('success', false, 'error', 'bad_txid'); END IF;
  UPDATE crypto_refunds SET status = 'sent', sent_txid = v_tx, sent_at = now(), sent_by = auth.uid(),
         note = COALESCE(NULLIF(left(btrim(COALESCE(p_note, '')), 500), ''), note) WHERE id = f.id;
  IF f.booking_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM crypto_refunds WHERE booking_id = f.booking_id
                                                 AND status IN ('awaiting_address','ready')) THEN
    SELECT id, status::text AS status, payment_status::text AS payment_status, total_price INTO b
      FROM bookings WHERE id = f.booking_id FOR UPDATE;
    IF b.payment_status = 'refund_pending' THEN
      IF b.status <> 'cancelled' THEN v_new := 'partial_refund';
      ELSE
        SELECT COALESCE(sum(total), 0) INTO v_paid FROM invoices WHERE booking_id = b.id AND type = 'payment_receipt' AND status <> 'cancelled';
        SELECT COALESCE(sum(abs(total)), 0) INTO v_back FROM invoices WHERE booking_id = b.id AND type = 'credit_note' AND status <> 'cancelled';
        v_total := CASE WHEN v_paid > 0 THEN v_paid ELSE COALESCE(b.total_price, 0) END;
        v_new := CASE WHEN v_total > 0 AND v_back + 1 < v_total THEN 'partial_refund' ELSE 'refunded' END;
      END IF;
      UPDATE bookings SET payment_status = v_new::payment_status WHERE id = b.id AND payment_status = 'refund_pending';
    END IF;
  END IF;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_refund_sent', 'booking', f.booking_id, jsonb_build_object('refund_id', f.id, 'status', f.status),
          jsonb_build_object('refund_id', f.id, 'asset', f.asset, 'amount_crypto', f.amount_crypto, 'txid', v_tx, 'payment_status', v_new));
  RETURN jsonb_build_object('success', true, 'payment_status', v_new);
END $$;

-- Jednotný seznam NEVYŘÍZENÝCH vratek (K4 §3). manual_bank = přesně dnešní „VRÁTIT NA ÚČET“ v detailu
-- (manualRefundOpen: refund_pending + živý dobropis bez stripe_refund_id), bez dobropisů vyřizovaných krypto vratkou
-- a bez dobropisů, k nimž odešel platební příkaz Fio.
CREATE OR REPLACE FUNCTION public.admin_open_refunds()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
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
  ) s), '[]'::jsonb);
END $$;

-- Pro appku: otevřená krypto vratka vlastní rezervace (zadání adresy z appky), jinak null.
CREATE OR REPLACE FUNCTION public.get_booking_crypto_refund(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE f crypto_refunds%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM bookings WHERE id = p_booking_id AND user_id = auth.uid()) THEN
    RETURN NULL;
  END IF;
  SELECT * INTO f FROM crypto_refunds WHERE booking_id = p_booking_id AND status IN ('awaiting_address','ready','sent')
   ORDER BY (status <> 'sent') DESC, created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('status', f.status, 'asset', f.asset, 'amount_crypto', f.amount_crypto, 'amount_czk', f.amount_czk,
    'due_at', f.due_at, 'address_set', f.address IS NOT NULL, 'sent_at', f.sent_at, 'sent_txid', f.sent_txid,
    'token', CASE WHEN f.status = 'awaiting_address' THEN f.address_token END);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['crypto_refund_open(uuid, uuid, uuid, numeric)', 'crypto_refund_set_address(uuid, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['admin_crypto_refund_set_address(uuid, text)', 'admin_crypto_refund_sent(uuid, text, text)',
                           'admin_open_refunds()', 'get_booking_crypto_refund(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;

-- E-maily (texty česky; send-email je přeloží jako ostatní šablony; edge má i záložní texty).
-- Placeholdery doplňuje edge: {{lead}}, {{asset_name}}, {{network}}, {{address}}, {{amount_crypto}}, {{amount}},
-- {{deadline}}, {{pay_url}}, {{refund_url}}, {{txid}}, {{explorer_url}}, {{target_label}}.
INSERT INTO email_templates (slug, name, subject, body_html, active, attachments) VALUES
('crypto_payment', 'Platba kryptoměnou — platební údaje', 'Platební údaje — {{target_label}} ({{asset_name}})',
 '<h2 style="margin:0 0 6px;font-size:20px;color:#0f1a14">Platba kryptoměnou — {{asset_name}}</h2>' ||
 '<p style="margin:0 0 16px;color:#374151;font-size:14px">{{lead}} Pošlete prosím přesně uvedenou částku na adresu níže (síť <strong>{{network}}</strong>).</p>' ||
 '<table style="width:100%;border-collapse:collapse;margin:0 0 14px">' ||
 '<tr><td style="padding:8px 0;color:#16a34a;font-weight:600;font-size:13px">Částka</td><td style="padding:8px 0;text-align:right;color:#0f1a14;font-weight:700;font-size:18px">{{amount_crypto}} ({{amount}})</td></tr>' ||
 '<tr><td style="padding:8px 0;color:#16a34a;font-weight:600;font-size:13px">Adresa</td><td style="padding:8px 0;text-align:right;color:#0f1a14;font-weight:700;font-size:13px;word-break:break-all">{{address}}</td></tr>' ||
 '</table>' ||
 '<p style="margin:0 0 10px;padding:12px 14px;background:#fef2f2;border-radius:10px;color:#b91c1c;font-weight:700;font-size:14px">⏱ {{deadline}}</p>' ||
 '<p style="margin:0 0 6px;color:#374151;font-size:13px">Stav platby uvidíte na <a href="{{pay_url}}">této stránce</a>. Potvrzení s dokladem pošleme e-mailem, jakmile síť platbu potvrdí.</p>' ||
 '<p style="margin:0;color:#6b7280;font-size:12px">Posílejte jen {{asset_name}} v síti {{network}} — platba jinou mincí nebo sítí se nemusí dát připsat.</p>',
 true, '[]'::jsonb),
('crypto_refund_address', 'Vratka v kryptoměně — žádost o adresu', 'Vrácení platby — zadejte prosím adresu ({{asset_name}})',
 '<h2 style="margin:0 0 6px;font-size:20px;color:#0f1a14">Vrácení platby v kryptoměně</h2>' ||
 '<p style="margin:0 0 16px;color:#374151;font-size:14px">{{lead}} Vrátíme vám <strong>{{amount_crypto}}</strong> (stejná mince a síť {{network}} jako vaše platba, přepočet kurzem původní platby; poplatek sítě platíme my).</p>' ||
 '<p style="margin:0 0 16px;text-align:center"><a href="{{refund_url}}" style="display:inline-block;padding:12px 22px;background:#16a34a;color:#fff;border-radius:10px;font-weight:700;text-decoration:none">Zadat adresu pro vrácení</a></p>' ||
 '<p style="margin:0;color:#6b7280;font-size:12px">Peníze odešleme do {{deadline}} od zadání adresy. Adresu zkontrolujte — platba v blockchainu nejde vzít zpět.</p>',
 true, '[]'::jsonb),
('crypto_refund_sent', 'Vratka v kryptoměně — odesláno', 'Vrácení platby odesláno ({{asset_name}})',
 '<h2 style="margin:0 0 6px;font-size:20px;color:#0f1a14">Vrácení platby odesláno</h2>' ||
 '<p style="margin:0 0 16px;color:#374151;font-size:14px">{{lead}} Na adresu <strong style="word-break:break-all">{{address}}</strong> jsme odeslali <strong>{{amount_crypto}}</strong> (síť {{network}}).</p>' ||
 '<p style="margin:0;color:#6b7280;font-size:12px">ID transakce: <a href="{{explorer_url}}" style="word-break:break-all">{{txid}}</a></p>',
 true, '[]'::jsonb)
ON CONFLICT (slug) DO NOTHING;
