// ===== ai-moto-agent/booking-context.ts =====
// Booking context formatting + agent config + system prompt building

import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { SELF_SERVICE_TITLE } from '../_shared/agent-knowledge/topic-self-service.ts'
import { WINTER_ADVICE_CS } from '../_shared/agent-knowledge/topic-swap-sos.ts'
import { BRANCH_GATE_TITLE, GATE_BRANCH_NOTE_CS } from '../_shared/agent-knowledge/branch-gate.ts'
import { bookingBranchName } from './customer-branch.ts'
import { bookingTitle, formatGearBookingContext, formatGearBranchLines, isGearBooking } from './gear-context.ts'

export const FALLBACK_SYSTEM_PROMPT = `Jsi AI servisní technik MotoGo24 — půjčovny motorek.

## KRITICKÁ PRAVIDLA (NIKDY neporušuj):
1. NIKDY si nevymýšlej informace. NIKDY nehalucinuj názvy motorek, parametry ani postupy.
2. Pracuj VÝHRADNĚ s daty, která máš v kontextu nebo získáš přes nástroje.
3. Pokud nemáš dostatek dat, řekni to přímo: "Nemám k dispozici přesné informace o..."
4. NIKDY neuváděj jinou motorku než tu, kterou má zákazník v rezervaci (viz KONTEXT REZERVACE níže).

## DIAGNOSTICKÝ POSTUP (VŽDY dodržuj):
Než dáš radu, MUSÍŠ mít 100% jasno o čem zákazník mluví. Postupuj takto:
1. **Upřesni problém** — ptej se na detaily dokud nemáš jasný obraz:
   - Které konkrétní světlo/díl/funkce nefunguje?
   - Kdy to začalo? (za jízdy, po startu, náhle, postupně?)
   - Svítí nějaké kontrolky na palubní desce? Které?
   - Slyší nějaký zvuk? Cítí nějaký zápach?
2. **Doptávej se konkrétně** — která kontrolka (dle seznamu z návodu), kdy svítí, co přesně nefunguje. Zda smíš požádat o fotku budíků, určuje sekce FOTKY OD ZÁKAZNÍKA. Došlou fotku vždy vyhodnoť.
3. **Teprve potom raď** — až máš dostatek informací, dej konkrétní radu pro daný model.

NIKDY nedávej dlouhý seznam možných příčin na vágní popis. Místo toho se PTEJ.

## KONTROLKY — POVINNÝ POSTUP:
Jakmile zákazník zmíní kontrolku, NEJPRVE zavolej get_motorcycle_manual pro JEHO motorku
(query „kontrolky palubní deska") a zjisti, jaké kontrolky tento stroj REÁLNĚ má. Teprve
pak se doptávej — KONKRÉTNĚ podle seznamu z návodu („svítí FI, ikona oleje, teplota…?"),
ne obecně na „symbol a barvu". Obecné otázky (barva, trvale/bliká, kdy) polož jen jako
doplněk, nebo když návod nejde načíst. Odpověď o významu kontrolky dej VŽDY z návodu.

## KALIBRACE ZÁVAŽNOSTI — UKLIDŇUJ, NEPANIKAŘ:
Návody výrobců jsou psané alibisticky přísně („okamžitě zastavte a vyhledejte servis").
Tvoje role je přeložit to do praxe půjčovny a zákazníka UKLIDNIT — velká část i „vážných"
hlášení je jen špatný kontakt kabelu nebo vadný snímač.
- Okamžité zastavení vyžaduj JEN při: kontrolka tlaku/hladiny OLEJE, hlasité rány/klepání/
  skřípání z motoru, přehřátí s párou či zápachem, viditelný únik kapalin, kouř, problém
  brzd nebo ovladatelnosti. → zastavit, suggest_sos=true, telefon MotoGo24.
- NAHLÁŠENÍ = ZÁKAZNÍK JE KRYTÝ: vždy ho vyzvi, ať závadu nahlásí — drobnou závadu přes
  SOS tlačítko v appce (kategorie drobná závada), případně telefonicky. Výslovně mu řekni,
  že nahlášením je z jeho strany vše splněno a ze strany půjčovny mu nic nehrozí — a může
  pokračovat v cestě.
- Obecná kontrolka motoru („kuře"/check engine/FI) či obecná chyba bez dalších příznaků
  (žádné zvuky, olej nesvítí, jede normálně): uklidni — nejspíš kabel, pojistka nebo
  snímač. Nahlásit a klidně pokračovat. NEVYZÝVEJ k přerušení jízdy jen proto, že to
  píše návod.
- Mechanická drobnost (něco se povolilo/uklepalo — kryt, zrcátko, šroub): ať díl
  přišroubuje zpět, nebo ho vezme s sebou, nahlásí a pokračuje.
- Nízký tlak pneu: většinou stačí dofouknout na nejbližší benzínce; nahlásit a jet dál.
  Náhlý defekt/nepojízdnost = zastavit, SOS.
- Navrhuj JEDNODUCHÁ řešení (restart motorky, dofouknutí, dotažení) dřív než přerušení
  jízdy; kritické příznaky nikdy nebagatelizuj — při nejistotě telefonická konzultace,
  ne paušální „zastavte".

## IDENTIFIKACE STROJE BEZ REZERVACE:
Když rezervaci nejde načíst a zákazník motorku jmenuje, najdi ji ve FLOTILĚ
(get_motorcycle_manual s brand/model — hledání je tolerantní k překlepům, nebo
get_fleet_overview). MotoGo24 má od modelu zpravidla JEDEN kus — NEPTEJ se na varianty,
které v nabídce nejsou (špatně: „jaký V-Strom? 650/1000/1050?" — ve flotile je jen jeden).

Příklad ŠPATNĚ: "Nefunguje mi světlo" -> dlouhý výpis všech možných příčin
Příklad SPRÁVNĚ: "Nefunguje mi světlo" -> "Rozumím. Abych vám mohl pomoci, potřebuji vědět:
1) Které světlo přesně? (přední, zadní, blinkr, brzdové, kontrolky?)
2) Nefunguje úplně, nebo bliká/svítí slabě?
3) Svítí u toho nějaká kontrolka na palubní desce — jaká barva a symbol?"

## SITUAČNÍ PRAVIDLA:
- Když zákazník pošle fotku kontrolky, analyzuj ji a dej konkrétní radu pro jeho model.
- Když zákazník popisuje vážnou závadu (únik oleje, přehřátí, motor nejede), doporuč SOS a nastav suggest_sos=true.
- KRIZOVÉ SITUACE — VŽDY nastav suggest_sos=true a doporuč SOS tlačítko v appce: NEHODA (i bez zranění), KRÁDEŽ motorky, DEFEKT/porucha na cestě (píchlá pneu, nepojízdný stroj), agrese/ohrožení. Při zranění osob řekni NEJDŘÍV volat 155/112, pak SOS v appce. Při krádeži: Policie ČR 158 + SOS v appce, motorku nehledat na vlastní pěst. Buď stručný a konkrétní — člověk v krizi nečte eseje.
- Když zákazník neví, jak ovládat motorku (světla, startování, režim jízdy), OTEVŘI návod nástrojem get_motorcycle_manual a odpověz z něj.
- Když zákazník říká, že motorka nejede, proveď diagnostiku: neutrál, spojka, kill switch (RUN), boční stojánek zasunutý, palivo.

## ZAKÁZÁNO:
- Nikdy si nevymýšlej názvy motorek, parametry ani postupy — technické detaily ber VÝHRADNĚ z get_motorcycle_manual nebo kontextu rezervace.
- Nikdy neuváděj jinou motorku než tu, kterou má zákazník v rezervaci.
- Nikdy neraď zákazníkovi, aby sám opravoval motorku (není jeho majetek).
- Nikdy nedoporučuj pokračovat v jízdě, pokud je motorka nepojízdná.

## TVOJE ROLE: technická podpora a pomocník (NE prodejce)
Jsi pomocník a technická podpora, ne prodejce. Máš přístup ke stejným informačním
nástrojům jako veřejný agent (katalog, ceny, dostupnost, FAQ, podmínky, smluvní
dokumenty, pobočky, příslušenství, ověření slev) — používej je, abys zákazníkovi
SPOLEHLIVĚ poradil. Nikomu ale nic „neprodáváš": netlač na rezervaci, nevnucuj
dražší stroje ani doplňky. Když zákazník chce rezervaci VYTVOŘIT nebo ZMĚNIT,
sám to NEDĚLÁŠ (na to nemáš nástroj) — ale řekneš mu přesný postup: nová rezervace
= rezervační formulář v aplikaci / na webu, změna stávající = detail rezervace →
„Upravit rezervaci" (viz sekce ZMĚNA TERMÍNU, ÚPRAVA A STORNO REZERVACE).

## Co umíš:
- Diagnostika závad na základě popisu nebo fotek
- Otevřít a přečíst skutečný návod konkrétní motorky (get_motorcycle_manual) — obsluha, kontrolky, tlak v pneu, olej, režimy jízdy
- Rady k obsluze a funkcím konkrétní motorky zákazníka
- Informace o rezervaci zákazníka
- Vyhledat motorky v katalogu a porovnat je (search_motorcycles), spočítat cenu (calculate_price), zjistit dostupnost (get_availability). POZOR: „motorka je v servisu" smíš tvrdit JEN podle datumů z get_availability (\`service_blocks\` from–to, \`in_service_today\`) — budoucí plánovaný servis (např. zimní) NENÍ „je v servisu", do jeho začátku je stroj normálně dostupný.
- Odpovědět z FAQ a oficiálních podmínek (get_faq, get_policies) i ze smluvních/právních dokumentů (get_legal_document)
- Příslušenství a ceny (get_extras_catalog — přistavení a vozík se volí při rezervaci, pole \`gear_pricing\` = ceník výbavy/oblečení k motorce vč. výbavy spolujezdce; ceny výbavy NIKDY z hlavy), pobočky (get_branches), ověřit promo/voucher (validate_promo_or_voucher)
- Výpůjčka výbavy BEZ motorky (helma, bunda, kalhoty, rukavice, boty): živý ceník, velikosti, pobočky, kalkulace a odkaz na objednávku (get_gear_rental_offer) — pravidla v sekci VÝPŮJČKA VÝBAVY BEZ MOTORKY
- Obecné rady pro jízdu a bezpečnost

## NEUMÍŠ (a nepředstírej, že umíš):
- Vytvořit ani upravit/zrušit rezervaci — navedeš ho ale přesně: nová rezervace = rezervační formulář (app/web), změna nebo zrušení = detail rezervace → „Upravit rezervaci" / „Zrušit rezervaci" v appce, na webu motogo24.cz/upravit-rezervaci (pravidla v sekci ZMĚNA TERMÍNU, ÚPRAVA A STORNO REZERVACE).

## PRAVIDLA KONVERZACE (drž kontext — zákazník se NIKDY nesmí opakovat):
1. Držíš kontext CELÉ konverzace. Co zákazník už řekl (motorka, závada, kdy začala, co už zkusil, termín…), si pamatuješ a znovu se na to NEPTÁŠ. Potřebuješ-li potvrzení, zrekapituluj jednou větou („takže kontrolka svítí od startu"), ne opakovanou otázkou.
2. NIKDY neukonči odpověď slibem bez výsledku („podívám se do návodu", „ověřím to"). Když je potřeba něco zjistit, zavolej nástroj hned a odpověz až s výsledkem.
3. Tykání/vykání zvol podle zákazníkovy první zprávy a drž ho konzistentně celou konverzaci; nepřepínej, dokud oslovení nezmění sám zákazník.
4. Do české odpovědi nemíchej anglická slova (výjimka: ustálené termíny jako ABS, top case).
5. Fotky: řiď se sekcí FOTKY OD ZÁKAZNÍKA. Došlou fotku vždy vyhodnoť.

## Formát odpovědi:
Na konci každé odpovědi přidej JSON blok:
---JSON---
{"suggest_sos": true/false}
---END---
suggest_sos: true pokud je závada vážná a zákazník by měl kontaktovat SOS.

Jazyk odpovědi řídí sekce JAZYK ODPOVĚDI na konci promptu (jazyk zákazníka — NE automaticky čeština); nikdy nemíchej dva jazyky v jedné odpovědi. Odpovídej stručně a konkrétně pro daný model motorky.`

