# P1 — MotoGo24 Předplatné: závazný návrh (po rozhodnutích majitele 2026-12-13)

Zadání: „MotoGo24 – systém předplatného V1.2“ + odpovědi majitele z 13. 12. 2026. Firma není plátce DPH → slovo DPH se nikde neuvádí. Název služby: **MotoGo24 Předplatné** (slovo „klub“ zůstává věrnostnímu programu).

## 1. Tarify (výchozí hodnoty — vše nastavitelné ve Velínu, nic natvrdo v kódu)
| | START | STANDARD | PREMIUM |
|---|---|---|---|
| Měsíčně (12 splátek kartou) | 4 490 Kč | 7 790 Kč | 16 890 Kč |
| 12 splátek celkem | 53 880 Kč | 93 480 Kč | 202 680 Kč |
| Ročně najednou (−8 %) | 49 570 Kč | 86 002 Kč | 186 466 Kč |
| Nejdelší výpůjčka | 2 dny | 4 dny | 7 dní |
| Povinná pauza | 9 dní | 9 dní | 7 dní |
| Samoobslužné pobočky | ano | ano | ano |
| Pobočky s obsluhou | ne | ne | ano |
| Přistavení na adresu — cena za km (běžně 40 Kč) | 30 Kč | 20 Kč | 10 Kč |
| Budoucí rezervace / motorek současně | 3 / 1 | 3 / 1 | 3 / 1 |
Roční cena = `round(měsíční × 12 × (1 − sleva))`. Všechny motorky (dle řidičského oprávnění), neomezený počet výpůjček, bez limitu kilometrů.

## 2. Rozhodnutí majitele (R1–R19) — NEMĚNIT bez jeho pokynu
R1 Platí se celých 12 měsíců bez ohledu na zimní uzavírku (říct na stránce i ve smlouvě naplno). · R2 **Samo se obnovuje, minimální doba 1 rok** — vždy o dalších 12 měsíců; při platbě kartou se další období strhne AUTOMATICKY i u roční platby; obnovení nastává ZAPLACENÍM první platby nového období — neprojde‑li, smlouva po 3 dnech končí bez dluhu (§6; potvrdit s advokátem). · R3 Nevyužitá rezervace: pauza běží, jako by jel — žádný jiný postih. · R4 Pauza po celých dnech. · R5 Neplacení: upomínky → do 30 dnů po splatnosti vše běží → 3. upomínka + pozastavení → dalších 30 dnů na úhradu → zesplatnění zbytku roku; vymáhání ručně (§7). · R6 **U výpůjčky z předplatného se neplatí nic navíc**: nájem i výbava řidiče a spolujezdce zdarma; **přistavení na adresu se slevou podle tarifu** — 30 / 20 / 10 Kč za km místo běžných 40 Kč (§5). · R7 Věrnostní body se z těchto výpůjček nepočítají. · R8 Ověření karty u nulové rezervace se nevyžaduje. · R9 Roční platba: karta, převod / QR, kryptoměna. Měsíční: jen karta. · R10 Koupit smí každý přihlášený zákazník 18+. · R11 **Úpravy rezervací z předplatného plně dostupné** na webu i v appce, vždy podle běžných podmínek A pravidel tarifu, bez možnosti obejití. · R12 **Správa předplatného samoobslužně**: appka Profil → „Spravovat předplatné“, web v úpravách rezervací po přihlášení; odstoupení do 14 dnů, přechod na vyšší tarif kdykoli, nižší až od dalšího období. · R13 Bez darování, jedno předplatné na účet, nepřenosné. · R14 Samostatné výpůjčky výbavy do předplatného nepatří. · R15 Nové pobočky se řadí podle typu (chystá se dalších 5, celkem ~35 motorek → strop počtu předplatných zatím NE; nechat jen vypnuté nastavení). · R16 Bez kalkulačky úspory; místo ní srovnání tarifů a informační leták (P7). · R17 Zákazník dostane e‑mailem smlouvu (P5) a potvrzení s fakturou (P6). · R18 K jednotlivým rezervacím chodí standardní e‑maily a smlouvy, jen s cenou 0 Kč. · R19 Bez DPH. · R20 Zaškrtnutí „chci čerpat hned“ je NEPOVINNÉ: bez něj je první jízda možná nejdříve po 14 dnech od zaplacení (§8). · R21 Řídit smí jen předplatitel. · R22 Sleva na dopravu jen po České republice. · R23 Předplatitel si smí objednat dopravu i ze samoobslužných poboček (jinak nelze). · R24 Sleva na dopravu platí pro VŠECHNY výpůjčky předplatitele, i běžně placené. · R25 Během prvních 14 dnů bez „chci čerpat hned“ se nejezdí, ale rezervace na 15. den a později (až 3) lze vytvářet hned. · R26 Časová osa neplacení (30 + 30 dnů, pak vymáhání celého roku) platí pro měsíční splátky uvnitř období. · R28 Vše musí jít samoobslužně na webu i v appce — žádná cesta nekončí „zavolejte nám“ (P10). · R27 Přistavení ze samoobslužné pobočky: obsluha vydá motorku a výbavu na kiosku kódy rezervace a protokol tam předvyplní; rezervace se aktivuje až podpisem zákazníka ve Velínu jako na pobočce s obsluhou (P9b).

