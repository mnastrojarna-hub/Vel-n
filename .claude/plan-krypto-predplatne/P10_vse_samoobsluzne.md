# P10 — Vše samoobslužně (web i appka)

**Rozhodnutí majitele 2026-12-13 (šesté kolo) — R28:** „Chci, aby všechno šlo v samoobsluze, jak na webu, tak v aplikaci. Nechci řešit na vrcholu sezóny telefonáty.“ Ruší se předpoklad „úprava dopravy u rezervace se slevou jen přes obsluhu“.

**Závazná zásada:** žádná cesta zákazníka nesmí skončit textem „zavolejte / napište nám“. Každé zamítnutí = důvod + tlačítko na další samoobslužný krok. Kódy `sub_change_via_support` a `sub_swap_via_support` se RUŠÍ. Tento soubor má přednost před staršími formulacemi v P1–P9, kde by si odporovaly.

## 1. Úprava místa / přistavení i odvozu samoobslužně (všechny rezervace s podmínkami předplatitele)
Platí pro OBĚ strany — přistavení (převzetí) i odvoz (vrácení) — a pro dopravu přidanou později (sleva se uplatní i na ni). Potvrzeno majitelem 2026-12-13.
### 1.1 Proč to dnes nejde samo
Podlaha ceny `_delivery_fee_floor(lat, lng, tolerance)` (`20261001d_location_change_fee_guard.sql:64`) má natvrdo 1 000 Kč + 40 Kč/km od Mezné a volá ji pojistka `_delivery_guard_violation` (`20261001e`) i jádro úprav (`20261023e_refund_unify_c_core.sql:396–447`, celkem ~12 míst). U zlevněné dopravy (30/20/10 Kč) nebo u motorky z jiné pobočky by pojistka poctivou úpravu odmítla.
### 1.2 Řešení: podmínky dopravy nese rezervace, podlaha je čte z kontextu
- **Sloupce rezervace** (zapisuje jen server; přidat mezi hlídané sloupce pojistky P2 §3 bod 2): `delivery_km_rate numeric`, `delivery_base_fee numeric`, `delivery_origin_branch_id uuid` — všechny NULL = dnešní podmínky (40 Kč, 1 000 Kč, Mezná).
- **Přiznání podmínek** — `apply_subscriber_delivery(p_booking_id)` (P9 §2) rozšířit: (a) nezaplacená `pending` rezervace s dopravou → přepočet ceny jako dosud + zápis podmínek; (b) rezervace `pending / reserved / active` aktivního předplatitele BEZ jakékoli dopravy → jen zápis podmínek (cena se nemění), aby později přidaná doprava dostala slevu; (c) rezervace, která už má dopravu zaplacenou za běžnou cenu → nic (zůstává běžná cena; žádné zpětné slevy ani vratky). Podmínky se zapisují jednou a dál se nemění (ani když předplatné skončí). `delivery_origin_branch_id` = pobočka motorky, jen když je zapnutá část B (P9b) a pobočka má souřadnice; jinak NULL.
- **`_delivery_fee_floor` — stejná signatura, tělo čte transakční kontext** (`current_setting('motogo.dlv_rate' | 'motogo.dlv_base' | 'motogo.dlv_olat' | 'motogo.dlv_olng', true)`; chybí / prázdné → 40, 1000, 49.3464, 15.2119). Z `IMMUTABLE` se stane `STABLE` (ověř, že ji nepoužívá index ani generovaný sloupec). **Těla jádra ani pojistky se nemění.** Důkaz shody: bez kontextu musí nová funkce vracet na 1 000 náhodných bodech a tolerancích 0 a 2 přesně totéž co stará.
- **Kdo kontext nastavuje** (pomocník `_delivery_ctx_set(booking)` — vždy zapíše všechny čtyři hodnoty, i výchozí, aby se kontext nepřenesl z jiné rezervace v téže transakci): (1) nový trigger `trg_aa_delivery_ctx` BEFORE UPDATE na `bookings` (abecedně před `trg_guard_booking_delivery`; jen nastaví kontext z `NEW`, řádek nemění); (2) obal `apply_booking_changes` a `apply_booking_change_light` před voláním jádra (jeden řádek na začátku, tělo jinak beze změny); (3) `check_booking_delivery_change` (kontrola před platbou z appky) — jeden řádek na začátku, nebo nový obal a volání z `process-payment` s návratem ke starému názvu, dokud SQL není nasazené.
- **Klienti** (web `js/pages-upravit-rezervaci*.js` přes obal nad `MG._calcDeliveryFee`; appka `reservations/reservation_edit_price_calc.dart:230–240` a `PriceCalculator` — parametry sazba / základ / výchozí bod, výchozí dnešní): při otevření úpravy zavolají `apply_subscriber_delivery` (přizná podmínky, má‑li nárok), cenu strany počítají z podmínek REZERVACE a ukážou „sleva pro předplatitele“. Text „Změnu přistavení s vámi rádi vyřešíme“ se nepoužije nikde.
- Doplatek / vratka za změnu místa jdou dnešními cestami beze změny (web: jádro → platba → webhook; appka: přímý zápis při rozdílu ≤ 0 + `process-refund`, jinak `process-payment` typ `extension`).
### 1.3 Výpůjčka z předplatného (má `subscription_id`)
- Změna místa / přistavení je POVOLENÁ samoobslužně. Obal `apply_booking_changes`: požadavek jen na místo → nastavit kontext a pustit do jádra jako u běžné rezervace (půjčovné 0 se nemění — ověř čtením jádra a zkouškou, že změna jen místa nepřepočítá slevy ani půjčovné); požadavek na termín / motorku → `subscription_change_booking`; obojí najednou → kód `sub_two_steps` a klient provede dva kroky za sebou (nejdřív termín zdarma, pak místo s případným doplatkem).
- **Pojistka předplatného (P2 §3 bod 3) — výjimka „jen doprava“:** zápis bez příznaku projde, když se nemění termín, motorka, `extras_price` ani slevy a platí `Δtotal_price = Δdelivery_fee + Δcard_rounding`. Správnost poplatku hlídá stávající pojistka dopravy (s kontextem).
- `process-payment` typ `extension` u výpůjčky z předplatného: POVOLIT, když změna obsahuje jen místo / přistavení; s termínem nebo motorkou odmítnout `sub_no_payment_needed` (nahrazuje P2b §3 bod 4).

