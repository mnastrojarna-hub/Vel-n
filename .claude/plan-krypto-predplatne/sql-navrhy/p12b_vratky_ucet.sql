-- =============================================================================
-- PŘEDPLATNÉ p12b: jednotný přehled vratek (P2b §6 — admin_open_refunds z 20261214b4 + druh `subscription`)
-- a smazání účtu (P11b 5.8). Těla = kopie z živé DB + krypto migrace (pg_get_functiondef 2026-12-14);
-- změny jen v blocích „PŘEDPLATNÉ“. Navíc: odpojení předplatných při smazání účtu (R1-10) a propojení vratky
-- předplatného s krypto vratkou (R2-1).
-- =============================================================================

-- Smazání účtu (R1-10): řádky předplatného nesmí smazání blokovat (FK user_id RESTRICT). Rozpracovaná nezaplacená
-- koupě se zruší; předplatné bez plateb, objednávek a výpůjček se smaže; ostatní (zaplacená, ukončená) se odpojí od
-- účtu a anonymizují — platby, doklady a výpůjčky zůstávají pro účetnictví. Běžící / s dluhem / s nevyplacenou
-- vratkou sem nedojde (_sub_blocks_account_delete).
CREATE OR REPLACE FUNCTION public._sub_detach_account(p_user uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE x subscriptions; n int := 0;
BEGIN
  IF p_user IS NULL THEN RETURN 0; END IF;
  PERFORM public._sub_lock(p_user);
  FOR x IN SELECT * FROM subscriptions WHERE user_id = p_user FOR UPDATE LOOP
    IF x.status = 'pending' THEN
      UPDATE subscriptions SET status = 'cancelled', cancel_reason = 'account_deleted', ended_at = now(), updated_at = now() WHERE id = x.id;
      UPDATE shop_orders SET status = 'cancelled', cancelled_at = now()
       WHERE subscription_id = x.id AND payment_status = 'pending' AND status NOT IN ('cancelled','refunded');
      PERFORM public._sub_event(x.id, 'replaced', jsonb_build_object('order_id', x.order_id, 'reason', 'account_deleted'), 'replaced', true);
    END IF;
    IF x.activated_at IS NULL AND x.stripe_subscription_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM subscription_payments WHERE subscription_id = x.id)
       AND NOT EXISTS (SELECT 1 FROM shop_orders WHERE subscription_id = x.id)
       AND NOT EXISTS (SELECT 1 FROM bookings WHERE subscription_id = x.id) THEN
      DELETE FROM subscriptions WHERE id = x.id;
    ELSE
      UPDATE subscriptions SET user_id = NULL, anonymized_at = now(), consents = '{}'::jsonb, note = NULL, updated_at = now() WHERE id = x.id;
    END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- R2-1: edge (subscription-cron) po založení krypto vratky (openCryptoRefund nad objednávkou) zapíše vazbu.
