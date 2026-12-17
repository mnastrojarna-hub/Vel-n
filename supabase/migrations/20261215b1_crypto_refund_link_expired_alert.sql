-- =============================================================================
-- MotoGo24 — Krypto vratky: upozornění obsluze, když zákazníkovi vypršel odkaz pro zadání adresy (2026-12-15)
-- Zadání majitele: „Chci automatické upozornění obsluze.“
--   Vratka čeká na adresu (status 'awaiting_address', adresa nezadána) a odkaz vypršel (token_expires_at < now())
--   → obsluha dostane e-mail, PRÁVĚ JEDNOU za každé vypršení. Po „poslat nový odkaz“ (admin_crypto_refund_renew_token
--   posune token_expires_at o 60 dní) a dalším vypršení přijde upozornění znovu.
--   crypto_refunds.link_expired_notified_at  = kdy bylo upozornění naposledy vyzvednuto; platí pro vypršení,
--                                              které nastalo před tímto časem (značka < token_expires_at = nové kolo)
--   crypto_claim_expired_refund_links()      = vyzvedne a rovnou označí řádky (FOR UPDATE SKIP LOCKED — dva souběžné
--                                              běhy cronu nikdy nevydají tentýž řádek); e-mail posílá edge crypto-sync
-- Potřebuje 20261214a–d (crypto_refunds, token_expires_at). Idempotentní. Bez této migrace edge nedělá nic. STATE 2, 3, 6.
-- =============================================================================

ALTER TABLE public.crypto_refunds ADD COLUMN IF NOT EXISTS link_expired_notified_at timestamptz;

COMMENT ON COLUMN public.crypto_refunds.link_expired_notified_at IS
  'Kdy obsluha dostala upozornění, že odkaz pro zadání adresy vypršel (jednou za každé vypršení token_expires_at).';

CREATE OR REPLACE FUNCTION public.crypto_claim_expired_refund_links()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  WITH c AS (
    UPDATE crypto_refunds SET link_expired_notified_at = now()
     WHERE id IN (SELECT id FROM crypto_refunds
                   WHERE status = 'awaiting_address' AND address IS NULL
                     AND token_expires_at IS NOT NULL AND token_expires_at < now()
                     AND (link_expired_notified_at IS NULL OR link_expired_notified_at < token_expires_at)
                   ORDER BY token_expires_at LIMIT 20 FOR UPDATE SKIP LOCKED)
    RETURNING id, booking_id, order_id, asset, amount_crypto, amount_czk, token_expires_at)
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', c.id, 'booking_id', c.booking_id, 'order_id', c.order_id, 'asset', c.asset,
           'amount_crypto', c.amount_crypto, 'amount_czk', c.amount_czk, 'token_expires_at', c.token_expires_at,
           'order_number', o.order_number,
           'customer_name', COALESCE(p.full_name, o.customer_name),
           'customer_email', COALESCE(p.email, o.customer_email)) ORDER BY c.token_expires_at), '[]'::jsonb)
    INTO v
    FROM c
    LEFT JOIN bookings b ON b.id = c.booking_id
    LEFT JOIN profiles p ON p.id = b.user_id
    LEFT JOIN shop_orders o ON o.id = c.order_id;
  RETURN jsonb_build_object('refunds', v);
END $$;

REVOKE ALL ON FUNCTION public.crypto_claim_expired_refund_links() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crypto_claim_expired_refund_links() TO service_role;