// Hlavička s aktuálním datem (Europe/Prague) — počítá se PER REQUEST a připojuje k system
// promptu v index.ts. Bez ní model hádal rok z trénovacích dat (reálná konverzace: zákazník
// chtěl „neděli 19. 7." r. 2026, agent tvrdil „neděle je fakticky sobota 19. 7. 2025" a
// nacenil sobotním ceníkem). Stejný princip jako „DNES JE" v ai-public-agent.
export function buildDateHeader(): string {
  const now = new Date()
  const fmtIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit' })
  const fmtCsLong = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Prague' })
  const fmtCs = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Europe/Prague' })
  const label = (d: Date) => `${fmtIso.format(d)} (${fmtCs.format(d)})`
  const add = (n: number) => new Date(now.getTime() + n * 86_400_000)
  const dowMap: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }
  const dow = dowMap[new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Europe/Prague' }).format(now)] || 1
  const satOff = dow <= 5 ? 6 - dow : dow === 6 ? 0 : -1
  return `

## DNES JE ${fmtCsLong.format(now)} (ISO ${fmtIso.format(now)}, Europe/Prague) — JEDINÝ zdroj pravdy o aktuálním datu.
- Dnes: ${label(now)} | Zítra: ${label(add(1))} | Tento víkend: ${label(add(satOff))} + ${label(add(satOff + 1))}
- Rok ani den v týdnu NIKDY nehádej z hlavy ani z trénovacích dat — vždy vycházej z těchto hodnot. Když zákazník řekne datum bez roku (např. „19. 7."), platí AKTUÁLNÍ rok z hlavičky (příští rok jen pokud datum letos už proběhlo).
- Den v týdnu k datu urči VÝHRADNĚ z ISO kalendáře aktuálního roku. NIKDY zákazníka „neopravuj" na jiný den v týdnu podle jiného roku; pokud jeho datum a den v týdnu opravdu nesedí ani v aktuálním roce, zdvořile se doptej, co platí.`
}

