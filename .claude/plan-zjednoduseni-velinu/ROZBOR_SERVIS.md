# Servis — rozbor a cílový stav (2026-12-29)

Zadání majitele: zrušit vše, co je v servisu vázané na čas; servis jen podle **skutečných kilometrů**
(od posledního provedení, případně od nákupu), žádné odhady; v přehledu jen to, co je potřeba udělat
v **nejbližších 1 000 km**.

Ověřeno v kódu, v migracích, ve snímku živé databáze (větev `supabase-live-snapshot`, 29. 12. 2026) a čtením
živých dat veřejným klíčem (jen čtení).

## 1. Jak to funguje dnes

- Plány údržby = `maintenance_schedules` (interval km a/nebo dní). Stav počítá databáze — `get_service_due`.
- „Po termínu“ = došly km **nebo** dny. „Blíží se“ = zbývá ≤ 20 % intervalu km (200–1 000 km) **nebo**
  ≤ 20 % dní (14–45 dní).
- Kde nejsou km posledního servisu, databáze si je **dopočítá** z data a průměrného denního nájezdu
  (`km_estimated`). Průměr = (tachometr − km při nákupu) / dny od nákupu, jinak natvrdo 40 km/den.
- Z průměru se počítá i „odhad termínu“ (`est_date`).
- Skutečné km = `motorcycles.mileage` = nejvyšší známý stav tachometru. Plní ho předávací protokol,
  zadání km při vrácení na kiosku, km u servisního záznamu a ruční oprava. To je spolehlivý základ.

## 2. Co je vázané na čas nebo na odhad (vše se ruší / předělá)

| # | Kde | Co |
|---|---|---|
| 1 | DB `get_service_due` | dny, `next_date`, `days_remaining`, `est_date`, `avg_daily_km`, `km_estimated` |
| 2 | DB `service_plan_apply_presets` | zakládá plány i s měsíci (výrobce / katalog) |
| 3 | DB `maintenance_schedules_defaults` | nový plán startuje podle data |
| 4 | DB `auto_check_service_parts` | objednává díly a píše dodavatelům, když je servis „do 30 dní“ — počítáno z roku výroby (tachometr / stáří motorky), jinak natvrdo 30 km/den |
| 5 | DB `analytics_service_plan` | třetí výpočet servisu, natvrdo 50 km/den; čte ho AI Copilot |
| 6 | Velín Servis → Plánované | sloupec „Odhad / termín“, ruční datum, vlnovka „~ odhad“ |
| 7 | Velín servisní knížka motorky | sloupec „Příští datum“, „odhad dle nájezdu“, pole „Interval dní“ |
| 8 | Velín „+ plán“ (`AddScheduleBtn`) | pole „Interval (dni)“ |
| 9 | Velín „Naplánovat servis / kontrolu“ → „Pravidelný servis“ | každých X dní / každý měsíc / po X rezervacích / dny v týdnu |
| 10 | Velín Nová motorka | „Olej — interval (dní)“, „Kompletní servis (dní)“ |
| 11 | Velín Flotila → detail → Info (`FleetDetailServiceCard`) | vlastní výpočet v prohlížeči: sezóna duben–říjen, volné úterý / středa, sloučení se zimním servisem |
| 12 | Velín sdružený servis (`serviceBundle.js`) | okno „do 60 dní“ |
| 13 | AI Copilot / AI Ředitel | `next_service_date` ≤ 30 dní, `analytics_service_plan` |

Čísla z předpisů výrobce (`service_interval_presets`, 194 řádků): 138 má km, **31 je jen v měsících**
(brzdová kapalina 17×, chladicí kapalina 10×, …). V základním katalogu jsou jen časové: brzdová kapalina
(24 měs.), kontrola tlumičů (12), baterie (6), celková kontrola před / po sezóně (6).

## 3. Rozpory — „kdy je další servis“ dnes počítá 5 míst pěti způsoby

1. **Servis** (Přehled, Plánované, knížka, odznak v menu): `get_service_due` — km nebo dny, práh 20 %.
2. **Flotila → detail → Info**: vlastní výpočet v prohlížeči (bod 11) — jiný práh, jiný termín. Plán bez km
   (jen časový) tu vyjde vždy jako „PO TERMÍNU“ (interval se bere jako 0 km), i když je v Servisu v pořádku.
3. **Flotila → seznam, sloupec „Další servis“**: `motorcycles.next_service_date` — sloupec, který nikdo
   neplní. V živé databázi je prázdný u všech 27 motorek → vždy „—“.
4. **AI Copilot** (`get_service_plan`): `analytics_service_plan` — jen olej / pneu / komplet z karty motorky,
   50 km/den. **AI Ředitel**: `next_service_date` (prázdný) → servis nikdy nehlásí.
5. **Automatické objednávky dílů**: vlastní odhad z roku výroby (bod 4).

## 4. Věci, které se tváří funkčně, ale nic nedělají

