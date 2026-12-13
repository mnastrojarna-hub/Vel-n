# K1 — Krypto platby: návrh řešení

## 1. Princip (1:1 podle dnešní platby QR / převodem)
Zákazník zvolí „Kryptoměnou“ → vybere minci → server vytvoří **požadavek na platbu** (adresa, přesná částka v minci, kurz, platnost) → zákazník pošle → funkce `crypto-sync` (cron každou minutu, jako `fio-sync`) sleduje síť → po potvrzení sítí zavolá **stejné potvrzovací rutiny databáze jako karta a převod** (`confirm_payment`, `confirm_booking_surcharge`, `confirmShopPayment`, `applyPaidExtension`) se způsobem platby `'crypto'`.

Proč to jde snadno (ověřeno v kódu):
- Způsob platby `'crypto'` už systém zná: `velin/src/pages/booking/bookingConstants.js` (`PAYMENT_METHOD_LABELS`, `MANUAL_PAYMENT_METHODS`), `velin/src/lib/invoiceTemplate.js`, `supabase/functions/process-refund/index.ts` (`MANUAL_PAY_METHODS`), `webhook-receiver/cancelled-payment.ts`. Žádný sloupec `payment_method` nemá CHECK/enum.
- Stav „čeká na vrácení“ (`payment_status='refund_pending'`) existuje a ruční vratka nekartových plateb už funguje (`manualBookingRefund` → dobropis → Velín „Vratka odeslána“).
- Tři dnešní cesty potvrzení (karta = `webhook-receiver/payment-confirmers.ts`, převod = `fio-sync/confirm-*.ts`, ručně = Velín) se potkávají až v RPC. Krypto bude **čtvrtá cesta se stejnými RPC** — do živého bankovního kódu se zasahuje minimálně (viz K3 §4).

## 2. Mince a sítě (V1)
| Kód | Mince | Síť | Režim párování | Desetinná místa částky | Potvrzení (výchozí) |
|---|---|---|---|---|---|
| `btc` | Bitcoin | Bitcoin | A nebo B | 6 | 1 |
| `ltc` | Litecoin | Litecoin | A nebo B | 5 | 3 |
| `dgb` | DigiByte | DigiByte | A nebo B | 2 | 40 |
| `usdt_trc20` | USDT | Tron | B | 2 | „confirmed“ dle TronGrid |
| `usdt_erc20` | USDT | Ethereum | B | 2 | 12 |
| `usdc_erc20` | USDC | Ethereum | B | 2 | 12 |

Kontrakty (pevně v kódu, jediné uznávané — falešné tokeny se ignorují): USDT‑Tron `TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t`; USDT‑Ethereum `0xdAC17F958D2ee523a2206206994597C13D831ec7`; USDC‑Ethereum `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48` (všechny 6 des. míst). Před použitím ověř proti oficiálním stránkám Tether / Circle.

**Režim A — vlastní adresa pro každou platbu (z veřejného klíče, xpub/zpub).** Majitel vloží do Velínu veřejný klíč účtu; server odvodí adresu `m/0/i` (P2WPKH bech32: `bc1q…`, `ltc1q…`, `dgb1q…`). Co přijde na adresu, patří k požadavku — bez ohledu na přesnou částku. Doporučeno pro BTC/LTC/DGB.
**Režim B — jedna pevná adresa + jedinečná částka.** Částka se zaokrouhlí NAHORU na počet míst z tabulky a případně posune o nejmenší krok nahoru, aby mezi otevřenými požadavky téže mince byla jedinečná. Páruje se přesnou shodou částky. Povinné pro tokeny (z mnoha adres by se drahé tokeny musely přeposílat), volitelné pro BTC/LTC/DGB (když majitel nechce / neumí vyvézt xpub).

Poznámky k režimu A:
- Peněženky zobrazují prostředky jen do „mezery“ ~20 nepoužitých adres. Proto se indexy **přidělují od nejnižšího volného** a index opuštěného (nikdy nezaplaceného) požadavku se smí znovu použít až 30 dní po vypršení. Když je otevřeno ≥ 15 nezaplacených adres jedné mince, Velín varuje.
- Po vložení klíče Velín ukáže prvních 5 odvozených adres a majitel MUSÍ potvrdit, že je vidí ve své peněžence (jinak minci nejde zapnout). Exodus umí klíč vyvézt jen v desktopové verzi.
- Akceptuj předpony xpub/ypub/zpub/Ltub/Mtub (normalizace verzních bajtů na xpub), typ adresy je výslovná volba v nastavení (`p2wpkh` výchozí, `p2pkh` volitelně).

## 3. Kurz a částka
- Tabulka `crypto_rates` (mince → Kč), obnovuje `crypto-sync` každou minutu ze DVOU nezávislých zdrojů s přímým kurzem v Kč: CoinGecko `api.coingecko.com/api/v3/simple/price?ids=bitcoin,litecoin,digibyte,tether,usd-coin&vs_currencies=czk` a CoinPaprika `api.coinpaprika.com/v1/tickers/<id>?quotes=CZK` (obojí ověřeno 13. 12. 2026 jako dostupné bez klíče). Použij průměr; liší‑li se zdroje o > 3 % nebo je jen jeden, použij ten dostupný a zapiš varování; **kurz starší 15 min = krypto dočasně nedostupné** (zákazník dostane hlášku a nabídku karty).
- `částka_mince = zaokrouhli_nahoru(částka_Kč / kurz, místa)`. Částka v Kč je vždy ta, kterou by zákazník platil převodem (bez zaokrouhlení pro kartu a bez minima 15 Kč — viz `card-rounding.js`, `card_minimum.dart`).
- Platnost kurzu: `app_settings.crypto_payments.quote_minutes_booking` (výchozí 180) pro rezervace/doplatky a `quote_minutes_other` (výchozí 1440) pro e‑shop / poukaz / předplatné. Nastavitelné ve Velínu.

