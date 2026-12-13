# K6 — Krypto platby v aplikaci (verze 5.0.5+123, oba stromy, oba vzhledy)

Pracuj v `Motogo-app-main/motogo-app-flutter` (Android, master) a KAŽDOU změnu sdíleného kódu hned přenes do `…-flutter-ios` (nikdy `cp` celých složek přes 20 záměrně odlišných souborů; po každém kroku `diff -rq` obou `lib/` = přesně 20 řádků). **Žádné nové balíčky** (QR se kreslí vlastním `CustomPainter` z matice ze serveru; schránka = `flutter/services`; „Otevřít v peněžence“ = existující `url_launcher`). Rozdíl platforem řeš v kódu `Platform.isIOS` (soubor zůstane v obou stromech stejný).

Dnešní stav: appka platí jen kartou, žádný výběr způsobu platby neexistuje. Přidání volby „Kryptoměnou“ je výslovné zadání majitele (2026-12-13) → zapiš jako výjimku do `Motogo-app-main/motogo-app-flutter/DESIGN_V22.md` §0.1 (nová sekce „5.0.5 — rozhodnutí majitele 2026-12-13“) a doplň o ní větu do `/CLAUDE.md` (bod 6, výčet sekcí výjimek).

## 1. Kde platby začínají (průzkum)
Vše kromě e‑shopu jde přes `PaymentScreen` (`lib/features/payment/payment_screen.dart`, trasa `Routes.payment`; kontext v `paymentContextProvider`, `PaymentFlowType {booking, extension, sos, shop}`): nová rezervace (`core/booking_form_widget.dart` ~608 / ~896), pokračování nezaplacené (`core/shell_actions.dart:18 openPendingPayment`, `core/shell_fabs.dart`, `reservations/v2/res_pay_now_v2.dart`), obnovení zrušené (`reservations/booking_restore.dart`), výpůjčka výbavy (`gear_rental/gear_contract.dart payGearBooking`), doplatek úpravy (`reservations/reservation_edit_screen.dart` ~1108), výměna motorky (`reservations/widgets/reservation_swap_section.dart` ~285), přidání kusu (`reservations/gear/gear_add_pay.dart`). E‑shop a poukaz: `shop/shop_checkout_screen.dart` (`_finalize` ~414). SOS platbu appka nikde nespouští → neřešit.
→ **Dvě místa zapojení:** `PaymentScreen` (starý vzhled + `payment/v2/payment_view_v2.dart`) a pokladna e‑shopu (`shop/widgets/checkout_payment_card.dart` — jeden widget pro oba vzhledy, ve v2 deleguje na `PayMethodCardV2`).

## 2. Nové soubory `lib/features/payment/crypto/`
| Soubor | Obsah |
|---|---|
| `crypto_models.dart` | `CryptoAsset`, `CryptoRequest` (id, mince, adresa, částka, Kč, kurz, platnost, stav, důvod, přijato, potvrzení, `payUri`, `qr`), `CryptoState` (pending/detected/paid/expired/cancelled/review/failed), rozbor JSON. |
| `crypto_api.dart` | volání edge `crypto-payment` (`options`, `create`, `request`, `cancel`) stejným způsobem jako `StripeService.createPaymentIntent` (`stripe_service.dart:66` — hlavičky, 30 s, jedno obnovení tokenu při 401); RPC `get_crypto_payment_request`; `source` = `Platform.isIOS ? 'app_ios' : 'app'`. |
| `crypto_provider.dart` | `cryptoOptionsProvider` (FutureProvider; chyba / vypnuto = prázdný seznam → volba se neukáže; obnov při návratu do appky jako `gearRentalSettingsProvider`), `openCryptoRequestProvider(bookingId)`. Přepínač se bere ze serveru (`options`), appka sama `feature_flags` číst nemusí. |
| `crypto_method_row.dart` | řádek „Zaplatit kryptoměnou“ (ikona, podtitul „Bitcoin, Litecoin, USDT…“) — větev `MgV2.on(context)` pro v2 (styl jako řádky v `payment/v2/pay_parts_v2.dart`) a pro starý vzhled (styl `SavedCardPreview`). Když `cryptoOptionsProvider` vrátí prázdno → `SizedBox.shrink()`. |
| `crypto_asset_sheet.dart` | spodní list s výběrem mince (u tokenů výrazně síť). |
| `crypto_pay_screen.dart` | trasa `Routes.cryptoPay` (`/payment/crypto`) v `core/router.dart` přes `V2Switch`; logika (sledování stavu po 10 s + při návratu do appky, odpočet, zrušení) sdílená; vzhled: `crypto_pay_view_old.dart` a `v2/crypto_pay_view_v2.dart` (částka + Kopírovat, adresa + Kopírovat, QR, „Otevřít v peněžence“, odpočet, upozornění, stav, „Zaplatit kartou“, „Zavřít — zaplatím později“). |
| `crypto_qr.dart` | `CustomPainter` — čtverečky z matice, bílý okraj 4 moduly, vždy černá na bílé (i v tmavém vzhledu). |
Texty: `lib/core/i18n/translations_ext_70_crypto_a.dart` … (8 jazyků, každý soubor ≤ ~8 KB; registrace na konec seznamu `_mergeAll` v `translations.dart`). Nepoužívej slovo „klub“ (je obsazené věrnostním programem).

