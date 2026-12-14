-- =============================================================================
-- KRYPTO d6b (zpevnění): vratky — „odesláno“ s adresou, zrušení, obnovení odkazu, pohled zákazníka
--
-- Nahrazuje těla z b4 (admin_crypto_refund_sent, get_booking_crypto_refund) a přidává dvě nové akce obsluhy.
--   M14 zrušení vratky (admin_crypto_refund_cancel), jedinečné ID odeslané transakce (ne ID příchozí platby)
--   M15 „odesláno“ nese adresu, na kterou se posílalo (jiná než uložená → odmítne a vrátí aktuální), odkaz pro
--       zadání adresy platí 60 dnů (admin_crypto_refund_renew_token ho prodlouží a pošle znovu)
--   H6  payment_status rezervace se po odeslání překlopí, jen když nezbývá ani zbytek dobropisu k vrácení převodem
-- POZOR: admin_crypto_refund_sent má nový povinný údaj p_address (stará tříargumentová verze se ruší).
-- Potřebuje d1, d6. Idempotentní. STATE 3, 6.
-- =============================================================================

-- „Vratka odeslána“. p_address = adresa, na kterou obsluha skutečně poslala: musí se shodovat s uloženou (zákazník ji
-- mohl mezitím změnit → address_changed + aktuální adresa). ID transakce: 64 hex (Ethereum s 0x), jedinečné.
-- payment_status rezervace se překlopí jen když nezbývá jiná otevřená krypto vratka ANI nevrácený zbytek převodem.
-- E-mail zákazníkovi „vratka odeslána“ jde ze serveru (edge crypto-sync, akce refund_sent_mail) — nezávisle na tom, kdo RPC volal.
DROP FUNCTION IF EXISTS public.admin_crypto_refund_sent(uuid, text, text);
CREATE OR REPLACE FUNCTION public.admin_crypto_refund_sent(p_refund_id uuid, p_txid text, p_note text DEFAULT NULL, p_address text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f crypto_refunds%ROWTYPE; b record; v_paid numeric; v_back numeric; v_total numeric; v_new text; v_rest boolean := false;
  v_tx text := lower(NULLIF(btrim(COALESCE(p_txid, '')), '')); v_addr text := NULLIF(btrim(COALESCE(p_address, '')), ''); v_evm boolean;
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO f FROM crypto_refunds WHERE id = p_refund_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF f.status <> 'ready' THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', f.status); END IF;
  IF v_addr IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'address_required', 'address', f.address); END IF;
  v_evm := f.asset IN ('usdt_erc20', 'usdc_erc20');
  IF (v_evm AND lower(v_addr) <> lower(f.address)) OR (NOT v_evm AND v_addr <> f.address) THEN
    RETURN jsonb_build_object('success', false, 'error', 'address_changed', 'address', f.address, 'address_set_at', f.address_set_at);
  END IF;
  IF v_tx IS NULL OR v_tx !~ '^(0x)?[0-9a-f]{64}$' THEN RETURN jsonb_build_object('success', false, 'error', 'bad_txid'); END IF;
  v_tx := CASE WHEN v_evm THEN '0x' || regexp_replace(v_tx, '^0x', '') ELSE regexp_replace(v_tx, '^0x', '') END;
  IF EXISTS (SELECT 1 FROM crypto_refunds WHERE asset = f.asset AND lower(sent_txid) = v_tx AND id <> f.id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'txid_used');
  END IF;
  IF EXISTS (SELECT 1 FROM crypto_transactions WHERE asset = f.asset AND lower(txid) = v_tx) THEN
    RETURN jsonb_build_object('success', false, 'error', 'txid_is_incoming');     -- vloženo ID PŘÍCHOZÍ platby, ne odeslané vratky
  END IF;
  UPDATE crypto_refunds SET status = 'sent', sent_txid = v_tx, sent_at = now(), sent_by = auth.uid(),
         note = COALESCE(NULLIF(left(btrim(COALESCE(p_note, '')), 500), ''), note) WHERE id = f.id;
  IF f.booking_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM crypto_refunds WHERE booking_id = f.booking_id
                                                 AND status IN ('awaiting_address','ready')) THEN
    SELECT id, status::text AS status, payment_status::text AS payment_status, total_price INTO b
      FROM bookings WHERE id = f.booking_id FOR UPDATE;
    -- H6: část dobropisu nekrytá kryptem (vrací se převodem) a ještě neodeslaná → stav zůstává „čeká na vrácení“
    v_rest := EXISTS (SELECT 1 FROM invoices i WHERE i.booking_id = b.id AND i.type = 'credit_note' AND i.status <> 'cancelled'
        AND i.stripe_refund_id IS NULL AND EXISTS (SELECT 1 FROM crypto_refunds c WHERE c.credit_note_id = i.id)
        AND abs(i.total) - COALESCE((SELECT sum(c.amount_czk) FROM crypto_refunds c WHERE c.credit_note_id = i.id AND c.status <> 'cancelled'), 0) > 1
        AND NOT EXISTS (SELECT 1 FROM fio_payment_orders o WHERE o.credit_note_id = i.id AND o.status = 'submitted'));
    IF b.payment_status = 'refund_pending' AND NOT v_rest THEN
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
          jsonb_build_object('refund_id', f.id, 'asset', f.asset, 'amount_crypto', f.amount_crypto, 'txid', v_tx, 'address', f.address,
            'payment_status', v_new));
  RETURN jsonb_build_object('success', true, 'payment_status', v_new, 'remainder_open', v_rest, 'txid', v_tx,
    'mail_queued', public._crypto_edge_call('crypto-sync', jsonb_build_object('action', 'refund_sent_mail', 'refund_id', f.id)));
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('success', false, 'error', 'txid_used');
END $$;