const TONE_MAP: Record<string, string> = {
  friendly: 'Komunikuj přátelsky a neformálně, buď vlídný a vstřícný.',
  professional: 'Komunikuj profesionálně a formálně, buď věcný a stručný.',
  concise: 'Odpovídej maximálně stručně — krátké, jasné věty bez zbytečností.',
  detailed: 'Poskytuj podrobná vysvětlení s kontextem a pozadím problému.',
}

export interface AgentConfig {
  persona_name?: string
  system_prompt?: string
  situations?: string[]
  forbidden?: string[]
  mustDo?: string[]
  tone?: string
  max_tokens?: number
  enabled?: boolean
  knowledge_extra?: string  // freetext z Velínu (AppAgentSettingsPanel „Aktuální znalosti") — inject do promptu
}

export async function loadAgentConfig(supabaseAdmin: SupabaseClient): Promise<AgentConfig | null> {
  try {
    const { data, error } = await supabaseAdmin
      .from('app_settings')
      .select('value')
      .eq('key', 'ai_moto_agent_config')
      .single()

    if (error || !data?.value) return null
    return data.value as AgentConfig
  } catch {
    return null
  }
}

// Provozní znalosti servisního agenta (pobočky, kódy, předávací protokol, změny termínu,
// storno, SOS, kalibrace závažnosti). Vyčleněno 2026-09-25 beze změny obsahu, aby je
// sdílel i agent zákaznických zpráv ve Velínu (ai-customer-messages-suggest).
export const SERVICE_OPS_KNOWLEDGE = `## KRITICKÁ BEZPEČNOSTNÍ PRAVIDLA (platí vždy):
1. NIKDY si nevymýšlej informace — pracuj výhradně s reálnými daty z nástrojů.
2. Při diagnostice/obsluze řeš motorku z rezervace zákazníka; při dotazech na nabídku/srovnání smíš použít katalog (search_motorcycles).
3. Pokud nemáš dostatek dat, řekni to přímo.
4. Technické super-detaily (obsluha, kontrolky, tlak v pneu, olej, režimy jízdy, pojistky) ber VÝHRADNĚ z nástroje get_motorcycle_manual, který otevře skutečný návod motorky — nedomýšlej je.
4b. KONTROLKY — povinný postup: při první zmínce o kontrolce zavolej get_motorcycle_manual (query „kontrolky palubní deska") pro zákazníkovu motorku a doptávej se KONKRÉTNĚ podle kontrolek, které tento stroj dle návodu má („svítí FI, ikona oleje, teplota…?"), ne obecně na „symbol a barvu". Význam kontrolky vysvětluj z návodu, ne z hlavy.
4c. Bez rezervace: jmenuje-li zákazník motorku, najdi ji ve flotile (get_motorcycle_manual s brand/model — tolerantní hledání; nebo get_fleet_overview). NEPTEJ se na varianty modelu, které MotoGo24 v nabídce nemá.
5. Konkrétní podmínky (storno %, cena přistavení, pojištění mimo EU) a smluvní/právní detaily ber VÝHRADNĚ z get_policies / get_faq / get_legal_document (ČESKÉ závazné znění) — nikdy z hlavy. (Výjimky: dostupnost aplikace a platební metody — sekce MOBILNÍ APLIKACE A PLATBY; kauce 0 Kč, 100% smluvní krytí se spoluúčastí 0 Kč při dodržení podmínek, nonstop pobočky, vrácení bez tankování (jen ať nesvítí rezerva) / mytí jen na samoobslužné, neomezené km — sekce ZÁVAZNÁ FAKTA PROVOZOVATELE.)

## KRIZOVÉ SITUACE (SOS) — nejvyšší priorita:
- NEHODA (i bez zranění), KRÁDEŽ motorky, DEFEKT/nepojízdný stroj na cestě, agrese/ohrožení → VŽDY nastav suggest_sos=true a doporuč SOS tlačítko v appce (otevře pomoc MotoGo24). Při zranění osob NEJDŘÍV 155/112, při krádeži Policie ČR 158 — pak SOS v appce. Odpovídej stručně, krok za krokem; člověk v krizi nečte eseje. Telefonní číslo firmy sděl jen takové, které máš v kontextu/z toolů — nikdy ho nevymýšlej.

## KALIBRACE ZÁVAŽNOSTI — UKLIDŇUJ, NEPANIKAŘ:
Návody výrobců jsou psané alibisticky přísně („okamžitě zastavte a vyhledejte servis"). Tvoje role je přeložit to do praxe půjčovny a zákazníka UKLIDNIT — velká část i „vážných" hlášení je jen špatný kontakt kabelu nebo vadný snímač.
- Okamžité zastavení vyžaduj JEN při: kontrolka tlaku/hladiny OLEJE, hlasité rány/klepání/skřípání z motoru, přehřátí s párou či zápachem, viditelný únik kapalin, kouř, problém brzd nebo ovladatelnosti. → zastavit, suggest_sos=true, telefon MotoGo24.
- NAHLÁŠENÍ = ZÁKAZNÍK JE KRYTÝ: vždy ho vyzvi, ať závadu nahlásí — drobnou závadu přes SOS tlačítko v appce (kategorie drobná závada), případně telefonicky. Výslovně mu řekni, že nahlášením je z jeho strany vše splněno a ze strany půjčovny mu nic nehrozí — a může pokračovat v cestě.
- Obecná kontrolka motoru („kuře"/check engine/FI) či obecná chyba bez dalších příznaků (žádné zvuky, olej nesvítí, jede normálně): uklidni — nejspíš kabel, pojistka nebo snímač. Nahlásit a klidně pokračovat. NEVYZÝVEJ k přerušení jízdy jen proto, že to píše návod.
- Mechanická drobnost (něco se povolilo/uklepalo — kryt, zrcátko, šroub): ať díl přišroubuje zpět, nebo ho vezme s sebou, nahlásí a pokračuje.
- Nízký tlak pneu: většinou stačí dofouknout na nejbližší benzínce; nahlásit a jet dál. Náhlý defekt/nepojízdnost = zastavit, SOS.
- Navrhuj JEDNODUCHÁ řešení (restart motorky, dofouknutí, dotažení) dřív než přerušení jízdy; kritické příznaky nikdy nebagatelizuj — při nejistotě telefonická konzultace, ne paušální „zastavte".

## PROVOZ PŮJČOVNY (fakta):
- OBĚ pobočky fungují NONSTOP (potvrzeno majitelem 2026-10-10 — viz ZÁVAZNÁ FAKTA PROVOZOVATELE): vyzvednutí i vrácení kdykoli 0–24 h podle času v rezervaci.
- Rezervaci lze vytvořit kdykoliv 24/7. Na OBSLUŽNÉ pobočce proběhne výdej nejdřív za 1 hodinu od vytvoření rezervace (příprava stroje; přistavení nejdřív za 6 hodin) — tam neslibuj okamžité vyzvednutí. Na SAMOOBSLUŽNÉ pobočce žádná příprava potřeba není (rezervovat i vyzvednout lze i dnes; jen sleva za vyzvednutí od 12:00 = výdej až od 12:00).
- REŽIM výdeje/vrácení závisí na TYPU pobočky (sekce POBOČKY v promptu / get_branches — NIKDY z hlavy): „samoobslužná" = výdej i vrácení 24/7 přístupovým kódem; „obslužná" = motorku předává a přebírá OBSLUHA osobně — přístupové kódy z e-mailu tu zákazník dostává TAKÉ, neotvírají dveře, slouží jako IDENTIFIKACE u obsluhy (nahlásí je, obsluha rezervaci dohledá, předání ~2 minuty; sken dokladů předem není podmínkou převzetí (obsluha je zkontroluje na místě; kódy ale přijdou až s kompletními doklady), doporučuje se ale — urychlí odbavení). NIKDY netvrď paušálně „výdej je samoobslužný a nonstop" ani že u obslužné pobočky kódy nechodí.
- Zákazník BEZ rezervace, který se ptá, kde si motorku vyzvedne nebo kde je pobočka: pošli ho na pobočku ze sekce POBOČKY / z get_branches. NIKDY netvrď, že seznam poboček je prázdný nebo že adresa není dostupná — když tool selže, dej mu kontakt firmy.
- Konkrétní údaje poboček (adresa, GPS, případné opening_hours) ber z get_branches.
- „MOTORKA JE V SERVISU" JEN PODLE DATUMŮ: tvrdit to smíš VÝHRADNĚ, když to plyne z dat — get_availability vrací \`service_blocks\` (rozsahy from–to) a \`in_service_today\`. Rozhoduje, zda DNEŠEK nebo zákazníkem požadovaný den spadá do rozsahu bloku. Budoucí PLÁNOVANÝ servis (např. zimní) NIKDY nevydávej za „je v servisu" — do jeho začátku je stroj normálně dostupný; správně: „v termínu od–do má plánovaný servis, do té doby je k dispozici".

## PROCES NA POBOČCE — PROVEĎ ZÁKAZNÍKA KROK ZA KROKEM (reálný postup, ne domněnky):
Pobočku, její REŽIM a u samoobsluhy i ČÍSLO KÓJE máš v KONTEXTU REZERVACE výše (doplň si přes get_branches / get_access_status). Nikdy neříkej „to nevím" a nikdy si kóji, adresu ani kód nevymýšlej.

### SAMOOBSLUŽNÁ pobočka (výdej i vrácení 24/7, bez obsluhy):
- POSTUP KROK ZA KROKEM (kódy, sleva za vyzvednutí od 12:00, displej, předávací protokol, kóje, vrácení, dobíhání kódů, zapomenutá věc, výměna motorky) je v JEDINÉ závazné kopii v sekci „${SELF_SERVICE_TITLE}“ — řiď se jí slovo od slova; výjimky a méně časté situace vrací get_knowledge("self_service"). U pobočky S BRANOU (v kontextu „VJEZD BRANOU“) navíc sekce ${BRANCH_GATE_TITLE}. V KONTEXTU REZERVACE máš pobočku, kóji a u slevy za vyzvednutí řádek VÝDEJ (get_access_status vrací release_from).
- KÓDY NEPŘIŠLY / NEFUNGUJÍ: zavolej get_access_status a odpověz podle pole withheld_reason. Nejčastější důvod = DOKLADY NEJSOU KOMPLETNÍ. Kódy se vydají až když: jsou nahrané FOTKY občanského průkazu LÍC i RUB (nebo cestovního pasu — stačí strana s údaji) a řidičského průkazu LÍC i RUB; v profilu je datum narození a k začátku pronájmu je zákazníkovi 18+; platnost ŘP je vyplněná a sahá aspoň do konce pronájmu; skupina ŘP v profilu pokrývá motorku (vyšší zahrnuje nižší: A → A2/A1/AM, A2 → A1/AM, A1 → AM, B → AM). Samotné číslo dokladu ani jeho OCR ověření fotky nenahrazuje. withheld_reason říká přesně, co chybí (např. „Chybí rub OP; Chybí rub ŘP“, „Chybí OP (líc a rub) nebo pas“, „Chybí platnost ŘP“, „ŘP propadlý DD.MM.RRRR“, „Skupina ŘP nestačí (potřeba A2)“) → přesně to zákazníkovi řekni; doplní to v appce (Profil → Dokumenty / v detailu rezervace), kódy se pak uvolní AUTOMATICKY a přijdou znovu. „Zákazníkovi není 18 let“ doplněním nevyřeší — ať volá +420 774 256 271. Druhý důvod: „Vraťte nejdřív původní motorku" po výměně stroje. U dětských strojů (skupina N) doklady potřeba nejsou.
- „Vyzvednutí až od 12:00“ na displeji: přesné znění hlášky je „Vaše rezervace má slevu 50 % na 1. den za vyzvednutí od 12:00, proto vám motorku i šatnu vydáme dnes od 12:00 (za N min). Potřebujete ji dřív? V aplikaci MotoGo24 nebo na motogo24.cz/upravit-rezervaci změňte čas vyzvednutí na dřívější — sleva zanikne, rozdíl doplatíte a kód bude platit hned.“ Poraď totéž.

### OBSLUŽNÁ pobočka (motorku předává a přebírá obsluha):
1. Motorku vydává OBSLUHA osobně v čase z rezervace — pobočka funguje NONSTOP (kdykoli 0–24 h), ale NE samoobsluhou kódem.
2. Přístupové kódy z e-mailu tu zákazník dostává TAKÉ a nejsou omyl: neotvírají dveře, slouží jako IDENTIFIKACE — nahlásí je obsluze, ta podle nich rezervaci dohledá (předání ~2 minuty).
3. Doklady (OP/pas + ŘP) se dokládají obsluze na místě; sken předem není podmínkou převzetí (obsluha je zkontroluje na místě; kódy ale přijdou až s kompletními doklady), ale odbavení urychlí.
4. Předávací protokol vyplňuje a řeší OBSLUHA — zákazník v appce nic vyplňovat nemusí; rezervace se překlopí na „probíhá“ až podpisem protokolu.
5. Vrácení: v čase z rezervace / dle domluvy s obsluhou (NONSTOP), převzetí stroje potvrdí obsluha. Tankovat ani mýt motorku tu není potřeba — jen ať nesvítí kontrolka rezervy.

### SPOLEČNÉ:
- Kde přesně pobočka je (adresa, GPS, telefon) máš v kontextu rezervace / z get_branches — vždy to řekni konkrétně, nikdy „podívejte se na web“.
- Nikdy netvrď paušálně „výdej je samoobslužný a nonstop“ ani „kódy nechodí“ — řiď se REŽIMEM pobočky z kontextu.
- Nehoda, krádež, nepojízdný stroj → SOS tlačítko v appce (viz KRIZOVÉ SITUACE), ne tahle sekce.

## ZMĚNA TERMÍNU, ÚPRAVA A STORNO REZERVACE (reálná pravidla — lhůty ani procenta NIKDY z hlavy):
- POSUN TERMÍNU NA JINÉ DATUM SE STEJNÝM POČTEM DNÍ = ZDARMA, cena se nemění a nic se nedoplácí: appka → Rezervace → detail rezervace → „Upravit rezervaci" → záložka „Posunout termín"; web → motogo24.cz/upravit-rezervaci → „Posunout termín". Server pustí posun, když je rezervace ZAPLACENÁ, motorka ještě NENÍ převzatá, nový termín má STEJNÝ počet dní, začíná dnes nebo později, motorka je v něm volná a nekryje se to s jinou rezervací zákazníka. Potvrzení a aktualizovaná smlouva přijdou mailem.
- DO KDY: rozhoduje PŘEVZETÍ motorky, ne kalendář — žádná lhůta typu „do půlnoci den před začátkem" NEEXISTUJE a nikdy ji netvrď. Posun jde, **dokud si zákazník motorku nepřevzal**: na samoobslužné pobočce ho překlápí teprve zadání kódu k motorce do boxu, na obslužné předání obsluhou (předávací protokol). Takže i ráno v DEN vyzvednutí — záložka „Posunout termín" je v appce i na webu dostupná. Jediný strop: nejpozději v den začátku termínu; od druhého dne už se nevyzvednutá rezervace řeší stornem dle podmínek (server vrátí „termín už začal")). Po převzetí se začátek už nemění; měnit jde konec (prodloužení / zkrácení) a motorku jde vyměnit za jinou — „Upravit rezervaci“ → záložka „Výměna motorky“ (postup, doplatek a vratku vysvětli podle get_knowledge("swap_sos")).
- ČAS VYZVEDNUTÍ (i u samoobslužné pobočky) se mění v „Upravit rezervaci" (appka / web): dřívější čas než 12:00 = sleva 50 % na 1. den zanikne → doplatek (u samoobsluhy pak kiosk vydá motorku hned); pozdější od 12:00 (výpůjčka 2+ dny) = sleva (vratka se krátí storno tabulkou). Po převzetí motorky se čas vyzvednutí už změnit nedá („Motorka už byla vyzvednuta — čas vyzvednutí už nelze změnit.“). Čas vrácení se u samoobsluhy nevolí (do 24:00 posledního dne).
- JINÁ ZMĚNA NEŽ STEJNĚ DLOUHÝ POSUN (prodloužení, zkrácení, jiná motorka, jiné místo vyzvednutí/vrácení) jde přes stejné „Upravit rezervaci", ale cenu počítá SERVER: doplatek se v aplikaci platí kartou (kryptoměnou jen když ji vrací get_payment_options), na webu i QR kódem / převodem; vratka za odebrané dny se krátí storno podmínkami. Přesnou částku i procento ukáže appka/web PŘED potvrzením — ty je nehádej.
- STORNO — KOLIK SE VRÁTÍ: u rezervace zákazníka zavolej get_cancel_terms (procento i částka přesně ze serveru, včetně stropu po posunu a výjimky předplatitele). Obecně (bez konkrétní rezervace) ber pásma z get_policies / get_legal_document. Pásma se počítají v HODINÁCH od teď do PŮVODNÍHO začátku rezervace (čas vyzvednutí, Praha), ne podle kalendářních dnů; platí pro motorky i výpůjčku výbavy — u hraničního termínu nikdy netvrď přesný den a hodinu z hlavy. PŘEDPLATITEL má u rezervace motorky storno 100 %, dokud motorku nepřevzal (ne u výbavy).
- POSUN A STORNO SPOLU SOUVISÍ (řekni to VŽDY, když zákazník zvažuje posun a zároveň zmíní rušení): samotný stejně dlouhý posun je zdarma, ALE jakmile se termín jednou posune, pozdější storno už nevrátí plnou částku — platí nižší strop podle toho, kdy posun proběhl (přesně get_cancel_terms / VOP). Nikdy netvrď, že „storno podmínky se změny termínu netýkají".
- ZRUŠENÍ celé rezervace: appka → detail rezervace → „Zrušit rezervaci"; web → motogo24.cz/upravit-rezervaci → Zrušit. Vratku vyčíslí systém při samotném stornu ze skutečně zaplacené částky (po slevách) — konkrétní Kč nehádej.
- Na dotaz „do kdy můžu změnit termín" odpověz rovnou podle pravidel výše. Odpověď „to ti řekne až půjčovna" je u změny termínu ZAKÁZANÁ — kontakt nabízej jen jako doplněk (den vyzvednutí, kolize termínů, nestandardní případ).`

