# K4 — Velín: přepínače, peněženky, přehled krypto plateb, vratky a odznak vratek

Velín = `velin/` (React 18 + Vite + Tailwind, jen česky, bez testů a lintu → ověření `cd velin && npm run build` + ruční proklik). Soubory drž malé (vzor `velin/src/pages/accounting/bank/*`, ~100 řádků). Každý nový panel musí umět stav „SQL ještě není nasazené“ (vzor `bankApi.js` → `safe()`/`isMissing` → klidná hláška „bude dostupné po nasazení“).

## 1. Přepínače (CMS → Feature flags)
`velin/src/pages/cms/FeatureFlagsTab.jsx`: seznam se čte z DB, popisy jsou v `KNOWN_FLAGS` (ř. ~9–58). Přidej popisy pro `crypto_payments_web`, `crypto_payments_app`, `crypto_payments_app_ios` (titul, co ovládá, co znamená zapnuto/vypnuto; upozornění „zapnout až po nahrání webu / vydání appky 5.0.5 a po ověření peněženek“). Řádky zakládá migrace (K2). Nic dalšího — přepnutí už dnes dělá audit a čistí mezipaměť webu.

## 2. Finance → Krypto (nová záložka vedle „Banka“)
`velin/src/pages/Finance.jsx` (záložky ~ř. 34, líné načtení ~31, odznak `<BankBadge/>` ~10) → přidej záložku „Krypto“ + odznak. Nová složka `velin/src/pages/accounting/crypto/`:
| Soubor | Obsah (vzor v `accounting/bank/`) |
|---|---|
| `cryptoApi.js` | čtení tabulek `crypto_*`, RPC `admin_crypto_*`, volání edge `crypto-sync` (`process`, `derive_preview`, `wallet_fill`); `safe()`/`isMissing` (vzor `bankApi.js`). |
| `CryptoTab.jsx` | stavy `loading/ready/missing/forbidden`; pod‑záložky: „Čekající a přijaté platby“, „K vyřešení“, „Vratky“, „Peněženky a nastavení“. (`BankTab.jsx`) |
| `CryptoStatus.jsx` | dlaždice: poslední synchronizace, stáří kurzů, počet otevřených adres na minci (varování ≥ 15), ruční „Synchronizovat teď“. (`BankStatus.jsx`) |
| `CryptoRequests.jsx` + `CryptoRequestDetail.jsx` | tabulka požadavků (filtr stavů, hledání podle adresy / ID transakce / čísla rezervace), detail s odkazem na prohlížeč sítě, cíl (rezervace / objednávka), přijato vs. očekáváno. |
| `CryptoReview.jsx` | požadavky `review/failed` + převody `unmatched`: návrh cíle (nejbližší částka a čas), akce „Přijmout“ (i nižší částku), „Spárovat s…“, „Ignorovat“ (povinná poznámka), „Založit vratku“. Po akci RPC → edge `crypto-sync` `process`. (`BankSuggestions.jsx`, `BankPairDialog.jsx`, `BankDetailActions.jsx`) |
| `CryptoRefunds.jsx` | fronta `crypto_refunds` — viz §4. |
| `CryptoWallets.jsx` + `CryptoWalletModal.jsx` | jen superadmin. Na minci: režim (vlastní adresa pro každou platbu / jedna adresa), pole pro veřejný klíč nebo adresu, typ adresy, počet potvrzení, zapnuto. Uložení → `derive_preview` ukáže prvních 5 adres → zaškrtnutí „tyto adresy vidím ve své peněžence“ → `admin_crypto_wallet_verify` → `wallet_fill` → teprve pak jde zapnout. Veřejný klíč po uložení zobrazuj zkráceně (prvních/posledních 8 znaků). |
| `CryptoSettings.jsx` | `app_settings.crypto_payments` (platnost kurzu pro rezervace / ostatní, tolerance nedoplatku, lhůta vratky, minimální částka) přes `admin_crypto_settings_save`; vzor čtení/zápisu `velin/src/components/gear/gearSettingsApi.js`. |
| `cryptoFormat.js`, `cryptoBadgeStore.js` | popisky stavů a důvodů; počítadlo pro odznak (vzor `bankBadgeStore.js`: sdílený singleton, RPC `admin_crypto_overview`, realtime kanál, kontrola po 2 min, 30 min pauza při chybějícím SQL). |

