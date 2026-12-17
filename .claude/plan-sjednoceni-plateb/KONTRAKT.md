# Sjednocení plateb — KONTRAKT server ↔ web / appka (část 1: převod, lhůta, okno, e-mail)

Cílový stav: **co jde zaplatit na webu, jde stejně zaplatit v appce** — karta, QR / převod, krypto; všude jedna
lhůta; všude kódy i poukazy; všude firemní údaje. Kódy, firemní údaje, AI agenti a pořadí nasazení jsou v
`KONTRAKT_2.md`. Názvy RPC označené **[SQL a–g]** existují v návrzích `sql-navrhy/20261219a–g` (vyzkoušené);
označené **[edge]** jsou úpravy edge funkcí pro fázi 2 (zatím jen tento popis).

## 0. Zásady

1. Platební údaje (účet, IBAN, banka, příjemce, VS, částka, zpráva, QR) vrací VŽDY server z
   `app_settings.company_info`. V appce, na webu ani v e-mailech nikde natvrdo.
2. Klient nic neukáže, dokud to server neohlásí (`get_payment_capabilities`). Po nasazení SQL je vše vypnuté a
   chování shodné s dneškem; stará appka nedostane nic, co neumí zobrazit.
3. Appka má dva stromy a iOS drží starší balíčky → **žádná nová závislost**. QR kreslí stávající
   `features/payment/crypto/crypto_qr.dart` (`CryptoQr`, `CustomPainter`) z matice, kterou pošle server.
4. App Store: bankovní převod za fyzické zboží a služby mimo appku (půjčení motorky, výbava, e-shop, poukaz na
   půjčení, předplatné půjčování) je povolená platba mimo In-App Purchase (App Review Guidelines 3.1.3(e) „Goods and Services Outside of the App“) — stejné
   zařazení jako dnešní karta přes Stripe. Na iOS se převod zapíná vlastním přepínačem až po schválení verze.

## 1. Co kanál umí — `get_payment_capabilities(p_source)` [SQL a]

Veřejné čtení (anon i přihlášený), `p_source` ∈ `web | app | app_ios`. Volat při startu platby (appka cache nejvýš
5 min). Tvar:

```json
{ "source": "app",
  "hold": { "unified": true, "booking_minutes": 180, "change_minutes": 180, "order_minutes": 180 },
  "bank_transfer": { "enabled": true, "booking": true, "gear": true, "change": true, "gear_add": true,
                     "shop": true, "voucher": true, "subscription_annual": true, "subscription_payment": true,
                     "subscription_monthly": false, "subscription_booking": false, "sos": false },
  "abandoned_email": true,
  "company_invoice": { "booking": true, "gear": true, "shop": true, "voucher": true, "subscription": true },
  "codes": { "booking": {"promo": true, "voucher": true, "slevomat": true},
             "gear": {"promo": true, "voucher": true, "slevomat": false},
             "shop": {"promo": true, "voucher": true, "slevomat": false},
             "voucher_order": {"promo": true, "voucher": false, "slevomat": false},
             "subscription": {"promo": true, "voucher": true, "slevomat": false},
             "change": {"promo": false, "voucher": false, "slevomat": false} } }
```

Přepínače (`feature_flags`, všechny po nasazení **vypnuté**, zapíná majitel ve Velínu → CMS → Feature flags):

| Přepínač | Co zapíná | Kdy zapnout |
|---|---|---|
| `bank_payments_app` | převod v appce + 3h okno + e-mail „nedokončená“ z appky (Android; základ pro iOS) | po vydání appky s QR a zvednutí povinné verze |
| `bank_payments_app_ios` | totéž pro iOS (platí jen spolu s předchozím) | po schválení verze v App Storu |
| `checkout_parity_app` / `_app_ios` | appka: kódy u výbavy a koupě poukazu, poukaz v e-shopu, firemní údaje | po vydání appky |
| `checkout_parity_web` | web: kódy a poukazy v e-shopu, firemní údaje u e-shopu a předplatného | po nahrání webu |

Převod na webu přepínač nemá (běží dnes). Převod v appce se navíc zapne jen s jednotnou lhůtou (§2). Přihlášený
správce Velínu vidí v odpovědi vše zapnuté (zkouška před spuštěním — stejně jako u krypta).

## 2. Jedna lhůta — `app_settings.payment_hold` [SQL a]

- Jediné nastavení: `{"hold_minutes": 180}`. Platí pro **všechny** platby převodem na webu i v appce: rezervace
  motorky, výpůjčka výbavy, doplatek úpravy, „přidat kus“, e-shop, poukaz, roční předplatné a jeho jednorázové
  úhrady. Žádné varianty podle druhu platby.