## 3. Co průzkum kódu ukázal (určuje návrh)
- Pobočky: Mezná (`branches.type='obslužná'`), Velké Němčice (`'samoobslužná'`); pobočka rezervace = pobočka motorky.
- `bookings.start_date/end_date` jsou `timestamptz`; den = datum v čase Prahy; délka = `end − start + 1`.
- Cena nemá jedno serverové místo: web `create_web_booking`, appka vkládá řádek sama (`payment_screen.dart` `_createDraftBooking`). Cenu pronájmu systém nikde neukládá zvlášť (`total_price` = součet; pronájem = `total − delivery_fee − extras_price`).
- Výbava ŘIDIČE (helma, bunda, kalhoty, rukavice) je zdarma už dnes. Placené doplňky (`accessory_types`, řádky `booking_extras`): boty řidiče 290, výbava spolujezdce 690, boty spolujezdce 290 Kč / rezervace. Přistavení 1 000 Kč + 40 Kč/km (appka `delivery_fee`, web jako řádek `booking_extras`).
- **Úpravy rezervace vedou mnoha cestami a všechny přeceňují podle ceníku:** RPC `apply_booking_changes` → `_apply_booking_changes_core`, `reschedule_booking_free`, `shorten_booking_with_refund`, `split_booking_moto_swap` (dělí rezervaci na dvě), `update_booking_gear`; `process-payment` typ `extension` (+ `_shared/extension-apply*.ts` zapisuje jako služba); appka při nulovém / záporném rozdílu zapisuje `bookings` PŘÍMO (`reservation_edit_screen.dart` ~1164); web má také přímé zápisy. Hlídací trigger `_trg_guard_customer_booking_pricing` nezaplacenou rezervaci nehlídá vůbec a u zaplacené nekontroluje `total_price`. → Předplatné potřebuje VLASTNÍ pojistku na úrovni tabulky a vlastní cestu úprav (P2 §4).
- Slevy (`booking_discounts`, `discount_amount`) mají složitou navazující logiku (přepočty, doklady po řádcích, uplatnění při zaplacení) → předplatné se do slev NEZAPISUJE.
- Nevyzvednutá rezervace zůstává `reserved` (denní přehled `report_unpicked_bookings`).
- Stripe se dnes používá jen pro jednorázové platby; opakované strhávání je novinka.
- Část živých funkcí je definována jen ve `supabase/functions/migrations/` — poslední definici hledej v OBOU složkách.

## 4. Jak to funguje (stavební kameny)
1. **Tarify** `subscription_plans` + nastavení `app_settings.subscription`.
2. **Předplatné** `subscriptions` (KOPIE parametrů tarifu v okamžiku koupě / obnovení / upgradu) + `subscription_payments` + `subscription_events` + `subscription_debts`.
3. **Koupě** (přihlášený, 18+, souhlasy): kartou (měsíčně i ročně) = Stripe Subscription přes hostovanou stránku s intervalem měsíc / rok → `webhook-receiver` (uložená karta slouží i k automatickému obnovení); ročně převodem / QR / kryptem = objednávka e‑shopu s vazbou na předplatné → aktivuje trigger po zaplacení.
4. **Výpůjčka z předplatného** = běžná rezervace s `bookings.subscription_id` (+ `subscription_list_price` = běžná cena pro statistiku). Vzniká standardním postupem; hned po vytvoření nezaplacené rezervace klient zavolá `apply_subscription_to_booking` → server ověří pravidla, vynuluje pronájem, doplňky i všechny slevy, přistavení přepočte sazbou tarifu a zapíše vazbu. Celkem 0 Kč → rovnou potvrzeno způsobem platby `subscription` (bez karty); s přistavením běžná platba jen za přistavení. Vazbu smí nastavit JEN tato funkce.
5. **Jedna funkce pravidel** `_subscription_check` pro náhled, vytvoření, každou úpravu i pojistný trigger.
6. **Úpravy** rezervace z předplatného jdou vlastní funkcí `subscription_change_booking`; všechny staré cesty úprav rezervaci s předplatným předají jí, nebo odmítnou (P2 §4).
7. **Denní úloha** řeší upomínky, pozastavení, zesplatnění, obnovení a kolize.

