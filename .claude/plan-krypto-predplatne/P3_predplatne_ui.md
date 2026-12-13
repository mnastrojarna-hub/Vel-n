# P3 — Předplatné: web, appka, Velín (první návrh)

Platí README: web PHP 7.4 i 8.4 (`php74_scan.php` → `hits: 0`), 8 jazyků, texty přes CMS; appka v OBOU stromech bytově shodně (kromě 20 platformních souborů), verze 5.0.5+123 společně s kryptem; Velín nečinný, dokud neexistuje SQL.

## 1. Web
### 1.1 Stránka `/predplatne` (nová, jednoduchý trychtýř)
Pořadí bloků (jedna dlouhá stránka, nic navíc):
1. **Úvod** — nadpis „Motorka, kdykoli chcete. Za jednu měsíční cenu.“, podnadpis, jedno tlačítko „Vybrat tarif“ (skok na ceník), fotka/ilustrace.
2. **Jak to funguje** — 3 kroky: Vyberete tarif → Rezervujete jako obvykle, cena pronájmu 0 Kč → Jezdíte, kolikrát chcete.
3. **Ceník** — 3 karty tarifů (STANDARD zvýrazněný „Nejoblíbenější“), přepínač **Měsíčně / Ročně (−8 %)** přepočítá ceny i „ušetříte X Kč“; v kartě 4–5 řádků (max. délka, pauza, pobočky, všechny motorky, bez limitu km); tlačítko „Chci {TARIF}“.
4. **Kalkulačka úspory** (volitelná, až po odpovědi P4) — „kolik dní ročně jezdíte“ → srovnání s běžnou cenou.
5. **Pravidla lidsky** — krátké vysvětlení pauzy s příkladem v kalendáři, 3 budoucí rezervace, pobočky dle tarifu, závazek 12 měsíců.
6. **Časté dotazy** (rozbalovací; + strukturovaná data FAQ pro vyhledávače).
7. **Závěrečná výzva** — zopakované tlačítko.
Data výhradně z `get_subscription_offer()` (žádná cena natvrdo). Přepínač `subscription_web` vypnutý → stránka vrací 404 a z menu zmizí.

### 1.2 Zapojení do webu
- Menu `layout.php` (~ř. 71): položka „Poukazy“ → při zapnutém přepínači „Poukazy a předplatné“ s rozbalením (Dárkové poukazy · Předplatné); vypnuto = dnešní stav beze změny.
- Na stránce poukazů pás s odkazem na předplatné; na úvodní stránce a v detailu motorky krátký pás „S předplatným od 4 490 Kč měsíčně“ (jen zapnuto; texty v CMS).
- Směrování `index.php`, překlady adres `i18n_slugs.php`, `sitemap.php`, titulek / popisek (`lang/*.php`), texty stránky do `lang/pages_*.php` + `build_pages_cs.php` (pravidlo zdrojů textů z CLAUDE.md).
- Nové soubory: `pages/predplatne.php`, `js/pages-predplatne.js`, `css/predplatne.css`; koupě `pages/predplatne-koupit.php` (nebo krok na téže stránce).

### 1.3 Koupě na webu
Klik na tarif → přihlášení / registrace (web má přihlášení e‑mailem a heslem / kódem; předplatné je vázané na účet — bez účtu nejde) → shrnutí (tarif, varianta, cena, od kdy platí, konec za 12 měsíců) + souhlasy (podmínky předplatného, smlouva, u okamžitého začátku souhlas se započetím služby) → platba:
- měsíčně: přesměrování na Stripe (karta),
- ročně: karta · QR / převod (sdílený panel `bank-qr.php`) · kryptoměna (panel `crypto-pay.php` z části K) — krypto a převod JEN u roční varianty.
→ děkovací stránka (stav přes `get_my_subscription()`; u převodu / krypta „čekáme na platbu“) → tlačítko „Rezervovat první jízdu“.

### 1.4 Čerpání v rezervačním formuláři webu
- Přihlášený předplatitel: po výběru motorky a termínu se volá `subscription_check_booking` → pás „Kryto předplatným {TARIF} — pronájem 0 Kč“ (příplatky se dál sčítají) NEBO hláška dle P1 §5 + tlačítko „Pokračovat za běžnou cenu“.
- V kalendáři nápověda „Nejbližší možný termín v předplatném: {datum}“.
- Odeslání: `create_web_booking` (beze změny) → `apply_subscription_to_booking` → při 0 Kč rovnou potvrzení (bez platebního kroku), jinak platba příplatků.
- Nepřihlášený návštěvník: nic nového (jen malý odkaz „Mám předplatné — přihlásit se“).
- Dotčené soubory: rezervační stránka a její JS (`pages/rezervace*.php`, `js/pages-rezervace*.js` — husté soubory bez sestavovacího kroku; měnit minimálně, novou logiku dát do `js/subscription-booking.js`).

### 1.5 Moje předplatné na webu (minimum)
Stránka `/moje-predplatne` po přihlášení: tarif, stav, platnost, zaplaceno do, další splátka, nejbližší možný termín, budoucí rezervace, doklady, tlačítko „Aktualizovat kartu“ (Stripe portál), odkaz „Rezervovat“. Bez vlastního rušení (závazek 12 měsíců; ukončení řeší obsluha).

