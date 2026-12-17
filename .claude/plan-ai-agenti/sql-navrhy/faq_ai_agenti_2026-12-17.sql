-- =============================================================================
-- NÁVRH (NENÍ migrace — do supabase/migrations/ až po „ano“ majitele, pod novým názvem 202612xx…).
-- Časté dotazy (faq_items): doplnění témat, která FAQ podle migrací neobsahuje a která čtou i AI agenti
-- (celé publikované FAQ jde do promptu webového agenta i agenta v aplikaci):
--   1) platba převodem / QR kódem (páruje se sama podle variabilního symbolu),
--   2) provozovatel a starší doklady,
--   3) výměna motorky v průběhu rezervace,
--   4) „Přidat kus“ u výpůjčky jen výbavy,
--   5) předplatné              — NEPUBLIKOVANÉ (published = false), zapnout až se spuštěním prodeje,
--   6) platba kryptoměnou      — NEPUBLIKOVANÉ, zapnout až se zapnutím plateb kryptoměnou,
--   7) půjčování v zimě        — NEPUBLIKOVANÉ: zapnout, až majitel ve Velínu zruší zimní zavírací období poboček
--      (znění podle jeho odpovědi 2026-12-17: půjčuje se celý rok, doporučení jarní počasí / vozík / odvoz do tepla).
-- Texty jsou záměrně BEZ ČÍSEL (ceny, lhůty, limity, mince) — ta se mění ve Velínu a AI agenti je čtou živě
-- nástroji; FAQ s čísly by zastarávalo. Údaje provozovatele se neuvádějí natvrdo (zdroj = company_info).
--
-- Jen INSERT nových řádků s pevným id; existující otázky se NEMĚNÍ (obsah živé tabulky z repa vidět není —
-- kontrolní dotaz na zastaralé věty je v souboru faq_kontrola_zastaralych_vet.sql).
-- Idempotentní: ON CONFLICT (id) DO NOTHING → 2. běh nic nezmění a ruční úpravu z Velína nepřepíše.
-- Jen česky (translations '{}'): po nasazení Velín → CMS → Texty webu → Časté dotazy → „Přeložit vše“.
-- Bez BEGIN/COMMIT (deploy-sql.yml pouští soubor v jedné transakci). Na konci bump ai_kb_version.
-- Ověřeno na místním Postgresu 16 (kopie živého schématu): 1. běh 7 řádků, 2. běh 0 řádků.
-- =============================================================================

INSERT INTO public.faq_items (id, category_key, category_label, question, answer, sort_order, featured_home, published, translations)
SELECT v.id::uuid, v.cat,
       coalesce((SELECT category_label FROM public.faq_items WHERE category_key = v.cat LIMIT 1), v.cat_fallback),
       v.q, v.a,
       coalesce((SELECT max(sort_order) FROM public.faq_items WHERE category_key = v.cat), 0) + v.step,
       false, v.pub, '{}'::jsonb
