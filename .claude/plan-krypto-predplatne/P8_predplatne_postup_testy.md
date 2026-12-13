# P8 — Předplatné: postup provedení, zkoušky, spuštění

Doporučené pořadí: nejdřív celá část K (krypto), potom P. Část P jde provést i samostatně — pak se u roční platby nenabízí kryptoměna a přehled vratek z odstoupení je jen v sekci Předplatné (obojí se detekuje podle existence tabulek / RPC části K). Jedna fáze = jedna session; na konci každé fáze commit + push na pracovní větev a krátká zpráva majiteli česky (co je hotové, co má udělat on).

## Čeho se NEDOTÝKAT / co nedělat
1. Neměnit tělo `_apply_booking_changes_core`, tělo pojistky dopravy (`_delivery_guard_violation`; funkci `_delivery_fee_floor` jen přesně podle P10 §1.2), logiku slev (`booking_discounts`, `_recalc_booking_discount`, `redeem_booking_discounts_on_paid`) ani kartové platební cesty mimo popsané bloky.
2. Do starých funkcí vkládat jen blok „rezervace s předplatným → předat / odmítnout“ na začátek; zbytek těla zkopírovat z POSLEDNÍ definice beze změny (hledat v `supabase/migrations/` i `supabase/functions/migrations/`).
3. SQL nikdy do `supabase/migrations/` před majitelovým „ano“; edge a Velín v každém commitu bezpečně nasaditelné (majitel merguje kdykoli).
4. Žádné ceny, účty, počty poboček ani názvy tarifů natvrdo — vše ze serveru.
5. V repo iOS stromu nikdy `flutter pub get` / build / test; `diff -rq` obou `lib/` = jen 20 platformních rozdílů.
6. Web: žádná syntaxe PHP 8.0+; `php74_scan.php` → `hits: 0`.
7. Přepínače zůstávají vypnuté; zapíná je majitel.

## P‑0 Příprava (bez změn v repu)
- Přečíst README, P1–P8; zkontrolovat issues `sql-deploy-failed` / `backup-failed`.
- Ověřit „ověř“ z plánu: pomocník kontroly řidičského oprávnění v jádru úprav; co jádro dělá po změně termínu / motorky (historie, kódy dveří, e‑mail); podle čeho se pozná řádek přistavení webu v `booking_extras`; cenová logika `update_booking_gear`; přímé zápisy `reservation_provider.dart:418`, `pending_booking_fab_provider.dart:195` a webu (`pages-upravit-rezervaci*.js`); triggery nad `shop_orders`; podoba dokladů e‑shopu v `generate-invoice`; zdroje věrnostních bodů; log odeslaných e‑mailů; podmíněné bloky v šablonách dokumentů.
- Stripe: přečíst aktuální dokumentaci (Checkout v režimu předplatného, změna ceny s okamžitým vyúčtováním podmíněná platbou, zákaznický portál, nastavení neúspěšných plateb, testovací hodiny).
- Zeptat se majitele na P4 §2, pokud ještě neodpověděl (jinak výchozí volby).

## P‑1 Databáze
Návrh ve čtyřech souborech (A tabulky, B pravidla a čerpání, C úpravy a pojistky, D životní cyklus) → zkoušky na místní PG16 (P2 §7) → poslat majiteli jako text s lidským shrnutím → po „ano“ do `supabase/migrations/` (názvy s datem dne a písmeny pro pořadí) + STATE_1–6. **Hotovo, když:** všechny scénáře P2 §7 projdou, běžná rezervace se na stejných datech chová stejně jako před migrací, migrace jde spustit dvakrát bez chyby.

## P‑2 Edge funkce a Stripe
`subscription-checkout`, `subscription-manage`, `subscription-cron`, `send-subscription-email`, `webhook-receiver/subscription-events.ts`, úpravy `process-payment`, `generate-document`, `generate-invoice`; záznamy v `supabase/config.toml` (`verify_jwt` výslovně u každé nové funkce). Majiteli poslat přesný postup nastavení Stripe (P2b §2). **Hotovo, když:** testy P2b §8 zelené; bez tabulek předplatného se žádná funkce nechová jinak než dnes.

## P‑3 Velín
Přepínače, sekce Předplatné (přehled, předplatitelé, pohledávky, tarify a nastavení), odznaky a filtr v rezervacích, karta u zákazníka, šablony e‑mailů a smlouvy, vratky, zvonek. **Hotovo, když:** `npm run build` projde, bez SQL se sekce nezobrazí / nepadá, každý zásah obsluhy zanechá záznam.

## P‑4 Web
Stránka, koupě, čerpání v rezervaci, správa v „Upravit rezervaci“, menu, pásy, leták (tisk), překlady, `sitemap`. **Hotovo, když:** `php74_scan` 0, místní průchod pod PHP 7.4 i 8.x (přepínač vypnut = web beze změny; zapnut = celý tok proti testovacím datům), majitel dostal zip + seznam souborů a pokyn k překladu textů ve Velínu.

## P‑5 Appka 5.0.5+123 (spolu s K6)
Oba stromy; starý i nový vzhled. **Hotovo, když:** `flutter analyze` 0 chyb a testy zelené v Android stromu, iOS ověřen na kopii mimo repo, `diff -rq` = 20 řádků, vypnutý přepínač = žádná viditelná změna, verze zvednutá v obou `pubspec.yaml`; dopsat výjimku do `DESIGN_V22.md` / CLAUDE.md („5.0.5 — rozhodnutí majitele 2026-12-13“: platba kryptoměnou, předplatné, tlačítko na Domů, Spravovat předplatné).

