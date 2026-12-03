-- ============================================================================
-- Zprávy v aplikaci po úpravě rezervace / doplatku vedou DO aplikace
-- (zadání majitele 2026-12-03: appka je hlavní kanál, e-mail jen pojistka).
--
-- Mění se JEN tři věty v textu zpráv (`admin_messages`), které zákazník čte
-- v aplikaci ve „Zprávy z Moto Go“. Dřív: „…doklad najdete v e-mailu / poslali
-- jsme e-mailem“. Nově: kde to najde v aplikaci + že kopie šla i e-mailem.
-- E-maily samotné, ceny, platby ani logika funkcí se NEMĚNÍ.
--
-- Provedení: v ŽIVÝCH definicích funkcí schématu public, které tyto věty
-- obsahují (trg_send_booking_modified_email, confirm_booking_surcharge, …),
-- se věta nahradí přímo — tělo funkce se nepřepisuje ze souboru, takže se
-- nemůže vrátit starší verze. Vlastník, práva i nastavení funkce zůstávají
-- (CREATE OR REPLACE). Opakované spuštění nic nezmění.
-- ============================================================================
DO $mig$
DECLARE
  r      record;
  v_def  text;
  v_new  text;
  v_n    int := 0;
BEGIN
  FOR r IN
    SELECT p.oid, p.proname
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.prokind = 'f'
       AND (p.prosrc LIKE '%doklad o platbě najdete v e-mailu.%'
         OR p.prosrc LIKE '%dobropis najdete v e-mailu.%'
         OR p.prosrc LIKE '%Detaily a aktualizovanou smlouvu jsme poslali e-mailem.%')
     ORDER BY p.proname, p.oid
  LOOP
    v_def := pg_get_functiondef(r.oid);
    v_new := replace(v_def,
      'doklad o platbě najdete v e-mailu.',
      'doklad o platbě najdete v aplikaci v Profilu → Faktury a vyúčtování.');
    v_new := replace(v_new,
      'dobropis najdete v e-mailu.',
      'dobropis najdete v aplikaci v Profilu → Faktury a vyúčtování.');
    v_new := replace(v_new,
      'Detaily a aktualizovanou smlouvu jsme poslali e-mailem.',
      'Upravenou rezervaci najdete v záložce Rezervace, aktualizovanou smlouvu v Profilu → Dokumenty a smlouvy. Kopii jsme poslali i e-mailem.');
    IF v_new IS DISTINCT FROM v_def THEN
      EXECUTE v_new;
      v_n := v_n + 1;
      RAISE NOTICE 'app message texts updated in %', r.proname;
    END IF;
  END LOOP;
  RAISE NOTICE 'app message texts: % function(s) updated', v_n;
END
$mig$;
