# Soupis 1 — co MotoGo24 umí (služby a jejich podmínky)

Etapa 0 plánu (`PLAN.md`). Zdroj = pravidla, podle kterých už dnes odpovídají naši AI agenti
(`supabase/functions/_shared/agent-knowledge/*`, ověřená majitelem 10.–17. 12. 2026) + živá data (veřejný klíč, 2026-12-20).
Značky: ✅ ověřeno v kódu / živých datech · 🟡 tvrzení majitele, v kódu neověřitelné · ⏸ hotové, ale vypnuté přepínačem.
Čísla (ceny, lhůty, limity) se do textů pro AI NEPÍŠÍ natvrdo — berou se živě (nástroj v závorce).

## A. Identita (✅ `app_settings.company_info`, `owner-facts*.ts`)
- MotoGo24 s.r.o., IČO 29909864, sídlo Mezná 9, 393 01 Mezná; neplátce DPH. Tel. +420 774 256 271, info@motogo24.cz.
- Pobočky: **Mezná u Pelhřimova** (Vysočina, obslužná) a **Velké Němčice u Brna** (jižní Morava, 100% samoobslužná). 🟡 5 nových v přípravě po ČR.
- 🟡 Jedna z nejvýznamnějších motopůjčoven v ČR; 🟡 jediná plně samoobslužná (autonomní) pobočka motopůjčovny v ČR — **ověřit průzkumem trhu před zveřejněním** (etapa A).
- Web v 8 jazycích (cs, en, de, es, fr, nl, pl, uk), domény .cz / .com / .at / .pl / .fr. ✅ Aplikace iPhone + Android, verze 5.0.7.

## B. Půjčení motorky
| Co | Podmínka / jak | Zdroj |
|---|---|---|
| Flotila | 27 strojů: ŘP A 15, A2 5, A1 2, B 1 (skútr 125 — s ŘP B po 3 letech, automat), N 4 | ✅ `motorcycles`, živě `search_motorcycles` |
| Bez řidičáku (skupina N) | dětské motorky i terénní stroje pro dospělé; jen mimo veřejné komunikace; u dítěte smlouvu uzavírá a ručí zákonný zástupce 18+ | ✅ `company-brain.ts` |
| Věk a ŘP | nájemce k začátku 18+; ŘP platný do konce pronájmu se skupinou pro danou motorku | ✅ `company-brain.ts` |
| Kauce | **žádná**, nic se neblokuje na kartě | ✅ `owner-facts.ts` |
| Škody | **100% smluvní krytí** — spoluúčast 0 Kč při dodržení podmínek; výjimky a krádež VOP čl. 7 | ✅ `owner-facts.ts` |
| Výbava | helma, bunda, kalhoty, rukavice v ceně; boty, kukla a výbava spolujezdce za příplatek | ✅ `calculate_price.gear_pricing` |
| Kilometry | neomezené v zemích platnosti zelené karty; zakázané země → `get_policies.foreign_travel` | ✅ `owner-facts.ts` |
| Palivo | předává se s tím, co je v nádrži; při vrácení netankovat, jen nesmí svítit rezerva | ✅ `owner-facts.ts` |
| Mytí | jen na samoobslužné pobočce (musí být umytá); v Mezné ne | ✅ `owner-facts.ts` |
| Provoz | obě pobočky **nonstop 0–24**, rezervace 24/7; celý rok kromě zavíracích dnů | ✅ `get_branch_calendar` |
| Obslužná (Mezná) | předání obsluhou v čase z rezervace; nejdřív za 1 h od rezervace | ✅ `company-brain.ts` |
| Přistavení | kamkoli v ČR z Mezné, nejdřív za 6 h; cenu spočte formulář podle adresy; vrácení i jinde | ✅ formulář, `delivery_rules` |
| Samoobslužná (V. Němčice) | kódy (brána → šatna → motorka) po zaplacení + schválených dokladech; podpis předávacího protokolu na displeji; vrácení kdykoli poslední den, dokončí se samo | ✅ CONTRACT §28–§32 |
| Sleva za vyzvednutí od 12:00 | samoobsluha, výpůjčka 2+ dny: 50 % z 1. dne; kiosk vydá od 12:00 | ✅ `_kiosk_release_at` |
| Vyzvednutí jinou osobou | na samoobsluze kdokoli s kódem; řídit smí jen nájemce | ✅ `owner-facts-2.ts` |
| Úpravy online | **prodloužit, zkrátit, posunout termín, změnit čas, místo předání / vrácení, jinou motorku, výbavu a doplňky; storno** — web „Upravit rezervaci“ i aplikace, bez limitu počtu | ✅ `topic-guide.ts`, `owner-facts-3.ts` |
| Výměna motorky | i uprostřed pronájmu (web i appka, „Výměna motorky“) | ✅ `rules-topics.ts` |
| Storno | podle podmínek (`get_cancel_terms`); vratka při zkrácení: ≥7 dní 100 %, ≥2 dny 50 %, jinak 0 % | ✅ |
| SOS | tlačítko v appce + SOS telefon nonstop; odtah hradí MotoGo24 nebo pojišťovna | ✅ `owner-facts-2.ts` |
| Doklady u motorky | zelená karta, záznam o nehodě, techničák, lékárnička, vesta v tankvaku / kufru | ✅ |
| Faktura na firmu | web i appka (od 5.0.7 uložené firemní údaje v profilu) | ✅ `get_payment_options.company_invoice_for` |