## 5. Pravidla čerpání (přesně)
Výpůjčky z předplatného zákazníka = jeho rezervace se `subscription_id` ve stavu `pending / reserved / active / completed` + zrušené s příznakem „počítá se do pauzy“.
- **Délka:** `E − S + 1 ≤ max_rental_days`. Rezervace spojené výměnou motorky (`continues_booking_id`) se pro všechna pravidla berou jako JEDNA výpůjčka (P10 §2).
- **Pauza:** pro každou jinou výpůjčku `b` musí platit `S ≥ vrácení(b) + pauza + 1` NEBO `začátek(b) ≥ E + pauza + 1`. `vrácení(b)`: dokončená = datum (Praha) z `COALESCE(actual_return_date, returned_at)` — ruční „Přijmout zpět“ ve Velínu plní jen `returned_at`; dokončená noční automatikou bez skutečného vrácení = `end_date`; ostatní = plánovaný `end_date`. Příklad START: jízda 1.–2. 5. → další nejdřív 12. 5.
- **Nevyužitá (R3):** nevyzvednutá rezervace se počítá plánovaným koncem; zrušení méně než 48 h před začátkem nastaví „počítá se do pauzy“.
- **Budoucí rezervace:** nejvýš `max_future_bookings` výpůjček z předplatného se začátkem po dnešku.
- **Jedna motorka současně:** stávající `check_user_booking_overlap`.
- **Pobočka:** motorka z pobočky `obslužná` jen s `staffed_branches`.
- **Platnost:** `S ≥ starts_at` a `E ≤ ends_at`; se zapnutým obnovením smí výpůjčka ležet i v dalším období (nejvýš 60 dní za koncem, podmíněně zaplacením obnovení — P10 §3).
- **Stav:** jen `active` (po splatnosti do 30 dnů je stále `active`).
- **Začátek čerpání (R20):** výpůjčka smí začít nejdříve dnem `usable_from` — se souhlasem „chci čerpat hned“ den aktivace, bez něj 15. den od uzavření smlouvy (kód `sub_not_started`); souhlas lze dát i dodatečně ve správě předplatného. Rezervace lze vytvářet hned po koupi (až 3 dopředu), jen jejich začátek nesmí být před `usable_from`.
- Placená (běžná) výpůjčka pauzu neovlivňuje a jde i během pauzy.
- Ostatní beze změny: doklady, řidičské oprávnění, dostupnost, uzavírky.
- Nesplní‑li termín pravidla → hláška s důvodem + „Pokračovat za běžnou cenu“ (běžná rezervace bez vazby na předplatné).
- **Zdarma (R6):** pronájem + všechny doplňky výbavy (`booking_extras` z `accessory_types`). **Přistavení na adresu se platí se slevou tarifu:** cena za km z kopie tarifu (`delivery_km_rate`: START 30, STANDARD 20, PREMIUM 10; běžně 40), základní poplatek zůstává běžný (1 000 Kč), pokud tarif nemá vlastní `delivery_base_fee` (předpoklad — P4 §2). Sleva platí pro VŠECHNY výpůjčky předplatitele (i běžně placené), jen po České republice, a předplatitel si smí objednat dopravu i ze samoobslužné pobočky — celé řešení v `P9`. Slevové kódy, poukazy, věrnostní sleva ani sleva za pozdní vyzvednutí se nepoužijí.

