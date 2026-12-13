# P3 — Předplatné: web, appka, Velín

Platí README: web PHP 7.4 i 8.4 (`php74_scan.php` → `hits: 0`, zip + seznam souborů majiteli), 8 jazyků, texty přes CMS; appka v OBOU stromech shodně (rozdíl jen 20 platformních souborů), verze 5.0.5+123 spolu s kryptem; Velín nečinný, dokud neexistuje SQL (detekce RPC). Hotové texty: P7 (stránka, srovnání, leták, časté dotazy), P6 (e‑maily).

## 0. Hlášky pravidel (jedna tabulka kódů pro web i appku, 8 jazyků)
| Kód | Text (cs) |
|---|---|
| `sub_pause` | Vaše další výpůjčka v rámci předplatného je možná od {datum}. |
| `sub_pause_between` | Mezi výpůjčkami musí být pauza nejméně {X} dní. Nejbližší možný termín je {datum}. |
| `sub_max_future` | Již máte tři aktivní budoucí rezervace. Další vytvoříte po dokončení nebo zrušení některé z nich. |
| `sub_too_long` | Váš tarif umožňuje výpůjčku nejvýše na {X} dní. Upravte prosím termín. |
| `sub_branch` | Tato pobočka není součástí vašeho tarifu. |
| `sub_moto_unavailable` | Vybraný motocykl není v požadovaném termínu dostupný. |
| `sub_payment_overdue` | Vaše předplatné je dočasně pozastaveno z důvodu neuhrazené platby. |
| `sub_card_failed` | Platbu se nepodařilo provést. Zkontrolujte nebo aktualizujte svou platební kartu. |
| `sub_ended` | Vaše předplatné již není aktivní. |
| `sub_outside_validity` | Vybraný termín přesahuje dobu platnosti vašeho předplatného. |
| `sub_conflict` | Vybraný termín není slučitelný s některou z vašich již vytvořených rezervací. |
| `sub_two_steps` | (zákazník nevidí — klient provede změnu termínu a změnu místa ve dvou krocích za sebou) |
| `sub_not_started` | První výpůjčku z předplatného můžete zahájit od {datum}. Chcete jezdit dřív? Ve správě předplatného potvrďte, že chcete začít hned. |
Při VYTVÁŘENÍ rezervace je u každého zamítnutí tlačítko **„Pokračovat za běžnou cenu {cena} Kč“** (výslovné potvrzení → běžná rezervace). Při ÚPRAVĚ se místo toho nabídne „Vytvořit novou rezervaci za běžnou cenu“. Nikdy jen zašedlé tlačítko bez vysvětlení a NIKDY výzva „zavolejte / napište nám“ — každé zamítnutí má tlačítko na další samoobslužný krok podle tabulky v P10 §5 (R28).