## 3. Zapojení do `PaymentScreen`
- Řádek volby: starý vzhled — sloupec v `payment_screen.dart` (~ř. 1531–1632) mezi `SavedCardPreview` (~1618) a textem se zámkem; v2 — `payment_view_v2.dart` (~162–164) pod `PayMethodCardV2`. Nezobrazovat u částky 0 / prominuté (`card_minimum.dart`) a pod `min_czk`.
- Klepnutí → `_startCryptoPayment(asset)` (nová část souboru — `payment_screen.dart` má 1691 řádků, přidej `payment_screen_crypto.dart` jako `part`/extension po vzoru `payment_screen_changes.dart`):
  1. nová rezervace (kontext `null`): nejdřív vytvoř rezervaci STEJNĚ jako kartová cesta (`_createDraftBooking` ~577; chyby přes `_showDraftFailure`);
  2. `booking` (i výbava, obnovení): edge `crypto-payment {action:'create', booking_id, asset, locale, source}`;
  3. `extension` (úprava, výměna, přidání kusu): stejné tělo jako karta do `process-payment` + `pay_method:'crypto'`, `asset` (rozšiř `StripeService.createPaymentIntent` o volitelné parametry a o výsledek typu „krypto požadavek“, nebo samostatná metoda v `crypto_api.dart` — nesmí se změnit kartové chování); zamítnutí serveru veď přes existující `payment_refusals.dart` (`price_outdated`, `moto_unavailable`…) + nové kódy `crypto_unavailable`, `asset_disabled`, `rate_stale`;
  4. `context.push(Routes.cryptoPay)` s požadavkem; návratová hodnota = výsledek.
- **Po zaplacení (`paid`):**
  - rezervace: použij existující dokončení `_onPaymentSuccess` (~1343), ALE doklady a potvrzovací e‑mail u krypta už poslal server (K3 §4) → prověř `EmailService.sendBookingReserved` a `InvoiceService.generateBookingDocs`, zda jsou bezpečně opakovatelné; pokud ne, u krypta je přeskoč. Obnovení seznamů, kódy dveří, přechod na `Routes.success` zůstávají.
  - úprava: server změnu zapsal sám (`result.state`) → NEvolat `complete_extension`; nastav `paymentOutcomeProvider` jako `_finishPaidChange` (`payment_screen_changes.dart:81`) a jdi na `Routes.paymentResult`. `failed` → výsledek „úpravu nešlo provést, platbu vrátíme“.
- **Zákazník odejde před zaplacením:** rezervace zůstává `pending` a drží ji krypto požadavek (K1 §5) — **majitel 2026-12-13 potvrdil: i v appce 3 hodiny, ne dnešních 30 minut**; odpočet na obrazovce platby (`payment_screen.dart` `_deadline` ~162, `_startCountdown` ~438, `v2/countdown_chip_v2.dart`) se po založení krypto požadavku přepne na jeho `expires_at` a vypršení karty (`_onTimeout`) se pro tuto rezervaci nespustí. Najdi všechna místa, která počítají s 30 minutami od vytvoření (`bookingCreatedAt`, `payment/v2/countdown_chip_v2.dart`, `pendingBookingFabProvider`, `core/payment_pending_marker.dart`, případné rušení v appce) a u rezervace s otevřeným krypto požadavkem použij jeho `expires_at`. `openPendingPayment` (`shell_actions.dart:18`): má‑li rezervace otevřený požadavek → rovnou `Routes.cryptoPay` s ním (edge `request {booking_id}`), jinak dnešní chování. V seznamu / detailu rezervace nápověda „Čeká na platbu kryptoměnou“ (místa, kde se dnes ukazuje „Zaplatit“: `reservations/v2/res_pay_now_v2.dart`, starý ekvivalent).
- Přechod kartou po otevření krypta: „Zaplatit kartou“ zruší požadavek (`cancel`) a vrátí na `PaymentScreen`.