## C. Výpůjčka jen výbavy (bez motorky)
- Helma, bunda, kalhoty, rukavice, boty, jednotlivě nebo komplet (komplet se účtuje sám, když je levnější). ✅ `gear-rental.ts`
- Web (+ appka podle `app_available`). Jen doklad totožnosti, **bez řidičáku**, 18+. Bez věrnostních bodů; poukaz a slevový kód ano.
- Obslužná pobočka vždy; samoobslužná jen když ji nabídka vrací (⏸ `gear_rental.self_service_enabled`). Na samoobsluze jen kód šatny, velikosti v omezeném rozsahu.
- Změny: posun, prodloužení, zkrácení, změna velikosti, odebrání kusu, **„Přidat kus“** (druh, který ve výpůjčce není). Přistavení výbavy se nenabízí.

## D. Dárkový poukaz (✅ `topic-guide.ts`)
- Libovolná částka, volitelně fyzický poukaz; jde koupit **bez řidičáku** jako dárek; uplatní se na motorku i výbavu.

## E. E-shop (✅ přepínače)
- V aplikaci zapnutý (`eshop_visible`), na webu vypnutý (`eshop_visible_web=false`) — do textů pro AI zatím ne.

## F. Předplatné (⏸ `subscription_web/app/app_ios = false`)
- Tarify START / STANDARD / PREMIUM, roční / měsíční úhrada; nájem 0 Kč, platí se jen přistavení a dny nad limit; storno 100 % do převzetí. 🟡 Spuštění v polovině roku 2027.
- Do textů pro AI jen jako „připravujeme od poloviny 2027“ — bez cen a tarifů, dokud je vypnuté.

## G. Platby (✅ `feature_flags` 2026-12-20, `get_payment_capabilities`)
| Kanál | Karta / Apple Pay / Google Pay | QR / převod | Kryptoměna |
|---|---|---|---|
| Web | ✅ | ✅ | ✅ zapnuto |
| Android | ✅ | ✅ (je-li nastavená lhůta) | ✅ zapnuto |
| iPhone | ✅ | ⏸ vypnuto | ⏸ vypnuto |
- Jen online předem, žádná hotovost ani platba na místě. Karta jiné osoby ano. Převod ze zahraničí / v EUR ano. Bez přirážky za krypto.

Pokračování: `SOUPIS-2-aplikace.md` (trasy, záznam jízdy, věrnost, SOS) a `SOUPIS-3-rozpory.md`.