Postranní menu: `velin/src/lib/velinSections.js` — Finance má `badgeKey:'bank'`; uprav `velin/src/components/Sidebar.jsx` (`badgeValue`, `badgeRed`, ~ř. 79–80, 146–156) tak, aby odznak Financí byl součet banky a krypta (červený, když je něco k vyřešení nebo vratka po lhůtě).

## 3. Odznak „VRATKA“ pro VŠECHNY způsoby platby (rozhodnutí 7)
**Dnešní stav:** v detailu rezervace existuje červený odznak `VRÁTIT NA ÚČET · X Kč` (`BookingDetail.jsx` ~ř. 749–755, podmínka `manualRefundOpen()` v `booking/manualRefundState.js`). V PŘEHLEDU je jen obecná pilulka `PaymentPill` (`booking/bookingsListParts.jsx:40`) s textem „Čeká na vrácení“, která navíc svítí i u zrušené zaplacené rezervace bez nároku na vratku (v přehledu chybí údaj `refund_none`, který počítá jen detail ~ř. 155–164).

**Cíl:** jeden zdroj pravdy = RPC `admin_open_refunds()` → řádky `{booking_id | order_id, kind, method, amount_czk, amount_crypto, asset, address, since, due_at, overdue}`; `kind`:
- `manual_bank` — `refund_pending` + platný dobropis bez `stripe_refund_id`, platba převod/QR/hotovost (dnešní „VRÁTIT NA ÚČET“; úspěšně odeslaný příkaz Fio sem nepatří — viz `fio_payment_orders`),
- `manual_crypto` — otevřený `crypto_refunds` (`awaiting_address` / `ready`),
- `card_pending` — `refund_pending` se `stripe_refund_id` (Stripe vratku zpracovává; informativní, šedě; červeně až po 10 dnech),
- `undecided` — zrušená + `paid` a v `booking_cancellations` není rozhodnutí o vratce (obsluha musí zvolit „s vratkou / bez vratky“),
- `overpaid` — přeplatek k vrácení (banka `fio_transactions.followup='overpaid'` neodbavený, krypto `followup='overpaid'`).
Přesné podmínky odvoď z `manualRefundState.js`, `BookingDetail.jsx` (`canConfirmRefund`, `confirmManualRefundSent`) a `process-refund` — musí dávat STEJNÝ výsledek jako dnešní detail.

**Kde se ukáže:**
1. Přehled rezervací — `booking/BookingsTable.jsx` (sloupec Platba ~ř. 74) a `BookingsListMobile.jsx` (~ř. 71): vedle pilulky výrazný červený štítek `VRATKA · 1 250 Kč` / `VRATKA · 0,00123 BTC` (po lhůtě s vykřičníkem). Data: v `pages/Bookings.jsx` po načtení stránky jedno volání `admin_open_refunds()` a spárování podle `booking_id` (ne další dotaz na řádek). Nový soubor `booking/RefundDueTag.jsx`.
2. Rychlý filtr „Čeká vratka“ (`Bookings.jsx` ~ř. 279–300, `booking/bookingConstants.js` `PAYMENT_STATUS_FILTER_OPTIONS`): filtr podle ID z RPC.
3. Oprava falešné pilulky: `paymentStatusInfo()` (`bookingConstants.js:206–228`) dostane z přehledu informaci, zda je vratka opravdu otevřená; jinak u zrušené zaplacené bez nároku ukáže „Zaplaceno (bez vratky)“. Chování detailu se nemění.
4. Postranní menu: odznak u „Rezervace“ = počet otevřených vratek kromě `card_pending` v běžné lhůtě (nový `badgeKey`, zdroj `refundBadgeStore.js` dle vzoru §2).
5. Dashboard: červená karta „Nevrácené platby“ nad dlaždicemi (`pages/Dashboard.jsx` ~ř. 203; vzor `components/KioskAlertsBanner.jsx` + `hooks/useKioskAlerts.js`): řádek = zákazník, částka, způsob, kolik dní čeká, odkaz na rezervaci. Bez tlačítka „Potvrdit“ — zmizí až skutečným vyřízením.
6. Zvonek (`components/Topbar.jsx` ~ř. 68–95): položka „Vratky k odeslání: N“.

