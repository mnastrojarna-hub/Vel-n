# ROZBOR — mechanika (QR, „nedokončená rezervace“, nezaplacené rezervace, důsledky 3h lhůty)

## 1. Jak web dělá QR / převod dnes

**Dvě cesty podle toho, kde platba „žije“:**

| | Na řádku rezervace | V `bank_payment_requests` |
|---|---|---|
| Co | rezervace motorky, výpůjčka výbavy | e-shop, poukaz, předplatné (`kind='shop_order'`), doplatek úpravy a „přidat kus“ (`kind='booking_change'`) |
| VS | `bookings.payment_vs` z `booking_vs_seq` (přidělí se jednou) | `bank_payment_requests.vs` z téže řady (`_next_bank_vs()`) |
| Kdo zakládá | edge `qr-payment` → RPC `set_booking_qr_payment` | edge `process-payment` (`bank-shop.ts`, `bank-change.ts`), `subscription-checkout` → `_shared/bank-request.ts` → RPC `create_bank_payment_request` |
| Lhůta | 4 h od první volby QR (`qr_requested_at`) | 60 min (doplatek) / 7 dní (objednávka) — konstanty v edge |
| Stav | `bookings.pay_channel='qr'`, `payment_status` | `status` pending / paid / expired / cancelled / failed, `expires_at` |
| Kdo ruší | cron `auto_cancel_expired_pending` (*/2 min) | `expire_bank_payment_requests()`; zákazník `cancel_bank_payment_request` (jen u rezervace), obsluha |

**Odpověď serveru** (`qr-payment/handler.ts`, `_shared/bank-request.ts` `bankDetails`): `vs`, `amount`, `account`,
`iban`, `bank` — vždy z `app_settings.company_info` (`loadCompany`), SPD řetězec `spd`
(`SPD*1.0*ACC:<IBAN>*AM:…*CC:CZK*X-VS:…*MSG:…`, `qr-payment/spd.ts`), `qr_url` = obrázek z externí služby
`api.qrserver.com`, `expires_at`, u rezervace `due_hours: 4`. Zároveň se vystaví zálohová faktura a odejde e-mail s
platebními údaji (šablony `booking_qr_payment`, `booking_qr_payment_gear`, `shop_qr_payment`,
`booking_change_qr_payment`) a upozornění obsluze.

**Stav čte web** dotazem `qr-payment {action:'request', request_id | order_id | booking_id}` (pod tokenem
volajícího; `request-actions.ts`) a u rezervace z jejího řádku. Zrušení: `{action:'request_cancel'}`.

**Párování** — edge `fio-sync` (cron `fio-bank-sync`, každou minutu) hledá VS v pořadí
`bank_payment_requests.vs` → `bookings.payment_vs` → `bookings.mod_surcharge_vs` → `invoices.variable_symbol`
(`fio-sync/dispatch.ts`) a platbu potvrdí stejnými rutinami jako kartu (`confirm-booking.ts`, `confirm-order.ts`,
`confirm-change.ts`). Párování **nerozlišuje web a appku** — pro appku se nemusí měnit. Platba bez / se špatným VS
se sama nepotvrdí (Velín → Finance → Banka).

**Platba po lhůtě:**
- rezervace (`confirm-booking.ts`): zrušenou rezervaci oživí, když je termín volný; jinak jde k obsluze;
- objednávka (`confirm-order.ts`): uzná se i po vypršení požadavku, pokud objednávka není zrušená;
- doplatek úpravy (`confirm-change.ts`): po lhůtě se změna **neprovede**, platba čeká na obsluhu
  (`needs_review` / `request_expired`).

## 2. E-mail „nedokončená rezervace“

RPC `send_abandoned_booking_emails()` (cron */2 min), větev AB: `booking_source='web'`, čekající, nezaplacená,
neobnovená, `abandoned_email_sent_at IS NULL`, starší 15 min → edge `send-booking-email`
(`type:'booking_abandoned'`, `source:'web'`), odkaz = uložený odkaz Stripe nebo
`https://www.motogo24.cz/rezervace?resume=<id>` (výbava `/pujceni-obleceni?resume=<id>`).
Volba QR mail potlačí (`set_booking_qr_payment` zapíše `abandoned_email_sent_at`) — zákazník dostal mail s
platebními údaji.

