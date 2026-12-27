-- 20270101b_mkt_run_from.sql
-- Marketing — pravidelné vyhodnocení kampaní (2× týdně) začíná až 20. 3. 2027 (zadání majitele 2026-12-28:
-- „opakované spouštění bude 2x týdně až po 20. březnu“). Datum čte pracovník (marketing-worker/src/ads/run.js,
-- ads.run_from): plánovaná úloha před tímto dnem nic nevyhodnocuje, ruční „Vyhodnotit teď“ běží vždy.
-- Mění se ve Velínu → Marketing → Nastavení → Správce kampaní. Nastaví se jen když datum ještě není. Idempotentní.
UPDATE public.mkt_settings
   SET value = value || '{"run_from": "2027-03-20"}'::jsonb, updated_at = now()
 WHERE key = 'ads' AND NOT (value ? 'run_from');
