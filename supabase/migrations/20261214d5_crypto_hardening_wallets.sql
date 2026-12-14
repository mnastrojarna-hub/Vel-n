-- =============================================================================
-- KRYPTO d5 (zpevnění): peněženky — kontrola adresy, e-mail o změně, čekací doba, přístup jen superadmin, přehled
--
-- Nahrazuje těla z b3 (admin_crypto_wallet_save, admin_crypto_wallet_enable, admin_crypto_overview).
--   H7  změna peněženky / zapnutí mince → e-mail na adresu firmy PŘÍMO ze SQL (ne z prohlížeče); peněženku, která
--       dřív měla JINÝ klíč / adresu, lze zapnout nejdřív 24 h po změně (první nastavení bez čekání)
--   H8  pevná adresa: přísná kontrola podle mince + normalizace (_crypto_address_norm, d1); kontrolní součet
--       adresy Etherea se smíšenými písmeny ověřuje edge crypto-sync (akce wallet_save) — Velín volá ji
--   L19 tabulku crypto_wallets čte jen superadmin; ostatní admini mají admin_crypto_wallets() se zkráceným klíčem
--   L22 ypub / Mtub (adresy „3…“ / „M…“, které systém neumí odvodit) se odmítnou srozumitelnou chybou
--   M11 přehled: rozestup mezi nejvyšším vydaným a nejvyšším zaplaceným indexem adres (limit „gap“ peněženky)
-- Potřebuje d1. Idempotentní. STATE 3, 5 (RLS), 6.
-- =============================================================================

DROP POLICY IF EXISTS crypto_wallets_admin_select ON public.crypto_wallets;
DROP POLICY IF EXISTS crypto_wallets_superadmin_select ON public.crypto_wallets;
CREATE POLICY crypto_wallets_superadmin_select ON public.crypto_wallets FOR SELECT USING (public.is_superadmin());

-- Peněženky pro Velín: superadmin vidí vše, ostatní admini klíč jen zkráceně (pevnou adresu vidí každý plátce → celá).
CREATE OR REPLACE FUNCTION public.admin_crypto_wallets()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_super boolean := COALESCE(public.is_superadmin(), false);
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('asset', w.asset, 'enabled', w.enabled, 'mode', w.mode, 'addr_type', w.addr_type,
      'min_confirmations', w.min_confirmations, 'sort_order', w.sort_order, 'verified_at', w.verified_at, 'updated_at', w.updated_at,
      'has_key', (w.xpub IS NOT NULL OR w.address IS NOT NULL),
      'xpub', CASE WHEN w.xpub IS NULL THEN NULL WHEN v_super THEN w.xpub ELSE left(w.xpub, 8) || '…' || right(w.xpub, 6) END,
      'address', w.address, 'key_changed_at', w.key_changed_at,
      'enable_after', CASE WHEN w.key_changed_at > now() - interval '24 hours' THEN w.key_changed_at + interval '24 hours' END)
      ORDER BY w.sort_order) FROM crypto_wallets w), '[]'::jsonb);
END $$;