## 1. Web
### 1.1 Stránka `/predplatne` (nové `pages/predplatne.php`, `js/pages-predplatne.js`, `css/predplatne.css`)
Bloky v pořadí (texty P7 §1): úvod s jedním tlačítkem → jak to funguje (3 kroky) → tarify (3 karty, přepínač Měsíčně / Ročně −8 %, STANDARD zvýrazněný) → srovnávací tabulka → „Který tarif je pro mě“ → jak funguje pauza (obrázek kalendáře pro každý tarif) → co je dobré vědět (závazek 12 měsíců, zima, pobočky dle tarifu, automatické obnovení) → časté dotazy (+ strukturovaná data FAQ) → závěrečná výzva. Bez kalkulačky. Ceny, parametry a seznam poboček podle tarifu VÝHRADNĚ z `get_subscription_offer()`. Tisková podoba téže stránky = informační leták (P7 §3; `@media print` + tlačítko „Stáhnout leták“).
Vypnutý `subscription_web` → 404, položky menu a pásy zmizí.
### 1.2 Zapojení
Menu `layout.php` (~ř. 71): „Poukazy“ → „Poukazy a předplatné“ s rozbalením (Dárkové poukazy · Předplatné); vypnuto = dnešní stav. Pás s odkazem na stránce poukazů, na úvodní stránce a v detailu motorky (texty v CMS). Směrování `index.php`, `i18n_slugs.php`, `sitemap.php`, titulky `lang/*.php`, texty `lang/pages_*.php` + `scripts/build_pages_cs.php`.
### 1.3 Koupě (`pages/predplatne-koupit.php`)
Tarif → přihlášení / registrace (bez účtu nelze) → kontrola 18+ (chybí‑li datum narození, doplnit) → shrnutí = **předsmluvní informace**: tarif a parametry, cena a způsob úhrady, začátek a konec období, automatické obnovení a jak ho vypnout, závazek 12 měsíců včetně zimy, právo odstoupit do 14 dnů, odkaz na plné znění smlouvy (náhled s parametry tarifu) → zaškrtnutí: „Souhlasím se smlouvou o předplatném“, „Chci začít čerpat hned, před uplynutím 14denní lhůty pro odstoupení“ (NEPOVINNÉ — rozhodnutí majitele; pod polem věta: „Bez zaškrtnutí můžete první jízdu zahájit nejdříve 15. den od zaplacení. Zaškrtnout to můžete i později ve správě předplatného.“), u splátek „Souhlasím s měsíčním strháváním z karty“ → tlačítko **„Objednat a zaplatit“** → platba: kartou měsíčně i ročně přes Stripe (uložená karta slouží i k automatickému obnovení — ve shrnutí to říct: „Po roce se předplatné samo obnoví a částku strhneme z karty, pokud obnovení nevypnete“); ročně také QR / převod (`bank-qr.php`) · kryptoměna (`crypto-pay.php`) → děkovací stránka (stav z `get_my_subscription()`; u převodu / krypta „čekáme na platbu“) → „Rezervovat první jízdu“.
### 1.4 Čerpání v rezervaci motorky
Přihlášený předplatitel: po výběru motorky a termínu `subscription_check_booking` → pás „Hrazeno předplatným {TARIF} — 0 Kč“ (výbava řidiče i spolujezdce 0 Kč; doprava se slevou předplatitele — P9; pole pro slevový kód a poukaz skrýt), nebo hláška + „Pokračovat za běžnou cenu“. U kalendáře nápověda „Nejbližší možný termín v předplatném: {datum}“. Odeslání: `create_web_booking` (beze změny, bez kódů) → `apply_subscription_to_booking` → 0 Kč = rovnou potvrzeno (žádný platební krok ani ověření karty); s placeným přistavením běžná platba. Novou logiku do `js/subscription-booking.js` (stávající husté soubory rezervace měnit co nejméně). Nepřihlášený: jen odkaz „Mám předplatné — přihlásit se“.
### 1.5 Spravovat předplatné (R12) — v „Upravit rezervaci“ po přihlášení
`pages/upravit-rezervaci.php`: po přihlášení nová záložka / karta **„Spravovat předplatné“** (+ přímá adresa `/moje-predplatne`), `js/pages-predplatne-sprava.js`:
- přehled: tarif, stav, období, zaplaceno do, další splátka, nejbližší možný termín, budoucí výpůjčky, doklady a smlouva ke stažení;
- **Začít čerpat hned** (jen když to při koupi nezaškrtl a běží 14denní lhůta);
- **Přejít na vyšší tarif** (náhled doplatku → platba → hotovo);
- **Tarif pro další období** (i nižší) a **Automatické obnovení** zapnout / vypnout;
- **Aktualizovat kartu** (Stripe portál), **Uhradit dlužnou splátku**, po zesplatnění **Uhradit zbývající cenu** (karta / QR);
- u roční platby kartou před koncem informace „{datum} strhneme {cena} Kč na další rok“; u roční platby převodem / kryptem **Zaplatit další rok** / **Přejít na měsíční platbu**;
- **Odstoupit od smlouvy** (jen prvních 14 dnů): náhled „zaplatíte X Kč za Y dnů, vrátíme Z Kč“ → u převodu pole pro číslo účtu, u krypta odkaz na zadání adresy → potvrzení.
Úpravy jednotlivých výpůjček z předplatného: stávající obrazovky úprav (`js/pages-upravit-rezervaci*.js` — posun, zkrácení / prodloužení, výměna, výbava, zrušení) volají stejné RPC jako dnes; server je sám předá `subscription_change_booking` (P2 §4). Web jen: zobrazí doplatek 0 Kč, hlášku pravidla, skryje platební krok a PŘÍMÉ zápisy do `bookings` pro tyto rezervace nahradí voláním RPC (jinak je pojistka odmítne). Kolize po pozdním vrácení: karta se třemi volbami (přesunout · zrušit · za běžnou cenu).

### 1.5a Podpis předávacího protokolu na webu (P9b, P10 §4a)
Nová stránka pod `/upravit-rezervaci` (přihlášený zákazník): stav z `get_handover_protocol_state`, formulář (u přistavení předvyplněný obsluhou), podpis prstem na plátně, odeslání do edge `submit-handover-protocol` (mode `customer`). Nové soubory `js/pages-protokol.js`, `css/protokol.css`; do stávajícího JS jen odkaz.

### 1.6 Doprava pro předplatitele (P9)
U KAŽDÉ rezervace přihlášeného předplatitele (i běžně placené): cena dopravy po slevě s přeškrtnutou běžnou cenou, po vytvoření rezervace `apply_subscriber_delivery` a platba serverové částky; adresy dopravy jen v České republice (pro všechny zákazníky); při zapnuté části B může předplatitel zvolit dopravu i u motorky ze samoobslužné pobočky a vzdálenost se počítá od pobočky motorky. Stejné zásady platí v appce.

