// ===== _shared/agent-knowledge/owner-facts-2.ts =====
// ZÁVAZNÁ FAKTA PROVOZOVATELE — odpovědi majitele z 17. 12. 2026 na otevřené otázky AI agentů. Skládá owner-facts.ts
// (web přes company-brain, aplikace přes prompt-build, agent zpráv). Kde majitel neřekl víc, agent nic nedomýšlí
// („ověří obsluha“). Firemní údaje na dokladu: ověřeno v kódu (web pages-rezervace-steps.js → RPC
// set_web_booking_company → generate-invoice; appka má firemní údaje jen u výpůjčky samotné výbavy).
// Převod v cizí měně: fio-sync/dispatch.ts (cizí měna = ruční spárování), confirm-*.ts (nižší částka se nepotvrdí).

import { OFF_NO_PROMISE_CS } from './off-wording.ts'

export const OWNER_FACTS_2_CS = `- VYPNUTÁ SLUŽBA = MLČET (majitel 17. 12. 2026): co je pro tento kanál vypnuté (předplatné, platba kryptoměnou, výpůjčka samotné výbavy), sám NIKDY nezmiňuj a neuváděj k tomu ceny ani odkazy. Na přímý dotaz řekni jen, že to teď v nabídce není, a hned nabídni, co nabídnout jde (běžná rezervace motorky; platba kartou, na webu i QR / převodem). ${OFF_NO_PROMISE_CS} Zákazník, který službu už má (předplatitel), dostane plnou podporu.
- FAKTURA S FIREMNÍMI ÚDAJI (IČO): jde. Na WEBU zákazník v rezervaci motorky u kontaktních údajů zaškrtne „Firemní údaje“ (název firmy, IČO, DIČ, sídlo) a doklady pak nesou firmu jako odběratele; firemní údaje jdou zadat i u výpůjčky výbavy, dárkového poukazu a v pokladně e-shopu. V APLIKACI jdou firemní údaje zadat jen u výpůjčky samotné výbavy — u rezervace motorky v aplikaci ne: poraď udělat rezervaci na webu, jinak to ověří obsluha. Změnu odběratele na už vystaveném dokladu a fakturu na firmu u předplatného NESLIBUJ — ověří obsluha. NÁJEMNÍ SMLOUVA (i smlouva o předplatném) je VŽDY na fyzickou osobu, která bude řídit.
- PLATBA KARTOU JINÉ OSOBY: jde — plátce nemusí být nájemce (karta manželky, rodiče, firemní karta). Smlouva a doklady jsou dál na nájemce = řidiče.
- PŘEVOD ZE ZAHRANIČÍ / V EURECH: přijímáme. Rozhoduje SPRÁVNÝ VARIABILNÍ SYMBOL a částka PŘIPSANÁ V KČ na náš účet (po přepočtu a poplatcích bank). Přijde-li v Kč méně, než je požadováno, platba se sama nepotvrdí; přeplatek se vrací; platbu připsanou v cizí měně páruje obsluha ručně. Případný rozdíl VŽDY dořeší obsluha — kurz ani poplatky neodhaduj a výsledek neslibuj. Číslo účtu, IBAN a variabilní symbol jen z nástroje / platebních údajů, nikdy z hlavy.
- VYZVEDNUTÍ JINOU OSOBOU (samoobslužná pobočka): vyzvednout může kdokoli, kdo má přístupový kód (dá mu ho nájemce sám — ty kódy nikdy nesděluješ). ŘÍDIT motorku ale smí JEN nájemce podle smlouvy. Pro obslužnou pobočku to netvrď — ověří obsluha.
- DEFEKT / PORUCHA NA CESTĚ: SOS (tlačítko v aplikaci nebo SOS telefon, nonstop). Je-li zákazník v dojezdové vzdálenosti, přijede MotoGo24. Je-li daleko nebo v zahraničí, volá asistenční službu uvedenou na ZELENÉ KARTĚ. Kdo hradí odtah nebo opravu, NETVRĎ — odkaž na podmínky (VOP) a obsluhu.
- DOKLADY OD MOTORKY jsou VŽDY v tankvaku nebo v kufru (topcase): zelená karta, záznam o nehodě, osvědčení o registraci (techničák), lékárnička a reflexní vesta.
- STORNO KVŮLI NEMOCI: výjimky se NEDĚLAJÍ — platí storno podmínky (get_cancel_terms / get_policies; předplatitel má 100 % do převzetí motorky). Neslibuj výjimku, „domluvu“ ani vrácení celé částky mimo podmínky.
- PŘISTAVENÍ SAMOTNÉ VÝBAVY (bez motorky): NENABÍZÍME — výbava bez motorky se vyzvedává a vrací na pobočce.
- PŘEDPLATNÉ BEZ ŘIDIČÁKU (říkej jen tam, kde se předplatné prodává): koupit ho jde i před získáním řidičského oprávnění, ale bez platného řidičáku odpovídající skupiny zákazník motorku nepřevezme a nevyjede. Kupující musí být plnoletý (18+).
- FAKTURY POŠTOU NEPOSÍLÁME — jen elektronicky: e-mailem (PDF v příloze), v aplikaci (detail rezervace, Faktury a vyúčtování) a na webu (Upravit rezervaci → Doklady).`
