-- =============================================================================
-- KRYPTO: kurzy ze čtyř zdrojů (zadání majitele 2026-12-17: „mělo by to brát aspoň ze 2, ze 3“)
-- =============================================================================
-- Dosud: kurz se uložil jen při shodě DVOU pevných zdrojů (coingecko + coinpaprika); první kurz mince tak
-- nevznikl, když byl jeden z nich nedostupný (Litecoin „bez kurzu“). Nově edge posílá až čtyři zdroje
-- (coingecko, coinpaprika, coinbase, coinmate) a řádek se uloží, když
--   • aspoň DVA zdroje v `sources` mají kurz, liší se nejvýš o 5 % a kurz leží mezi nimi, nebo
--   • je jen jeden zdroj, poslední uložený kurz je mladší 1 h a liší se nejvýš o 10 % (beze změny),
--   • stablecoin leží v pásmu 10–60 Kč (beze změny).
-- Zdroj, který edge vyřadil jako odlehlý, je v `sources.dropped` (jen pro přehled) a do shody se nepočítá.
-- Práva funkce se nemění (CREATE OR REPLACE je zachovává: jen service_role).

CREATE OR REPLACE FUNCTION public.crypto_upsert_rates(p_rates jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e jsonb; n integer := 0; v_czk numeric; v_cnt integer; v_min numeric; v_max numeric;
  old crypto_rates%ROWTYPE; v_ok boolean;
  num CONSTANT text := '^[0-9]+(\.[0-9]+)?$';
BEGIN
  FOR e IN SELECT * FROM jsonb_array_elements(COALESCE(p_rates, '[]'::jsonb)) LOOP
    CONTINUE WHEN e->>'asset' NOT IN (SELECT asset FROM crypto_wallets) OR COALESCE(e->>'czk', '') !~ num;
    v_czk := (e->>'czk')::numeric;
    CONTINUE WHEN v_czk <= 0;
    SELECT count(s.v), min(s.v), max(s.v) INTO v_cnt, v_min, v_max
      FROM (SELECT CASE WHEN COALESCE(e->'sources'->>k, '') ~ num THEN NULLIF((e->'sources'->>k)::numeric, 0) END AS v
              FROM unnest(ARRAY['coingecko', 'coinpaprika', 'coinbase', 'coinmate']) AS k) s;
    SELECT * INTO old FROM crypto_rates WHERE asset = e->>'asset';
    IF v_cnt >= 2 THEN
      v_ok := (v_max - v_min) / v_min <= 0.05 AND v_czk BETWEEN v_min AND v_max;
    ELSE
      v_ok := old.asset IS NOT NULL AND old.fetched_at > now() - interval '1 hour' AND abs(v_czk - old.czk) / old.czk <= 0.10;
    END IF;
    IF v_ok AND e->>'asset' IN ('usdt_trc20', 'usdt_erc20', 'usdc_erc20') AND v_czk NOT BETWEEN 10 AND 60 THEN v_ok := false; END IF;
    CONTINUE WHEN NOT v_ok;
    INSERT INTO crypto_rates (asset, czk, sources, fetched_at) VALUES (e->>'asset', v_czk, e->'sources', now())
    ON CONFLICT (asset) DO UPDATE SET czk = EXCLUDED.czk, sources = EXCLUDED.sources, fetched_at = EXCLUDED.fetched_at;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
