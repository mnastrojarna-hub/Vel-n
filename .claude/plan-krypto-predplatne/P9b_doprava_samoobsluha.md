# P9b — Doprava ze samoobslužných poboček (část B)

Rozhodnutí majitele 2026-12-13: **R23** předplatitel si smí objednat dopravu i ze samoobslužné pobočky · **R27** postup předání (páté kolo, doslova): obsluha přijede na kiosek, zadá kódy rezervace (má je), otevře si dveře, vezme výbavu a protokol na kiosku vykliká; rezervace přejde do stavu „aktivní“ **až když zákazník podepíše předávací protokol** — ve Velínu, úplně stejně jako na pobočce s obsluhou (zákazník nadiktuje kód a podepíše se); protokol je v tu chvíli už předvyplněný z kiosku.

**Zásada:** strana s přistavením se chová jako pobočka s obsluhou; kiosk slouží obsluze k výdeji motorky a výbavy a k předvyplnění protokolu. **Software kiosku (`raspberry/motogo-box`) se NEMĚNÍ.**

Vypínač `app_settings.subscription.self_service_delivery` (výchozí `false`). Vypnuto = vše jako dnes. Zapnuto = nový postup platí pro KAŽDOU rezervaci „samoobslužná pobočka + přistavení“ (i založenou obsluhou pro ne‑předplatitele) — postup předání musí být jeden.

## 1. Co dnes kód dělá (ověřeno 2026-12-13)
- **Aktivace na samoobsluze:** otevření kóje kódem → trigger `_activate_booking_on_door_open` zkusí `active`; pojistka `_gate_obsluzna_activation` (`20261023c_gear_booking_codes_f_activation.sql:28`) ji vrátí na `reserved`, dokud není `handover_protocol_filled_at` — ale **rezervaci s přistavením výslovně NEdrží** (podmínka `pickup_method <> 'delivery'` a prázdná `pickup_address`). Dnes by se tedy rezervace aktivovala už ve chvíli, kdy obsluha otevře kóji.
- Po podpisu: `_activate_on_protocol_signed` (tamtéž ~148) aktivuje samoobsluhu jen když existuje úspěšná událost dveří motorky od `_door_code_valid_from(start_date)`; `picked_up_at` = čas otevření kóje. Obslužnou pobočku aktivuje `_activate_on_handover_protocol_doc` (vložení dokumentu) — samoobsluhy se netýká.
- `auto_activate_reserved_bookings` (tamtéž 226): pojistka den po začátku; prochází stejnou pojistkou.
- **Kiosk:** `_kiosk_protocol(p_booking_id)` (`20261023c_gear_booking_codes_g0_kiosk_protocol.sql:26`) vrací `required = handover_protocol_filled_at IS NULL`; bez podpisu na displeji (kresba prstem + kód motorky) se kóje neotevře (CONTRACT §28); po úspěšném odeslání si jednotka podpis pamatuje, ale po dalším syncu platí server (`required=true` → ptá se znovu).
- **Edge `submit-handover-protocol`** (mode `kiosk`): ověří jednotku pobočky a vydaný kód motorky, propíše skutečně převzatou výbavu, vytvoří dokument, atomicky nastaví `handover_protocol_filled_at`, pošle e‑mail. Mode `customer` = podpis v appce.
- **Velín `ElectronicProtocolModal.jsx`:** ověření identity už existuje — zákazník nadiktuje kód motorky (`branch_door_codes`, řádky 42–47, 103–128, 285–310), podpis perem; u samoobsluhy uložení nastaví `handover_protocol_filled_at` (řádek 211) a pošle protokol e‑mailem. `CheckInModal.jsx:166–218` bere samoobsluhu jako „zákazník zadá kód“.
- Kódy platí od 00:00 (Praha) dne začátku (`_door_code_valid_from`, `20260920_pickup_activates_booking.sql:39`).

## 2. Kdo smí a odkud se počítá vzdálenost
- **Kdo:** zákazník s předplatným ve stavu `active` (u výpůjčky z předplatného i u běžně placené). Klienti: místo samotného `feature_flags.self_service_delivery` podmínka „globální přepínač NEBO `benefits.self_service_delivery` z `get_my_subscription()`“ na všech místech z P9 §1. Server: kontrola v `apply_subscriber_delivery` a `apply_subscription_to_booking`; navíc úzká pojistka jen pro ZÁKAZNICKÉ zápisy (rozpoznání převezmi z `_guard_booking_delivery`): přidání přistavení k motorce ze samoobslužné pobočky bez nároku → `self_service_no_delivery`. Existující rezervace a zápisy obsluhy se nedotýkat.
- **Vzdálenost** od POBOČKY MOTORKY (souřadnice / adresa z `branches` — ověř sloupce), ne od Mezné: web `MG._BRANCH_FROM_ADDRESS` → adresa pobočky vybrané motorky; appka `routeKmFromBranch` se souřadnicemi pobočky; pro Meznou dnešní hodnoty beze změny. SQL podlaha bere výchozí bod z podmínek rezervace (`delivery_origin_branch_id`, P10 §1.2) — bez toho by pojistka úpravu přistavení u motorky z jiné pobočky odmítla.

