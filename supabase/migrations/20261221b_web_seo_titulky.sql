-- Titulek a popisek ve vyhledávání: úvodní stránka a přehled poboček (rozhodnutí majitele 2026-12-21).
-- Úvod: titulek bez značky (MotoGo24 Google ukazuje nad výsledkem sám) + neomezené km; popisek s výhodami
-- (bez kauce, neomezené km, výbava v ceně, provoz 24/7, odbavení i platba online, 100% smluvní krytí).
-- Pobočky: titulek a popisek pro mapu poboček (škáluje s dalšími pobočkami).
-- Hlídá md5 živého textu (ověřeno 2026-12-21) → opakovaný běh ani pozdější úprava ve Velínu se nepřepíše.
-- Cizí jazyky: titulek a popisek úvodu jdou ze souborů webu; přehled poboček → Velín „Přeložit vše“.

UPDATE public.cms_variables SET value = to_jsonb('Půjčovna motorek a motopůjčovna bez kauce, neomezené km'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.home.seo.title' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = 'a7b579c355361dffca12fb81384c2308';

UPDATE public.cms_variables SET value = to_jsonb('Půjčovna motorek bez kauce, s neomezenými km a výbavou pro řidiče v ceně. Provoz 24/7, odbavení i platba online, 100% smluvní krytí škod.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.home.seo.description' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = 'aa35af8993332267f94e34d55f48efe1';

UPDATE public.cms_variables SET value = to_jsonb('Pobočky půjčovny motorek v Česku – mapa a recenze'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.pobocky.seo.title' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '3102f966b2a5d23d6b14b5a823104cd9';

UPDATE public.cms_variables SET value = to_jsonb('Mapa poboček MotoGo24: Mezná u Pelhřimova s osobním předáním a Velké Němčice u Brna samoobslužně 24/7. Hodnocení, navigace a rezervace na jednom místě.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.pobocky.seo.description' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '84f250f70b4e5c1e89b25a2e43dd9e37';