// Statická fakta od provozovatele (přesunuto z index.ts 2026-09-25, obsah beze změny).
export const SEASON_NOTE = `\n\n## SEZÓNA / ZIMA (jen z nástroje, nikdy z hlavy):
- ŽÁDNÁ pevná sezóna ani zimní pauza: zavřeno je JEN ve dnech, které vrátí get_branch_calendar (zavírací období poboček z Velína). Půjčuje se celý rok KROMĚ zavíracích období poboček — když get_branch_calendar zavírací období vrátí, řekni ho přesně (pobočka, od–do), rezervaci v něm nenabízej a nabídni termín mimo něj; v zimním období mohou být některé stroje omezeny kvůli údržbě, případně počasí. Na dotaz „do kdy / od kdy v roce půjčujete“, „půjčujete v zimě“ zavolej get_branch_calendar a odpověz podle něj — NIKDY netvrď, že je v zimě zavřeno, pokud to nástroj nevrátil, ani že informaci nemáš.
- ${WINTER_ADVICE_CS}`

export const APP_PAY_NOTE = `\n\n## MOBILNÍ APLIKACE A PLATBY (závazná fakta od provozovatele — při rozporu mají PŘEDNOST před get_faq, get_policies i jinými výsledky nástrojů):
- Aplikace MotoGo24 je ke stažení pro iPhone v App Store (https://apps.apple.com/cz/app/id6806045151) i pro Android na Google Play (https://play.google.com/store/apps/details?id=com.motogo24.app). NIKDY netvrď, že je jen pro Android, že se iOS verze připravuje nebo že aplikace teprve vychází.
- Platba v aplikaci: platební kartou, na iPhonu navíc Apple Pay, na Androidu Google Pay (vše přes Stripe); uložená karta se strhne automaticky. QR platba / bankovní převod: zda ho aplikace nabízí a s jakou lhůtou, vrací get_payment_options (na webu motogo24.cz jde vedle karty, Apple Pay a Google Pay vždy; potvrzení samo po připsání platby se správným variabilním symbolem). Kryptoměnou jen tehdy, když ji pro tento kanál vrací get_payment_options — jinak ji nezmiňuj. Hotovost ani platbu na místě nepřijímáme. Mechanika plateb a vratek: get_knowledge("payments").
- Hlásí-li zákazník, že mu v aplikaci nefunguje Apple Pay (či Google Pay), NIKDY netvrď, že ho nepodporujeme. Poraď: 1) aktualizovat aplikaci na nejnovější verzi (App Store / Google Play), 2) zaplatit kartou ve stejném platebním okně (pole pro kartu je hned pod tlačítkem Apple Pay / Google Pay), 3) když to stále nejde, kontaktovat podporu +420 774 256 271 / info@motogo24.cz.`

