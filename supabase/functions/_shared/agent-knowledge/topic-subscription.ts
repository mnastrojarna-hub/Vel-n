// ===== _shared/agent-knowledge/topic-subscription.ts =====
// Téma „předplatné“ pro get_knowledge (2026-12-17): MECHANIKA bez čísel. Ceny, limity, lhůty, sazby, pobočky a
// stav prodeje vrací živě get_subscription_info (get_subscription_offer + nastavení Velína); vlastní stav
// předplatitele get_my_subscription (jen aplikace, JWT zákazníka). Co server dělá, je ověřeno z SQL 20261215a*.

import type { AgentChannel } from './channel.ts'
import { OFF_NO_PROMISE_CS, SUB_OFF_REPLY_CS } from './off-wording.ts'
import { subPurchaseCodesCs, type SubPurchaseCodes } from './topic-subscription-codes.ts'
import { subCompanyInvoiceCs } from './topic-subscription-company.ts'

/** Pojem z Velína — NIKDY „rezervace dopředu“. */
export const SUB_MAX_FUTURE_TERM = 'maximální počet nadcházejících rezervací najednou'

/** Krátké pravidlo pro kanál, kde se předplatné neprodává (majitel 2026-12-17: vypnuté = mlčet). */
export const SUB_SALES_CLOSED_CS = `PRODEJ PŘEDPLATNÉHO JE V TOMTO KANÁLU TEĎ VYPNUTÝ: předplatné NEPRODÁVEJ, neodkazuj na jeho koupi ani na jeho stránku a NEUVÁDĚJ jeho ceny ani tarify. Sám ho NIKDY nezmiňuj. Na přímý dotaz řekni jen: „${SUB_OFF_REPLY_CS}“ a nabídni běžnou rezervaci motorky — bez čísel a odkazů. ${OFF_NO_PROMISE_CS} VÝJIMKA: zákazník, který předplatné UŽ MÁ, dostane plnou podporu (čerpání, platby, obnovení, odstoupení) — mechanika je v get_knowledge("subscription").`