## 2. Appka 5.0.5 (oba stromy; starý i nový vzhled)
Nová složka `lib/features/subscription/` (+ `v2/`): modely, `subscription_api.dart` (RPC + edge), `subscription_provider.dart`, `subscription_offer_screen` (tarify, přepínač, srovnání, časté dotazy — P7 §4), `subscription_checkout_screen` (shrnutí + souhlasy jako web §1.3), `subscription_manage_screen` (vše z §1.5); texty `translations_ext_71_subscription_*` + `_mergeAll`.
- **Domů:** animované tlačítko podle `home/v2/home_gear_row_v2.dart` (jemný přeliv / pulz; respektovat systémové „omezit pohyb“). Nepředplatitel: „Jezdi za jednu měsíční cenu — MotoGo24 Předplatné“. Předplatitel: „Předplatné {TARIF} · další jízda možná od {datum}“ → správa.
- **E‑shop:** nahoře karta „Předplatné“ → nabídka.
- **Profil:** řádek **„Spravovat předplatné“** (`profile/v2/profile_groups_v2.dart` + starý `profile_screen.dart`).
- **Koupě:** kartou měsíčně i ročně = zabezpečená stránka Stripe (mechanismus `setupNewCard`) a návrat do appky — karta se uloží pro další platby a obnovení; ročně kryptem dle části K; převod / QR jen na webu (v appce odkaz „Zaplatit převodem na webu“).
- **Rezervace:** `core/booking_form_widget.dart` + `features/booking/v2/booking_v2_*`: po výběru motorky a termínu `subscription_check_booking`; ve shrnutí „Hrazeno předplatným {TARIF}“, doplňky výbavy 0 Kč, doprava se slevou předplatitele (P9 — platí i pro jeho běžně placené rezervace; `PriceCalculator` pro ostatní beze změny), bez slev a kódů; zamítnutí = karta s hláškou + „Pokračovat za běžnou cenu“. Tvorba beze změny (`_createDraftBooking`), hned po ní `apply_subscription_to_booking`; 0 Kč → existující větev rezervace zdarma (`_doPayment` → `process-payment`).
- **Úprava výpůjčky z předplatného:** `reservations/reservation_edit_screen.dart` (`_save` ~777, `_saveMove` ~656), `widgets/reservation_swap_section.dart`, výbava: pro rezervaci se `subscription_id` NEpočítat cenu v appce (`reservation_edit_price_calc.dart`) a NEzapisovat `bookings` přímo (~1164) — volat RPC (`subscription_change_booking` s náhledem; výbava přes `update_booking_gear`), zobrazit 0 Kč / hlášku. Ověř i přímé zápisy `reservation_provider.dart:418` a `core/pending_booking_fab_provider.dart:195`.
- **Seznam / detail rezervace:** štítek „Předplatné“, cena „0 Kč — hrazeno předplatným“; žádné „Zaplatit“.
- **Pravidla obchodů:** služba ve fyzickém světě → platba mimo nákupy v aplikaci jako rezervace; před odesláním do obchodů ověř aktuální pravidla Apple / Google (zvlášť opakované platby a krypto); `subscription_app_ios` je samostatný přepínač.
- **Testy** (Android strom): hlášky pravidel, karty tarifů a přepočet ročně / měsíčně, tok „zamítnuto → běžná cena“, úprava přes RPC (žádný přímý zápis), správa (upgrade, obnovení, odstoupení), vypnutý přepínač = žádný nový prvek.

## 3. Velín
- **CMS → Feature Flags:** `KNOWN_FLAGS` + popisy tří přepínačů.
- **Nová sekce „Předplatné“** (`velin/src/pages/subscriptions/`): *Přehled* (aktivní / po splatnosti / pozastavená / zesplatněná, měsíční pravidelný příjem, končící do 30 dnů); *Předplatitelé* (tabulka + filtry; detail: časová osa událostí, splátky a doklady, výpůjčky, smlouva; zásahy přes `admin_subscription_*`: založit ručně, pozastavit, obnovit, ukončit, prodloužit, změnit tarif, poznámka); *Pohledávky* (zesplatněné částky: stav, výzva znovu, zaplaceno, odepsat); *Tarify a nastavení* (ceny, délky, pauzy, pobočky, limit rezervací, strop počtu, cena za km a základ přistavení, sleva za roční platbu, lhůty upomínek, co je zdarma, texty a překlady; změna platí jen pro NOVÁ a obnovená předplatná).
- **Rezervace:** odznak „PŘEDPLATNÉ {TARIF}“ v seznamu i detailu + filtr; v detailu běžná cena pro informaci; výstraha u kolize; úprava přes `admin_subscription_change_booking` (kontrola pravidel, možnost vědomě přebít s poznámkou).
- **Nová rezervace ve Velínu** (`NewBookingModal`): u předplatitele volba „Čerpat z předplatného“.
- **Zákazník:** karta „Předplatné“ v detailu.
- **Vratky:** odstoupení do 14 dnů se objeví v jednotném přehledu vratek (K4) — „vrátit X Kč na účet / kartou selhalo / X BTC na adresu“ + potvrzení odeslání.
- **Dokumenty → E‑maily:** nové šablony P6; **Dokumenty → Šablony:** smlouva o předplatném, dodatek.
- **Finance:** tržby z předplatného zvlášť; výpůjčky za 0 Kč nezkreslují průměry.
- Zvonek / Dashboard: P6 §5. Popisek způsobu platby `subscription`.