## 2. Výměna motorky na část výpůjčky (dnešní „rozdělení rezervace“)
Dnešní `split_booking_moto_swap` (`20261112a03_swap_card_rounding.sql`) zkrátí rezervaci A a založí navazující B (`continues_booking_id`), ceny bere z ceníku — pro předplatné nepoužitelné, proto vlastní funkce (originál se nemění, jen dostane na začátek předání):
- **`subscription_swap_moto(p_booking_id, p_new_moto_id, p_swap_date, p_swap_time, p_dry_run)`** — vlastník nebo admin. Výměna od prvního dne nevyzvednuté rezervace = `subscription_change_booking`. Jinak rozdělení: stejné kontroly jako originál (stav, den v rozsahu, `already_split`, řidičské oprávnění, dostupnost, vozík) + nová motorka musí vyhovět tarifu (`_subscription_check` pro B). Zápis s příznakem: A zkrátit; B vložit se stejnými poli jako originál, ale `total_price = 0`, `payment_status = 'paid'`, `subscription_id`, `subscription_list_price` (ceník B), doprava zůstává na A; `subscription_list_price` A snížit o odebrané dny. Navazující kroky (historie, kódy, e‑maily, dokumenty) STEJNĚ jako originál. Návrat ve tvaru originálu s `net = 0` → klienti nic neplatí.
- **Řetěz = jedna výpůjčka:** `_subscription_check` bere rezervace spojené přes `continues_booking_id` jako jednu výpůjčku (délka = součet, pauza od vrácení poslední části, do počtu budoucích se počítá jednou). Výměna je za 0 Kč, dokud součet dnů nepřekročí limit tarifu (příklad majitele: START — 1 den jedna motorka, vrátí, 2. den jiná motorka = 2 dny, v pořádku); nad limit platí §4 (dny navíc za běžnou cenu).

