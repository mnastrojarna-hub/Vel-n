# Stav appky — kolo 5 (sjednocení plateb), přerušeno 2026-12-17
Oba stromy shodné (`diff -rq` lib = 20), Android analyze 0 chyb. Testy, iOS analyze, docs a verze ještě NE (pubspec zůstává 5.0.5+123).
## Hotové (lib/…, v obou stromech)
- `features/payment/bank/`: pay_caps (get_payment_capabilities, cache 5 min, chybí = dnešní chování), bank_models/api/vm, bank_pay_screen + view v2/old (QR, kopírování, odpočet se server_time, poll 10 s + resume, stavy, zrušit/jinak/nové údaje), bank_method_row, billing_company(+_section) (get/set_my_billing_company, p_clear po potvrzení).
- `payment/payment_screen_bank.dart` (+ zásahy v payment_screen*, v2/payment_view_v2): řádek převodu, firma, booking_pay_window claim, _onTimeout neruší rezervaci držené serverem.
- `core/pay_link_gate.dart` + router (`/payment/bank`, `/reservations?pay=<id>`), pending_booking_fab_provider (pay_hold_until s fallbackem), shell_actions (převod z panelu, crypto allowCard dle okna), shell_fabs, reservation_models (isServerHeld), booking_restore (claim po obnovení).
- Gear: p_codes když codes.gear.promo (gear_order_api/controller/state, contact v2/old). E-shop: shop_checkout_bank.dart, voucher do pole kódu, chybové kódy, firma (shop_checkout_screen, shop_provider, checkout_parts_v2).
- Předplatné: sub_pay_bank.dart (nový), sub_pay_methods (list s převodem v appce, resume objednávky převodem), subscription_manage_actions (vyšší tarif převodem), subscription_checkout_screen (roční převod + firma), sub_company_card.dart + Moje předplatné, SubOffer.companyInvoice.
- Texty: `core/i18n/translations_ext_79_bank_*` (8 jazyků, 63 klíčů) + registrace v obou translations.dart; pdCancelledBody bez „30 min“ (ext_43).
## Zbývá
1. Testy do `test/payment/` (Android strom): PayCaps (bez RPC = dnes), BankRequest/serverInstant, PayWindow, BankPayScreen stavy/exity přes `BankApi.postHook/windowHook`, BankMethodRow skrytý/viditelný, gear p_codes, shop allowVoucher, BillingCompanyCtrl (hook `BillingCompanyApi.hook`), PayLinkGate (`fetchHook`, `resetHandled`), sub_pay_bank. Pak celá sada (známých 7 pádů: fnd_toast, ps_motion_refresh, ps_payment, ps_results, ps_sheets, ps_shop, ps_upsell).
2. iOS ověřit na kopii mimo repo (`flutter analyze --no-pub` + testy), NIKDY pub get v repo iOS stromu.
3. Docs: DESIGN_V22.md sekce „5.0.6 — rozhodnutí majitele 2026-12-17“; POVINNE_AKTUALIZACE.md (5.0.6+124 před zapnutím `bank_payments_app(_ios)` / `checkout_parity_app(_ios)`); pubspec 5.0.6+124 v obou stromech; CLAUDE.md bod 6 verze + odkaz.
4. `ZMENY_KONTRAKTU_APP.md` — odchylky: firma je na platební obrazovce (ne v kontaktním kroku); poukaz v e-shopu předem přes validate_voucher_code (rozhoduje create_shop_order); `message` serveru jen v cs, známé kódy lokalizované; e-shop „později“ u převodu = toast + e-shop; pdCancelledBody neutrální („včas“); renew roční koupě převodem není (jen úhrady).
5. iOS entitlements: zkontrolovat `applinks:motogo24.cz` (APP_SPEC §5 tvrdí, že tam je); AASA řeší web.
6. Screenshoty 20_… do scratchpad/app-ui/after.
## Pozor
- Vše nečinné bez `get_payment_capabilities` (SQL 20261219* jsou jen návrhy — testovat falešnými odpověďmi).
- `translations.dart` je záměrný rozdíl stromů — měnit v obou ručně, nekopírovat.
- `_method` v subscription_checkout může zůstat 'bank' po vypnutí schopnosti → server odmítne (zobrazí se „unavailable“).
