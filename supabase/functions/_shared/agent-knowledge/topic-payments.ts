// ===== _shared/agent-knowledge/topic-payments.ts =====
// Téma „platby“ pro get_knowledge (2026-12-17): mechanika plateb kartou, QR / převodem (Fio, párování dle VS),
// kryptoměnou a vratek. ČÍSLA z Velína tu NEJSOU — mince, minimum a platnost kurzu vrací živě get_payment_options,
// lhůtu konkrétní platby get_booking_payment_state. Lhůty převodu níže jsou konstanty serveru (ne nastavení).

import type { AgentChannel } from './channel.ts'
import { cryptoOffCs } from './off-wording.ts'
import { BANK_TOOL_RULE_CS, type BankTransfer, bankHereCs, bankKindsOf, bankTransferFor } from './payment-facts.ts'

export { BANK_DEADLINES } from './payment-facts.ts'

export function paymentsTopicCs(ch: AgentChannel, cryptoOn: boolean, live?: BankTransfer): string {
  const d = live ?? bankTransferFor(ch)
  const where = ch.kind === 'web'
    ? 'TENTO KANÁL = WEB: karta (Apple Pay / Google Pay)' + (d.available ? ', QR kód / bankovní převod' : '') + (cryptoOn ? ', kryptoměna' : '') + '.' + (d.available ? '' : ' ' + bankHereCs(ch, d))
    : `TENTO KANÁL = APLIKACE: platební karta${ch.platform === 'ios' ? ', Apple Pay (na iPhonu se karta ručně nezadává při ukládání — uloží se při první platbě)' : ch.platform === 'android' ? ', Google Pay' : ', na iPhonu Apple Pay, na Androidu Google Pay'}${cryptoOn ? ', kryptoměna' : ''}. ${bankHereCs(ch, d)}`
  const crypto = cryptoOn
    ? `KRYPTOMĚNA (v tomto kanálu ZAPNUTO — mince, sítě, minimum a platnost kurzu VÝHRADNĚ z get_payment_options, nikdy z hlavy):
- Průběh: zákazník v kroku platby zvolí „Zaplatit kryptoměnou“ a minci → dostane přesnou částku v kryptoměně, adresu a QR; kurz je pevný po dobu platnosti nabídky (quote_minutes_* z toolu) a nepřepočítává se. Platbu pošle JEDNOU transakcí, přesnou částku, na uvedenou adresu a VE SPRÁVNÉ SÍTI dané mince — platbu poslanou jinou sítí nebo jinou mincí nejde přiřadit automaticky a řeší ji obsluha.
- Potvrzení: po zachycení transakce je stav „detekováno“, po potřebném počtu potvrzení sítě „zaplaceno“ — pak přijde stejné potvrzení jako u karty. Doklady jsou v Kč s poznámkou o úhradě kryptoměnou.
- Nedoplatek v drobné toleranci server přijme; větší nedoplatek, přeplatek nebo platbu po vypršení nabídky posoudí obsluha (stav „review“) — rezervaci obnoví, je-li termín ještě volný, jinak se platba vrátí. Zákazník nic neposílá znovu, dokud mu to obsluha nepotvrdí.
- Adresu peněženky NIKDY nepiš, neopakuj ani nepotvrzuj — zákazník ji vidí jen na platební stránce / v e-mailu. Nikdy neraď, kterou burzu nebo peněženku použít, ani neodhaduj poplatky sítě.
- Vratka platby kryptoměnou: v kryptoměně kurzem původní platby, nejvýš do přijaté částky. Zákazník dostane e-mail s odkazem, kde zadá adresu své peněženky (odkaz má omezenou platnost — datum je v e-mailu; propadlý obnoví obsluha); vratku odesílá obsluha. Část, kterou krypto nepokrylo, jde převodem na účet.`
    : `KRYPTOMĚNA: v tomto kanálu teď NENÍ zapnutá — ${cryptoOffCs(d.available)}`
  return `PLATBY — MECHANIKA (závazné; čísla a zapnutost VŽDY z nástrojů):
${where}
Hotovost, platba na místě, PayPal, platba na fakturu se splatností ani splátky (mimo měsíční předplatné) NEEXISTUJÍ.

KARTA: okamžité potvrzení. Nejmenší částka, kterou jde kartou strhnout, je technicky omezená — velmi malý doplatek může server zaokrouhlit nebo odpustit (částku vždy ukáže platební krok, nehádej ji).

QR KÓD / BANKOVNÍ PŘEVOD (${d.available ? 'tento kanál ho nabízí' : 'tento kanál ho teď nenabízí — platí se jím na webu'}; ${BANK_TOOL_RULE_CS}):
- Kde (na webu): rezervace motorky, výpůjčka výbavy, doplatek úpravy rezervace, „přidat kus“ výbavy, dárkový poukaz, objednávka e-shopu, roční předplatné a jeho jednorázové úhrady (měsíční předplatné jen kartou).${ch.kind === 'web' ? '' : ` V TOMTO kanálu jen u: ${kindsCs(bankKindsOf(d, ch))} (get_payment_options → bank_transfer_for).`}
- Zákazník dostane číslo účtu, IBAN, variabilní symbol (VS), částku a QR — na webu a e-mailem. Údaje jsou vždy ze serveru; ty je sděluješ jen z výsledku nástroje u vlastní ověřené rezervace, jinak odkaž na e-mail.
- POTVRZENÍ JE AUTOMATICKÉ: banka se kontroluje průběžně; platba se SPRÁVNÝM VS a dostatečnou částkou se spáruje sama a potvrdí stejně jako karta — obvykle do několika minut od PŘIPSÁNÍ na náš účet. Okamžitá platba = minuty; běžný mezibankovní převod podle banky (i další pracovní den) — čas neslibuj, řekni „po připsání“.
- LHŮTY: VÝHRADNĚ z get_payment_options → \`deadlines\` (rezervace motorky / výbavy od první volby QR / převodu — pak se nezaplacená rezervace zruší a termín uvolní; doplatek úpravy; e-shop, dárkový poukaz a předplatné; \`unified: true\` = všude stejná lhůta). U konkrétní platby vždy lhůtu z nástroje nad rezervací (expires_at / due_hours). Bez nástroje číslo lhůty neříkej.
- BEZ VS / ŠPATNÝ VS: sama se nepotvrdí. Nic se neztratí — obsluha platbu dohledá a přiřadí ručně; trvá to déle. Zákazník NIC neposílá znovu; ať napíše / zavolá na kontakt firmy s datem, částkou a účtem odesílatele.
- NIŽŠÍ ČÁSTKA: nepotvrdí se, dokud nedorazí zbytek (doplatek se stejným VS se sečte). VYŠŠÍ ČÁSTKA nebo DVOJÍ platba: rezervace se potvrdí, přeplatek vrátí obsluha převodem.
- POZDNÍ PLATBA (po lhůtě): je-li termín stále volný, rezervace se po připsání obnoví a potvrdí; není-li, peníze se vrací převodem (řeší obsluha). Neslibuj výsledek předem — ověř stav nástrojem.
- PŘEVOD ZE ZAHRANIČÍ / V EURECH: přijímáme (SEPA na IBAN z platebních údajů). Rozhoduje správný VS a částka PŘIPSANÁ V KČ na náš účet po přepočtu a poplatcích bank: přijde-li v Kč méně, platba se sama nepotvrdí (zbytek jde doplatit se stejným VS), přeplatek vrací obsluha, platbu připsanou v cizí měně páruje obsluha ručně. Rozdíl vždy dořeší obsluha — kurz ani poplatky neodhaduj. Kdo chce jistotu hned, zaplatí kartou.
- Platí se na účet uvedený v platebních údajích (účet, IBAN a VS vždy z nástroje / e-mailu, ne z hlavy). Starší platební údaje (jiné číslo účtu z doby dřívějšího provozovatele) už nepoužívat.
- KARTA JINÉ OSOBY: platit může i někdo jiný než nájemce (karta manželky, firemní karta) — smlouva zůstává na nájemci.

${crypto}

VRATKY: vždy cestou původní platby — karta → na kartu (typicky 5–10 dní), převod → převodem na účet (zadává obsluha; může si vyžádat číslo účtu), kryptoměna → viz výše. Výši určuje storno / změna rezervace na serveru (get_cancel_terms, náhled úpravy) — nehádej ji.

CO NEDĚLÁŠ: nevystavuješ platební údaje pro už založenou rezervaci, nepotvrzuješ přijetí platby jinak než ze stavu v nástroji, nepřijímáš čísla karet, neposíláš odkazy na platbu mimo ty, které vrátil nástroj.`
}

const KIND_CS: Record<string, string> = { booking: 'rezervace motorky', gear: 'výpůjčka výbavy', change: 'doplatek úpravy rezervace',
  gear_add: '„přidat kus“ výbavy', shop: 'objednávka e-shopu', voucher: 'dárkový poukaz', subscription_annual: 'roční předplatné',
  subscription_payment: 'úhrady předplatného' }
/** „rezervace motorky, e-shop…“ / „nikde (jen web)“ */
export function kindsCs(k: string[]): string {
  return k.length ? k.map((x) => KIND_CS[x] ?? x).join(', ') : 'nikde — převodem se platí na webu'
}