## 3. Postup předání (R27) a co se kvůli němu mění
Pomocná podmínka **SD** (jedna SQL funkce, např. `_is_self_service_delivery(b)`): pobočka motorky je `'samoobslužná'` ∧ `sos_replacement IS NOT TRUE` ∧ (`pickup_method = 'delivery'` ∨ `pickup_address` neprázdná — web ukládá metodu `'store'` + adresu) ∧ vypínač zapnutý.

| Krok | Co se děje | Změna |
|---|---|---|
| 1 | Kódy (šatna, motorka, brána) vzniknou a pošlou se zákazníkovi jako dnes; obsluha je vidí ve Velínu. | Jen text zprávy pro SD: „Motorku vám přivezeme. Kód k motorce nám při předání nadiktujete — ověříme jím vaši totožnost. Při vracení na pobočce ho zadáte na displeji.“ (`_door_codes_notify`, `_gate_procedure_msg`, `send_door_codes_email` — poslední definice). `auto_generate_door_codes` a `_booking_needs_locker` beze změny. |
| 2 | Obsluha v den začátku na kiosku: kód šatny → výbava → zavřít → protokol vykliká → podpis prstem + kód motorky (kiosk je vyžaduje; je to podpis obsluhy) → kóje se otevře. | Žádná (kiosk beze změny). |
| 3 | Odeslání z kiosku dorazí na server. | `submit-handover-protocol`, mode `kiosk`, rezervace SD → **předvyplnění**: propis výbavy jako dnes; atomicky `UPDATE bookings SET handover_prefill = <formulář, km jednotky, signed_at, device_id>, handover_prefilled_at = … WHERE handover_protocol_filled_at IS NULL AND handover_prefilled_at IS NULL`; ŽÁDNÝ dokument, e‑mail, `handover_protocol_filled_at` ani `mileage_start`. Odpověď `{success:true, prefilled:true}`; 0 řádků → `already_filled` (stávající idempotence — pokryje i podpis doručený z fronty až po podpisu zákazníka). |
| 4 | Rezervace zůstává `reserved`. | `_gate_obsluzna_activation`: SD držet stejně jako obslužnou pobočku (zrušit výjimku pro přistavení jen při zapnutém vypínači). |
| 5 | Kiosk se na protokol neptá podruhé. | `_kiosk_protocol`: `required = filled_at IS NULL AND NOT (SD AND handover_prefilled_at IS NOT NULL)`. |
| 6 | **Podpis zákazníka JEN ve Velínu** (majitel potvrdil 2026-12-13: „Protokol se nebude podepisovat na webu. Protokol podepíše ve Velínu.“): obsluha při předání otevře protokol ve Velínu — předvyplněný z kiosku (zaškrtnutí, výbava; km předvyplněné, obsluha je opraví na skutečný stav) → zákazník nadiktuje kód motorky → podpis → uložit. Dokument a e‑mail jako u obslužné pobočky. | `ElectronicProtocolModal.jsx`: načíst `handover_prefill`, předvyplnit, ukázat „Předvyplněno na kiosku v {čas}“. `CheckInModal.jsx` + `QuickCheckInModal.jsx`: SD vést jako předání s obsluhou. Uložení beze změny (nastaví `handover_protocol_filled_at`). |
| 7 | Podpis zákazníka = aktivace. | `_activate_on_protocol_signed`: pro SD aktivovat BEZ podmínky události dveří; `picked_up_at = COALESCE(picked_up_at, handover_protocol_filled_at)`; ostatní podmínky (zaplaceno, ne test, den v termínu) beze změny. |
| 8 | Zákazník sám v appce nepodepisuje (podpis je jen ve Velínu při předání). | `get_handover_protocol_state` (`20261001h…:254`): pro SD `can_fill = false` + příznak `staff_handover`; edge mode `customer` pro SD → `staff_handover` (409). Appka u takové rezervace místo výzvy k podpisu ukáže jen informaci „Protokol podepíšete při předání motorky.“ (žádná výzva volat). Web podpis protokolu nemá a mít nebude. |

