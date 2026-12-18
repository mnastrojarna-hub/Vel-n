// ===== _shared/agent-knowledge/topic-swap-sos.ts =====
// Téma „výměna motorky, SOS, vozík, zima“ pro get_knowledge (2026-12-17). Mechanika dle SQL
// split_booking_moto_swap / subscription_swap_moto a textů webu (lang/cs.php, záložka „Výměna motorky“).
// Částky NIKDY — doplatek i vratku počítá server a ukáže je náhled v Upravit rezervaci.

import type { AgentChannel } from './channel.ts'
import { bankTransferFor } from './payment-facts.ts'

/** Doporučení pro zimní termíny (majitel 2026-12-17) — jedna kopie pro nástroje i prompt. */
export const WINTER_ADVICE_CS = 'ZIMNÍ TERMÍNY: sezónní uzavírku nepředpokládej — zavřeno je jen ve dnech, které vrátí get_branch_calendar. Půjčuje se celý rok KROMĚ zavíracích období poboček — když get_branch_calendar zavírací období vrátí, řekni ho přesně (pobočka, od–do), rezervaci v něm nenabízej a nabídni termín mimo něj; v zimním období mohou být některé stroje omezeny kvůli údržbě, případně počasí. Na zimní termín doporuč jezdit jen za vyloženě jarního počasí (sucho, bez mrazu), jinak si motorku odvézt na vozíku nebo autem do tepla — např. k moři do Chorvatska nebo do Itálie — kde nehrozí námraza ani posypový štěrk. Je to doporučení kvůli bezpečnosti, ne zákaz.'

export function swapSosTopicCs(ch: AgentChannel, cryptoOn: boolean): string {
  const pay = bankTransferFor(ch).available
    ? `kartou, QR kódem / převodem${cryptoOn ? ' nebo kryptoměnou' : ''}`
    : `kartou${cryptoOn ? ' nebo kryptoměnou' : ''} (QR / převodem tam, kde ho nabízí get_payment_options — dnes na webu)`
  return `VÝMĚNA MOTORKY UPROSTŘED REZERVACE (existuje — NIKDY netvrď, že po převzetí motorku změnit nejde):
- KDE: web → Upravit rezervaci → záložka „Výměna motorky“; aplikace → detail rezervace → „Upravit rezervaci“ → „Výměna motorky“. Zákazník ji dělá SÁM; ty ji neprovádíš, jen vysvětlíš a navedeš.
- KDY: rezervace je zaplacená a ještě běží nebo teprve začne; den výměny musí ležet v termínu rezervace (i první den). U jedné rezervace jde výměna jen jednou; další změnu řeš s obsluhou.
- CO SE STANE: zákazník zvolí den a čas, od kterého pojede na nové motorce. Pokud motorku ještě nepřevzal a mění ji od prvního dne, motorka se v rezervaci prostě nahradí. Jinak původní rezervace k tomu dni skončí a na novou motorku vznikne NAVAZUJÍCÍ rezervace na zbytek termínu.
- CENA: počítá ji server a ukáže PŘED potvrzením. Je-li nová motorka dražší, výměna se provede až PO ZAPLACENÍ doplatku (${pay}); nevyužité dny původní motorky se vrací (nejvýš do skutečně zaplacené částky). Sjednaný odvoz při vrácení přechází na novou část. Částky nehádej.
- PŘEDÁNÍ: výměna proběhne na pobočce předávacím protokolem k nové motorce. Na obslužné pobočce ji předá obsluha. Na samoobslužné: nejdřív VRÁTIT původní motorku do její kóje, potom přijdou nové kódy a protokol k nové motorce se podepíše na displeji.
- VÝPŮJČKA Z PŘEDPLATNÉHO: výměna je bez doplatku (platí se jen případné dny navíc nad limit tarifu).
- NEPLEŤ S PORUCHOU: nepojízdná motorka na cestě není „výměna“, ale SOS (níže) — náhradní motorku tam řeší obsluha.

SOS — NEHODA, PORUCHA, KRÁDEŽ:
- Při zranění NEJDŘÍV 155 / 112, při krádeži Policie ČR 158. Potom SOS tlačítko v aplikaci MotoGo24 (hlášení jde odeslat kdykoli a dostane se k obsluze) nebo SOS telefon firmy — ten je pro nehody a poruchy NONSTOP (viz ZÁVAZNÁ FAKTA PROVOZOVATELE). Běžné dotazy mimo dobu podpory patří do e-mailu nebo do tohoto chatu, ne na SOS linku.
- DEFEKT / PORUCHA — KDO PŘIJEDE (majitel 17. 12. 2026): je-li zákazník v dojezdové vzdálenosti, přijede MotoGo24. Je-li daleko nebo v zahraničí, volá asistenční službu uvedenou na ZELENÉ KARTĚ (a dá vědět přes SOS). Odtah / pomoc na cestě zajišťuje a hradí vždy MotoGo24 nebo pojišťovna (asistence je i u povinného ručení) — zákazník ho jako pravidlo neplatí předem ze svého. O zavinění a náhradě škody nic netvrď — smluvní podmínky (get_legal_document).
- DOKLADY OD MOTORKY jsou vždy v tankvaku nebo v kufru (topcase): zelená karta, záznam o nehodě, osvědčení o registraci (techničák), lékárnička a reflexní vesta — tam je zákazník najde i při silniční kontrole.
- CO NÁSLEDUJE: obsluha se ozve a domluví další postup — podle situace oprava na místě, odvoz motorky nebo NÁHRADNÍ MOTORKA. Náhradní motorka je bez kauce a přebírá sjednaný odvoz původní rezervace; u výpůjčky z předplatného zůstává krytá předplatným. Konkrétní časy dojezdu, ceny oprav ani to, kdo ponese ŠKODU, NESLIBUJ — řídí se smlouvou / VOP (get_legal_document) a rozhodnutím obsluhy.
- VRÁCENÍ NÁHRADNÍ MOTORKY na samoobslužné pobočce: postup stejný, jen pronájem neukončí pobočka sama — dokončí ho obsluha.
- Drobná závada, se kterou jde bezpečně jet: nahlásit (SOS → drobná závada) a pokračovat — nahlášením je zákazník krytý.

VOZÍK (přívěs na motorku): nabízí se jako doplněk rezervace jen na obslužné pobočce; zákazník ho zvolí v rezervačním formuláři na webu nebo v appce (v chatu ho nezakládáš), volný termín vozíku ukáže formulář. Dostupnost a podmínky ber z nástroje, ne z hlavy. Předplatitel má vozík za stejných podmínek jako u běžné rezervace — je v ceně, jen na obslužné pobočce.

ZIMA: sezónní uzavírku NEPŘEDPOKLÁDEJ — zavřené dny poboček vrací jen get_branch_calendar (zavírací období si majitel spravuje ve Velínu). Půjčuje se celý rok KROMĚ zavíracích období poboček — když get_branch_calendar zavírací období vrátí, řekni ho přesně (pobočka, od–do), rezervaci v něm nenabízej a nabídni termín mimo něj; v zimním období mohou být některé stroje omezeny kvůli údržbě, případně počasí. Na zimní termín doporuč: jezdit jen za vyloženě jarního počasí (sucho, bez mrazu), jinak si motorku odvézt na vozíku nebo autem do tepla — typicky k moři do Chorvatska nebo do Itálie — kde nehrozí námraza ani posypový štěrk. Je to doporučení kvůli bezpečnosti, ne zákaz.`
}
