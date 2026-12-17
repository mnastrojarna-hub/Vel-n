# Sjednocení plateb web × appka — PLÁN (stav 2026-12-17)

Zadání majitele: v appce musí jít zaplatit všechno stejně jako na webu. QR / převod všude (motorka, výbava,
předplatné jen roční, e-shop, poukaz, doplatek), lhůta **3 hodiny všude**, e-mail „nedokončená rezervace“ i pro
rezervaci z appky, krypto všude, kódy i poukazy ve všech políčkách (Slevomat u předplatného ne), firemní údaje
na dokladech.

Související soubory: `SOUPIS_DOPADU.md` (kde všude se změna projeví — maily, FAQ, texty, obrazovky),
`PREDANI.md` (jak navázat), `KONTRAKT.md` + `KONTRAKT_2.md` (rozhraní), `APP_SPEC.md`, `WEB_SPEC.md`,
`STAV_SERVER.md`, `STAV_WEB.md`, `STAV_APP.md` (přesně kde kdo skončil), `OTAZKY.md`.

## 1. Kolik je hotovo a kolik zbývá

Hotovo zhruba **polovina**: rozbor, rozhraní, 8 návrhů SQL, jádro serveru (lhůta ze serveru, převod pro appku),
web (lhůty ze serveru, stránka `/app`), appka (obrazovky převodu, firma, kódy). Vše je ve větvi, vše nečinné —
dokud není SQL a zapnuté přepínače, chová se systém jako dnes.

| Část | Zbývá práce modelu |
|---|---|
| A. SQL (dopsat, vyzkoušet, po „ano“ přesun do migrací + STATE) | 6 h |
| B. Edge funkce (zbytek) | 3 h |
| C. Velín | 2,5 h |
| D. AI agenti (znalosti + zkušební scénáře) | 2 h |
| E. Web (zbytek + zkoušky + balíček) | 4 h |
| F. Appka (testy, iOS, dokumentace, verze 5.0.6) | 4,5 h |
| G. Texty v databázi: FAQ, texty webu, šablony e-mailů | 2 h |
| H. Ukázky: snímky obrazovek před / po, náhledy e-mailů | 2,5 h |
| I. Závěrečná zkouška celku + předání | 2 h |
| **Celkem** | **cca 28 h** |

To je **5–6 pracovních sezení** na modelu Opus 5.5 medium (po 4–6 h). V kalendáři: server + web naostro do
týdne (záleží na schvalování SQL), appka +3–7 dní navíc (schválení Applem a Googlem, pak zvednutí povinné
verze). Úplná shoda web = appka tedy reálně **za 2 týdny**.

## 2. Pořadí práce (každý krok jde nasadit samostatně a nic nerozbije)

### A. SQL — návrhy v `sql-navrhy/`, do `supabase/migrations/` až po „ano“ majitele
1. `20261219e/f/g/i` byly po zkoušce přepsané → znovu každý 2× na čisté kopii + `zkouska_20261219.sql`
   (v ní opravit `T3 pozadavek-180`: posílat `NULL`, ne 10080).
2. Dopsat `20261219h` — krypto: `_crypto_setting('quote_minutes_*')` vrací jednotnou lhůtu;
   `create_crypto_payment_request` u rezervace z appky s `pay_hold_until` nepoužije strop 30 min.
   **Před tím potvrdit u majitele:** krypto v e-shopu se zkrátí z 24 h na 3 h.
3. Nový návrh `20261219k` — nezaplacená objednávka e-shopu: zrušení + vrácení zboží na sklad 24 h po lhůtě,
   **za nastavením, výchozí vypnuto** (otázka 3 v `OTAZKY.md`).
4. Nový návrh `20261219l` — texty: FAQ, texty webu (`cms_variables`), proměnná lhůty v šablonách e-mailů.
   Podrobný seznam v `SOUPIS_DOPADU.md` §2–§4. Každá změna hlídaná otiskem starého textu (vzor `20261217e`),
   aby nepřepsala text, který majitel mezitím upravil ve Velínu.
5. Zkouška celé řady na čisté kopii 2×, `ZKOUSKA.md`; poslat majiteli jako text; po „ano“ přesun do migrací,
   STATE_1–6, věta do `CLAUDE.md`, `PORADI_MIGRACI.md`.

### B. Edge (bezpečné v každém commitu — bez SQL = dnešní chování)
`subscription-checkout/order.ts` (předat `source`), `fio-sync/confirm-change.ts` (text „60 minut“ → skutečná
lhůta), `crypto-payment/hold.ts` + `_shared/crypto/request.ts`, firemní údaje → `generate-invoice`, kódy a
poukazy e-shopu podle `g`/`i`, e-mail a doklad u objednávky potvrzené slevou (`auto_confirmed`), text tlačítka
v e-mailu „nedokončená rezervace“ z appky (odkaz `https://www.motogo24.cz/app/reservations?pay=<id>` — **s www**).
Sepsat `ZMENY_KONTRAKTU.md` (5 bodů ve `STAV_SERVER.md`).