- Mění se ve **Velínu → Finance → Banka** (pole „Lhůta na zaplacení převodem“, 30 min – 48 h) přes RPC
  `admin_set_payment_hold(p_minutes)` (zápis do `admin_audit_log`). Klienti hodnotu nikdy nepočítají — server ji
  vrací jako `expires_at` (+ `hold_minutes` pro text).
- **Dokud nastavení neexistuje, platí dnešní lhůty** (4 h / 60 min / 7 dní; appka 30 min). Zapnutí 180 min je
  samostatný krok až po nasazení edge funkcí a nahrání webu s texty z `expires_at` (`KONTRAKT_2.md` §10).
- Se zapnutým nastavením server ignoruje lhůtu poslanou edge funkcí (`create_bank_payment_request` [SQL e]) —
  zapomenutá konstanta v kódu lhůtu nerozbije.

## 3. Převod: co volat pro který druh platby

Společná **odpověď s platebními údaji** (dnešní pole + nová tučně; [edge] `_shared/bank-request.ts`,
`qr-payment/handler.ts`):

```json
{ "success": true, "status": "pending",
  "booking_id": "…", "order_id": "…", "request_id": "…",
  "vs": "10001234", "amount": 3700, "currency": "CZK",
  "account": "2303580494/2010", "iban": "CZ…", "bank": "Fio banka", "recipient": "MotoGo24 s.r.o.",
  "message": "MotoGo24 R-2026-0123",
  "spd": "SPD*1.0*ACC:CZ…*AM:3700.00*CC:CZK*X-VS:10001234*MSG:…",
  "qr": ["1111111000…", "1000001011…"],
  "qr_url": "https://…",
  "hold_minutes": 180, "expires_at": "2026-12-19T15:00:00Z", "server_time": "2026-12-19T12:00:00Z",
  "deadline_text": "do 19. 12. 2026 16:00" }
```

- **`qr`** = matice QR z SPD řetězce, pole řetězců „0/1“ — stejný formát jako `qr` u krypta
  (`_shared/crypto/qr.ts` `qrMatrix(spd)`; knihovna volí velikost sama, SPD se vejde). Appka kreslí přes `CryptoQr`.
  `qr_url` (obrázek z cizí služby) zůstává jen kvůli dnešnímu webu a e-mailům; appka ho nepoužívá.
- **`recipient`**, **`message`**, **`hold_minutes`**, **`server_time`** — nová pole; odpočet se počítá proti
  `server_time`, ne proti hodinám telefonu.

| Druh | Volání (appka i web stejně, liší se `source`) | Kde žije stav |
|---|---|---|
| Rezervace motorky | `qr-payment` `{booking_id, source}` → RPC `set_booking_qr_payment(p_booking_id, p_app)` [SQL b] | řádek rezervace (`pay_channel='qr'`, `payment_vs`, `pay_hold_until`) |
| Výpůjčka výbavy | totéž (appka ji zakládá jako webovou, server ji přijímá už dnes) | řádek rezervace |
| Doplatek úpravy / „přidat kus“ | `process-payment` `{type:'extension', pay_method:'bank', source, booking_id, change}` — [edge] nově i pro appku: cenu spočítá server stejně jako u krypta (`priceAppChange`), pak `bankChangeFlow` | `bank_payment_requests` (`booking_change`) |
| E-shop, koupě poukazu | appka: `create_shop_order(…)` → `process-payment` `{type:'shop', pay_method:'bank', source, order_id}` — [edge] vzor `cryptoAppShop` → `bankProductCheckout`; web beze změny | `bank_payment_requests` (`shop_order`) |
| Předplatné roční (koupě) | `subscription-checkout` `{action:'buy', billing:'annual', pay_method:'bank', source}` — server umí už dnes | `bank_payment_requests` + `subscriptions` |
| Obnovení / dluh / vyšší tarif | `subscription-checkout` (`pay`, `order`) s `pay_method:'bank'` — server umí už dnes | dtto |
| Měsíční předplatné, přistavení z předplatného, SOS | převod NE (`monthly_card_only`, `bank_not_allowed`) | — |

[edge] `qr-payment` pro `source: app | app_ios`: vyžaduje JWT vlastníka rezervace (dnes stačí důvěryhodný
volající webu), ověří `get_payment_capabilities(source).bank_transfer.enabled`, jinak `bank_not_available`;
do RPC pošle `p_app: true`. Opakované volání vrací tytéž údaje bez dalších e-mailů (jako dnes).
Server pošle zákazníkovi e-mail s platebními údaji a zálohovou fakturou stejně jako z webu.

## 4. Stav platby, zaplaceno, vypršelo, zrušení

