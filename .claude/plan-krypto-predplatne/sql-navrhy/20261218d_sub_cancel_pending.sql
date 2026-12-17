-- =============================================================================
-- PŘEDPLATNÉ — zákazník sám zruší nezaplacenou koupi (NÁVRH — mimo migrace; zadání majitele 2026-12-17:
-- „když nedokončím platbu, není tam nikde tlačítko Zrušit a visí mi to tam“).
-- Nezaplacená koupě (stav `pending`) dnes zmizí jen vypršením po `pending_days` (7 dní, _sub_tick_one) nebo
-- nahrazením novou koupí. Nově ji zákazník zruší hned:
--   subscription_cancel_pending(p_subscription_id, p_user_id, p_card_checked)
--     • zákazník (authenticated) ruší JEN svou koupi; služba (edge subscription-checkout) předá p_user_id,
--     • stejný výsledek jako vypršení: status 'cancelled', ended_at; důvod 'cancelled_by_customer',
--     • objednávka s VS a čekající požadavek na převod / krypto se zruší hned (vypršení to nechává na edge),
--     • událost `pending_cancelled` (edge z ní zruší Stripe Checkout; žádný e-mail — ani vypršení ho neposílá),
--     • slevový kód / poukaz se při koupi jen eviduje a jako použitý se zapíše až zaplacením (20261218b)
--       → zrušením se nic nevrací, kód i poukaz jsou dál volné.
--   Odmítnutí: no_pending | already_paid | payment_in_progress (params.minutes, params.channel) | unauthenticated.
--   `payment_in_progress`: zapsaná platba / zaplacená objednávka, krypto platba zachycená v síti (detected /
--   review), nebo karta — Stripe Checkout otevřený v posledních `payment_in_progress_minutes` (10 min). Edge
--   kartu ověří přímo ve Stripe (dokončená session = odmítne, otevřenou zruší) a volá s p_card_checked = true,
--   takže zákazník přes web / appku nečeká; přímé volání RPC je opatrné.
-- Pozdě připsaná platba po zrušení jde STEJNOU cestou jako po vypršení (subscription_activate → _sub_revive):
-- nebrání-li nic (_sub_revive_block: jiné běžící předplatné, blokace, ukončený prodej…), koupě se aktivuje,
-- jinak se platba sama vrací (vratka `late_payment`, kód `sub_not_revived`).
-- Idempotentní, bez BEGIN/COMMIT. Nezávisí na slevových kódech (20261218a–c), jen na SQL předplatného.
-- =============================================================================