## 4. Krypto vratka — celý postup (rozhodnutí 6)
1. **Vznik:** storno / zkrácení / ruční „S vratkou a dobropisem“ (`booking/BookingCancelModal.jsx`, `cancelBookingFromVelin`) → `process-refund` vystaví dobropis a nastaví `refund_pending` (dnešní ruční cesta) → nově založí `crypto_refunds` (`awaiting_address`) a pošle zákazníkovi e‑mail s odkazem (K3 §6).
2. **Adresa:** zákazník ji zadá na webu (`/vratka-krypto?t=…`, K5 §7) → stav `ready`. Obsluha ji může zadat i ručně (telefon / e‑mail od zákazníka) — tlačítko „Zadat adresu“ (`admin_crypto_refund_set_address`, kontrola formátu přes edge).
3. **Velín ukazuje:**
   - detail rezervace: místo `VRÁTIT NA ÚČET · X Kč` u krypto platby `VRÁTIT KRYPTEM · 0,00123 BTC` + karta „Vratka kryptoměnou“: mince, množství (tlačítko kopírovat), adresa (kopírovat, celá, neformátovaná), částka v Kč, kurz původní platby, lhůta (`due_at`), stav „čeká na adresu od zákazníka“ / „připraveno k odeslání“. Nové soubory `booking/CryptoRefundCard.jsx`, úprava `manualRefundState.js` (rozlišení bank × krypto);
   - Finance → Krypto → Vratky: stejná fronta přes všechny rezervace, řazeno podle lhůty.
4. **Odeslání:** obsluha pošle z peněženky ručně a klikne „Vratka odeslána“ → dialog vyžádá ID transakce (povinné, kontrola tvaru) → `admin_crypto_refund_sent` → `crypto_refunds.status='sent'`, rezervace `refunded` / `partial_refund`, audit `booking_manual_refund_sent` (stejné jméno akce jako dnes + pole `asset`, `amount_crypto`, `txid`) → e‑mail zákazníkovi „vratka odeslána“ s ID transakce. Dnešní tlačítko pro bankovní ruční vratku (`confirmManualRefundSent`, `BookingDetail.jsx` ~ř. 411, 684) zůstává pro převody beze změny.
5. **Bez adresy:** připomínka zákazníkovi po 7 a 21 dnech (jednoduše v `crypto-sync`, jednou denně); po lhůtě červeně ve Velínu.
6. **E‑shop / poukaz:** dnes nemá vratku ani u převodu (`process-refund` vrací `no_stripe_payment`). Pro krypto: v detailu objednávky (`purchases/ShopOrderModals.jsx`) tlačítko „Založit krypto vratku“ (částka v Kč → `crypto_refund_open` s `order_id`), dál stejná fronta. Dobropis k objednávkám se dnes nevystavuje — neměnit.

## 5. Drobnosti
- `booking/BookingSummary.jsx` (~ř. 90–109) a `analyza/WebRezervacniFunnel.jsx` (~175): `pay_channel` / `chosen_payment_method` `'crypto'` → popisek „Kryptoměna“.
- `booking/DatesAndPaymentSection` (`DetailTabSections.jsx` ~ř. 306–320): u krypto platby řádek „0,001234 BTC · kurz … · transakce“ s odkazem na prohlížeč sítě (data z `crypto_payment_requests` podle `booking_id`).
- `purchases/ShopOrdersTab.jsx` / `ShopOrderModals.jsx`: popisek způsobu platby `crypto`.
- Ruční „Potvrdit platbu“ s volbou Kryptoměna (dnešní `PaymentConfirmModal.jsx`) zůstává — slouží pro platby mimo systém.
- Oprávnění: peněženky a nastavení jen superadmin; ostatní akce jako Banka (kdo vidí Finance / Rezervace).

## 6. Ověření fáze
`npm run build` bez chyb; ruční proklik se zapnutým i chybějícím SQL (klidné hlášky); zkouška na zkušebních datech: vratka banka / krypto / karta / nerozhodnuto → správné štítky v přehledu, filtr, odznaky, karta na Dashboardu; po „Vratka odeslána“ vše zmizí.