**Nové sloupce:** `bookings.handover_prefill jsonb NULL`, `handover_prefilled_at timestamptz NULL` — zapisuje je jen edge (service) a admin; zákaznický zápis zakázat stejnou pojistkou, jaká hlídá `handover_protocol_filled_at` (najdi v `20260925b_kiosk_handover_protocol.sql`). Jinak by si zákazník „předvyplněním“ otevřel kóji bez protokolu.

**Bez kiosku musí postup fungovat také:** obsluha bere motorku den předem, kiosk je mimo provoz nebo motorka není v kóji → dočasný kód z Velínu (`admin_issue_temp_door_code`); celý protokol se vyplní a podepíše ve Velínu u zákazníka (bez předvyplnění). Servisní otevření se nepoužívá (spouští poplach „dveře bez kódu“).

**Bezpečné nasazení:** edge i Velín nové chování použijí jen když je vypínač zapnutý A sloupce existují (jinak dnešní chování) — majitel merguje větev kdykoli.

## 4. Vrácení
- **Zákazník vrací sám na pobočce** (přistavení jen při převzetí): kiosk jako dnes (kód motorky → km → kóje → zavřít), dokončení `kiosk_process_returns` beze změny.
- **Odvoz z adresy** (předpoklad autora — majitel popsal jen předání): obsluha u zákazníka ve Velínu „Přijmout zpět“ jako na obslužné pobočce (čas vrácení = čas převzetí od zákazníka), motorku pak uloží do kóje dočasným kódem z Velínu. Kódy rezervace po dokončení zanikají jako dnes. `PickupsReturns.jsx`: 🚚 i pro samoobsluhu + připomínka „vydat dočasný kód“. Ověř, že uložení motorky dočasným kódem nevyvolá planý poplach ani zápis do `booking_kiosk_returns`.

## 5. Okrajové případy (každý musí mít v návrhu odpověď)
1. **Zákazník si pro motorku přijde sám** (má kódy) dřív než obsluha → jeho podpis na kiosku se uloží jako předvyplnění, rezervace zůstane `reserved`. Velín: přehled „Předvyplněno na kiosku — čeká na podpis zákazníka“ (`PickupsReturns.jsx`, denní přehled nevyzvednutých, upozornění obsluze po 3 h bez podpisu); obsluha dořeší protokol se zákazníkem.
2. Přistavení se z rezervace odebere po předvyplnění → SD přestane platit → `required` je znovu `true` a zákazník podepíše na kiosku běžně (předvyplnění se ignoruje; při změně strany převzetí ho smaž).
3. Obsluha zadá kód motorky podruhé (něco zapomněla) → kóje se otevře bez nového protokolu (krok 5).
4. Podpis zákazníka ve Velínu den PŘED začátkem → aktivuje až noční pojistka (jako dnes u samoobsluhy).
5. Protokol se nepodepíše vůbec → rezervace zůstane `reserved` jako na obslužné pobočce; přehled z bodu 1 to ukáže.
6. Výpadek LTE na kiosku: podpis čeká ve frontě jednotky; Velín u zákazníka funguje i bez předvyplnění.
7. `protocol_signed` po podpisu ve Velínu dorazí na kiosk o hodiny později — kóji neotevře (CONTRACT §28: jen dokud je protokol na displeji); ověř.

## 6. Postup a zkoušky
1. Krátký návrh (tabulka §3 + §4 + přesné rozdíly funkcí) poslat majiteli k odsouhlasení → 2. SQL návrh do chatu → 3. po „ano“ migrace, edge, Velín, texty → 4. dopsat do `raspberry/motogo-box/CONTRACT.md` oddíl o předání s přistavením (jen dokumentace) a do STATE souborů → 5. zkouška na skutečné pobočce → 6. zapnout vypínač.
**Zkoušky (na pobočce, s vypínačem zapnutým jen pro zkoušku):** a) celý postup R27: po kroku 2 je rezervace `reserved`, po podpisu ve Velínu `active`, `picked_up_at` = čas podpisu, zákazník dostal protokol e‑mailem; a2) appka u takové rezervace podpis nenabízí (jen informaci), přímé volání edge funkce zákazníkem je odmítnuto; b) kiosk se podruhé neptá; c) zákazník vrací na kiosku → dokončení jako dnes; d) odvoz → dokončení ve Velínu, dočasný kód, žádný poplach; e) bez kiosku (dočasný kód, protokol jen ve Velínu); f) okrajové případy 1–3; g) běžná samoobslužná rezervace BEZ přistavení beze změny (protokol na kiosku = aktivace); h) pobočka s obsluhou beze změny; i) vypínač vypnutý = dnešní chování i u rozpracovaných rezervací; j) ne‑předplatitel si přistavení ze samoobsluhy objednat nemůže (klient ani přímý zápis); k) výpůjčka jen výbavy a SOS náhrada beze změny.
