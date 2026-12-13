# P1 — Předplatné: první návrh řešení (NEPROVÁDĚT před odpověďmi majitele — viz P4)

Zadání: „MotoGo24 – systém předplatného V1.2“ (majitel, 2026-12-13). Firma není plátce DPH → všechny ceny jsou konečné, slovo DPH se nikde neuvádí (kdyby se firma plátcem stala, upraví se texty a doklady).

## 1. Tarify (výchozí hodnoty — vše nastavitelné ve Velínu, nic natvrdo v kódu)
| | START | STANDARD | PREMIUM |
|---|---|---|---|
| Měsíčně | 4 490 Kč | 7 790 Kč | 16 890 Kč |
| 12 splátek celkem | 53 880 Kč | 93 480 Kč | 202 680 Kč |
| Ročně najednou (−8 %) | 49 570 Kč | 86 002 Kč | 186 466 Kč |
| Max. délka výpůjčky | 2 dny | 4 dny | 7 dní |
| Povinná pauza | 9 dní | 9 dní | 7 dní |
| Samoobslužné pobočky | ano | ano | ano |
| Pobočky s obsluhou | ne | ne | ano |
| Budoucí rezervace | 3 | 3 | 3 |
Závazek 12 měsíců, bez zkušební doby, všechny motorky, neomezený počet výpůjček, bez poplatku za kilometry. Roční cena = `round(měsíční × 12 × (1 − sleva))`, sleva nastavitelná.

## 2. Co průzkum kódu ukázal (určuje návrh)
- **Dvě pobočky:** Mezná (`branches.type='obslužná'`) a Velké Němčice (`'samoobslužná'`). START a STANDARD tedy dnes znamenají „jen motorky z Velkých Němčic“. Pobočka rezervace = pobočka motorky (`motorcycles.branch_id`).
- **Cena nemá jedno serverové místo:** web ji počítá v RPC `create_web_booking`, appka ji počítá sama a řádek do `bookings` vkládá přímo. → Nulová cena pronájmu se musí vynutit na serveru jinak než „klient pošle 0“.
- **Rezervace za 0 Kč dnes projde jen se 100% kódem / poukazem** (`process-payment`: `isTrue100`, `floor-check.ts`, `_shared/free-verify.ts`); web navíc u nulové rezervace ověřuje kartu přes Stripe. → Potřeba větev „kryto předplatným“.
- **Rezervace jsou po dnech** (`start_date`–`end_date` včetně, překryvy po dnech; časy vyzvednutí/vrácení jsou jen doplněk). Skutečné vrácení: `returned_at` / `actual_return_date` (kiosk, Velín „Přijmout zpět“, noční automatika).
- Existuje hlídání „zákazník nemá dvě překrývající se rezervace“ (`check_user_booking_overlap`) → „nejvýš jedna motorka současně“ je už splněno.
- Neexistuje: limit budoucích rezervací, pauza, maximální délka na serveru, opakované strhávání z karty (Stripe se dnes používá jen pro jednorázové platby), zákaznický účet na webu (jen přihlášení + stránka „Upravit rezervaci“).
- Body věrnostního programu se počítají za dokončené rezervace (ne za zaplacenou částku) → výpůjčky z předplatného by je dnes přičítaly.
- V appce už existuje „klub“ = věrnostní program („Můj klub“, karta klubu) → název „MotoGo24 klub“ pro předplatné by se pletl (otázka v P4).

## 3. Základní stavební kameny
1. **Tarify** = tabulka `subscription_plans` + obecné nastavení `app_settings.subscription` (sleva za roční platbu, délka závazku, ekonomické předpoklady pro pozdější výpočty).
2. **Předplatné zákazníka** = `subscriptions` (kdo, tarif a KOPIE jeho parametrů v okamžiku koupě, platební varianta, stav, od–do, zaplaceno do) + `subscription_payments` (splátky a doklady) + `subscription_events` (historie změn).
3. **Koupě** — vždy přihlášený zákazník, vždy začíná funkcí `subscription-checkout`, která založí předplatné ve stavu „čeká na platbu“:
   - **ročně najednou** → vznikne běžná objednávka e‑shopu (`shop_orders` s vazbou na předplatné) a platí se STEJNÝMI cestami jako poukaz: karta, QR/převod (web), později kryptoměna. Po zaplacení ji aktivuje DB trigger (stejný princip jako vystavení poukazu `auto_process_voucher_order`).
   - **měsíčně** → Stripe „Subscription“ přes hostovanou stránku Stripe Checkout (karta, i Apple/Google Pay; Stripe řeší opakované strhávání, ověření bankou i opakování neúspěšných plateb). Ukončení po 12 měsících nastaví server (`cancel_at`). Výsledky chodí přes existující `webhook-receiver`.
4. **Čerpání** — zákazník rezervuje úplně standardně. Po vytvoření nezaplacené rezervace (web i appka beze změny tvorby) se zavolá RPC `apply_subscription_to_booking`: server ověří pravidla, zapíše k rezervaci vazbu na předplatné a slevu typu „předplatné“ ve výši ceny pronájmu → k úhradě zůstanou jen příplatky (přistavení, doplňky). Je‑li k úhradě 0 Kč, rezervace se rovnou potvrdí (bez ověřování karty). Původní běžná cena zůstává zapsaná (pro ekonomické vyhodnocení a pro případný převod na placenou).
5. **Hlídání pravidel** = jedna funkce `_subscription_check(...)`, kterou používá náhled ve formuláři (RPC `subscription_check_booking`), `apply_subscription_to_booking` i hlídací trigger při pozdější změně termínu/motorky. Vrací kód důvodu + údaje pro hlášku.
6. **Po vrácení** motorky trigger přepočítá pauzu podle skutečného dne vrácení a označí případné kolize dalších rezervací (zákazník dostane zprávu s řešením).
7. **Neplacení** → Stripe ohlásí neúspěšnou splátku → předplatné „pozastaveno“ → nové čerpání nejde, zákazník dostane e‑mail/push s odkazem na aktualizaci karty (Stripe zákaznický portál). Po úhradě se samo obnoví.