## 3. Rezervace do dalšího období
- Se zapnutým obnovením (`auto_renew`, stav `active`, bez dluhu po splatnosti) smí výpůjčka ležet i za koncem období, nejvýš `renewal_booking_days` (výchozí 60) po `ends_at`. Posuzuje se podle tarifu, který bude platit po obnovení (`next_plan_code`, jinak dnešní).
- Tyto rezervace jsou podmíněné zaplacením dalšího období: zákazník to vidí u rezervace („platí po obnovení předplatného dne …“). Vypíná‑li obnovení, ukáže se seznam dotčených rezervací a potvrzením se zdarma zruší. Neprojde‑li stržení, v upozornění je seznam ohrožených rezervací; nezaplacená rezervace se ruší 24 h před začátkem (`dunning.cancel_booking_hours_before`), zbylé při ukončení smlouvy — vždy zdarma, s e‑mailem a bez započtení do pauzy.
- Při obnovení se rezervace nového období ověří proti novým parametrům; nevyhovující → stávající postup `subscription_conflict` (P2).

## 4. Prodloužení nad limit tarifu (majitel 2026-12-13: „pokud chce den navíc, tak si ho normálně zaplatí“)
- **PRIMÁRNÍ cesta = dny navíc za běžnou cenu** (povinná součást, fáze P‑E): zákazník v úpravě rezervace na webu i v appce prodlouží konec, dny nad limit tarifu si doplatí — jen když je motorka volná (dnešní kontrola dostupnosti). Druhá možnost ve stejné hlášce: „Přejít na vyšší tarif“ (když by vyšší tarif délku dovolil; upgrade je samoobslužný a platí hned). U nové rezervace nad limit totéž: dny do limitu zdarma, zbytek za běžnou cenu, nebo vyšší tarif, nebo celá za běžnou cenu.
- **Provedení:** Prodloužení konce nad limit → cena = ceník za dny navíc (`_moto_dayprice_sum`, bez slev a věrnosti), platba kartou dnešní cestou `extension`; zápis po zaplacení přes `subscription_change_booking(…, p_paid, p_payment_ref)` (služba): `end_date`, `total_price += částka`, nové sloupce `subscription_extra_days`, `subscription_extra_paid`. Limit délky se počítá jen z dnů zdarma; pauza od skutečného vrácení; kolize s další výpůjčkou z předplatného → zamítnout s výzvou ji nejdřív posunout. Zkrácení: nejdřív se odebírají placené dny, vratka podle pravidel zkrácení běžné rezervace (před návrhem přečíst `shorten_booking_with_refund` a pravidlo předložit majiteli).

## 4a. Výjimka: předávací protokol u přistavení
Podepisuje se JEN ve Velínu při předání (rozhodnutí majitele 2026-12-13, P9b §3) — ne v appce, ne na webu. Obsluha je u předání osobně, takže to žádné telefonáty nevyvolá. Podpis protokolu na webu se nezavádí.