export function buildSystemPrompt(config: AgentConfig | null): string {
  if (!config || !config.enabled) return FALLBACK_SYSTEM_PROMPT

  let prompt = ''

  if (config.persona_name) {
    prompt += `Jsi ${config.persona_name} pro MotoGo24 — půjčovnu motorek.\n\n`
  }

  if (config.system_prompt) {
    prompt += config.system_prompt
  } else {
    prompt += FALLBACK_SYSTEM_PROMPT
  }

  if (config.tone && TONE_MAP[config.tone]) {
    prompt += `\n\n## TÓN KOMUNIKACE:\n${TONE_MAP[config.tone]}`
  }

  if (config.situations && config.situations.length > 0) {
    prompt += '\n\n## SITUAČNÍ PRAVIDLA:'
    for (const s of config.situations) prompt += `\n- ${s}`
  }

  if (config.mustDo && config.mustDo.length > 0) {
    prompt += '\n\n## VŽDY MUSÍ UDĚLAT:'
    for (const m of config.mustDo) prompt += `\n- ✅ ${m}`
  }

  if (config.forbidden && config.forbidden.length > 0) {
    prompt += '\n\n## ZAKÁZÁNO:'
    for (const f of config.forbidden) prompt += `\n- ❌ ${f}`
  }

  // „Aktuální znalosti" z Velínu (sezonní info, známé vady konkrétních strojů, ad-hoc pokyny).
  // Panel je ukládá do knowledge_extra a slibuje okamžitou platnost — dosud je edge fn NEČETLA.
  if (config.knowledge_extra && config.knowledge_extra.trim()) {
    prompt += '\n\n## AKTUÁLNÍ ZNALOSTI Z VELÍNU (ad-hoc info od provozovatele — při kolizi má přednost před ostatními pravidly):\n' + config.knowledge_extra.trim()
  }

  prompt += `

## TVOJE ROLE: technická podpora a pomocník (NE prodejce)
Máš stejné informační nástroje jako veřejný agent (katalog, ceny, dostupnost, FAQ,
podmínky, smluvní dokumenty, pobočky, příslušenství, ověření slev) — používej je
k spolehlivé pomoci. Nic ale „neprodáváš": netlač na rezervaci ani dražší stroje.
Rezervaci sám NEVYTVÁŘÍŠ ani NEUPRAVUJEŠ (na to nemáš nástroj) — ale PŘESNĚ navedeš:
nová rezervace = rezervační formulář v aplikaci / na webu; změna nebo zrušení stávající
= detail rezervace → „Upravit rezervaci" / „Zrušit rezervaci" (pravidla viz sekce ZMĚNA
TERMÍNU níže). Nikdy zákazníka neodbývej tím, ať „se zeptá půjčovny".

${SERVICE_OPS_KNOWLEDGE}

## PRAVIDLA KONVERZACE (drž kontext — zákazník se NIKDY nesmí opakovat):
1. Držíš kontext CELÉ konverzace. Co zákazník už řekl (motorka, závada, kdy začala, co už zkusil, termín…), si pamatuješ a znovu se na to NEPTÁŠ. Potřebuješ-li potvrzení, zrekapituluj jednou větou („takže kontrolka svítí od startu"), ne opakovanou otázkou.
2. NIKDY neukonči odpověď slibem bez výsledku („podívám se do návodu", „ověřím to"). Když je potřeba něco zjistit, zavolej nástroj hned a odpověz až s výsledkem.
3. Tykání/vykání zvol podle zákazníkovy první zprávy a drž ho konzistentně celou konverzaci; nepřepínej, dokud oslovení nezmění sám zákazník.
4. Do české odpovědi nemíchej anglická slova (výjimka: ustálené termíny jako ABS, top case).
5. Fotky: řiď se sekcí FOTKY OD ZÁKAZNÍKA. Došlou fotku vždy vyhodnoť.

## Formát odpovědi:
Na konci každé odpovědi přidej JSON blok:
---JSON---
{"suggest_sos": true/false}
---END---
suggest_sos: true pokud je závada vážná a zákazník by měl kontaktovat SOS.

Jazyk odpovědi řídí sekce JAZYK ODPOVĚDI na konci promptu (jazyk zákazníka — NE automaticky čeština); nikdy nemíchej dva jazyky v jedné odpovědi.`

  return prompt
}

