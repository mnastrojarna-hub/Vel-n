-- 20270102a_mkt_budget_ramp.sql
-- Marketing — postupný náběh rozpočtu a strop Facebooku podle počtu poboček (majitel 2026-12-27).
--   1) 150 000 Kč měsíčně na Facebook a Instagram je cílová částka pro celou síť sedmi poboček
--      (okruh 80 km kolem každé). Teď jsou pobočky dvě → vlastní měsíční strop Facebooku 43 000 Kč
--      (asi 21 500 Kč na pobočku) a celkový měsíční strop se o stejný rozdíl (107 000 Kč) vrací zpět.
--      Mění se jen hodnota, kterou nastavila migrace 20270101a (150 000); vlastní nastavení majitele zůstává.
--      Nová pobočka = nová kampaň s okruhem 80 km a strop Facebooku + asi 21 500 Kč (Velín → Marketing →
--      Nastavení → Správce kampaní).
--   2) Postupný náběh rozpočtu (ads.ramp): kampaň založená z Velínu vznikne s 10 % plánovaného denního
--      rozpočtu, od 27. 3. 2027 platí 20 %, od 1. 4. 50 %, od 1. 5. plný plán. Kroky dělá pracovník
--      (marketing-worker/src/ads/ramp.js) vždy přes pojistky útraty; dokud neplatí 100 %, nejde rozpočet
--      kampaně zvednout nad plán × dnešní procento. Kalendář i platformy mění majitel ve Velínu.
-- Poznávací znamení „už provedeno“ = klíč ads.ramp existuje. Idempotentní.

UPDATE public.mkt_settings
   SET value = jsonb_set(jsonb_set(value, '{meta_ads,monthly_cap_czk}', '43000'::jsonb),
                         '{monthly_cap_czk}', to_jsonb((value ->> 'monthly_cap_czk')::numeric - 107000)),
       updated_at = now()
 WHERE key = 'ads' AND NOT (value ? 'ramp')
   AND (value -> 'meta_ads' ->> 'monthly_cap_czk') = '150000'
   AND CASE WHEN (value ->> 'monthly_cap_czk') ~ '^[0-9]+(\.[0-9]+)?$' THEN (value ->> 'monthly_cap_czk')::numeric >= 257000 ELSE false END;

UPDATE public.mkt_settings
   SET value = value || '{"ramp": {"steps": [{"from": "2027-03-20", "pct": 10}, {"from": "2027-03-27", "pct": 20}, {"from": "2027-04-01", "pct": 50}, {"from": "2027-05-01", "pct": 100}], "skip": []}}'::jsonb,
       updated_at = now()
 WHERE key = 'ads' AND NOT (value ? 'ramp');