## 5. Zamítnutí → vysvětlení + další krok (doplňuje tabulku P3 §0)
**Povinné u KAŽDÉ hlášky (majitel 2026-12-13):** (1) PROČ to nejde, srozumitelně a s konkrétními údaji (datum, počet dní, tarif); (2) JAK postupovat; (3) tlačítko na další krok A vždy tlačítko „Zpět“. U `sub_too_long` je prvním tlačítkem „Doplatit {n} dní za {cena} Kč“.
| Kód | Tlačítko / krok |
|---|---|
| `sub_pause`, `sub_pause_between` | „Rezervovat od {datum}“ (předvyplní nejbližší možný termín) · „Pokračovat za běžnou cenu“ |
| `sub_max_future` | „Moje rezervace“ |
| `sub_too_long` | „Doplatit {n} dní za {cena} Kč“ · „Přejít na vyšší tarif“ · „Zpět“ |
| `sub_branch` | „Přejít na tarif s touto pobočkou“ · „Pokračovat za běžnou cenu“ |
| `sub_moto_unavailable`, `sub_conflict` | výběr jiného termínu / motorky |
| `sub_payment_overdue`, `sub_card_failed` | „Zaplatit“ / „Změnit kartu“ |
| `sub_not_started` | „Začít čerpat hned“ |
| `sub_outside_validity` | „Zapnout obnovení“ / „Obnovit předplatné“ |
| `sub_ended` | „Koupit předplatné“ · „Pokračovat za běžnou cenu“ |
| `sub_two_steps` | klient provede oba kroky sám; zákazník nic neřeší |
| `self_service_no_delivery`, adresa mimo ČR | vysvětlení + volba převzetí na pobočce |
Kontakt na obsluhu smí být jen v patičce stránky jako dnes, nikdy jako jediná možnost.

## 6. Zkoušky (doplnit do protokolu P8)
1. Běžně placená rezervace předplatitele: přidat, přesunout a odebrat přistavení na webu i v appce → cena podle sazby tarifu, doplatek i vratka správně, pojistka nic neodmítne. 2. Totéž u výpůjčky z předplatného (platí se jen doprava). 3. Rezervace bez dopravy založená před koupí předplatného → po otevření úpravy má podmínky a přidané přistavení je se slevou; rezervace s už zaplacenou běžnou dopravou zůstává na 40 Kč. 4. Ne‑předplatitel: úprava místa bit po bitu jako dnes (ceny, vratky; sada příkladů z incidentů 10/2026 v hlavičkách `20261001d` a `20261001e`). 5. Podlaha bez kontextu = stará funkce (1 000 bodů). 6. Dvě rezervace upravené v jedné transakci s různými podmínkami → každá svou podlahu. 7. Starší appka (5.0.4) u rezervace se slevou: úprava buď projde správně, nebo skončí srozumitelnou chybou — nikdy špatnou cenou. 8. Výměna motorky uprostřed výpůjčky z předplatného: 0 Kč, pauza se počítá od konce druhé části, motorka mimo tarif odmítnuta. 9. Rezervace do dalšího období: vytvoření, vypnutí obnovení (seznam + zrušení), neúspěšné stržení (zrušení 24 h před začátkem), úspěšné obnovení. 10. Žádná hláška v češtině ani překladech neobsahuje výzvu volat / psát (prohledat texty webu i appky).

## 7. Rizika
| Riziko | Ošetření |
|---|---|
| Zásah do výpočtu, který v 10/2026 způsobil incidenty | těla jádra a pojistky se nemění; mění se jen jedna malá funkce se stejným výsledkem bez kontextu (zkouška 5) + zkoušky 4 a 6 |
| Kontext zůstane z jiné rezervace | pomocník vždy přepíše všechny hodnoty; nastavuje ho každý vstup (trigger, obaly, kontrola před platbou) |
| Podmínky si zapíše zákazník sám | sloupce zapisuje jen server (pojistka P2 §3 bod 2) |
| Výjimka „jen doprava“ otevře cestu k ceně | podmínka `Δtotal = Δdelivery_fee + Δcard_rounding` a nezměněné ostatní sloupce; poplatek hlídá pojistka dopravy |
| Podmíněné rezervace v dalším období blokují motorky | nejvýš 60 dní za konec období, rušení 24 h před začátkem při nezaplacení |