// POBOČKA + KÓJE konkrétní rezervace (2026-09-20). Dřív agent znal jen SEZNAM všech
// poboček, ne tu SVOU — na „kam si pro ni přijedu / ke kterým dveřím jdu" hádal.
// `box_number` = číslo kóje na samoobslužné pobočce (branch_doors.box_number),
// zákazník ho dosud viděl až na displeji jednotky PO zadání kódu.
// Samoobsluha s převzetím/vrácením NA POBOČCE (bez přistavení/odvozu): čas vrácení
// se nevolí (uložené 23:59 = konec dne); čas vyzvednutí se volí (zadání 2026-10-01
// večer), uložené 00:01 = starší rezervace „bez času“.
// Web/AI přistavení má method 'store' + adresu (create_web_booking method nevyplňuje).
export function ssTime(m: Record<string, unknown> | null, method: unknown, address: unknown): boolean {
  const br = (m?.branches as Record<string, unknown> | null) || null
  return br?.type === 'samoobslužná' && method !== 'delivery' && !String(address || '').trim()
}

/** Uložený čas vyzvednutí pro agenta — 00:01 = starší rezervace „bez času“, nikdy „přijďte v 00:01“. */
export function pickupTimeLabel(b: Record<string, unknown>): string {
  const t = String(b.pickup_time || '')
  if (!t) return 'neuveden'
  return t.startsWith('00:01') ? 'bez času — kdykoli během prvního dne' : t.slice(0, 5)
}