-- Proč nezaplacenou koupi teď zrušit nejde (NULL = jde)
CREATE OR REPLACE FUNCTION public._sub_pending_cancel_block(s subscriptions, p_card_checked boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_min int := COALESCE((public._sub_cfg()->>'payment_in_progress_minutes')::int, 10);
BEGIN
  IF s.id IS NULL THEN RETURN 'no_pending'; END IF;
  IF s.status IN ('active','suspended','defaulted') THEN RETURN 'already_paid'; END IF;
  IF s.status <> 'pending' THEN RETURN 'no_pending'; END IF;
  IF EXISTS (SELECT 1 FROM subscription_payments p WHERE p.subscription_id = s.id AND p.status = 'paid')
     OR EXISTS (SELECT 1 FROM shop_orders o WHERE o.subscription_id = s.id AND o.payment_status = 'paid') THEN
    RETURN 'payment_in_progress:order';
  END IF;
  IF to_regclass('public.crypto_payment_requests') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM crypto_payment_requests r JOIN shop_orders o ON o.id = r.order_id
                WHERE o.subscription_id = s.id AND r.status IN ('detected','review')) THEN
      RETURN 'payment_in_progress:crypto';
    END IF;
  END IF;
  IF NOT COALESCE(p_card_checked, false) AND (
       EXISTS (SELECT 1 FROM subscription_events e WHERE e.subscription_id = s.id AND e.type = 'checkout_created'
                AND e.created_at > now() - make_interval(mins => v_min))
       OR EXISTS (SELECT 1 FROM shop_orders o WHERE o.subscription_id = s.id AND o.payment_status = 'pending'
                   AND o.status NOT IN ('cancelled','refunded') AND o.stripe_session_id IS NOT NULL
                   AND o.updated_at > now() - make_interval(mins => v_min))) THEN
    RETURN 'payment_in_progress:card';
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.subscription_cancel_pending(p_subscription_id uuid DEFAULT NULL, p_user_id uuid DEFAULT NULL,
  p_card_checked boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_svc boolean := public._sub_is_service(); v_uid uuid; s subscriptions; x subscriptions; v_block text; v_ids uuid[]; v_n int := 0;
  v_min int := COALESCE((public._sub_cfg()->>'payment_in_progress_minutes')::int, 10);
BEGIN
  v_uid := CASE WHEN v_svc THEN p_user_id ELSE auth.uid() END;
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', CASE WHEN v_svc THEN 'invalid_input' ELSE 'unauthenticated' END); END IF;
  PERFORM public._sub_lock(v_uid);
  SELECT * INTO s FROM subscriptions
   WHERE user_id = v_uid AND status = 'pending' AND (p_subscription_id IS NULL OR id = p_subscription_id)
   ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    -- opakované klepnutí / druhé zařízení: už zrušeno → klid; mezitím zaplaceno → říct to
    SELECT * INTO x FROM subscriptions WHERE user_id = v_uid AND (p_subscription_id IS NULL OR id = p_subscription_id)
     ORDER BY created_at DESC LIMIT 1;
    IF x.id IS NOT NULL AND x.status = 'cancelled' AND x.cancel_reason = 'cancelled_by_customer' AND x.activated_at IS NULL THEN
      RETURN jsonb_build_object('success', true, 'already', true, 'subscription_id', x.id, 'number', x.number);
    END IF;
    IF x.status = ANY (ARRAY['active','suspended','defaulted']) THEN RETURN jsonb_build_object('success', false, 'error', 'already_paid'); END IF;
    RETURN jsonb_build_object('success', false, 'error', 'no_pending');
  END IF;
  v_block := public._sub_pending_cancel_block(s, v_svc AND COALESCE(p_card_checked, false));
  IF v_block IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', split_part(v_block, ':', 1), 'subscription_id', s.id,
      'params', jsonb_build_object('minutes', v_min, 'channel', NULLIF(split_part(v_block, ':', 2), '')));
  END IF;
  UPDATE subscriptions SET status = 'cancelled', cancel_reason = 'cancelled_by_customer', ended_at = now(), updated_at = now() WHERE id = s.id;
  WITH u AS (
    UPDATE shop_orders SET status = 'cancelled', cancelled_at = now()
     WHERE subscription_id = s.id AND payment_status = 'pending' AND status NOT IN ('cancelled','refunded') RETURNING id)
  SELECT array_agg(id), count(*) INTO v_ids, v_n FROM u;
  IF v_n > 0 THEN
    IF to_regclass('public.bank_payment_requests') IS NOT NULL THEN
      UPDATE bank_payment_requests SET status = 'cancelled', note = COALESCE(note || ' · ', '') || 'předplatné: zrušeno zákazníkem'
       WHERE order_id = ANY (v_ids) AND status = 'pending';
    END IF;
    IF to_regclass('public.crypto_payment_requests') IS NOT NULL THEN
      UPDATE crypto_payment_requests SET status = 'cancelled', note = COALESCE(note || ' · ', '') || 'předplatné: zrušeno zákazníkem'
       WHERE order_id = ANY (v_ids) AND status = 'pending';
    END IF;
  END IF;
  PERFORM public._sub_event(s.id, 'pending_cancelled', jsonb_build_object('order_id', s.order_id, 'by', 'customer', 'orders', v_n,
    'stripe_subscription_id', s.stripe_subscription_id), 'pending_cancelled', true);
  RETURN jsonb_build_object('success', true, 'subscription_id', s.id, 'number', s.number, 'cancelled_orders', v_n);
END $$;

REVOKE ALL ON FUNCTION public._sub_pending_cancel_block(subscriptions, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sub_pending_cancel_block(subscriptions, boolean) TO service_role;
REVOKE ALL ON FUNCTION public.subscription_cancel_pending(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.subscription_cancel_pending(uuid, uuid, boolean) TO authenticated, service_role;
