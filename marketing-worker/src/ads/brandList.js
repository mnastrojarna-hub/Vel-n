// Vlastní značka vyloučená v CELÉM účtu Google Ads — jeden seznam vylučujících slov na úrovni účtu.
// Ve stejném seznamu jsou i názvy velkých vzdálených měst (farCities.js) — hledání „půjčovna motorek <město>“,
// kde pobočku nemáme, se vylučuje všude včetně Performance Max.
// Platí pro vyhledávání ve všech kampaních včetně Performance Max (tam jinak Google utrácí za lidi,
// kteří hledají přímo nás a přišli by i bez reklamy). Pravidlo majitele: na vlastní značku se necílí nikde.
//   seznam = SharedSet typu ACCOUNT_LEVEL_NEGATIVE_KEYWORDS (v účtu smí být jen jeden),
//   slova  = SharedCriterion, připojení k účtu = CustomerNegativeCriterion.negativeKeywordList.
// Jen doplňuje: slova, která v seznamu už jsou (i cizí), nikdy nemaže. Zápis jde jedním nedělitelným
// požadavkem; volá se před spuštěním kampaně a po jejím založení (apply.js, build.js).
import * as google from './google.js'
import { sb } from '../db.js'
import { FAR_CITY_WORDS } from './farCities.js'

/** Tvary vlastní značky, jak je lidé píšou. Frázová shoda: vyloučí každé hledání, které tvar obsahuje. */
export const BRAND_WORDS = ['motogo', 'motogo24', 'moto go', 'moto go24', 'motogou', 'moto gou', 'moto.go',
  'motogo.cz', 'motogo24.cz', 'motogo24.com']
/** Vše, co má být vyloučené v celém účtu: vlastní značka + názvy velkých vzdálených měst. */
export const ACCOUNT_WORDS = [...BRAND_WORDS, ...FAR_CITY_WORDS]
const SET_NAME = 'Vlastní značka (celý účet)'

const norm = (s) => String(s || '').toLowerCase().trim().replace(/\s+/g, ' ')

/** Která slova v seznamu chybí (na typu shody nezáleží — slovo se nepřidává dvakrát). */
export function missingWords(have, want = ACCOUNT_WORDS) {
  const h = new Set((have || []).map(norm))
  return want.filter((w) => !h.has(norm(w)))
}

/**
 * Zápisové operace pro doplnění seznamu.
 * @param {string} customerId
 * @param {{set: string|null, attached: boolean, words: string[]}} state  stav účtu
 */
export function listOperations(customerId, state) {
  const ops = []
  const set = state.set || `customers/${google.digits(customerId)}/sharedSets/-1`
  if (!state.set) ops.push({ sharedSetOperation: { create: { resourceName: set, name: SET_NAME, type: 'ACCOUNT_LEVEL_NEGATIVE_KEYWORDS' } } })
  const missing = missingWords(state.words)
  for (const text of missing) ops.push({ sharedCriterionOperation: { create: { sharedSet: set, keyword: { text, matchType: 'PHRASE' } } } })
  if (!state.attached) ops.push({ customerNegativeCriterionOperation: { create: { negativeKeywordList: { sharedSet: set } } } })
  return { ops, missing }
}

/** Stav účtu: existuje seznam, je připojený k účtu a která slova v něm jsou. */
export async function brandState(acc) {
  const sets = await google.gaql(acc, "SELECT shared_set.resource_name, shared_set.id FROM shared_set WHERE shared_set.type = 'ACCOUNT_LEVEL_NEGATIVE_KEYWORDS' AND shared_set.status = 'ENABLED'")
  const s = sets[0]?.sharedSet
  if (!s) return { set: null, attached: false, words: [] }
  const rows = await google.gaql(acc, `SELECT shared_criterion.keyword.text FROM shared_criterion WHERE shared_set.id = ${Number(s.id)} AND shared_criterion.type = 'KEYWORD'`)
  const crit = await google.gaql(acc, 'SELECT customer_negative_criterion.type, customer_negative_criterion.negative_keyword_list.shared_set FROM customer_negative_criterion')
  const attached = crit.some((r) => r.customerNegativeCriterion?.negativeKeywordList?.sharedSet === s.resourceName)
  return { set: s.resourceName, attached, words: rows.map((r) => r.sharedCriterion?.keyword?.text).filter(Boolean) }
}

/**
 * Zajistí, že vlastní značka a názvy vzdálených měst jsou vyloučené v celém účtu. dry = jen zkouška (nic nezapíše).
 * @returns {{had: number, added: number, attached: boolean, created: boolean}}  jen počty — slova jsou v kódu
 */
export async function ensureBrandExcluded(acc, dry = false) {
  const state = await brandState(acc)
  const { ops, missing } = listOperations(acc.customer_id, state)
  if (ops.length) await google.mutateAll(acc, ops, dry)
  return { had: state.words.length, added: missing.length, attached: state.attached, created: !state.set }
}

/** Totéž naostro + záznam do mkt_ad_changes, když se něco doplnilo (ve Velínu je vidět, co se v účtu změnilo). */
export async function ensureAndRecord(acc, accountId, proposalId = null) {
  const r = await ensureBrandExcluded(acc, false)
  if (r.added || r.created || !r.attached) {
    await sb.from('mkt_ad_changes').insert({ proposal_id: proposalId, account_id: accountId ?? null, action: 'brand_negatives', ok: true,
      before: { words: r.had, attached: r.attached }, after: { words: r.had + r.added, attached: true }, response: { added: r.added, created: r.created } })
  }
  return r
}
