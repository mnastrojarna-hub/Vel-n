# Návrhy SQL `20261219a–g` — co dělají a jak dopadla zkouška

Návrhy NEPATŘÍ do `supabase/migrations/`, dokud majitel neřekne „ano“. Pořadí je závazné (b–g potřebují a).
Žádný návrh neobsahuje `BEGIN` / `COMMIT`, neupravuje existující soubor migrace a je idempotentní.

| Soubor | Co dělá | Po nasazení |
|---|---|---|
| `20261219a_payment_hold_setting.sql` | Přepínače `bank_payments_app(_ios)`, `checkout_parity_web/app/app_ios` (vypnuté); `_pay_hold_minutes()` — jedna lhůta z `app_settings.payment_hold`, bez nastavení dnešní lhůty; veřejné `get_payment_capabilities(p_source)`; `admin_set_payment_hold()` pro Velín | nic se nemění |
| `20261219b_booking_pay_window.sql` | Sloupec `bookings.pay_hold_until` + strážce (zákazník ho nezapíše); `booking_pay_window()` — appka si vyžádá / přečte okno; `set_booking_qr_payment(uuid, p_app)` — QR i pro rezervaci z appky, lhůta z nastavení | dnešní volání fungují stejně |
| `20261219c_auto_cancel_unified_hold.sql` | `auto_cancel_expired_pending`: lhůta z nastavení, respektuje vyžádané okno, důvod zrušení se skutečnou lhůtou, bez dvojího e-mailu | chová se jako dnes |
| `20261219d_abandoned_email_app.sql` | `send_abandoned_booking_emails`: i rezervace z appky s vyžádaným oknem, odkaz do appky, `expires_at` v těle; doplněn `search_path` | web beze změny |
| `20261219e_bank_request_hold_owner.sql` | `create_bank_payment_request`: s nastavením vždy jednotná lhůta; `cancel_bank_payment_request`: zruší i vlastník objednávky | lhůty dnešní |
| `20261219f_billing_company.sql` | `get_my_billing_company`, `set_my_billing_company`, `set_shop_order_company`; nabídka předplatného vrací `company_invoice` a `pay_capabilities` | `company_invoice: false` |
| `20261219g_shop_codes_vouchers.sql` | Dárkový poukaz v e-shopu a kód u koupě poukazu v appce (`create_shop_order`, úprava na místě), `quote_shop_discount` + `set_shop_order_codes` pro web, uplatnění poukazu při zaplacení (`vouchers.redeemed_order_id`) | dnešní chování |

## Zkouška

Místní PostgreSQL, kopie živého schématu (`mg_live_d`) + všechny migrace z větve vč. `20261218a–e` (54 migrací,
0 varování) + testovací data agentů. Na čisté kopii:

1. **Každý návrh aplikován dvakrát po sobě** (`psql -1 -v ON_ERROR_STOP=1`): 14 běhů, 0 chyb (podruhé jen
   oznámení „už existuje, přeskakuji“).
2. **`zkouska_20261219.sql`** (každý blok končí `ROLLBACK`): **59 kontrol, 59 PASS, 0 FAIL.**

| Blok | Co ověřuje | Výsledek |
|---|---|---|
| T1 (3) | interní funkce nemají právo pro `anon` / `authenticated`; RPC pro přihlášené nemají `anon`; `set_booking_qr_payment` existuje v jediné verzi | PASS |
| T2 (8) | po nasazení nečinné: lhůty 240 / 60 / 10080 / 30; appka bez převodu; nabídka předplatného `company_invoice:false`; QR pro appku odmítnuto i s `p_app`; okno se nevyžádá; cron ruší appku po 30 min a web QR po 4 h s dnešním textem | PASS |
| T3 (20) | nastavení 180 (mimo rozsah odmítnuto); přepínač appky zvlášť od iOS; okno: cizí zákazník `forbidden`, vlastník 180 min, zákazník sloupec nepřepíše; cron okno drží; e-mail „nedokončená“ z appky s odkazem `https://motogo24.cz/app/reservations?pay=<id>` a `expires_at`, web beze změny; QR pro appku (VS, 180 min, `due_hours 3`), bez `p_app` odmítnuto; po okně zrušeno „do 3 hodin“ + storno e-mail; web QR zrušen po 3 h; požadavek na převod 180 min i při poslané konstantě 10080 | PASS |
| T4 (2) | bez nastavení: parametr lhůty jako dosud, bez parametru 60 min | PASS |
| T5 (7) | firemní údaje: špatné IČO, zápis s očištěním mezer, prázdné nepřepisuje, smazání, nepřihlášený; `company_invoice` jen pro zapnutý kanál | PASS |
| T6 (10) | appka bez přepínače = dnešní odmítnutí i dnešní text; s přepínačem: poukazem poukaz ne, kód u koupě poukazu, uplatněný poukaz odmítnut, poukaz + kód pokryjí objednávku → potvrzeno hned, poukaz `redeemed` s vazbou na objednávku, kód započítán | PASS |
| T7 (9) | web: náhled a zápis kódů na objednávku (10 % + poukaz 2 000 Kč z 2 599 Kč → 339 Kč), poukaz držený nezaplacenou objednávkou (`voucher_in_use`), uplatnění až při zaplacení, zaplacenou objednávku nejde měnit, firemní údaje na objednávce | PASS |

## Co zkouška nepokrývá

- Edge funkce (fáze 2 — neexistují): skutečné volání `qr-payment` z appky, e-maily, texty lhůt.
- Souběh dvou objednávek se stejným poukazem v témže okamžiku (zámek řádku poukazu je v `_web_voucher_in_use`,
  zkoušeno jen postupně).
- Živá data: místní kopie nemá produkty e-shopu ani všechny šablony e-mailů (testy si produkt zakládají).
- Úprava `create_shop_order` a `get_subscription_offer` „na místě“ hledá přesné znění funkce — když se živé znění
  liší od větve, návrh skončí chybou (nic nezmění) a je potřeba ho srovnat.

Dočasné databáze (`sjp_base`, `sjp_t`) byly po zkoušce smazány.