-- Peněženka (jen superadmin). Každá změna zruší ověření a minci vypne; změna klíče / adresy / typu smaže zásobu adres
-- (jen když žádný požadavek té mince není otevřený) — příznak „přišly peníze“ se při novém odvození obnoví z převodů.
CREATE OR REPLACE FUNCTION public.admin_crypto_wallet_save(p_asset text, p_mode text, p_xpub text DEFAULT NULL, p_address text DEFAULT NULL,
  p_addr_type text DEFAULT 'p2wpkh', p_min_conf integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w crypto_wallets%ROWTYPE; v_xpub text := NULLIF(btrim(COALESCE(p_xpub, '')), ''); v_addr text := NULLIF(btrim(COALESCE(p_address, '')), '');
  v_key_changed boolean; v_had boolean; v_new text; v_raw bytea;
BEGIN
  IF NOT COALESCE(public.is_superadmin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO w FROM crypto_wallets WHERE asset = p_asset FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF p_mode NOT IN ('xpub','static') OR (p_mode = 'xpub' AND p_asset NOT IN ('btc','ltc','dgb')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_mode');
  END IF;
  IF p_mode = 'xpub' THEN
    IF v_xpub ~ '^(ypub|Mtub)' THEN RETURN jsonb_build_object('success', false, 'error', 'xpub_type_unsupported'); END IF;
    v_raw := CASE WHEN v_xpub ~ '^[1-9A-HJ-NP-Za-km-z]{100,120}$' THEN public._crypto_b58check(v_xpub) END;
    IF v_raw IS NULL OR length(v_raw) <> 78 OR get_byte(v_raw, 45) NOT IN (2, 3) THEN
      RETURN jsonb_build_object('success', false, 'error', 'bad_xpub');
    END IF;
  ELSE
    v_addr := public._crypto_address_norm(p_asset, v_addr);
    IF v_addr IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'bad_address'); END IF;
  END IF;
  IF p_addr_type NOT IN ('p2wpkh','p2pkh') OR (p_min_conf IS NOT NULL AND p_min_conf NOT BETWEEN 1 AND 200) THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_params');
  END IF;
  v_new := CASE WHEN p_mode = 'xpub' THEN v_xpub ELSE v_addr END;
  v_had := w.xpub IS NOT NULL OR w.address IS NOT NULL;
  v_key_changed := COALESCE(CASE WHEN w.mode = 'xpub' THEN w.xpub ELSE w.address END, '') <> v_new OR w.mode <> p_mode;
  IF (w.mode, w.xpub, w.address, w.addr_type) IS DISTINCT FROM (p_mode, CASE WHEN p_mode = 'xpub' THEN v_xpub END,
                                                               CASE WHEN p_mode = 'static' THEN v_addr END, p_addr_type) THEN
    IF EXISTS (SELECT 1 FROM crypto_payment_requests WHERE asset = p_asset AND status IN ('pending','detected')) THEN
      RETURN jsonb_build_object('success', false, 'error', 'open_requests');
    END IF;
    DELETE FROM crypto_addresses WHERE asset = p_asset;
    UPDATE crypto_wallets SET mode = p_mode, xpub = CASE WHEN p_mode = 'xpub' THEN v_xpub END,
           address = CASE WHEN p_mode = 'static' THEN v_addr END, addr_type = p_addr_type,
           enabled = false, verified_at = NULL, verified_by = NULL,
           key_changed_at = CASE WHEN v_key_changed AND v_had THEN now() ELSE key_changed_at END WHERE asset = p_asset;
    IF v_key_changed THEN
      PERFORM public._crypto_ops_mail(format('🔐 Krypto: %s peněženka pro příjem %s', CASE WHEN v_had THEN 'ZMĚNĚNA' ELSE 'nastavena' END, upper(p_asset)),
        format('<p>Ve Velínu byla %s peněženka pro příjem plateb <strong>%s</strong> (%s): <strong>%s</strong>.</p><p>Provedl: %s, %s.</p>'
          || '<p>%s</p><p>Pokud jste změnu neprovedli vy, minci ve Velínu nezapínejte, změňte hesla správců a ozvěte se vývoji — '
          || 'platby by jinak chodily do cizí peněženky.</p>',
          CASE WHEN v_had THEN 'ZMĚNĚNA' ELSE 'poprvé nastavena' END, upper(p_asset),
          CASE WHEN p_mode = 'xpub' THEN 'veřejný klíč účtu' ELSE 'pevná adresa' END,
          left(v_new, 8) || '…' || right(v_new, 6),
          COALESCE((SELECT NULLIF(email, '') FROM admin_users WHERE id = auth.uid()), 'neznámý účet'),
          to_char(now() AT TIME ZONE 'Europe/Prague', 'DD.MM.YYYY HH24:MI'),
          CASE WHEN v_had THEN 'Mince je vypnutá; po ověření ji půjde zapnout nejdřív za 24 hodin od změny.'
               ELSE 'Mince je vypnutá, dokud ji po ověření adres nezapnete.' END));
    END IF;
  END IF;
  UPDATE crypto_wallets SET min_confirmations = COALESCE(p_min_conf, min_confirmations), updated_at = now(), updated_by = auth.uid()
   WHERE asset = p_asset;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_wallet_saved', 'crypto_wallet', NULL,
    jsonb_build_object('asset', p_asset, 'mode', w.mode, 'enabled', w.enabled, 'min_confirmations', w.min_confirmations),
    jsonb_build_object('asset', p_asset, 'mode', p_mode, 'addr_type', p_addr_type, 'min_confirmations', p_min_conf,
      'key_changed', v_key_changed));
  RETURN jsonb_build_object('success', true, 'key_changed', v_key_changed, 'address', CASE WHEN p_mode = 'static' THEN v_addr END,
    'enable_after', CASE WHEN v_key_changed AND v_had THEN now() + interval '24 hours' END);
END $$;

CREATE OR REPLACE FUNCTION public.admin_crypto_wallet_enable(p_asset text, p_on boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w crypto_wallets%ROWTYPE; v_on boolean := COALESCE(p_on, false);
BEGIN
  IF NOT COALESCE(public.is_superadmin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO w FROM crypto_wallets WHERE asset = p_asset FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF v_on AND w.verified_at IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_verified'); END IF;
  -- H7: změněná peněženka se smí zapnout nejdřív 24 h po změně (majitel mezitím dostal e-mail)
  IF v_on AND w.key_changed_at > now() - interval '24 hours' THEN
    RETURN jsonb_build_object('success', false, 'error', 'cooldown', 'enable_after', w.key_changed_at + interval '24 hours');
  END IF;
  UPDATE crypto_wallets SET enabled = v_on, updated_at = now(), updated_by = auth.uid() WHERE asset = p_asset;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_wallet_enabled', 'crypto_wallet', NULL, jsonb_build_object('asset', p_asset, 'enabled', w.enabled),
          jsonb_build_object('asset', p_asset, 'enabled', v_on));
  IF v_on IS DISTINCT FROM w.enabled THEN
    PERFORM public._crypto_ops_mail(format('🔐 Krypto: příjem %s %s', upper(p_asset), CASE WHEN v_on THEN 'ZAPNUT' ELSE 'vypnut' END),
      format('<p>Příjem plateb <strong>%s</strong> byl ve Velínu %s (%s: %s). Provedl: %s, %s.</p>%s',
        upper(p_asset), CASE WHEN v_on THEN 'zapnut' ELSE 'vypnut' END,
        CASE WHEN w.mode = 'xpub' THEN 'veřejný klíč' ELSE 'adresa' END,
        left(COALESCE(w.xpub, w.address, ''), 8) || '…' || right(COALESCE(w.xpub, w.address, ''), 6),
        COALESCE((SELECT NULLIF(email, '') FROM admin_users WHERE id = auth.uid()), 'neznámý účet'),
        to_char(now() AT TIME ZONE 'Europe/Prague', 'DD.MM.YYYY HH24:MI'),
        CASE WHEN v_on THEN '<p>Zkontrolujte, že zkrácený klíč / adresa výše patří vaší peněžence.</p>' ELSE '' END));
  END IF;
  RETURN jsonb_build_object('success', true);
END $$;

-- Přehled. Navíc u peněženek z veřejného klíče: nejvyšší vydaný index, nejvyšší index s penězi a jejich rozestup
-- (gap) — peněženky s výchozím limitem 20 neukážou platbu na adresu dál než 20 za poslední použitou.
CREATE OR REPLACE FUNCTION public.admin_crypto_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  RETURN jsonb_build_object(
    'review', (SELECT count(*) FROM crypto_payment_requests WHERE status = 'review'),
    'failed_open', (SELECT count(*) FROM crypto_payment_requests r WHERE status = 'failed'
                     AND NOT EXISTS (SELECT 1 FROM crypto_refunds f WHERE f.request_id = r.id AND f.status <> 'cancelled')),
    'overpaid', (SELECT count(*) FROM crypto_payment_requests WHERE followup = 'overpaid' AND followup_done_at IS NULL),
    'unmatched', (SELECT count(*) FROM crypto_transactions WHERE status = 'unmatched'),
    'detected_waiting', (SELECT count(*) FROM crypto_payment_requests WHERE status = 'detected' AND detected_at < now() - interval '2 hours'),
    'refunds_awaiting_address', (SELECT count(*) FROM crypto_refunds WHERE status = 'awaiting_address'),
    'refunds_ready', (SELECT count(*) FROM crypto_refunds WHERE status = 'ready'),
    'refunds_overdue', (SELECT count(*) FROM crypto_refunds WHERE status IN ('awaiting_address','ready') AND due_at < now()),
    'sync', (SELECT jsonb_build_object('last_run_at', last_run_at, 'last_ok_at', last_ok_at, 'last_error', last_error,
               'last_error_at', last_error_at, 'consecutive_failures', consecutive_failures) FROM crypto_sync_state WHERE id = 1),
    'assets', (SELECT COALESCE(jsonb_agg(jsonb_build_object('asset', w.asset, 'enabled', w.enabled, 'mode', w.mode,
               'verified', w.verified_at IS NOT NULL, 'min_confirmations', w.min_confirmations,
               'rate_czk', r.czk, 'rate_at', r.fetched_at,
               'enable_after', CASE WHEN w.key_changed_at > now() - interval '24 hours' THEN w.key_changed_at + interval '24 hours' END,
               'open_requests', (SELECT count(*) FROM crypto_payment_requests q WHERE q.asset = w.asset AND q.status IN ('pending','detected')),
               'free_addresses', CASE WHEN w.mode = 'xpub' THEN (SELECT count(*) FROM crypto_addresses a WHERE a.asset = w.asset
                   AND NOT a.funded AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests q WHERE q.asset = a.asset AND q.address = a.address)) END,
               'max_issued_idx', g.issued, 'max_funded_idx', g.funded,
               'gap', CASE WHEN w.mode = 'xpub' AND g.issued IS NOT NULL THEN GREATEST(g.issued - COALESCE(g.funded, -1), 0) END,
               'gap_warning', COALESCE(w.mode = 'xpub' AND g.issued - COALESCE(g.funded, -1) >= 15, false))
               ORDER BY w.sort_order), '[]'::jsonb)
               FROM crypto_wallets w LEFT JOIN crypto_rates r ON r.asset = w.asset
               LEFT JOIN LATERAL (SELECT
                   (SELECT max(a.idx) FROM crypto_addresses a WHERE a.asset = w.asset AND EXISTS (SELECT 1 FROM crypto_payment_requests q
                      WHERE q.asset = a.asset AND q.address = a.address AND (q.status IN ('pending','detected','review') OR q.watch_until > now()))) AS issued,
                   (SELECT max(a.idx) FROM crypto_addresses a WHERE a.asset = w.asset AND (a.funded OR EXISTS (SELECT 1 FROM crypto_transactions t
                      WHERE t.asset = a.asset AND t.address = a.address AND t.status <> 'dropped'))) AS funded) g ON true));
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['admin_crypto_wallets()', 'admin_crypto_wallet_save(text, text, text, text, text, integer)',
    'admin_crypto_wallet_enable(text, boolean)', 'admin_crypto_overview()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