**Proč appka ne:** jediný důvod je filtr `booking_source='web'`. Druhý, věcný: rezervace z appky žije 30 min, mail
by přišel 15 min před zrušením.

## 3. Co se děje s nezaplacenou rezervací z appky

1. Appka vloží řádek `bookings` (`booking_source='app'`, `pending`, `unpaid`) a otevře platbu s odpočtem 30 min
   (`core/booking_rules.dart` `paymentTimeoutDuration`).
2. Když odpočet doběhne při otevřené platbě, appka rezervaci zruší sama (`payment_screen_problems.dart:431`
   `_onTimeout` → `cancelPendingBooking`), pokud nedrží krypto.
3. Když zákazník appku zavře, zůstane plovoucí panel „Dokončit platbu“ (`core/pending_booking_fab_provider.dart`,
   `core/shell_fabs.dart`); z něj jde rezervaci zrušit (`cancelPendingBookingFlow`) — to je „panel“ z řeči majitele.
4. Server: `auto_cancel_expired_pending` zruší po 30 min od založení (obnovenou zákazníkem 30 min od obnovení;
   probíhající platba kartou +10 min, nejvýš 60; čekající krypto drží do `hold_until`) a pošle **storno e-mail**
   (`send-cancellation-email`). Webová rezervace bez QR / krypta storno mail nedostane (dostala „nedokončenou“).
5. Velín může rezervaci zrušit už po 10 min (ROZBOR §5).

## 4. Kde server rozlišuje web a appku tak, že by QR z appky odmítl

| Místo | Dnes | Co s tím |
|---|---|---|
| `qr-payment/handler.ts` | `booking_source !== 'web'` → `not_web_booking` | fáze 2 (edge): pustit `source app/app_ios` s JWT vlastníka a zapnutým kanálem |
| RPC `set_booking_qr_payment` | totéž | návrh `20261219b` (parametr `p_app`) |
| `process-payment/index.ts` ~ř. 310 | převod jen pro `extension` v režimu `checkout` | fáze 2: větev pro appku (vzor `crypto-change.ts`, `crypto-shop.ts`) |
| `auto_cancel_expired_pending` | appka 30 min | návrh `20261219c` (okno `pay_hold_until`) |
| `send_abandoned_booking_emails` | jen web | návrh `20261219d` |
| `cancel_bank_payment_request` | požadavek objednávky zruší jen obsluha | návrh `20261219e` |
| `create_crypto_payment_request` (H5) | appka: krypto drží nejvýš 30 min od první žádosti | fáze 2 (KONTRAKT §9) |
| `subscription-checkout` | převod přijímá pro jakýkoli zdroj | beze změny |
| appka `pending_booking_fab_provider.dart`, `reservation_models.dart`, `payment_screen.dart` | 30 min natvrdo | APP_SPEC |

## 5. Důsledky jednotné lhůty 3 h (rozhodnutí majitele 17. 12.: „3 hodiny všude, i e-shop, poukaz a doplatek“)

1. **Převod z jiné banky bez okamžité platby nemusí do 3 h dorazit** (běžný převod zadaný večer nebo v pátek
   odpoledne se na účtu u Fio objeví až další pracovní den). Co se stane s platbou po lhůtě, je popsáno v §1:
   rezervace se oživí jen při volném termínu, jinak ji řeší obsluha; objednávka e-shopu / poukazu / předplatného se
   uzná dál; **doplatek úpravy se sám neprovede** a čeká na obsluhu. Kratší lhůta tedy znamená víc ručních
   případů ve Velínu → Finance → Banka — nejvíc u e-shopu a poukazů, kde dnes bylo 7 dní.
2. **E-shop a poukaz: 3 h místo 7 dní.** Požadavek na platbu po 3 h vyprší (web i appka přestanou ukazovat
   platební údaje), ale **objednávka se sama nezruší a zboží zůstává odečtené ze skladu** — sklad se odečítá při
   založení objednávky a žádný cron nezaplacené objednávky neruší (platí už dnes). Pozdní platba se k objednávce
   přesto připíše. Jestli mají nezaplacené objednávky po lhůtě vracet zboží na sklad, je otázka pro majitele
   (OTAZKY 3).
