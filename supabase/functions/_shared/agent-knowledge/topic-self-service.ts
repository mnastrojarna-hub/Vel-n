// ===== _shared/agent-knowledge/topic-self-service.ts =====
// SAMOOBSLUŽNÁ POBOČKA — JEDINÁ KOPIE postupu krok za krokem (2026-12-17). Sloučeno z hard-rules bod 32,
// ai-moto-agent SERVICE_OPS_KNOWLEDGE a doplněno dle raspberry/motogo-box/CONTRACT.md §28–§33.
// SELF_SERVICE_FLOW_CS jde do promptu OBOU agentů (nejčastější dotaz zákazníka u dveří — bez dalšího kola
// nástroje); selfServiceTopicCs() = totéž + méně časté situace pro get_knowledge('self_service').
// Pobočka s vjezdovou bránou (kód schránky, parkování) žije dál v ./branch-gate.ts — tady se na ni jen odkazuje.

import { BRANCH_GATE_RULES_CS, BRANCH_GATE_TITLE } from './branch-gate.ts'

export const SELF_SERVICE_TITLE = 'SAMOOBSLUŽNÁ POBOČKA — POSTUP KROK ZA KROKEM'

export const SELF_SERVICE_FLOW_CS = `${SELF_SERVICE_TITLE} (jediná závazná kopie; platí pro každou pobočku typu „samoobslužná“, typ vždy ze sekce POBOČKY / get_branches):
1. KÓDY: k rezervaci motorky patří DVA šestimístné kódy — **kód šatny** (otevře ŠATNU s oblečením) a **kód k motorce** (otevře KÓJI s motorkou). Kód šatny dostane JEN rezervace, která má v šatně co vyzvednout (půjčená výbava, boty, výbava spolujezdce); kdo jede ve všem vlastním, kód šatny nemá a šatnu neotevře. U pobočky S BRANOU přichází navíc jako PRVNÍ kód schránky s klíčem od brány (pořadí brána → šatna → motorka, sekce ${BRANCH_GATE_TITLE}). Kódy chodí po ZAPLACENÍ a DOPLNĚNÍ DOKLADŮ: do aplikace (detail rezervace + Zprávy), e-mailem, SMS a na WhatsApp. Platí od prvního do posledního dne rezervace. ČÍSLICE KÓDU NIKDY NESDĚLUJEŠ, NEOPAKUJEŠ ANI NEHÁDÁŠ — řekneš jen, KDE je zákazník najde; stav kódů ověř nástrojem.
2. SLEVA ZA VYZVEDNUTÍ OD 12:00: rezervaci s touto slevou pobočka vydá — šatnu i motorku — až od 12:00 v den začátku. Kód zadaný dřív displej odmítne („Vyzvednutí až od 12:00“; do zablokování klávesnice se nepočítá). Potřebuje-li zákazník motorku dřív: Upravit rezervaci (aplikace / web) → dřívější čas vyzvednutí → sleva zanikne, rozdíl doplatí a kód platí hned. Jinak počkat do 12:00.
3. NA MÍSTĚ: u vchodu je DOTYKOVÝ DISPLEJ. Zadává se na něm POUZE šestimístný kód (žádná SPZ, žádné přihlášení; kód schránky od brány se na displeji NEzadává). Displej mluví 8 jazyky.
   a) S výbavou ze šatny: kód šatny → šatna se otevře → vzít výbavu, převléknout se → ZAVŘÍT dveře šatny → na displeji se objeví PŘEDÁVACÍ PROTOKOL.
   b) S vlastní výbavou: rovnou kód k motorce → protokol se ukáže před otevřením kóje.
4. PŘEDÁVACÍ PROTOKOL: zákazník ho podepisuje SÁM a VÝHRADNĚ na displeji pobočky (v aplikaci ani na webu se nevyplňuje ani nepodepisuje): zkontroluje výbavu a velikosti, nahlásí případné poškození, zapíše stav kilometrů, PODEPÍŠE PRSTEM a podpis potvrdí kódem k motorce. BEZ PODEPSANÉHO PROTOKOLU SE KÓJE S MOTORKOU NEOTEVŘE; sám se nevyplní. Po podpisu zmizí z displeje; podepsaný protokol (PDF) přijde e-mailem a je v aplikaci v Dokumentech rezervace.
5. KÓJE: po protokolu se otevře JEHO kóje a displej ukáže „Otevřeno — Kóje N“ — číslo kóje předem znát nemusí (a ty si ho nikdy nevymýšlíš). Dveře je třeba otevřít DO 30 SEKUND, jinak relace skončí a kód se prostě zadá znovu. Po odjezdu dveře kóje zavřít.
6. KDYŽ TO NEJDE: 5 neplatných pokusů během 5 minut = klávesnice se na 15 minut zablokuje (počkat, nebo zavolat). „Dveře jsou už otevřené“ → zavřít a zadat kód znovu. „Porucha / modul nedostupný“ → věc pobočky, ať zavolá na kontakt firmy. Výpadek internetu na pobočce výdej NEZASTAVÍ (kódy se ověřují i bez spojení). Kód „už neplatí“ → rezervace skončila, byla zrušena, nebo ji nahradila výměna motorky (viz 9).
7. VRÁCENÍ: kdykoli 24/7 do konce posledního dne, bez obsluhy a bez potvrzování v aplikaci; čas vrácení se nehlásí. Motorka se vrací UMYTÁ a tak, aby NESVÍTILA kontrolka rezervy paliva (plná nádrž není potřeba). Postup: TENTÝŽ kód k motorce → na displeji zapsat stav kilometrů (bez něj se kóje neotevře) → zaparkovat do SVÉ kóje → zavřít dveře (zámek se zajistí sám). Výbavu vrátit kódem šatny a šatnu ZAVŘÍT.
   - Vrácení v POSLEDNÍ den pronájmu (nebo později) pronájem UKONČÍ SAMO: čas vrácení = zavření dveří kóje; přijde e-mail s konečnou fakturou.
   - Kódy pak DOBÍHAJÍ jen krátce: kód k motorce asi 15 minut po zavření kóje, kód šatny asi 15 minut po zavření šatny (kdo vrátil výbavu dřív než motorku, tomu se počítá od zavření kóje; kdo šatnu ještě nezavřel, tomu kód šatny platí do konce posledního dne). V té době jde kóji i šatnu ještě otevřít (zapomenutá věc).
   - Zaparkování DŘÍV než v poslední den pronájem NEUKONČÍ — kódy platí dál a motorku si zákazník může do konce termínu znovu vzít. Chce-li skončit dřív s vratkou, je to zkrácení rezervace (Upravit rezervaci).
8. ZAPOMENUTÁ VĚC, když už kódy neplatí: ať zavolá na telefon firmy — obsluha vydá KRÁTKODOBÝ KÓD (6 číslic, otevře jen ty jedny dveře, platí jen krátce) a nadiktuje ho. Ty žádný kód nevydáváš, nesděluješ ani neslibuješ jeho platnost.
9. VÝMĚNA MOTORKY na samoobslužné pobočce: nejdřív VRÁTIT původní motorku do její kóje (dokud není vrácená, kódy k nové se nevydají — „Vraťte nejdřív původní motorku“), pak přijdou NOVÉ kódy a na displeji se podepíše protokol k nové motorce.`