## 4. Životní cyklus požadavku (`crypto_payment_requests.status`)
`pending` → (transakce viděna) `detected` → (dost potvrzení + cíl potvrzen) `paid`.
Vedlejší: `expired` (do `expires_at` nic nepřišlo; adresa se dál sleduje 30 dní), `cancelled` (zákazník zvolil jinou platbu), `review` (rozhoduje obsluha — s `reason`), `failed` (peníze přišly, ale cíl nešlo potvrdit → vratka).

Pravidla (rozhodnutí majitele „nechci řešit každou platbu“):
- **Nedoplatek** ≤ `underpay_tolerance_pct` (výchozí 1 %) → přijmout. Větší → `review/underpaid`; v režimu A se další platba na tutéž adresu přičte sama.
- **Přeplatek** → přijmout; je‑li > 2 % a zároveň > 50 Kč → navíc poznámka `followup='overpaid'` (obsluha rozhodne o vrácení).
- **Pozdní platba** (po `expires_at`): e‑shop / poukaz / předplatné → přijmout vždy (nic se neblokovalo; stejně jako u převodu). Rezervace: když mezitím proběhlo automatické zrušení, zkusit obnovit přes `confirm_payment` (umí oživit zrušenou, je‑li termín volný — stejná logika jako `fio-sync/confirm-booking.ts`, větev `late`); nejde‑li → `failed/late_cancelled` → vratka. Doplatek úpravy po lhůtě → `applyPaidExtension` znovu ověří proveditelnost; nejde‑li → `failed/change_failed` → vratka.
- **Duplicitní platba** (cíl už je zaplacený) → `review/duplicate` → vratka.
- Kurz se po vytvoření požadavku NEpřepočítává (ani u pozdní platby).

## 5. Držení termínu (důležité)
Dnes cron `auto_cancel_expired_pending()` ruší nezaplacené rezervace: appka po 30 min, web po 4 h. Krypto požadavek musí rezervaci podržet: funkce přeskočí rezervaci, která má požadavek ve stavu `pending`/`detected` a `hold_until > now()`. `hold_until = expires_at`; při `detected` se prodlouží do potvrzení, nejvýš o 6 h. **Důsledek:** neplatící zákazník zablokuje motorku až na dobu platnosti kurzu → proto pro rezervace 3 h, ne 24 h (předpoklad A2 v README).

## 6. Doklady
- Faktury/doklady zůstávají v Kč. Navíc blok „Uhrazeno kryptoměnou: 0,001234 BTC · kurz 1 088 213 Kč/BTC (13. 12. 2026 14:05) · transakce `<txid>`“. Dnes `generate-invoice` vybírá text platby podle Stripe ID a bez něj tiskne bankovní účet a VS → přidat třetí větev (K3 §6).
- Dobropis u krypto vratky: „Částka bude vrácena v kryptoměně (BTC) do 30 dnů na adresu sdělenou zákazníkem; přepočet kurzem původní platby“.
- `bookings.payment_method='crypto'`, `pay_channel='crypto'`, `payment_reference='KRYPTO <mince> <txid zkrácené>'`.

## 7. Vratky (rozhodnutí 6)
Tabulka `crypto_refunds`: vznikne, když `process-refund` (`manualBookingRefund`) vystaví dobropis ke krypto platbě a nastaví `refund_pending`. `amount_crypto = zaokrouhli_dolů(amount_czk / kurz_původní_platby)`, strop = součet přijatých mincí minus už vrácené. Zákazník dostane e‑mail s odkazem na stránku, kde zadá adresu (kontrola formátu + zadání dvakrát). Velín: červený odznak a karta „Vrátit 0,00123 BTC na adresu …“ → obsluha pošle z peněženky → zadá ID transakce → „Vratka odeslána“. Detail K4.

## 8. Bezpečnost
- Server zná jen veřejné klíče / adresy → peníze z něj nelze odeslat.
- `crypto_wallets` čte jen admin (RLS) a service role; veřejné RPC nikdy nevrací xpub.
- Změna peněženky ve Velínu: jen superadmin, zápis do `admin_audit_log`, okamžitý e‑mail majiteli („byla změněna adresa pro příjem BTC“) — ochrana proti podvržení adresy.
- QR kód se kreslí lokálně z matice, kterou vrátí server (žádná cizí služba typu `api.qrserver.com` — ta by mohla adresu zaměnit).
- Potvrzení platby nad 20 000 Kč vyžaduje shodu dvou nezávislých zdrojů dat (kde druhý existuje), jinak `review`.
- Tokeny: uznává se jen přenos z oficiálního kontraktu na naši adresu.

## 9. Přepínače
`feature_flags` (řádky zakládá migrace, výchozí `enabled=false`; chybějící řádek = vypnuto): `crypto_payments_web`, `crypto_payments_app`, `crypto_payments_app_ios`. Server je vynucuje (funkce `crypto-payment` odmítne vytvořit požadavek pro vypnutý kanál), web a appka podle nich možnost jen zobrazují. iPhone = `crypto_payments_app` A ZÁROVEŇ `crypto_payments_app_ios`. Zapnutá mince = řádek v `crypto_wallets` s `enabled=true` a ověřenou adresou.