## 4. Přesná pravidla (návrh výkladu — potvrdit v P4)
Vše po CELÝCH DNECH (systém je denní):
- **Délka:** `end_date − start_date + 1 ≤ max. délka tarifu`.
- **Pauza:** mezi dvěma výpůjčkami z předplatného musí být aspoň `pauza` celých dnů bez motorky. Další začátek ≥ `den vrácení + pauza + 1`. Den vrácení = u dokončené skutečnost: `COALESCE(actual_return_date, returned_at)` převedené na datum v čase Prahy (POZOR: ruční „Přijmout zpět“ ve Velínu plní jen `returned_at`, kiosk obojí; chybí‑li obojí → `end_date`); dřívější vrácení pauzu uspíší, pozdější posune. U budoucí / běžící rezervace plánovaný `end_date`. Příklad START: jízda 1.–2. 5., pauza 3.–11. 5., další nejdřív 12. 5. (cyklus 11 dní — sedí se zadáním).
- Pauza platí napříč pobočkami a motorkami; **placené (běžné) výpůjčky pauzu neovlivňují** a lze je mít i během pauzy.
- **Budoucí rezervace:** nejvýš 3 nezrušené rezervace z předplatného se začátkem v budoucnu.
- **Současně jedna motorka:** stávající hlídání překryvu zákazníka.
- **Pobočka:** motorka z obslužné pobočky jen pro tarif s `staffed_branches=true`.
- **Platnost:** celý termín musí ležet uvnitř `starts_at`–`ends_at` předplatného.
- **Stav:** aktivní a zaplacené (`paid_until ≥ dnes`), ne pozastavené.
- Řidičský průkaz, věk, doklady, dostupnost motorky, uzavírky poboček — beze změny jako u běžné rezervace.
- Příplatky (přistavení, doplňková výbava…) se platí běžně; věrnostní sleva, slevové kódy a poukazy se na rezervaci z předplatného nepoužijí (ať si je zákazník nespálí na nulové ceně).

## 5. Hlášky (kódy → texty v 8 jazycích, stejné na webu i v appce)
| Kód | Text (cs) |
|---|---|
| `sub_pause` | Vaše další výpůjčka v rámci předplatného je možná od {datum}. |
| `sub_max_future` | Již máte tři aktivní budoucí rezervace. Další vytvoříte po dokončení nebo zrušení některé z nich. |
| `sub_too_long` | Váš tarif umožňuje výpůjčku nejvýše na {X} dní. Upravte prosím termín. |
| `sub_pause_between` | Mezi výpůjčkami musí být pauza nejméně {X} dní. Nejbližší možný termín je {datum}. |
| `sub_branch` | Tato pobočka není součástí vašeho tarifu. |
| `sub_moto_unavailable` | Vybraný motocykl není v požadovaném termínu dostupný. |
| `sub_payment_overdue` | Vaše předplatné je dočasně pozastaveno z důvodu neuhrazené platby. |
| `sub_card_failed` | Platbu se nepodařilo provést. Zkontrolujte nebo aktualizujte svou platební kartu. |
| `sub_ended` | Vaše předplatné již není aktivní. |
| `sub_outside_validity` | Vybraný termín přesahuje dobu platnosti vašeho předplatného. |
| `sub_conflict` | Vybraný termín není slučitelný s některou z vašich již vytvořených rezervací. |
U každého zamítnutí nabídka: **„Pokračovat za běžnou cenu {cena} Kč“** (výslovné potvrzení) — rezervace pak vznikne jako obyčejná placená. Žádné pouze zašedlé tlačítko bez vysvětlení.

## 6. Stavy předplatného
`pending` (čeká na první platbu; po 7 dnech bez platby zaniká) → `active` → `suspended` (neuhrazená splátka) ↔ `active` → `ended` (po 12 měsících) / `cancelled` (zásah obsluhy, odstoupení). Jeden zákazník smí mít nejvýš jedno předplatné ve stavu `pending/active/suspended`.

## 7. Přepínače
`feature_flags`: `subscription_web`, `subscription_app`, `subscription_app_ios` (výchozí vypnuto). Vypnuto = žádná nabídka ani stránka; STÁVAJÍCÍ předplatitelé čerpají dál (přepínač skrývá jen prodej).

## 8. Fáze provedení (po schválení)
P‑1 SQL návrh (text majiteli) · P‑2 edge + Stripe + doklady + e‑maily (nečinné bez SQL) · P‑3 Velín (tarify, předplatitelé, zásahy, odznaky) · P‑4 web (stránka, koupě, čerpání ve formuláři) · P‑5 appka (tlačítko na Domů, e‑shop, obrazovka, čerpání, „Moje předplatné“) · P‑6 zkoušky se Stripe v testovacím režimu + ostrý test · zapnutí. Krypto u roční platby funguje samo, jakmile je hotová část K (objednávka e‑shopu).