- „Pravidelný servis → po X rezervacích“ a „dny v týdnu“: formulář je uloží (`interval_reservations`,
  `preferred_days`), ale nečte je žádná funkce ani obrazovka. Text „systém automaticky naplánuje servisy“
  neplatí — plán dostane stav „bez intervalu“ a nikde se neukáže.
- `pages/service/ServiceMotoActions.jsx` (221 řádků) nikdo neimportuje.
- `pages/service/serviceScheduleUtils.js`: používá se jen `TYPE_LABELS`; zbytek (sezóna, svátky, STK
  rozvrh) je mrtvý a zdvojený ve `FleetDetailServiceCard.jsx`. `TYPE_LABELS` je navíc kopie
  `LOG_TYPE_LABELS` z `lib/serviceBook.js`.

## 5. Repo a dokumentace neodpovídají živé databázi

Migrace `20261008c_service_presets_unit.sql` v repu přidává sloupec `maintenance_schedules.auto_inactive`
a novější tělo `service_plan_apply_presets`. Živá databáze sloupec **nemá** (ověřeno dotazem i snímkem) —
soubor byl upraven až po nasazení a nasazení eviduje jen název souboru, takže se úprava nikdy neprovedla.
STATE_3 popisuje chování, které naostro neběží (automaticky vyřazený plán se sám neobnoví).
Dopad: nová migrace musí vycházet z **živého** těla funkcí, ne z repa. Stejnou kontrolu (repo × živý stav)
je potřeba udělat pro celou databázi — viz `PLAN.md`, etapa 0.

## 6. Cílový stav

**Pravidlo:** příští servis = km posledního provedení + interval km. Nebylo-li provedeno, počítá se od km
při nákupu. Zbývá = příští − skutečný tachometr. Nic jiného.

- Stavy: **Po termínu** (zbývá ≤ 0), **Do 1 000 km** (zbývá ≤ 1 000), jinak se úkon v přehledech neukazuje
  (vidět je jen v servisní knížce motorky). „Neověřeno“ zůstane jen tam, kde chybí km při nákupu — dnes
  KTM 1290 Super Adventure, CF MOTO 800 MT (tachometr 81 000 km) a KTM SX 50; doplní se jednou a zmizí.
- Motorky v motohodinách (3 dětské): stejný princip, práh 10 MH.
- Naplánovat servis na konkrétní den jde dál (motorka se tím vyřadí z půjčování) — to není interval.
- STK zůstává podle data (zákonná lhůta), ve vlastní záložce, mimo servisní intervaly.
- Sdružený servis: k úkonům do 1 000 km nabídne přibrat úkony do dalších 2 000 km (jen km).
- Díly: objednávka, když zbývá ≤ 1 000 km (skutečné km), ne podle odhadu dní.

### Databáze (jedna migrace + STATE, až po „ano“)
1. `get_service_due`: stejné sloupce (kvůli souběžnému nasazení), časové vrací `NULL`; stav jen z km.
2. `maintenance_schedules`: u plánů „km + dny“ vynulovat dny; plány jen časové / po rezervacích vypnout
   (`active=false`, nemazat); původní hodnoty uložit do záložní tabulky kvůli návratu.
3. Trigger: nový nebo upravený plán musí mít interval km; dny, rezervace a dny v týdnu se neukládají.
4. `service_plan_apply_presets`, `maintenance_schedules_defaults`, `service_plan_accept_state`: jen km.
5. `auto_check_service_parts`: práh ze skutečných km.
6. `analytics_service_plan`: zrušit výpočet, vracet řádky z `get_service_due`.
7. Sloupce `interval_days`, `oil_interval_days`, `full_service_interval_days`, `next_service_date`,
   `interval_months` se **nemažou** (nic se nerozbije), jen se přestanou číst a plnit.

### Velín
1. Záložky Servisu 6 → 4: **K řešení** (dnešní Přehled + Plánované), **V servisu** (otevřené a naplánované
   záznamy), **Servisní knížka** (motorky + historie = dnešní knížka + log), **STK**.
2. Pryč: „Pravidelný servis“, pole „dní“ (body 7, 8, 10), sloupce s datem a odhadem (6, 7), ruční termín
   u plánu (zdvojuje tlačítko „Naplánovat“).
3. Flotila → detail → Info: karta servisu čte stejná data jako Servis (konec vlastního výpočtu).
4. Flotila → seznam: sloupec „Další servis“ = „za X km“ ze stejných dat.
5. Smazat mrtvý kód z bodu 4, sjednotit popisky typů servisu.
6. AI Copilot / AI Ředitel: nástroje a znalostní text přepnout na `get_service_due`.

## 7. Bezpečné nasazení

- Velín i SQL jdou naostro merge do `main` a pořadí není zaručené → nový Velín musí fungovat se starou
  i novou databází a naopak (stejné sloupce, časové jen prázdné).
- Před migrací: výpis všech plánů (počty podle druhu) a záloha do tabulky. Veřejným klíčem plány číst
  nejdou — počty je potřeba vzít ze snímku nebo z Velínu.
- Zkouška na kopii schématu: každá motorka musí mít po migraci u úkonů s km stejný „zbývá km“ jako před ní.