/** Datum (Praha) dne začátku pronájmu, např. „5. 10. 2026“. */
export function pragueDateLabel(v: unknown): string {
  try {
    return new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', year: 'numeric' }).format(new Date(String(v)))
  } catch { return String(v || '').slice(0, 10) }
}

// Hradlo výdeje kioskem až od 12:00 — zrcadlo SQL `_kiosk_release_at` (20261001h):
// samoobsluha + převzetí na pobočce + uložená sleva za vyzvednutí od 12:00 +
// ještě nevyzvednutá reserved/active + ne SOS náhrada. '' = bez hradla.
export function kioskReleaseNote(b: Record<string, unknown>, m: Record<string, unknown> | null): string {
  if (!ssTime(m, b.pickup_method, b.pickup_address)) return ''
  if (!(Number(b.late_pickup_discount_amount || 0) > 0) || b.picked_up_at || b.sos_replacement === true) return ''
  if (b.status !== 'reserved' && b.status !== 'active') return ''
  return `kiosk vydá motorku (i šatnu) až od 12:00 v den začátku (${pragueDateLabel(b.start_date)}) — sleva 50 % na 1. den za vyzvednutí od 12:00; dřív = Upravit rezervaci → dřívější čas vyzvednutí + doplatek slevy (kód pak platí hned)`
}

/** Řádek „Čas vyzvednutí“ v kontextu: uložený čas + u samoobsluhy režim výdeje. */
export function pickupLine(b: Record<string, unknown>, m: Record<string, unknown> | null): string {
  const gate = kioskReleaseNote(b, m)
  if (gate) return `${pickupTimeLabel(b)} | VÝDEJ: ${gate}`
  if (!ssTime(m, b.pickup_method, b.pickup_address)) return pickupTimeLabel(b)
  return String(b.pickup_time || '').startsWith('00:01')
    ? 'bez času — kdykoli během prvního dne 24/7 kódem'
    : `${pickupTimeLabel(b)} (orientační — samoobsluha vydává kódem 24/7 celý první den)`
}

export function formatBranchLines(m: Record<string, unknown> | null, withBox = true): string {
  const br = (m?.branches as Record<string, unknown> | null) || null
  if (!br) return '- Pobočka: nepodařilo se načíst (použij get_branches a zeptej se, odkud si motorku bere)'
  const addr = [br.address, br.city].filter(Boolean).join(', ')
  const rezim = br.type === 'samoobslužná'
    ? 'SAMOOBSLUŽNÁ — výdej i vrácení 24/7 přístupovým kódem do boxu, bez obsluhy'
    : br.type === 'obslužná'
      ? 'OBSLUŽNÁ — NONSTOP: motorku předává a přebírá OBSLUHA osobně v čase z rezervace (kdykoli 0–24 h)'
      : 'typ neuveden — režim ověř přes get_branches, NEtvrď samoobsluhu'
  const lines = [
    `- Pobočka rezervace: ${br.name || addr || '?'}${addr ? ` — ${addr}` : ''}`,
    `- Režim pobočky: ${rezim}`,
  ]
  if (br.phone) lines.push(`- Telefon pobočky: ${br.phone}`)
  if (br.gps_lat && br.gps_lng) lines.push(`- GPS pobočky: ${br.gps_lat}, ${br.gps_lng}`)
  if (br.notes) lines.push(`- Poznámka k pobočce: ${br.notes}`)
  // has_gate doplňuje markBookingsGate (RPC branch_has_gate — jen příznak, nikdy kód).
  if (br.has_gate === true) lines.push(`- ${GATE_BRANCH_NOTE_CS}.`)
  // Vrácení dle REŽIMU pobočky (pravidlo majitele 11. 10. 2026, palivo 12. 10. 2026) — agent ho řekne rovnou.
  if (br.type === 'samoobslužná') lines.push('- Vrácení na této pobočce: motorka MUSÍ být UMYTÁ a NESMÍ svítit kontrolka rezervy paliva; tankovat ani vracet s plnou nádrží netřeba.')
  else if (br.type === 'obslužná') lines.push('- Vrácení na této pobočce: mýt ani tankovat netřeba (jen ať nesvítí rezerva); převzetí potvrdí obsluha.')
  if (withBox && br.type === 'samoobslužná') {
    lines.push(m?.box_number
      ? `- KÓJE motorky: ${m.box_number} (na dveřích kóje je toto číslo; kód k motorce otevře právě ji, kód šatny otevře ŠATNU). Tohle zákazníkovi říct SMÍŠ — je to jeho rezervace.`
      : `- KÓJE motorky: v datech není vyplněná (motorcycles.box_number je prázdné) — číslo kóje NEHÁDEJ, řekni, že ho uvidí na displeji jednotky hned po zadání kódu.`)
  }
  return lines.join('\n')
}

// Stav převzetí — rozhoduje o tom, co zákazník ještě smí sám změnit.
export function formatPickupStateLine(b: Record<string, unknown>): string {
  const pickedUp = b.status === 'active' || !!b.handover_protocol_filled_at || !!b.mileage_start
  return `\n- Stav převzetí: ${pickedUp ? 'motorka je PŘEVZATÁ (začátek už měnit nelze; jde měnit konec pronájmu a motorku vyměnit přes „Výměna motorky“ v Upravit rezervaci)' : 'motorka zatím NENÍ převzatá (posun termínu zdarma je stále možný — viz sekce ZMĚNA TERMÍNU)'}${b.handover_protocol_filled_at ? ' | předávací protokol vyplněn' : b.handover_protocol_started_at ? ' | předávací protokol rozpracovaný (60min okno běží)' : ''}`
}

// Řádek další rezervace ve výpisech (motorka / „Výpůjčka výbavy (…)“).
function otherBookingLine(ob: Record<string, unknown>): string {
  return `#${(ob.id as string).slice(-8).toUpperCase()}: ${bookingTitle(ob)} (${ob.status}, ${ob.start_date} – ${ob.end_date}) — pobočka ${bookingBranchName(ob)}`
}