## 4. E‑shop a poukaz
`shop_checkout_screen.dart` (1036 řádků — novou logiku do nového souboru `shop_checkout_crypto.dart`): pod `CheckoutPaymentCard` (~707, ~780) stejný `crypto_method_row`. Klepnutí → `_finalize` cestou krypta: `create_shop_order` (parametr `p_payment_method` dnes `'card'` — zjisti, zda RPC hodnotu jen ukládá; u krypta pošli `'crypto'`, pokud to nic nerozbije, jinak ponech) → `process-payment {type:'shop', order_id, amount, pay_method:'crypto', asset}` → `Routes.cryptoPay` → `paid` → existující `_onSuccess` (~262); nezaplaceno → `_goPending` (~367). Objednávka čeká 24 h a nic neblokuje.

## 5. Vratka v appce
Kde se dnes ukazuje stav vratky (`reservations/widgets/res_payment_details_tab.dart:188–190`, `reservations/v2/res_detail_hints_v2.dart:58–60`, `v2/res_payment_details_v2.dart:62`): u krypto platby text „Vratku pošleme v kryptoměně do 30 dnů“ a tlačítko „Zadat adresu pro vratku“ → otevře webovou stránku `/vratka-krypto?t=…` v prohlížeči (`url_launcher`). Token: RPC `get_booking_crypto_refund(p_booking_id)` (vlastník; vrací stav, minci, množství, token — doplnit do SQL návrhu K2). Žádná nová obrazovka.

## 6. iPhone
- Appka kryptoměny nedrží ani neposílá, jen ukazuje platební údaje za fyzickou službu (půjčovné). Do poznámky pro kontrolu Applu (App Store Connect → Review notes) to napiš výslovně. Kdyby Apple namítal, majitel vypne `crypto_payments_app_ios` — Android běží dál.
- `launchUrl` s odkazem `bitcoin:` obal `try/catch`; neúspěch = nabídni kopírování (bez `canLaunchUrl`, aby nebyl potřeba zápis schémat do `Info.plist`).
- iOS pubspec má starší `flutter_stripe`/`url_launcher` — používej jen API dostupné v obou (zkontroluj podle `pubspec.lock` iOS stromu).

## 7. Testy (jen Android strom `test/`; iOS na dočasné kopii mimo repo)
- Jednotkové: rozbor odpovědí (`crypto_models`), mapování stavů a kódů zamítnutí, 8 jazyků má všechny klíče (vzor smyčky v `test/payments_payfix_test.dart`).
- Widgetové přes `test/v2/support/v2_harness.dart` (`pumpV2(..., v2: true/false)`, velikosti `kV2Sizes`, `expectCleanFrames`): řádek volby (zapnuto / vypnuto / prázdné mince), obrazovka ve stavech pending / detected / paid / expired / failed, v obou vzhledech, v cs + nejdelším jazyce (de/uk) bez přetečení. Pozor: testy potřebují balíček písma `flutter_gallery_assets` v pub cache (jinak falešné přetečení).
- `flutter analyze --no-pub` 0 chyb; celá sada `flutter test --no-pub` zelená; iOS kopie: analyze + stejné testy.
- Regrese: kartová platba beze změny (stávající testy plateb musí projít bez úprav).

## 8. Verze a vydání
`pubspec.yaml` obou stromů `5.0.5+123`; `Motogo-app-main/POVINNE_AKTUALIZACE.md` doplnit; build Android + iOS (Xcode zůstává 26.6 — `codemagic.yaml` neměnit); iOS před odesláním Applu spustit z TestFlightu na skutečném iPhonu. Přepínače zapnout až po vydání v obou obchodech. Starší verze appky přepínač neznají → nic se v nich nezmění.