FROM (VALUES
  ('a1a90c7a-17c2-4d6e-9b01-2026121700a1', 'reservations', 'Rezervace', 10, true,
   $t$Můžu zaplatit bankovním převodem nebo QR kódem?$t$,
   $t$Ano, na webu. V kroku platby zvol „QR kód / bankovní převod“ – ukážeme ti číslo účtu, variabilní symbol, částku a QR kód a pošleme ti je i e-mailem. Platbu nemusíš nikomu hlásit: jakmile ji banka připíše na náš účet se správným variabilním symbolem, potvrdí se sama a přijde ti stejné potvrzení jako po platbě kartou. U okamžité platby to bývá během několika minut, u běžného převodu podle tvojí banky.<div><br></div><div>Termín ti držíme jen po dobu uvedenou u platebních údajů – pokud platba do té doby nedorazí, nezaplacená rezervace se zruší. Vždy uveď variabilní symbol a pošli přesnou částku v Kč; platbu bez variabilního symbolu musíme dohledat ručně a trvá to déle. V aplikaci se platí kartou (Apple Pay / Google Pay).</div>$t$),
  ('a1a90c7a-17c2-4d6e-9b01-2026121700a2', 'conditions', 'Podmínky', 10, true,
   $t$Kdo půjčovnu MotoGo24 provozuje? Proč mám na starším dokladu jiné údaje?$t$,
   $t$Aktuálního provozovatele (název, IČO, sídlo a bankovní spojení) najdeš v patičce webu a na stránce <a href="/kontakt">Kontakt</a>. Provozovatel se v minulosti změnil – pro tebe se tím nic nemění: rezervace, dárkové poukazy i podmínky platí dál.<div><br></div><div>Doklady vystavené před změnou nesou dřívějšího provozovatele a jsou platné tak, jak jsou – zpětně se nepřepisují. Novější doklady už nesou provozovatele současného. Platit je potřeba vždy na účet uvedený v aktuálních platebních údajích (v kroku platby a v e-mailu k dané platbě). Sídlo firmy je adresa pro doklady a úřady – motorky se půjčují na adresách uvedených na stránce <a href="/pobocky">Pobočky</a>.</div>$t$),
  ('a1a90c7a-17c2-4d6e-9b01-2026121700a3', 'borrowing', 'Půjčení', 10, true,
   $t$Můžu si v průběhu rezervace vyměnit motorku za jinou?$t$,
   $t$Ano. U zaplacené rezervace, která ještě běží nebo teprve začne, si motorku vyměníš sám/sama v sekci Upravit rezervaci → „Výměna motorky“ (na webu i v aplikaci). Zvolíš den, od kterého chceš jet na jiné motorce, a před potvrzením uvidíš přesný rozdíl v ceně: je-li nová motorka dražší, výměna se provede po zaplacení doplatku; nevyužité dny původní motorky se ti vrátí.<div><br></div><div>Výměna proběhne na pobočce a k nové motorce se podepisuje nový předávací protokol. Na samoobslužné pobočce nejdřív vrať původní motorku do její kóje – potom ti přijdou nové přístupové kódy. U jedné rezervace jde motorku vyměnit jednou. Když je motorka nepojízdná na cestě, nejde o výměnu – použij SOS v aplikaci.</div>$t$),
  ('a1a90c7a-17c2-4d6e-9b01-2026121700a4', 'conditions', 'Podmínky', 20, true,
   $t$Můžu si k objednané výpůjčce výbavy přidat další kus?$t$,
   $t$Ano – až do vyzvednutí. V sekci Upravit rezervaci (na webu i v aplikaci) najdeš u výpůjčky samotné výbavy možnost „Přidat kus“. Přidat jde druh výbavy, který ve výpůjčce ještě nemáš (od každého druhu jeden kus); druhý kus stejného druhu si objednej jako další výpůjčku. U zaplacené výpůjčky se kus přidá po zaplacení doplatku, u nezaplacené hned.$t$),
  ('a1a90c7a-17c2-4d6e-9b01-2026121700a5', 'reservations', 'Rezervace', 20, false,
   $t$Co je předplatné MotoGo24 a jak funguje?$t$,
   $t$Předplatné je paušál na půjčování motorek: za pravidelnou platbu si motorky půjčuješ opakovaně, bez placení nájmu u každé výpůjčky. Tarify se liší cenou, délkou jedné výpůjčky, pauzou mezi výpůjčkami a pobočkami – aktuální nabídku a ceny najdeš na stránce <a href="/predplatne">Předplatné</a>.<div><br></div><div>V ceně je nájem motorky a půjčení výbavy; navíc se platí jen přistavení (zvýhodněnou sazbou) a dny nad rámec tarifu. Vozík máš za stejných podmínek jako u běžné rezervace. Předplatné běží celý rok, sjednává se na celé období a platí se celé – i přes zimu; hradit ho jde měsíčně kartou, nebo jednou ročně se slevou. Smlouva je na tvoje jméno (se stejnými údaji z dokladů jako nájemní smlouva) a po koupi ji máš ve správě předplatného, kde najdeš i platby, změnu tarifu a odstoupení. Slevové kódy, dárkové poukazy ani věrnostní slevu na výpůjčky z předplatného uplatnit nejde.</div>$t$),
  ('a1a90c7a-17c2-4d6e-9b01-2026121700a6', 'reservations', 'Rezervace', 30, false,
   $t$Můžu zaplatit kryptoměnou?$t$,
   $t$Ano. V kroku platby zvol „Zaplatit kryptoměnou“ a vyber minci – ukážeme ti přesnou částku, adresu a QR kód; kurz platí po dobu uvedenou u platby. Pošli přesnou částku jednou transakcí ve správné síti dané mince. Jakmile síť platbu potvrdí, přijde ti stejné potvrzení jako po platbě kartou; doklady jsou v korunách.<div><br></div><div>Případná vratka se posílá také v kryptoměně – e-mailem dostaneš odkaz, kde zadáš adresu své peněženky.</div>$t$),
  ('a1a90c7a-17c2-4d6e-9b01-2026121700a7', 'borrowing', 'Půjčení', 20, false,
   $t$Půjčujete motorky i v zimě?$t$,
   $t$Ano, půjčujeme celý rok. Dny, kdy je pobočka výjimečně zavřená, nejdou v kalendáři rezervace vybrat; v zimním období mohou být některé stroje omezeny kvůli údržbě, případně počasí.<div><br></div><div>V zimě doporučujeme vyjet jen za opravdu jarního počasí (sucho, bez mrazu). Jinak si motorku odvez na vozíku nebo autem někam do tepla – třeba k moři do Chorvatska nebo do Itálie – kde nehrozí námraza ani posypový štěrk.</div>$t$)
) AS v(id, cat, cat_fallback, step, pub, q, a)
ON CONFLICT (id) DO NOTHING;

-- AI agenti načtou FAQ hned znovu (jinak do 5 minut).
DO $$
BEGIN
  INSERT INTO public.app_settings (key, value)
  VALUES ('ai_kb_version', to_jsonb((extract(epoch FROM clock_timestamp()) * 1000)::bigint))
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'ai_kb_version: %', SQLERRM;
END $$;