## P‑D Doprava pro předplatitele (`P9`)
Část A (sleva na cenu za km, jen ČR) se dělá spolu s P‑1 až P‑5 — SQL v souboru B, klienti ve webu a appce. Část B (doprava ze samoobslužných poboček) je samostatná: celá je v `P9b` — nejdřív návrh majiteli (P9b §6), pak SQL, edge a Velín (kiosk se nemění), zkouška na skutečné pobočce; zapíná se vlastním vypínačem až po ní. **Hotovo, když:** P9 §6 body 1–7 a 9 (část A), resp. zkoušky P9b §6 (část B) mají zapsaný výsledek.

## P‑S Vše samoobslužně (`P10`)
Dělá se spolu s P‑2 až P‑5 (SQL do souborů B a C, klienti ve webu a appce): úprava místa / přistavení u rezervací s podmínkami předplatitele, výměna motorky na část výpůjčky, rezervace do dalšího období, tlačítka dalšího kroku u každého zamítnutí. Fáze P‑E (dny navíc za běžnou cenu, P10 §4) je POVINNÁ — majitel potvrdil 2026-12-13. **Hotovo, když:** zkoušky P10 §6 mají zapsaný výsledek a v textech není žádná výzva volat / psát.

## P‑6 Zkoušky (protokol — každý bod zapsat s výsledkem)
Tichý režim: přepínače vypnuté, nabídku vidí jen admin a účty z neveřejné tabulky `subscription_testers` (`app_settings` je veřejně čitelné — seznam účtů tam nepatří). Stripe nejdřív v testovacím režimu, nakonec jedna ostrá koupě nejlevnějšího tarifu s následným odstoupením.
1. Koupě měsíční (web, appka) → aktivace, e‑mail se smlouvou a dokladem, řádek ve Velínu.
2. Koupě roční kartou, převodem (spárování Fio), kryptem.
3. Výpůjčka z předplatného web i appka: 0 Kč, bez karty, potvrzení, nájemní smlouva s 0 Kč, kódy dveří, kiosk (vyzvednutí, vrácení, dokončení), žádná faktura, žádné věrnostní body.
4. Každé pravidlo → správná hláška (délka, pauza před / po, 3 budoucí, pobočka u START, platnost, pozastavení) + „Pokračovat za běžnou cenu“.
5. Výbava řidiče i spolujezdce 0 Kč; doprava podle P9 §6 (sleva 30 / 20 / 10 Kč za km u VŠECH rezervací předplatitele, jen ČR; ne‑předplatitel 40 Kč).
6. Úpravy: posun, zkrácení, prodloužení v limitu, prodloužení nad limit (hláška), výměna celé rezervace, výbava, zrušení ≥ 48 h a < 48 h (pauza).
7. Pokusy o obejití: přímý zápis termínu / ceny zákaznickým účtem, podvržená vazba při vytvoření, platba `extension`, starší appka → vše odmítnuto, data beze změny.
8. Dřívější vrácení (pauza dřív), pozdní vrácení → kolize → tři volby → automatické zrušení 24 h předem.
9. Nevyzvednutá rezervace → pauza běží.
10. Neplacení na testovacích hodinách: den 0 / 10 / 30 (pozastavení, rušení rezervací 24 h předem) / 53 / 60 (zesplatnění, pohledávka, QR) → úhrada → obnova.
11. Upgrade roční i měsíční (i neúspěšná platba = beze změny), dodatek.
12. Volba nižšího tarifu na další období; vypnutí obnovení → konec bez 13. splátky; zapnuté → nové období s novou cenou; kartou (roční i měsíční) → automatické stržení první platby nového období: úspěšné → obnoveno, neúspěšné → 3 dny a konec bez pohledávky; roční převodem / kryptem → výzva zaplacena / nezaplacena.
13. Odstoupení 1. a 14. den (karta, převod, krypto) → vratka v přehledu vratek, opravný doklad; 15. den nelze. Bez „chci čerpat hned“: první jízda až 15. den (hláška), při odstoupení vráceno vše; dodatečný souhlas ve správě → jízda hned a poměrná část od souhlasu.
14. Regrese: běžná rezervace (web, appka), slevový kód, poukaz, výpůjčka výbavy, e‑shop, doplatek úpravy, zrušení s vratkou — shodné s dneškem.
15. Texty ve všech 8 jazycích (web, appka, e‑maily, smlouva = česky závazná).

## P‑7 Spuštění (pořadí)
1. SQL + edge + Velín v `main` (nečinné, přepínače vypnuté).
2. Majitel: Stripe nastavení, advokát schválil smlouvu a shrnutí před koupí, texty schváleny, překlady spuštěny.
3. Web nahrán na všechny domény; appka 5.0.5 v obou obchodech.
4. Zvednout povinnou verzi appky (`POVINNE_AKTUALIZACE.md`).
5. Zapnout `subscription_web`, po kontrole první skutečné koupě `subscription_app`, nakonec `subscription_app_ios`.
6. První dva týdny denně kontrola: sekce Předplatné (po splatnosti, kolize), přehled vratek, logy `subscription-cron` a webhooku.
**Návrat zpět:** vypnout přepínače (prodej zmizí, stávající předplatitelé čerpají dál); chybu v pravidlech opravit novou migrací; data se nemažou.

## Hotovo celé, když
Všech 15 bodů protokolu má zapsaný výsledek „v pořádku“, STATE_1–6 a CLAUDE.md popisují předplatné, majitel má seznam souborů webu a pokyn k buildu, v repu nezůstaly pomocné soubory mimo tuto složku.
