// Co zakládání Performance Max a bannerů potřebuje v účtu Google Ads najít nebo připravit předem:
// měřenou akci „zaplacená rezervace“ a vlastní cíl nad ní, podklady (texty, obrázky) a okruhy lidí.
// Do protokolu běhu odsud nejde nic — názvy okruhů ani čísla účtu nejsou veřejná.
import * as google from './google.js'
import { GOAL_NAME } from './pmaxSpec.js'
import { assetBody } from './buildCommon.js'

const q = (s) => String(s).replace(/['\\]/g, '')
const customer = (acc) => `customers/${google.digits(acc.customer_id)}`

/** Měřená akce „zaplacená rezervace“ a vlastní cíl nad ní — co už v účtu je (co chybí, založí se spolu s kampaní). */
export async function goalState(acc) {
  const action = await google.findUploadAction(acc, google.PAID_ACTION_NAME)
  if (!action) return { action: null, goal: null }
  const res = `${customer(acc)}/conversionActions/${action}`
  const rows = await google.gaql(acc, `SELECT custom_conversion_goal.resource_name, custom_conversion_goal.conversion_actions, custom_conversion_goal.status FROM custom_conversion_goal WHERE custom_conversion_goal.name = '${q(GOAL_NAME)}'`)
  const hit = rows.find((r) => r.customConversionGoal?.status === 'ENABLED' && [].concat(r.customConversionGoal.conversionActions || []).join() === res)
  return { action, goal: hit?.customConversionGoal?.resourceName || null }
}

/**
 * Založí podklady předem (stejný text nebo obrázek Google neopakuje — vrátí ten, který už v účtu je).
 * @param {string[]} keys klíče podkladů (img: / txt: / yt:)   @returns {Promise<Map<string, string>>} klíč → adresa u Googlu
 */
export async function ensureAssets(acc, keys, media, dry = false) {
  const out = new Map(), LIMIT = 5 * 1024 * 1024
  let chunk = [], size = 0
  const flush = async () => {
    if (!chunk.length) return
    const d = await google.mutate(acc, 'assets', chunk.map((x) => ({ create: x.create })), dry)
    chunk.forEach((x, i) => { const r = d?.results?.[i]?.resourceName; if (r) out.set(x.key, r) })
    chunk = []; size = 0
  }
  for (const key of keys) {
    const create = assetBody(key, media), n = JSON.stringify(create).length
    if (chunk.length && (size + n > LIMIT || chunk.length >= 200)) await flush()
    chunk.push({ key, create }); size += n
  }
  await flush()
  if (!dry && out.size !== keys.length) throw new Error('Google nevrátil všechny založené podklady')
  return out
}

/** Okruhy návštěvníků webu, které jdou použít v bannerové kampani (největší první, nejvýš pět). */
export async function visitorLists(acc) {
  const rows = await google.gaql(acc, `SELECT user_list.resource_name, user_list.type, user_list.membership_status, user_list.size_for_display, user_list.eligible_for_display FROM user_list WHERE user_list.type IN ('REMARKETING', 'RULE_BASED', 'EXTERNAL_REMARKETING') AND user_list.membership_status = 'OPEN'`)
  const all = rows.map((r) => r.userList).filter(Boolean), big = all.filter((u) => Number(u.sizeForDisplay || 0) >= 100)
  const ok = big.filter((u) => u.eligibleForDisplay === true)
  return { all: all.length, big: big.length, nonempty: all.filter((u) => Number(u.sizeForDisplay || 0) > 0).length,
    lists: ok.sort((a, b) => Number(b.sizeForDisplay) - Number(a.sizeForDisplay)).slice(0, 5).map((u) => u.resourceName) }
}

/** Okruh lidí podle toho, co hledají (Google ho na webech bere jako zájem o tato témata). Najde stejnojmenný, nebo založí. */
export async function searchAudience(acc, name, terms, dry = false) {
  const title = String(name).slice(0, 250)
  const rows = await google.gaql(acc, `SELECT custom_audience.resource_name, custom_audience.status FROM custom_audience WHERE custom_audience.name = '${q(title)}'`)
  const hit = rows.find((r) => r.customAudience?.status === 'ENABLED')
  if (hit) return hit.customAudience.resourceName
  const d = await google.mutate(acc, 'customAudiences', [{ create: { name: title, type: 'SEARCH', status: 'ENABLED', description: 'Lidé, kteří hledají půjčení motorky',
    members: terms.map((keyword) => ({ memberType: 'KEYWORD', keyword })) } }], dry)
  return dry ? null : d?.results?.[0]?.resourceName || null
}

/** Okruhy lidí pro sestavy bannerové kampaně. @returns {{audiences: Map<string, object[]>, reasons: string[], counts: object}} */
export async function audiencesFor(acc, c, dry = false) {
  const audiences = new Map(), reasons = []
  let visitors = null, lists = 0, custom = 0
  for (const g of c.groups) {
    const who = []
    if (g.audience.visitors) {
      visitors ??= await visitorLists(acc)
      who.push(...visitors.lists.map((userList) => ({ userList: { userList } })))
      lists = visitors.lists.length
    }
    if (g.audience.search_terms.length) {
      const res = await searchAudience(acc, `MotoGo24 – ${c.name} – ${g.name}`, g.audience.search_terms, dry)
      if (res) { who.push({ customAudience: { customAudience: res } }); custom++ }
    }
    if (!who.length && !dry) reasons.push(g.audience.visitors ? `sestava „${g.name}“: v účtu Google Ads není žádný dost velký okruh návštěvníků webu (aspoň 100 lidí) — přidejte k sestavě hledání, nebo počkejte, až se okruh naplní`
      : `sestava „${g.name}“: okruh lidí se nepodařilo připravit`)
    audiences.set(g.name, who)
  }
  return { audiences, reasons, counts: { visitor_lists: lists, search_audiences: custom } }
}