### C. Velín
`bookingsAutoFix.js` `autoCancelStale` (10 min appka / 4 h web, volá `Bookings.jsx:112`) — nesmí rušit dřív než
server; když existuje `get_payment_capabilities`, řídit se jím, jinak dnešní chování. Finance → Banka: pole
„Lhůta na zaplacení“ (`admin_set_payment_hold`, 30 min–48 h). Popisy pěti nových přepínačů. Text důvodu zrušení
„nezaplaceno do 4 hodin“ → podle skutečné lhůty. Registr textů webu (`webTextsCheckout.js:210`,
`gen-web-texts-sub.mjs`). `npm run build`, `check:sub-errors`.

### D. AI agenti
`payment-facts.ts` (`BANK_DEADLINES`, `bankTransferFor`), `live-tools-exec.ts`, `live-tools-booking.ts`,
`ai-public-agent/index.ts`, `topic-subscription-company.ts`, `topic-emails.ts`, `mcp-server/facts.ts` —
lhůty a způsoby platby brát ze serveru, ne z konstant. Doplnit scénáře do `_agent-tests` (appka platí i převodem,
lhůta 3 h, firma u předplatného). `lint.ts` + smoke. `run-request.json` NEMĚNIT.

### E. Web (zbytek podle `STAV_WEB.md`)
Firemní údaje u předplatného (`js/subscription-company.js`), zrušení převodu přihlášeným zákazníkem, věta „do 4
hodin“ v dokumentech, zkouška pokladny e-shopu v umělém DOM, kontrola 8 jazyků, `php74_scan` = `hits: 0`,
balíček `.zip` + seznam (včetně 72 souborů, které majitel ještě nenahrál).

### F. Appka (zbytek podle `STAV_APP.md`)
Testy `test/payment/`, celá sada (známých 7 pádů), iOS na kopii mimo repo, `applinks:www.motogo24.cz` v iOS
oprávněních, `DESIGN_V22.md` sekce „5.0.6“, `POVINNE_AKTUALIZACE.md`, verze **5.0.6+124** v obou stromech,
`diff -rq` = 20.

### G–I. Texty, ukázky, zkouška celku
Viz `SOUPIS_DOPADU.md` §6 (seznam snímků a náhledů e-mailů) a §7 (kontrolní seznam před předáním).

## 3. Pořadí spuštění naostro (dělá majitel, po krocích)

1. Sloučit větev do `main` → nasadí se SQL, edge, Velín. **Nic se nezmění** (vše vypnuté, lhůty jako dnes).
2. Nahrát web (balíček). Web se dál chová jako dnes, jen už umí číst lhůtu ze serveru.
3. Velín → Finance → Banka → lhůta **180 min**. Od té chvíle platí 3 h na webu všude (motorka, výbava, e-shop,
   poukaz, doplatek) a e-maily i web píší „3 hodiny“. Pak Velín → CMS → Texty webu → „Přeložit vše“ s přepsáním.
4. Zapnout `checkout_parity_web` (kódy + poukazy + firma v pokladně e-shopu a u předplatného na webu).
5. Vydat appku 5.0.6 (124) do obou obchodů, po schválení zvednout povinnou verzi.
6. Zapnout `bank_payments_app` + `bank_payments_app_ios` a `checkout_parity_app` + `checkout_parity_app_ios`.
   Teprve teď rezervace z appky drží 3 h a chodí k ní e-mail „nedokončená rezervace“.

Návrat zpět kdykoli: vypnout přepínač / smazat lhůtu — bez vydání verze a bez nahrávání webu.

## 4. Co se nesmí podcenit

- **Krok 3 mění chování pro všechny hned** — proto až po nahrání webu (starý web by psal „4 hodiny“ a server
  rušil po 3).
- **E-shop: 7 dní → 3 h** je největší změna pro zákazníka (převod z jiné banky jde i den). Zboží se odečítá ze
  skladu při objednání; bez kroku A3 zůstanou nezaplacené objednávky viset jako dnes.
- **Platba po lhůtě** se nikdy nepotvrdí sama — jde k obsluze (Finance → Banka). Při 3 h jich bude víc.
- **Rezervace z appky drží motorku 3 h místo 30 min** i při platbě kartou (otázka 1).
- **Předplatné**: 15denní výzva k obnovení nesmí spadnout pod jednotnou lhůtu (řeší `20261219e`).
- **Odkaz z e-mailu do appky** musí být s `www` (bez `www` hosting přesměruje a appka se neotevře).
- **Staré verze appky** (5.0.5 a starší) převod neumí — server jim ho nesmí nabídnout ani po zapnutí
  (hlídá `get_payment_capabilities` + povinná verze).
- **Překlady**: změna českého textu v databázi nechá 7 překladů zastaralých → „Přeložit vše“ s přepsáním.

## 5. Otázky na majitele (bez odpovědi platí výchozí)

`OTAZKY.md` 1–8 + potvrzení krypta v e-shopu 24 h → 3 h. Nejdůležitější jsou 1 (appka drží 3 h i kartou) a
3 (automatické zrušení nezaplacené objednávky e-shopu a vrácení zboží na sklad).
