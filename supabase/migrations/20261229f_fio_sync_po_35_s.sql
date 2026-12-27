-- Fio: stahování pohybů každých 35 s místo každé minuty (zadání majitele 2026-12-27).
-- Fio dovoluje 1 dotaz na token za 30 s; přesně po 30 s by část dotazů přišla o zlomek dřív
-- a banka by je odmítla (HTTP 409) — proto 35 s. Souběh běhů dál hlídá zámek (fio_sync_begin).
-- Starší pg_cron bez vteřinových intervalů → zůstane každá minuta.
-- NÁVRAT: SELECT cron.schedule('fio-bank-sync', '* * * * *', $c$ SELECT public.fio_sync_tick(); $c$);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN RETURN; END IF;
  BEGIN
    PERFORM cron.schedule('fio-bank-sync', '35 seconds', $cron$ SELECT public.fio_sync_tick(); $cron$);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fio-bank-sync: vteřinový interval nejde (%), zůstává každá minuta', SQLERRM;
    PERFORM cron.schedule('fio-bank-sync', '* * * * *', $cron$ SELECT public.fio_sync_tick(); $cron$);
  END;
END $$;
