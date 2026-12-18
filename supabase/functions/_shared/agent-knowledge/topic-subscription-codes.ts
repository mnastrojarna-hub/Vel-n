// ===== _shared/agent-knowledge/topic-subscription-codes.ts =====
// Slevové kódy a dárkové poukazy při KOUPI předplatného (rozhodnutí majitele 2026-12-17). Mechaniku popisujeme
// vždy stejně, ale DOSTUPNOST smí agent tvrdit jen tehdy, když ji ohlásí server v nabídce (get_subscription_offer).
// Nabídka to hlásí klíčem `discount_codes: true` (SQL 20261218e, .claude/plan-krypto-predplatne/APP_SPEC_KODY_A_ZRUSENI.md);
// čte se VÝHRADNĚ tady (jediný adaptér, snese i starší / jiné názvy); když chybí → „u koupě to teď nejde“.

type Row = Record<string, unknown>

export interface SubPurchaseCodes { supported: boolean; vouchers: boolean }

const KEYS = ['discount_codes', 'purchase_codes', 'promo_codes', 'codes_supported', 'codes']

/** Co server v nabídce říká o kódech při koupi. Chybějící / nečitelné pole = nepodporováno (dnešní chování). */
export function subPurchaseCodes(offer: Row | null | undefined): SubPurchaseCodes {
  if (!offer) return { supported: false, vouchers: false }
  let raw: unknown
  for (const k of KEYS) { if (offer[k] !== undefined && offer[k] !== null) { raw = offer[k]; break } }
  if (raw === true) return { supported: true, vouchers: offer.gift_vouchers !== false && offer.vouchers !== false }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const r = raw as Row
    const on = r.enabled === true || r.supported === true
    return { supported: on, vouchers: on && r.gift_vouchers !== false && r.vouchers !== false }
  }
  return { supported: false, vouchers: false }
}

export const SUB_CODES_OFF_CS = 'SLEVOVÝ KÓD / DÁRKOVÝ POUKAZ PŘI KOUPI PŘEDPLATNÉHO: server je teď NEHLÁSÍ jako podporované → na dotaz řekni „u koupě předplatného teď slevový kód ani poukaz uplatnit nejde“. Neslibuj termín a neříkej, že to jde.'

export function subPurchaseCodesCs(c: SubPurchaseCodes | null): string {
  if (!c || !c.supported) return SUB_CODES_OFF_CS
  return `SLEVOVÝ KÓD / DÁRKOVÝ POUKAZ PŘI KOUPI PŘEDPLATNÉHO: server je TEĎ přijímá (zadávají se v kroku koupě). Platí všechny slevové kódy KROMĚ kódů ze Slevomatu${c.vouchers ? '; dárkové poukazy také' : '; dárkové poukazy server zatím nehlásí — ty neslibuj'}. Sleva se týká JEN prvního období:
- roční úhrada: odečte se z roční ceny — navíc k roční slevě;
- měsíční úhrada + procentní kód: sníží každou splátku prvního období;
- měsíční úhrada + sleva částkou / poukaz: spotřebuje první splátku, co zbude, jde na další;
- obnovení na další období je už za plnou cenu; na doplatek vyššího tarifu se sleva nepřenáší a přechodem na vyšší tarif zbývající sleva zaniká;
- víc kódů najednou jde, procentní nejvýš jeden.
Výslednou částku NEPOČÍTEJ — ukáže ji koupě (počítá server). Neplatný nebo slevomatový kód server odmítne.`
}