-- Idempotentní; jen služba / obsluha.
CREATE OR REPLACE FUNCTION public.subscription_refund_set_crypto(p_refund_id uuid, p_crypto_refund_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r subscription_refunds; c crypto_refunds;
BEGIN
  IF NOT (public._sub_is_service() OR public.is_admin()) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO r FROM subscription_refunds WHERE id = p_refund_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  SELECT * INTO c FROM crypto_refunds WHERE id = p_crypto_refund_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'crypto_refund_not_found'); END IF;
  IF r.crypto_refund_id = p_crypto_refund_id THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  IF r.status NOT IN ('pending','failed') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
  IF EXISTS (SELECT 1 FROM subscription_refunds WHERE crypto_refund_id = p_crypto_refund_id AND id <> r.id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_linked');
  END IF;
  UPDATE subscription_refunds SET crypto_refund_id = p_crypto_refund_id, method = 'crypto',
         status = CASE WHEN c.status = 'sent' THEN 'sent' ELSE status END,
         sent_at = CASE WHEN c.status = 'sent' THEN COALESCE(c.sent_at, now()) ELSE sent_at END WHERE id = r.id;
  PERFORM public._sub_event(r.subscription_id, 'refund_crypto_linked', jsonb_build_object('refund_id', r.id,
    'crypto_refund_id', p_crypto_refund_id), 'refund_crypto:' || r.id, false);
  RETURN jsonb_build_object('success', true, 'refund_id', r.id, 'crypto_refund_id', p_crypto_refund_id);
END $$;

-- Odeslaná krypto vratka (Finance → Krypto → Vratky) uzavře i propojenou vratku předplatného; zrušená vazbu uvolní
-- (vratka předplatného se vrátí do přehledu k novému vyřízení). Nikdy nevyhodí výjimku.
-- Krypto zpevnění 20261214d6: jedno založení vratky může mít VÍC řádků (víc plateb) a nekrytý zbytek (uncovered_czk,
-- vrací se převodem). Vratka předplatného se proto uzavře až po odeslání VŠECH řádků téhož založení a jen když nic
-- nezbývá; jinak zůstane otevřená v přehledu s poznámkou o zbytku (obsluha ho vrátí a potvrdí ručně).
CREATE OR REPLACE FUNCTION public._sub_crypto_refund_sync()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; v_ids uuid[]; v_open int; v_unc numeric; v_cov numeric;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF NEW.status = 'sent' THEN
    SELECT array_agg(c.id), count(*) FILTER (WHERE c.status IN ('awaiting_address','ready')), COALESCE(max(c.uncovered_czk), 0),
           COALESCE(sum(c.amount_czk) FILTER (WHERE c.status = 'sent'), 0)
      INTO v_ids, v_open, v_unc, v_cov
      FROM crypto_refunds c
     WHERE c.created_at = NEW.created_at AND c.order_id IS NOT DISTINCT FROM NEW.order_id
       AND c.booking_id IS NOT DISTINCT FROM NEW.booking_id AND c.credit_note_id IS NOT DISTINCT FROM NEW.credit_note_id;
    FOR r IN SELECT sr.id, sr.subscription_id FROM subscription_refunds sr
              WHERE sr.crypto_refund_id = ANY(v_ids) AND sr.status IN ('pending','failed') FOR UPDATE LOOP
      IF v_open > 0 THEN CONTINUE; END IF;          -- další řádek téže vratky ještě čeká na odeslání
      IF v_unc > 1 THEN
        UPDATE subscription_refunds SET note = concat_ws(' · ', NULLIF(note, ''),
               'krypto vratka odeslána, zbývá ' || v_unc || ' Kč vrátit převodem') WHERE id = r.id;
        PERFORM public._sub_event(r.subscription_id, 'refund_crypto_partial', jsonb_build_object('refund_id', r.id,
          'crypto_refund_id', NEW.id, 'uncovered_czk', v_unc, 'covered_czk', v_cov), 'refund_partial:' || r.id, true);
      ELSE
        UPDATE subscription_refunds SET status = 'sent', sent_at = COALESCE(NEW.sent_at, now()), sent_by = NEW.sent_by WHERE id = r.id;
        PERFORM public._sub_event(r.subscription_id, 'refund_sent', jsonb_build_object('refund_id', r.id, 'crypto_refund_id', NEW.id,
          'txid', NEW.sent_txid), 'refund_sent:' || r.id, true);
      END IF;
    END LOOP;
  ELSIF NEW.status = 'cancelled' THEN
    UPDATE subscription_refunds SET crypto_refund_id = NULL WHERE crypto_refund_id = NEW.id AND status IN ('pending','failed');
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sub_crypto_refund_sync ON public.crypto_refunds;
CREATE TRIGGER trg_sub_crypto_refund_sync AFTER UPDATE OF status ON public.crypto_refunds
  FOR EACH ROW EXECUTE FUNCTION public._sub_crypto_refund_sync();

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_detach_account(uuid)','subscription_refund_set_crypto(uuid, uuid)','_sub_crypto_refund_sync()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

-- Všechny řádky krypto vratky z téhož založení (zpevněné crypto_refund_open jich může založit víc: stejný čas,
-- objednávka / rezervace / dobropis). NULL → nic.
CREATE OR REPLACE FUNCTION public._sub_crypto_refund_group(p_crypto_refund_id uuid)
RETURNS SETOF public.crypto_refunds LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.* FROM crypto_refunds l JOIN crypto_refunds c
    ON c.created_at = l.created_at AND c.order_id IS NOT DISTINCT FROM l.order_id
   AND c.booking_id IS NOT DISTINCT FROM l.booking_id AND c.credit_note_id IS NOT DISTINCT FROM l.credit_note_id
   WHERE l.id = p_crypto_refund_id
$$;
REVOKE ALL ON FUNCTION public._sub_crypto_refund_group(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sub_crypto_refund_group(uuid) TO service_role;

-- Tělo = krypto zpevnění 20261214d7 (H6, L17) + dva označené bloky PŘEDPLATNÉ; mimo ně beze změny.
-- Řádek vratky předplatného (kind 'subscription'): amount_czk = celá vratka, crypto_part_czk = část krytá kryptem
-- (nezrušené řádky), crypto_sent_czk = z toho už odesláno, remainder_czk = zbývá vrátit převodem (P13 FK4).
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
             'token_expired', COALESCE(f.token_expires_at < now(), false),
             -- PŘEDPLATNÉ (R2-1): krypto vratka patřící k vratce předplatného nese odkaz na ni
             'subscription_refund_id', (SELECT sr.id FROM subscription_refunds sr
                WHERE sr.crypto_refund_id IN (SELECT g.id FROM public._sub_crypto_refund_group(f.id) g) LIMIT 1),
             'subscription_id', (SELECT sr.subscription_id FROM subscription_refunds sr
                WHERE sr.crypto_refund_id IN (SELECT g.id FROM public._sub_crypto_refund_group(f.id) g) LIMIT 1))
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
    UNION ALL   -- PŘEDPLATNÉ: vratky předplatného (odstoupení, pozdní platba, obsluha) čekající na odeslání
    SELECT jsonb_build_object('kind', 'subscription', 'booking_id', NULL, 'order_id', sr.order_id, 'method', sr.method,
             'amount_czk', sr.amount, 'subscription_id', sr.subscription_id, 'refund_id', sr.id, 'reason', sr.reason,
             'bank_account', sr.bank_account, 'crypto_refund_id', sr.crypto_refund_id, 'status', sr.status, 'note', sr.note,
             'crypto_part_czk', cg.live, 'crypto_sent_czk', cg.sent, 'uncovered_czk', cg.unc,
             'remainder_czk', GREATEST(sr.amount - cg.live, 0),
             'since', sr.created_at, 'due_at', sr.created_at + interval '14 days', 'overdue', sr.created_at < now() - interval '14 days')
      FROM subscription_refunds sr
      CROSS JOIN LATERAL (SELECT COALESCE(sum(g.amount_czk) FILTER (WHERE g.status <> 'cancelled'), 0) AS live,
                                 COALESCE(sum(g.amount_czk) FILTER (WHERE g.status = 'sent'), 0) AS sent,
                                 COALESCE(max(g.uncovered_czk) FILTER (WHERE g.status <> 'cancelled'), 0) AS unc,
                                 count(*) FILTER (WHERE g.status IN ('awaiting_address','ready')) AS open
                            FROM public._sub_crypto_refund_group(sr.crypto_refund_id) g) cg
     WHERE sr.status IN ('pending','failed')
       AND cg.open = 0      -- otevřená krypto vratka (kterýkoli její řádek) je už v řádku manual_crypto — žádné dvojí počítání
  ) s), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.delete_customer_account(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_active int;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('error', 'missing_user_id');
  END IF;

  IF NOT (public.is_admin() OR auth.uid() = p_user_id) THEN
    RETURN jsonb_build_object('error', 'not_authorized');
  END IF;

  SELECT count(*) INTO v_active
    FROM bookings
    WHERE user_id = p_user_id
      AND status IN ('pending','reserved','active');
  IF v_active > 0 THEN
    RETURN jsonb_build_object('error','active_bookings','count',v_active);
  END IF;
  -- PŘEDPLATNÉ (P11b 5.8): živé předplatné nebo otevřený dluh → nejdřív „Spravovat předplatné“
  IF public._sub_blocks_account_delete(p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'active_subscription');
  END IF;
  PERFORM public._sub_detach_account(p_user_id);   -- PŘEDPLATNÉ (R1-10): ukončená odpojit / nezaplacená smazat

  DELETE FROM auth.users WHERE id = p_user_id;

  RETURN jsonb_build_object('success', true, 'user_id', p_user_id);
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('error', SQLERRM);
END;
$function$
;