export function subscriptionTopicCs(ch: AgentChannel, salesOpen: boolean, codes: SubPurchaseCodes | null = null, companyInvoice = false): string {
  const selling = salesOpen
    ? `PRODEJ V TOMTO KANÁLU BĚŽÍ. Tarify, ceny a limity uváděj VÝHRADNĚ z get_subscription_info (tarif se \`sold_out=true\` nenabízej). ${ch.kind === 'web'
        ? 'Zájemce pošli na stránku Předplatné (odkaz ze sekce ODKAZY NA WEB; koupě po přihlášení), předplatitele na Moje předplatné nebo do aplikace MotoGo24.'
        : 'Zájemce naveď v aplikaci na „Pořídit předplatné“, předplatitele na „Spravovat předplatné“ (totéž jde na webu: Předplatné / Moje předplatné).'}`
    : SUB_SALES_CLOSED_CS
  const own = ch.kind === 'app'
    ? 'Stav přihlášeného zákazníka čti z get_my_subscription (tarif, zaplaceno do, další platba, dluh, od kdy lze čerpat, lhůta odstoupení, výpůjčky). Jestli konkrétní termín a motorku předplatné pokryje, ověř přes check_subscription_booking — vrátí i větu pro zákazníka a nejbližší možný termín.'
    : 'Na webu zákazníka neověříš — jeho vlastní stav (tarif, platby, dluh, čerpání) NEZNÁŠ a nehádáš; pošli ho na Moje předplatné (po přihlášení) nebo do aplikace.'
  return `PŘEDPLATNÉ MotoGo24 — MECHANIKA (čísla VŽDY z nástroje, nikdy z hlavy):
${selling}
${own}

CO TO JE: paušál na půjčování motorek — tarify se liší cenou, délkou jedné výpůjčky, pauzou mezi výpůjčkami a pobočkami. Závazek na období z \`period_months\`; úhrada měsíčně, nebo jednou ročně (roční je levnější o \`annual_discount_pct\` %). PLATÍ SE CELÉ OBDOBÍ — všech 12 měsíců, i v zimě; cena je spočítaná na celý rok. Předplatné běží celý rok (smlouva žádnou sezónu neuvádí); zavřené dny poboček vrací jen get_branch_calendar a v zimním období mohou být některé stroje omezeny kvůli údržbě, případně počasí. V zimě doporuč jezdit jen za vyloženě jarního počasí, nebo si vzít vozík / odvézt motorku autem do tepla (např. k moři do Chorvatska, do Itálie), kde nehrozí námraza a posypový štěrk.
V CENĚ: nájem motorky a půjčení výbavy; kilometry bez omezení. PLATÍ SE NAVÍC jen: přistavení / odvoz (zvýhodněnou sazbou tarifu — \`delivery_km_rate\` + \`delivery_base_fee\`) a dny NAD limit jedné výpůjčky (běžná denní cena).
VOZÍK (přívěs na motorku): předplatitel ho má za STEJNÝCH podmínek jako u běžné rezervace — je v ceně, ale jen na obslužné pobočce (volí se v rezervačním formuláři / v appce).
U VÝPŮJČKY Z PŘEDPLATNÉHO SE NEUPLATNÍ: slevové kódy, dárkové poukazy, věrnostní sleva ani sleva za vyzvednutí od 12:00 (nájem je z předplatného). Výpůjčky z předplatného (nájem 0 Kč) nepřidávají věrnostní body / rank, dny do žebříčku jezdců ani slevový kód na příští výpůjčku — předplatitel ale v žebříčku je jako ostatní (počítají se mu běžné placené výpůjčky). (Sleva při KOUPI předplatného je jiná věc — viz níže.)
${subPurchaseCodesCs(codes)}
${subCompanyInvoiceCs(companyInvoice)}

LIMITY TARIFU (hlídá server):
- nejdelší jedna výpůjčka (\`max_rental_days\`); delší termín jde — dny navíc se doplatí běžnou cenou. Počítají se KALENDÁŘNÍ DNY včetně dne vyzvednutí i dne vrácení (pátek–neděle = 3 dny), na hodinách nezáleží;
- pauza mezi výpůjčkami (\`pause_days\`) — běží i po výpůjčce, kterou zákazník nevyužil; zrušení později než \`late_cancel_hours\` h před začátkem se počítá jako využitá výpůjčka (pauza běží);
- ${SUB_MAX_FUTURE_TERM} (\`max_future_bookings\`) = kolik rezervací z předplatného, které ještě NEZAČALY, smí mít zákazník současně. NENÍ to omezení, jak daleko do budoucna lze rezervovat. NIKDY neříkej „rezervace dopředu“ ani „X rezervací dopředu“ — říkej „nejvýše X nadcházejících rezervací najednou“; další půjde vytvořit po vyzvednutí nebo zrušení některé z nich;
- současně jen jedna motorka z předplatného;
- pobočky: tarif se \`staffed_branches=false\` platí jen na samoobslužných pobočkách (seznam v \`plans[].branches\`).
PŘISTAVENÍ PŘEDPLATITELE: jen na území České republiky (\`cz_only\` se týká MÍSTA přistavení a odvozu — NE bydliště ani národnosti; předplatné si může koupit i cizinec). Ze samoobslužné pobočky jen když je \`self_service_delivery=true\`; jinak platí, že ze samoobslužné pobočky se nepřistavuje.

KOUPĚ: jen přihlášený zákazník 18+ s datem narození v profilu, na webu nebo v aplikaci. Řidičák při koupi mít nemusí (koupit jde i před jeho získáním), ale bez platného řidičského oprávnění odpovídající skupiny motorku nepřevezme a nevyjede. SMLOUVA o předplatném je vždy na jméno zákazníka a nese STEJNÉ údaje totožnosti jako nájemní smlouva: číslo občanského průkazu / pasu a jeho platnost, číslo řidičského průkazu, skupinu a platnost, datum narození, adresu, telefon a e-mail. Zákazník je doplní v kroku koupě stejně jako doklady u rezervace; smlouvu potvrzuje při koupi a zůstává uložená v dokumentech (Moje předplatné / Dokumenty); při změně tarifu vzniká dodatek. Na firmu ani na jinou osobu smlouvu vystavit nejde. Jeden zákazník = jedno předplatné.
OD KDY LZE ČERPAT: hned, pokud při koupi výslovně souhlasil s čerpáním před uplynutím lhůty pro odstoupení; jinak až po ní (v aplikaci \`usable_from\`; souhlas jde dát dodatečně ve správě předplatného).
ÚHRADA: měsíční JEN kartou (strhává se sama). Roční kartou, QR / převodem (kde ho kanál nabízí — get_payment_options) nebo kryptoměnou (je-li v kanálu zapnutá). Jednorázové platby (dny navíc, doplatek vyššího tarifu, dluh) kartou, QR / převodem i kryptoměnou.
OBNOVENÍ: automaticky na další období; předem přijde upozornění (\`renewal_notice_days\` dní před koncem), platba se strhává \`renewal_charge_days_before\` dní před koncem období (číslo ber z get_subscription_info, nikdy z hlavy). Nepovede-li se, má zákazník \`overdue_grace_days\` dní na nápravu, pak předplatné skončí BEZ dluhu. Automatické obnovení jde vypnout ve správě předplatného. Platba, která dorazí po ukončení, předplatné obnoví, jde-li to; jinak se vrací.
ZMĚNY: vyšší tarif hned (poměrný doplatek), nižší až pro další období; přechod z roční úhrady na měsíční ve správě předplatného (když ho server nabízí).
ODSTOUPENÍ: do \`withdrawal_days\` dní od koupě, ve správě předplatného; vratka celá, při „čerpat hned“ poměrně za využitou část; vrací se cestou původní platby (kryptoměna přes odkaz z e-mailu).
NEPLACENÍ (měsíční úhrada): upomínky → pozastavení čerpání (nadcházející výpůjčky se ruší krátce před začátkem) → poslední výzva → zesplatnění zbytku závazku. Dny ber z get_subscription_info (\`dunning\`). Dokud je období neuhrazené, přístupové kódy k výpůjčce se nevydají — po úhradě se uvolní samy.
STORNO: předplatitel má u rezervace motorky storno 100 %, dokud motorku nepřevzal (i u běžné placené rezervace) — get_cancel_terms.
VÝMĚNA MOTORKY u výpůjčky z předplatného: bez doplatku (platí se jen případné dny navíc). Když termín pravidla nepokryjí, nabídne rezervace „Pokračovat za běžnou cenu“ = běžná placená rezervace.
KÓDY ODMÍTNUTÍ: zákazníkovi řekni větu z pole \`message\` nástroje (ne kód) a co udělat dál.
PŘESNÉ SMLUVNÍ ZNĚNÍ (smlouva o předplatném, dodatek): get_legal_document — bez parametru vypíše dostupné dokumenty; ujednání cituj jen z vráceného českého znění, nic nedomýšlej.

CO SMÍŠ / NESMÍŠ: vysvětluješ a naviguješ. Předplatné NEPRODÁVÁŠ, výpůjčku z předplatného NEZAKLÁDÁŠ, platby nespouštíš, tarif neměníš, za zákazníka neodstupuješ. Běžnou placenou rezervaci předplatiteli založit smíš (web) — přistavení se mu spočítá sazbou tarifu samo.`
}