-- Zrušení neodeslané vratky (omyl, dohoda na jiném způsobu). Vratka k dobropisu se tím vrátí mezi „vrátit na účet“.
CREATE OR REPLACE FUNCTION public.admin_crypto_refund_cancel(p_refund_id uuid, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f crypto_refunds%ROWTYPE;
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO f FROM crypto_refunds WHERE id = p_refund_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF f.status NOT IN ('awaiting_address','ready') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', f.status); END IF;
  UPDATE crypto_refunds SET status = 'cancelled', note = COALESCE(NULLIF(left(btrim(COALESCE(p_note, '')), 500), ''), note) WHERE id = f.id;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_refund_cancelled', 'booking', f.booking_id, jsonb_build_object('refund_id', f.id, 'status', f.status,
            'asset', f.asset, 'amount_crypto', f.amount_crypto, 'address', f.address),
          jsonb_build_object('refund_id', f.id, 'status', 'cancelled', 'note', p_note));
  RETURN jsonb_build_object('success', true, 'credit_note_id', f.credit_note_id, 'request_id', f.request_id);
END $$;

-- Obnovení odkazu pro zadání adresy (dalších 60 dnů) + nový e-mail zákazníkovi.
CREATE OR REPLACE FUNCTION public.admin_crypto_refund_renew_token(p_refund_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f crypto_refunds%ROWTYPE;
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO f FROM crypto_refunds WHERE id = p_refund_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF f.status NOT IN ('awaiting_address','ready') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', f.status); END IF;
  UPDATE crypto_refunds SET token_expires_at = now() + interval '60 days' WHERE id = f.id;
  RETURN jsonb_build_object('success', true, 'token_expires_at', now() + interval '60 days',
    'mail_queued', public._crypto_edge_call('crypto-sync', jsonb_build_object('action', 'refund_mail', 'refund_id', f.id)));
END $$;

-- Pro appku: otevřená krypto vratka vlastní rezervace (zadání adresy z appky), jinak null.
CREATE OR REPLACE FUNCTION public.get_booking_crypto_refund(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE f crypto_refunds%ROWTYPE; v_exp boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM bookings WHERE id = p_booking_id AND user_id = auth.uid()) THEN
    RETURN NULL;
  END IF;
  SELECT * INTO f FROM crypto_refunds WHERE booking_id = p_booking_id AND status IN ('awaiting_address','ready','sent')
   ORDER BY (status <> 'sent') DESC, created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_exp := f.token_expires_at IS NOT NULL AND f.token_expires_at < now();
  RETURN jsonb_build_object('status', f.status, 'asset', f.asset, 'amount_crypto', f.amount_crypto, 'amount_czk', f.amount_czk,
    'due_at', f.due_at, 'address_set', f.address IS NOT NULL, 'sent_at', f.sent_at, 'sent_txid', f.sent_txid,
    'token', CASE WHEN f.status = 'awaiting_address' AND NOT v_exp THEN f.address_token END,
    'token_expired', f.status = 'awaiting_address' AND v_exp);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['admin_crypto_refund_sent(uuid, text, text, text)', 'admin_crypto_refund_cancel(uuid, text)',
    'admin_crypto_refund_renew_token(uuid)', 'get_booking_crypto_refund(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