## 2. Appka (5.0.5, oba stromy, oba vzhledy; nové obrazovky stačí ve v2 + jednoduchá podoba ve starém vzhledu)
Nová složka `lib/features/subscription/`: `subscription_models.dart`, `subscription_api.dart` (RPC + edge), `subscription_provider.dart`, `subscription_offer_screen.dart` (tarify, přepínač měsíčně / ročně, FAQ, tlačítko), `subscription_checkout_screen.dart` (shrnutí + souhlasy + volba platby), `my_subscription_screen.dart`, `v2/…` vzhled; texty `core/i18n/translations_ext_71_subscription_*` (70 má krypto) + registrace v `_mergeAll`.
- **Domů:** animované tlačítko podle vzoru `home/v2/home_gear_row_v2.dart` (jemný přeliv barvy / pulz, respektovat „omezit pohyb“ v systému). Nepředplatitel: „Jezdi za jednu měsíční cenu — MotoGo24 předplatné“ → nabídka. Předplatitel: karta „Předplatné {TARIF} · další jízda možná od {datum}“ → Moje předplatné. Název „klub“ viz P4 (koliduje s věrnostním klubem).
- **E‑shop:** nahoře karta / sekce „Předplatné“ → stejná obrazovka nabídky (zadání: „prodávat přes e‑shop v aplikaci“).
- **Koupě:** ročně kartou = stávající platba e‑shopu v appce (PaymentSheet / Apple Pay / Google Pay, `PaymentFlowType.shop`) nebo kryptem (část K); měsíčně = otevření zabezpečené stránky Stripe (stejný mechanismus, jakým appka dnes otevírá stránku pro uložení karty), návrat přes odkaz zpět do appky + stav z `get_my_subscription()`.
- **Rezervace:** v `core/booking_form_widget.dart` (starý) a `features/booking/v2/booking_v2_*` po výběru motorky a termínu volat `subscription_check_booking`; ve shrnutí ceny řádek „Předplatné {TARIF} −X Kč“; při zamítnutí karta s hláškou + „Pokračovat za běžnou cenu“. Tvorba rezervace beze změny (`_createDraftBooking` v `payment_screen.dart`), hned po ní `apply_subscription_to_booking`; 0 Kč → stávající větev „zdarma“ (`_doPayment` → `process-payment` → potvrzeno), jinak platba příplatků.
- **Profil:** řádek „Moje předplatné“ (stav, doklady, aktualizace karty).
- **Úprava rezervace z předplatného:** dle rozhodnutí P4 (V1: přesun termínu a zrušení; jinak hláška).
- **Pravidla obchodů (ověřit před vydáním, viz P4):** předplatné je služba ve fyzickém světě (půjčení motorky) → platí se mimo nákupy v aplikaci Apple / Google, stejně jako rezervace; samostatný přepínač `subscription_app_ios` pro případ námitky při schvalování.
- Testy (Android strom): pravidla zobrazení hlášek, přepočet cen karty tarifu, tok „zamítnuto → běžná cena“, vypnutý přepínač = žádný nový prvek (shoda se snímky stávajících obrazovek).

## 3. Velín
- **CMS → Feature Flags:** `KNOWN_FLAGS` + popisy tří přepínačů.
- **Nová sekce „Předplatné“** (`velin/src/pages/subscriptions/`):
  - *Přehled:* počty aktivních / pozastavených / čekajících, měsíční pravidelný příjem, splátky po splatnosti, končící do 30 dní.
  - *Předplatitelé:* tabulka (zákazník, tarif, varianta, stav, od–do, zaplaceno do, počet výpůjček, dny), filtry, detail s časovou osou událostí, splátkami a doklady, rezervacemi; zásahy: pozastavit, obnovit, ukončit, prodloužit, změnit tarif / parametry, založit ručně (platba hotově / převodem), poznámka. Každý zásah přes `admin_subscription_*` s auditem.
  - *Tarify a nastavení:* úprava cen, délek, pauz, poboček, limitu rezervací, slevy za roční platbu, textů a překladů; změna se týká jen NOVÝCH předplatných (stávající mají kopii parametrů).
- **Rezervace:** odznak „PŘEDPLATNÉ {TARIF}“ v seznamu i detailu; filtr; v detailu původní běžná cena a tlačítko „Převést na placenou“; výstraha u kolize po pozdním vrácení (`subscription_conflict`).
- **Zákazník:** karta „Předplatné“ v detailu zákazníka.
- **Nová rezervace ve Velínu** (`NewBookingModal`): u předplatitele volba „Čerpat z předplatného“ (stejná kontrola pravidel; obsluha může pravidlo vědomě přebít s poznámkou — zapisuje se do auditu).
- **Finance:** tržby z předplatného odděleně; upozornění (zvonek) na neuhrazenou splátku a na kolizi.
- Popisek způsobu platby `subscription` v `bookingConstants.js` a v šabloně dokladu.

## 4. Texty
Všechny zákaznické texty (hlášky P1 §5, stránka, e‑maily, appka) v 8 jazycích; česká předloha je zdroj, cizí přes stávající překladový postup (web: Velín → CMS → Texty webu; appka: soubory `translations_ext_71_*`; e‑maily: šablony). Hlášky mají stejný význam na webu i v appce (jedna tabulka kódů).