- **Zjištění stavu** (appka nemá realtime na těchto tabulkách → dotaz každých 10 s, dokud je obrazovka otevřená, a
  při návratu do appky):
  - rezervace: `booking_pay_window(p_booking_id)` [SQL b] → `status`, `payment_status`, `pay_channel`,
    `expires_at`, `expired`, `server_time` (čtení; vlastník, obsluha, server);
  - požadavek: `qr-payment {action:'request', request_id | order_id | booking_id}` → `status`
    pending / paid / expired / cancelled + platební údaje;
  - předplatné: `get_my_subscription` (jako u krypta).
- **Zaplaceno:** `fio-sync` potvrdí platbu stejnými rutinami jako kartu (doklady, e-mail, zpráva v appce). Klient
  ukáže stejné „Zaplaceno“ jako po kartě. Párování podle VS se nemění.
- **Vypršelo:**
  - rezervace: cron ji zruší (`cancellation_reason` „… nezaplaceno do 3 hodin“) a pošle storno e-mail; klient
    ukáže „Rezervace vypršela“ + novou rezervaci. Klient rezervaci sám neruší, když odpočet doběhne — čeká na
    server (platba mohla právě dorazit);
  - požadavek (`expired`): klient nabídne „Vystavit nové platební údaje“ (nové volání z §3 → nový VS) nebo jinou
    platbu; objednávka / předplatné / změna rezervace zůstává.
  - Pozdní platba: `ROZBOR_MECHANIKA.md` §1 — beze změny.
- **Zrušení zákazníkem:**
  - rezervace: jako dnes (panel „Dokončit platbu“ → zrušit; web „Zrušit rezervaci“);
  - požadavek: `qr-payment {action:'request_cancel', request_id}` → RPC `cancel_bank_payment_request` — nově i
    přihlášený vlastník objednávky [SQL e]. Zrušení požadavku objednávku ani změnu neruší, jen uvolní volbu jiné
    platby.
- **Změna způsobu platby** v průběhu lhůty je vždy možná (karta / krypto); zaplacením jinak požadavek zaniká
  (dnešní chování `create_bank_payment_request` / potvrzení platby).

## 5. Okno na zaplacení rezervace z appky a e-mail „nedokončená rezervace“

**Okno** — nový sloupec `bookings.pay_hold_until` (zapisuje jen server; zákazník ho přes PostgREST nezmění —
hlídá trigger) [SQL b]:

1. Nová appka hned po založení rezervace (a po obnovení zrušené) zavolá
   `booking_pay_window(p_booking_id, p_source)` s `p_source` `app` / `app_ios`. Je-li kanál zapnutý, server zapíše
   okno = založení (resp. obnovení) + lhůta a vrátí `expires_at`, `claimed: true`.
2. Kanál vypnutý nebo stará appka (RPC nevolá) → nic se nemění: 30 min, `claimed: false`, `expires_at` = +30 min.
   Appka se VŽDY řídí vráceným `expires_at`.
3. Volba QR okno posune na „teď + lhůta“ (jako web: lhůta běží od volby QR).
4. Cron `auto_cancel_expired_pending` [SQL c] rezervaci s platným oknem neruší; po okně ji zruší s důvodem podle
   skutečné lhůty.

Okno platí pro rezervaci jako celek — tedy i když zákazník nakonec platí kartou (web má taky jednu lhůtu pro
všechny způsoby).

**E-mail** [SQL d] — rezervace z appky s vyžádaným oknem, 15 min po založení nezaplacená, bez volby QR / krypta,
které zbývá aspoň 15 min: stejný e-mail jako web (`send-booking-email`, `type:'booking_abandoned'`,
`source:'app'`, nově i `expires_at` a `booking_kind`). Rezervaci, kterou zákazník v appce sám zrušil, mail
nepřijde (není čekající). Po vypršení už nepřijde druhý, storno e-mail (jako web).

**Odkaz „Dokončit rezervaci“:** `https://motogo24.cz/app/reservations?pay=<id>`.
- Android: App Link `/app/…` je v appce zavedený (`AndroidManifest.xml`, `core/router.dart:244` přesměruje
  `/app/reservations` → Rezervace); appka podle `?pay=` otevře platbu té rezervace.
- iPhone: web dnes nevystavuje `apple-app-site-association` → odkaz otevře prohlížeč. Proto web dostane stránku
  `/app/*` („Platbu dokončíte v aplikaci MotoGo24 → Rezervace → Dokončit platbu“ + tlačítka do obchodů) a soubor
  AASA (`WEB_SPEC.md`). Na počítači poslouží táž stránka.
- [edge] `send-booking-email`: text lhůty skládat z `expires_at` (dnes „odkaz je platný pouze 4 hodiny“); pro
  `source:'app'` text tlačítka „Dokončit v aplikaci“.

Výpůjčka výbavy z appky se dál vede jako webová (mail chodí už dnes, odkaz na web `/pujceni-obleceni?resume=` —
web ji umí dokončit).
