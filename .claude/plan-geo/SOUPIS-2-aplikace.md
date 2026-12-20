# Soupis 2 — aplikace MotoGo24 (verze 5.0.7) a motorkářský obsah

Značky jako v `SOUPIS-1-sluzby.md`. Zdroj: kód appky (`Motogo-app-main/motogo-app-flutter/lib`), STATE_1, `topic-guide.ts`,
`topic-loyalty.ts`, živá data 2026-12-20.

## A. Základ
- ✅ Zdarma, iPhone (App Store id6806045151) i Android (`com.motogo24.app`); stejný účet jako na webu.
- ✅ Po spuštění se chce přihlášení / registrace zdarma (`core/router.dart` → `_authRequired` obsahuje Domů).
  Půjčovat si nic nemusí — trasy, místa a záznam jízdy slouží i majitelům vlastních motorek.
- ✅ 8 jazyků jako web. Systémové Zpět appku nikdy nezavře.

## B. Trasy a místa (✅ `features/routes`, tabulky `routes`, `route_pois`, `points_of_interest`)
| Funkce | Popis |
|---|---|
| Doporučené trasy | **1 174** tras (okruhy a trasy za body zájmu), dopočítané přes mapy.com; detail s mapou, délkou, časem, zastávkami |
| Místa | **49 948** bodů zájmu (hrady, zámky, rozhledny, přehrady, vyhlídky…), z Wikimedia; mapa míst, filtr kategorií, „v okolí“ |
| Navigace | navigace po trase přímo v appce; přenos trasy se zastávkami do Mapy.com / Google Maps / Apple Maps |
| Vlastní trasa | editor tras (výběr bodů na mapě, místa v okolí) |
| Záznam jízdy | „Zaznamenat jízdu“ na Domů: vzdálenost, celkový čas, čas jízdy / stání, Ø a max. rychlost, nastoupáno, fotky zastávek, pauza, funguje i bez signálu (doručí se později), sloučení jízd, sdílení |
| Moje zážitky | uložené trasy, odjeté jízdy, navštívená místa (označí se samo při dojezdu navigací do 200 m) |
| Komunita | hodnocení a recenze tras i míst (hvězdičky, text, fotky); návrh nové trasy a nového místa |
- 🟡 Původ dat: místa Wikimedia, trasy dopočítané přes mapy.com (majitel 20. 12.). Licence fotek a podmínky mapy.com
  ověřit před zveřejněním tras na webu (PLAN etapa C).

## C. Rezervace a správa v appce (✅ `topic-guide.ts`)
- Rezervace motorky, úprava (prodloužit, zkrátit, posunout, čas, místo předání, jiná motorka, výbava a doplňky), storno.
- Výpůjčka jen výbavy (⏸ v appce podle `gear_rental.app_visible`), „Přidat kus“.
- Přístupové kódy pobočky (brána → šatna → motorka) + postup krok za krokem; nahrání dokladů kamerou.
- Platba kartou / Apple Pay / Google Pay, uložené karty; na Androidu i QR / převod se sdílením QR do banky (5.0.7) a kryptoměna.
- Faktury, smlouvy a vzory smluv (nájem, výbava, předplatné), firemní údaje pro fakturaci.
- Zprávy s obsluhou, push oznámení. E-shop s výbavou (✅ zapnutý v appce).

## D. Bezpečí a pomoc
- ✅ SOS při výpůjčce: nehoda / krádež, porucha, sdílení polohy, tísňová čísla; nonstop SOS linka.
- ✅ AI servisní agent v appce (i „Vyfotit budíky“ — rozpozná kontrolky), stejný na obrazovce SOS.

## E. Věrnost (✅ `topic-loyalty.ts`)
- Rank od první výpůjčky; body za dokončené výpůjčky motorky (1–6 dní = 1 bod, 7+ = 2); každé 2 body o úroveň výš;
  sleva na motorku jen při rezervaci v appce; úroveň neklesá. Žebříček jezdců, vítěz měsíce +4 body.

## F. Na webu navíc (✅ `motogo-web-php`)
- Kalkulačka ceny s přistavením, předvyplněný odkaz na rezervaci, AI asistent s hlasovým ovládáním v jazyce webu,
  QR / převod u všech druhů nákupu, kryptoměna, dárkové poukazy, blog.
- Pro AI: `llms.txt`, `llms-full.txt`, `ai.txt`, `/.well-known/agent.json`, `ai-plugin.json`, `openapi.yaml`,
  MCP server (9 nástrojů, jen čtení), veřejné API.