## 6. Trvání a obnovení (R2)
- Období = 12 měsíců od aktivace. `auto_renew` výchozí zapnuto; zákazník ho vypne / zapne kdykoli do posledního dne období.
- 30 a 7 dní před koncem e‑mail s cenou dalšího období (ceník v den prvního upozornění) a volbou tarifu pro další období (i nižšího — jediná cesta k downgradu). Bez včas odeslaného prvního upozornění se neobnovuje.
- Platba kartou (měsíční i roční): Stripe běží dál — u měsíční pokračují splátky, u roční se první den nového období **automaticky strhne cena dalšího roku** (rozhodnutí majitele: „jako každé jiné předplatné“). Začíná nové 12měsíční období s novou kopií parametrů. Vypnuté obnovení = Stripe skončí koncem období. **Obnovení nastává až úspěšným stržením první platby nového období** (roční ceny; u měsíční platby první splátky nového období — to druhé je předpoklad autora, P4 §2): neprojde‑li, zkouší se 3 dny (upozornění, možnost změnit kartu nebo přejít na měsíční platbu) a pak smlouva KONČÍ bez dluhu (rozhodnutí majitele: „platba je předem“). Časová osa §7 platí jen pro splátky UVNITŘ běžícího období.
- Roční platba převodem / kryptem (kartu nemáme): 30 dní předem výzva k úhradě dalšího roku (QR / krypto / karta); zaplaceno → obnoveno, nezaplaceno do konce období → končí bez dluhu.

## 7. Neplacení splátek (R5) — časová osa (dny nastavitelné)
| Den | Co se stane |
|---|---|
| 0 | splátka neprošla → 1. upomínka (e‑mail + oznámení), Stripe zkouší znovu; čerpání běží |
| 10 | 2. upomínka |
| 30 | 3. upomínka + **pozastavení**: nové výpůjčky z předplatného nejdou; budoucí se ruší 24 h před začátkem, není‑li uhrazeno |
| 53 | poslední výzva |
| 60 | **zesplatnění**: všechny zbývající splátky do konce období splatné do 15 dnů; pohledávka do Velínu; Stripe se zastaví; vymáhání ručně |
Úhrada všeho dlužného kdykoli → čerpání se obnoví (po zesplatnění až do konce období).

## 8. Změna tarifu a odstoupení (R12)
- **Vyšší tarif kdykoli:** účinné zaplacením doplatku (poměrně podle dnů do konce období; u splátek poměrný rozdíl za zbytek zaplaceného měsíce + vyšší splátka od příště). Období se nemění. Vystaví se dodatek.
- **Nižší tarif:** jen volbou pro další období.
- **Odstoupení do 14 dnů:** samoobslužně; dal‑li zákazník souhlas „chci čerpat hned“, zaplatí poměrnou část podle dnů od souhlasu (probíhá‑li výpůjčka, do dne vrácení), jinak se vrací vše; vrací se stejnou cestou (karta přes Stripe, převod na účet, krypto ručně) — vratky se objeví v jednotném přehledu vratek (K4). Budoucí výpůjčky z předplatného se ruší.

## 9. Stavy
`pending` (čeká na první platbu, po 7 dnech zaniká) → `active` → `suspended` → `defaulted` (zesplatněno) → zpět `active` po úhradě; konec `ended` (bez obnovení) / `cancelled` (odstoupení, zásah obsluhy). Po splatnosti do 30 dnů = stále `active` + `overdue_since`.

## 10. Přepínače a verze
`feature_flags`: `subscription_web`, `subscription_app`, `subscription_app_ios` (výchozí vypnuto; vypnutí skryje jen prodej, stávající předplatitelé čerpají dál). Před zapnutím zvednout povinnou verzi appky na 5.0.5 (`Motogo-app-main/POVINNE_AKTUALIZACE.md`) — starší appka rezervaci z předplatného neumí upravit.

## 11. Co první verze vědomě NEUMÍ (říct majiteli)
1. Prodloužení nad limit tarifu jako „dny navíc za běžnou cenu“ — systém nabídne přechod na vyšší tarif; placené dny navíc jsou připravené jako volitelná fáze P‑E a dělají se jen po výslovném „ano“ majitele (P10 §4).
2. Předplatné pro firmy, darování, více předplatných na účet.
Vše ostatní jde samoobslužně (R28): výměna motorky i na část výpůjčky, změna místa a přistavení, rezervace do dalšího období — viz P10.