3. **Rezervace drží termín 3 h místo 4 h** (web) — a nově 3 h místo 30 min u rezervací z appky. Motorka je po tu
   dobu pro ostatní obsazená; u appky je to šestinásobek dneška. Zákazník ji může uvolnit sám zrušením z panelu.
4. **Doplatek úpravy drží změnu 3 h místo 60 min.** Požadavek sám termín neblokuje (změna se zapisuje až po
   zaplacení), takže delší lhůta zvyšuje šanci, že nový termín mezitím obsadí někdo jiný — platba pak přijde na
   změnu, která už provést nejde, a řeší ji obsluha (stejná cesta jako dnes, jen pravděpodobnější).
5. **Předplatné:** požadavek na převod 3 h, ale nezaplacená koupě předplatného dál čeká `pending_days` = 7 dní
   (`app_settings.subscription`, smlouva čl. 7.7). Zákazník si po vypršení může vyžádat nové platební údaje.
   Texty smlouvy se nemění.
6. **Texty, kde je lhůta napsaná natvrdo** (musí se ve fázi 2 přepsat na hodnotu ze serveru, jinak budou lhát):
   - edge: `qr-payment/handler.ts` (`due_note: 'do 4 hodin od vystavení'`, `due_hours: 4`),
     `qr-payment/gear-texts.ts:18`, `fallback-texts.ts:30`, `process-payment/bank-shop.ts`
     (`BANK_ORDER_HOLD_DAYS = 7`, `do 7 dnů`), `bank-change.ts` (`BANK_CHANGE_HOLD_MIN = 60`),
     `fio-sync/confirm-change.ts` („po lhůtě 60 minut“), `send-booking-email/i18n.ts` („odkaz je platný pouze
     4 hodiny“), `send-invoice-email/i18n.ts:444`, `send-cancellation-email/i18n.ts:463`;
   - AI agenti: `_shared/agent-knowledge/payment-facts.ts` (`BANK_DEADLINES`), `ai-public-agent/index.ts` ~ř. 1000,
     `live-tools-booking.ts` ~ř. 86;
   - šablony e-mailů v DB: `booking_qr_payment_gear` („do 4 hodin“; z `20261130e`), šablony z
     `20260705_qr_payment_email_template.sql` a `20261023d_gear_booking_templates.sql` — zkontrolovat; ostatní
     bankovní šablony používají `{{deadline}}`;
   - web: `lang/cs.php` klíče `rez.pay.qrNote`, `rez.qrpay.sub`, `rez.qrpay.deadline`, `rez.steps.qrValid`,
     `confirm.qrdocs.payInfo`, `bankqr.qrNoteGear` (4 h), `bankqr.qrNoteVoucher`, `bankqr.qrNoteOrder` (7 dní),
     `bankqr.qrNoteEdit` (60 min) + stejné klíče v dalších 7 jazycích a případné překlady ve Velínu
     (`cms_variables.translations` přebíjí soubor);
   - appka: `core/booking_rules.dart` (30 min, 4 h), `translations_ext_43_payments_*.dart` („do 30 minut“);
   - Velín: `bookingsAutoFix.js` (10 min / 4 h — odstranit).
7. **Pořadí zapnutí:** jednotnou lhůtu zapnout až poté, co jsou nasazené edge funkce a nahraný web s texty ze
   serveru — proto návrh SQL po nasazení lhůty nemění a 180 min se zapíná zvlášť (KONTRAKT §2).

## 6. Neověřeno

- Zda v živé DB existuje šablona `booking_abandoned` (bez předpony `web_`) — edge má záložní text v kódu.
- Krypto u „Přidat kus“ na webu.
- Zda pokladna e-shopu na webu strhává `shop_orders.total` (nutné pro kódy na webu — ověřit ve fázi 2).
- Jak přesně `20261218c` řeší kódy u jednorázových úhrad předplatného (v matici jen odkaz).
- Otevřená issues `sql-deploy-failed` / `backup-failed`: dotaz přes `gh api` nevrátil žádné, průkazně neověřeno.