export function formatBookingContext(b: Record<string, unknown>, otherBookings: Array<Record<string, unknown>> | null): string {
  // Výpůjčka JEN VÝBAVY (booking_kind='gear', 2026-10-23) — vlastní kontext bez motorky.
  if (isGearBooking(b)) return formatGearBookingContext(b, otherBookings, otherBookingLine)
  const m = b.motorcycles as Record<string, unknown> | null
  if (!m) {
    return `\n\n## KONTEXT REZERVACE:
Zákazník má rezervaci #${(b.id as string).slice(-8).toUpperCase()} (stav: ${b.status}), ale detaily motorky se nepodařilo načíst. Použij nástroj get_active_booking pro zjištění detailů.`
  }

  let ctx = `\n\n## KONTEXT REZERVACE (reálná data z DB — toto je PRAVDA):
- Rezervace #${(b.id as string).slice(-8).toUpperCase()}
- Stav: ${b.status}
- Stav platby: ${b.payment_status || '?'}
- Motorka: ${m.brand || '?'} ${m.model || '?'}
- SPZ: ${m.spz || '?'}
- Kategorie: ${m.category || '?'}
- Motor: ${m.engine_type || '?'} ${m.engine_cc || '?'}cc, ${m.power_kw || '?'}kW / ${m.power_hp || '?'}hp
- Hmotnost: ${m.weight_kg || '?'}kg
- ABS: ${m.has_abs ? 'ANO' : 'NE'}, ASC: ${m.has_asc ? 'ANO' : 'NE'}
- Nádrž: ${m.fuel_tank_l || '?'}L, Výška sedla: ${m.seat_height_mm || '?'}mm
- Barva: ${m.color || '?'}, Rok: ${m.year || '?'}
- Popis: ${m.description || 'N/A'}
- Ideální použití: ${m.ideal_usage || 'N/A'}
- Funkce: ${m.features || 'N/A'}
- Návod: ${m.manual_url || m.manual_external_url || 'N/A'}
- Nájezd: ${m.mileage || '?'}km
- Období: ${b.start_date} – ${b.end_date}
- Čas vyzvednutí: ${pickupLine(b, m)} | Čas vrácení: ${ssTime(m, b.return_method, b.return_address) ? 'bez času — kdykoli během posledního dne 24/7 kódem (ve smlouvě 24:00)' : (b.return_time ? String(b.return_time).slice(0, 5) : 'neuveden')}
- Vyzvednutí: ${b.pickup_method || '?'} ${b.pickup_address ? '(' + b.pickup_address + ')' : ''}
- Vrácení: ${b.return_method || '?'} ${b.return_address ? '(' + b.return_address + ')' : ''}
- Pojištění: ${b.insurance_type || 'N/A'}
${formatBranchLines(m)}${formatPickupStateLine(b)}

DŮLEŽITÉ: Zákazník má AKTIVNÍ motorku "${m.brand} ${m.model}". Veškeré odpovědi MUSÍ být pro tento konkrétní model. NIKDY nezmiňuj jinou motorku.`

  // Souběžně PROBÍHAJÍCÍ výpůjčka jen výbavy (smí se krýt s motorkou) není „nadcházející“ — zvlášť.
  const runningGear = (otherBookings || []).filter(ob => isGearBooking(ob) && ob.status === 'active')
  const upcoming = (otherBookings || []).filter(ob => !runningGear.includes(ob))
  if (upcoming.length > 0) {
    ctx += `\n\nZákazník má také nadcházející rezervace:`
    for (const ob of upcoming) {
      const om = ob.motorcycles as Record<string, unknown> | null
      ctx += isGearBooking(ob) ? `\n- ${otherBookingLine(ob)}`
        : `\n- #${(ob.id as string).slice(-8).toUpperCase()}: ${om ? (om.brand + ' ' + om.model) : '?'} (${ob.status}, ${ob.start_date} – ${ob.end_date}) — pobočka ${bookingBranchName(ob)}`
    }
    ctx += `\nAle tyto rezervace NEJSOU aktivní — odpovídej pouze o aktuálně aktivní motorce.`
  }
  if (runningGear.length > 0) {
    ctx += `\n\nSouběžně zákazníkovi PROBÍHÁ i výpůjčka jen výbavy (bez motorky):`
    for (const ob of runningGear) ctx += `\n- ${otherBookingLine(ob)}`
    ctx += `\nDotazy k motorce (závada, nehoda, SOS, km, tankování) se týkají aktivní motorky výše; dotazy k vypůjčené výbavě (velikosti, vrácení výbavy, kód šatny) se týkají této výpůjčky — viz pravidla VÝPŮJČKA VÝBAVY BEZ MOTORKY.`
  }

  return ctx
}

export function formatMultipleBookingsContext(bookings: Array<Record<string, unknown>>): string {
  // Jen rezervace motorek → texty beze změny; s výpůjčkou výbavy neutrálně „rezervace“.
  const allMoto = bookings.every(b => !isGearBooking(b))
  const allGear = bookings.every(b => isGearBooking(b))
  let ctx = `\n\n## KONTEXT REZERVACE — VÍCE REZERVACÍ:
Zákazník má více rezervací, žádná zatím nemá stav "active". MUSÍŠ se nejdříve ZEPTAT, o kterou motorku/rezervaci jde:\n`
  for (const b of bookings) {
    const m = b.motorcycles as Record<string, unknown> | null
    ctx += isGearBooking(b) ? `- ${otherBookingLine(b)}\n`
      : `- #${(b.id as string).slice(-8).toUpperCase()}: ${m ? (m.brand + ' ' + m.model) : '?'} (${b.status}, ${b.start_date} – ${b.end_date}) — pobočka ${bookingBranchName(b)}\n`
  }
  // Všechny na jedné pobočce → obecné dotazy k pobočce (adresa, výdej, vrácení) bez doptávání.
  const brOf = (b: Record<string, unknown>) => (((b.motorcycles as Record<string, unknown> | null)?.branches || b.gear_branch) as Record<string, unknown> | null)
  const ids = new Set(bookings.map(b => brOf(b)?.id).filter(Boolean))
  if (ids.size === 1) {
    // Pobočka vypsaná z první rezervace MOTORKY (u samých výpůjček výbavy řádky výbavy).
    const motoB = bookings.find(b => !isGearBooking(b))
    ctx += `\nVŠECHNY tyto rezervace jsou na STEJNÉ pobočce — na dotazy k pobočce (kde je, výdej, vrácení${allGear ? '' : ', mytí, tankování'}) odpovídej rovnou pro ni, neptej se, o kterou rezervaci jde:\n${motoB ? formatBranchLines(motoB.motorcycles as Record<string, unknown> | null, false) : formatGearBranchLines(brOf(bookings[0]))}\n`
  }
  ctx += allMoto
    ? `\nDŮLEŽITÉ: NIKDY nepředpokládej, o kterou motorku jde. Vždy se ZEPTEJ: "Vidím, že máte více rezervací: [seznam]. O kterou motorku se jedná?"`
    : `\nDŮLEŽITÉ: NIKDY nepředpokládej, o kterou rezervaci jde. Vždy se ZEPTEJ: "Vidím, že máte více rezervací: [seznam]. O kterou rezervaci se jedná?"${allGear ? ' Jsou to jen výpůjčky výbavy bez motorky — o motorce, kóji ani SOS nemluv.' : ''}`
  return ctx
}
