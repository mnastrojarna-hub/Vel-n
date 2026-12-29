-- Upozornění „Fio: token patří k jinému účtu…“ posílalo na „Velín → Státní správa → Firemní údaje“.
-- Sekce se teď jmenuje Firemní údaje → mění se JEN tahle věta, tělo funkce se bere z živé databáze.
-- Bezpečné spustit opakovaně; nenajde-li starý text, nic nemění a jen upozorní.
DO $do$
DECLARE
  v_def text := pg_get_functiondef('public.fio_sync_end(boolean, text, integer, jsonb)'::regprocedure);
  a text := '(Velín → Státní správa → Firemní údaje)';
  b text := '(Velín → Firemní údaje)';
BEGIN
  IF position(a IN v_def) > 0 THEN
    EXECUTE replace(v_def, a, b);
  ELSIF position(b IN v_def) = 0 THEN
    RAISE WARNING 'fio_sync_end: text upozornění nenalezen – nic se nemění';
  END IF;
END $do$;