const EXTRA_CS = `MÉNĚ ČASTÉ SITUACE (samoobsluha):
- KÓDY NEPŘIŠLY: nejčastěji chybí doklady (fotky občanského průkazu líc + rub nebo pasu a řidičského průkazu líc + rub, datum narození 18+, platnost a skupina ŘP) nebo platba; u výpůjčky z předplatného i neuhrazené období předplatného. Přesný důvod vrátí nástroj stavu rezervace (aplikace get_access_status → withheld_reason; web get_booking_readiness) — řekni přesně to a kde to doplnit; kódy se pak uvolní SAMY a přijdou znovu. U dětských strojů (skupina N) doklady potřeba nejsou.
- VÝPŮJČKA JEN VÝBAVY (bez motorky; jen když je na samoobsluze zapnutá): zákazník má JEN kód šatny (+ kód schránky od brány). Kód šatny → vzít výbavu → zavřít → na displeji protokol jen s výbavou (velikosti, aspoň jeden kus musí zůstat) → podpis prstem, potvrzuje se KÓDEM ŠATNY. Vrácení: tentýž kód šatny → výbavu do šatny → zavřít → displej se zeptá „Vracíš všechnu výbavu?“ → „Ano“ = výpůjčka se ukončí, kód dobíhá asi 15 minut; „Ne“ = výpůjčka běží dál.
- CO SE NEUKONČÍ SAMO (dokončí obsluha, zákazník jen vrátí podle postupu a nic dalšího nedělá): náhradní motorka po SOS, rezervace s vozíkem, nezaplacená rezervace. Když konečná faktura po takovém vrácení nepřišla hned, je to v pořádku.
- VYZVEDNUTÍ JINOU OSOBOU (majitel 17. 12. 2026): motorku i výbavu může na samoobslužné pobočce vyzvednout kdokoli, komu nájemce dal své kódy (ty je nesděluješ nikomu). ŘÍDIT ale smí jen nájemce uvedený ve smlouvě — kdo vyzvedl, sám jet nesmí.
- OTEVŘENÍ DVEŘÍ BEZ KÓDU (vypáčení, podržení cizích dveří): pobočka je hlídaná — obsluze se hned hlásí poplach. Zákazník má otevírat jen své dveře svým kódem a zavírat po sobě.
- KRÁTKODOBÝ KÓD od obsluhy: funguje i při výpadku internetu pobočky, jen na ty jedny dveře.
- PŘISTAVENÍ ZE SAMOOBSLUŽNÉ POBOČKY: běžně se ze samoobslužné pobočky NEPŘISTAVUJE. Výjimka jen pro předplatitele, a jen když ji nástroj předplatného vrací jako zapnutou (self_service_delivery=true): motorku pak zákazníkovi přiveze obsluha a předávací protokol se podepisuje u ní, ne na displeji.
- OBSLUŽNÁ POBOČKA (pro srovnání): motorku předává a přebírá OBSLUHA osobně v čase z rezervace; kódy z e-mailu tam slouží jen jako identifikace; protokol řeší obsluha; mýt ani tankovat není potřeba (jen ať nesvítí rezerva).`

/** Text tématu pro get_knowledge('self_service'). `gearSelfService` = gear_rental.self_service_enabled. */
export function selfServiceTopicCs(gearSelfService: boolean, subDeliveryFromSelfService: boolean | null): string {
  const live = `ŽIVÝ STAV: výpůjčka jen výbavy na samoobslužné pobočce je ${gearSelfService ? 'ZAPNUTÁ' : 'VYPNUTÁ — nenabízej ji tam (jen obslužná pobočka)'}; přistavení předplatiteli ze samoobslužné pobočky je ${subDeliveryFromSelfService === true ? 'ZAPNUTÉ' : subDeliveryFromSelfService === false ? 'VYPNUTÉ' : 'neznámé — ber jako vypnuté'}.`
  return `${SELF_SERVICE_FLOW_CS}\n\n${EXTRA_CS}\n\n${live}\n\n${BRANCH_GATE_RULES_CS}`
}
