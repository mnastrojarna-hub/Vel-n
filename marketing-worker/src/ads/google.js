// Google Ads API (REST, v26). Přihlášení: servisní účet (GOOGLE_ADS_SA_JSON — doporučeno) nebo OAuth
// (GOOGLE_ADS_CLIENT_ID / _SECRET / _REFRESH_TOKEN). Developer token Google v 9/2026 zrušil.
// Napsáno podle dokumentace; změny umí „validateOnly“ (zkouška nanečisto).
import crypto from 'node:crypto'
import { http } from '../db.js'
import { env, UserError } from '../env.js'

const VERSION = 'v26'
const SCOPE_ADS = 'https://www.googleapis.com/auth/adwords'
export const SCOPE_DATA = 'https://www.googleapis.com/auth/datamanager'   // nahrávání zaplacených rezervací (Data Manager API)
let cached = {}   // rozsah → { token, until }
let mode = ''   // '' = servisní účet, je-li uložený; 'oauth' = přihlášení Google účtem (trojice)
const hasOAuth = () => !!(env('GOOGLE_ADS_CLIENT_ID') && env('GOOGLE_ADS_CLIENT_SECRET') && env('GOOGLE_ADS_REFRESH_TOKEN'))
const usingSa = () => mode !== 'oauth' && !!env('GOOGLE_ADS_SA_JSON')
/** Servisní účet se k účtu Google Ads nedostal a je uložené i přihlášení Google účtem → přepne na něj (true = přepnuto). */
export function switchToOAuth() {
  if (!usingSa() || !hasOAuth()) return false
  mode = 'oauth'; cached = {}
  console.log('Servisní účet k účtu Google Ads přístup nemá — zkouším přihlášení Google účtem.')
  return true
}
const b64 = (x) => Buffer.from(x).toString('base64url')
export const digits = (s) => String(s || '').replace(/\D/g, '')
export const fromMicros = (v) => Math.round(Number(v || 0) / 10000) / 100
export const toMicros = (czk) => String(Math.round(Number(czk) * 100) * 10000)

async function token(scope = SCOPE_ADS) {
  const c = cached[scope]
  if (c && Date.now() < c.until) return c.token
  let form
  if (usingSa()) {
    let sa
    try { sa = JSON.parse(env('GOOGLE_ADS_SA_JSON')) } catch { throw new UserError('GOOGLE_ADS_SA_JSON není platný JSON klíče servisního účtu.') }
    const iat = Math.floor(Date.now() / 1000)
    const unsigned = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({
      iss: sa.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3000 }))}`
    const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key).toString('base64url')
    form = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` })
  } else {
    if (scope !== SCOPE_ADS) throw new UserError('Hlášení rezervací Googlu jde jen se servisním účtem (GOOGLE_ADS_SA_JSON).')
    form = new URLSearchParams({ grant_type: 'refresh_token', client_id: env('GOOGLE_ADS_CLIENT_ID'),
      client_secret: env('GOOGLE_ADS_CLIENT_SECRET'), refresh_token: env('GOOGLE_ADS_REFRESH_TOKEN') })
  }
  const r = await http('https://oauth2.googleapis.com/token', { method: 'POST', body: form })
  if (!r.ok || !r.data.access_token) throw new UserError(`Google přihlášení selhalo: ${r.data.error_description || r.data.error || r.text}`)
  cached[scope] = { token: r.data.access_token, until: Date.now() + 45 * 60_000 }
  return r.data.access_token
}
/** Přístupový token servisního účtu pro jiné rozhraní Googlu (Data Manager). */
export const accessToken = (scope) => token(scope)

const errText = (r) => {
  const e = r.data?.error || r.data?.[0]?.error || r.data
  const first = e?.details?.[0]?.errors?.[0]
  return `HTTP ${r.status} ${first ? `${JSON.stringify(first.errorCode)} ${first.message}` : (e?.message || r.text)}`.slice(0, 400)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** Google občas odmítne dotaz pro příliš rychlý sled („Too many requests. Retry in N seconds“) — nic neprovedl, jde počkat a zkusit znovu. */
export function quotaWait(status, text) {
  const t = String(text || '')
  if (status !== 429 && !/Too many requests|RESOURCE_TEMPORARILY_EXHAUSTED/i.test(t)) return 0
  const s = Number(/Retry in (\d+) seconds/i.exec(t)?.[1] || 15)
  return s <= 90 ? s + 2 : 0   // delší čekání nemá smysl — chybu uvidí člověk
}
async function call(acc, pathname, body, again = true, waits = 0) {
  const headers = { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }
  if (digits(acc.login_customer_id)) headers['login-customer-id'] = digits(acc.login_customer_id)
  const r = await http(`https://googleads.googleapis.com/${VERSION}/customers/${digits(acc.customer_id)}/${pathname}`,
    { method: 'POST', headers, body: JSON.stringify(body) }, 90000)
  if (!r.ok) {
    if (again && r.status === 403 && switchToOAuth()) return call(acc, pathname, body, false, waits)
    const wait = waits < 2 ? quotaWait(r.status, `${r.text} ${JSON.stringify(r.data || '').slice(0, 4000)}`) : 0
    if (wait) { await sleep(wait * 1000); return call(acc, pathname, body, again, waits + 1) }
    const e = new Error(`Google Ads: ${errText(r)}`)
    e.status = r.status   // podrobnosti chyby potřebuje záloha historie (sama vynechá pole, které Google nezná)
    e.errors = ((r.data?.error || r.data?.[0]?.error)?.details || []).flatMap((d) => d.errors || [])
    throw e
  }
  return r.data
}

/** E-mail servisního účtu (není tajný) — ten je potřeba přidat mezi uživatele účtu Google Ads. */
export const loginEmail = () => { try { return usingSa() ? String(JSON.parse(env('GOOGLE_ADS_SA_JSON')).client_email || '') : '' } catch { return '' } }

/** Čím se pracovník hlásí (bez tajných údajů): servisní účet / Google účet; `robot` = adresa v klíči je adresa servisního účtu. */
export function loginInfo() {
  if (!usingSa()) return { kind: 'oauth' }
  try {
    const sa = JSON.parse(env('GOOGLE_ADS_SA_JSON'))
    return { kind: 'sa', type: String(sa.type || '').replace(/[^a-z_]/gi, '').slice(0, 30), robot: /\.gserviceaccount\.com$/i.test(String(sa.client_email || '').trim()), has_key: !!sa.private_key }
  } catch { return { kind: 'bad' } }
}

/** Účty, ke kterým má přihlášení přímý přístup (čísla bez pomlček). */
export async function accessibleCustomers() {
  const r = await http(`https://googleads.googleapis.com/${VERSION}/customers:listAccessibleCustomers`, { headers: { Authorization: `Bearer ${await token()}` } }, 60000)
  if (!r.ok) throw new Error(`Google Ads: ${errText(r)}`)
  const list = (r.data.resourceNames || []).map(digits).filter(Boolean)
  return !list.length && switchToOAuth() ? accessibleCustomers() : list
}

/** Dotaz GAQL → všechny řádky (stránkuje). */
export async function gaql(acc, query) {
  const rows = []
  let pageToken = ''
  do {
    const d = await call(acc, 'googleAds:search', pageToken ? { query, pageToken } : { query })
    rows.push(...(d.results || []))
    pageToken = d.nextPageToken || ''
  } while (pageToken)
  return rows
}

export async function account(acc) {
  const [r] = await gaql(acc, 'SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone FROM customer LIMIT 1')
  return { name: r?.customer?.descriptiveName || '', currency: r?.customer?.currencyCode || 'CZK', timezone: r?.customer?.timeZone || 'Europe/Prague' }
}

const campaignRow = (r) => ({
  id: String(r.campaign.id), name: r.campaign.name, status: String(r.campaign.status || '').toLowerCase(),
  channel: String(r.campaign.advertisingChannelType || '').toLowerCase(),
  budget_czk: r.campaignBudget?.period && r.campaignBudget.period !== 'DAILY' ? null : fromMicros(r.campaignBudget?.amountMicros),
  meta: { budget_id: r.campaignBudget?.resourceName?.split('/').pop() || null,
    shared_budget: r.campaignBudget?.explicitlyShared === true || Number(r.campaignBudget?.referenceCount || 1) > 1 },
})
const CAMPAIGN_FIELDS = 'campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign_budget.resource_name, campaign_budget.amount_micros, campaign_budget.explicitly_shared, campaign_budget.reference_count, campaign_budget.period'

/** Aktuální stav kampaní (i těch bez provozu). */
export async function campaigns(acc) {
  return (await gaql(acc, `SELECT ${CAMPAIGN_FIELDS} FROM campaign WHERE campaign.status != 'REMOVED'`)).map(campaignRow)
}
/**
 * Běží zapnuté kampaně? Jen počty (do protokolu běhu smí jen počty): zapnuté, z nich způsobilé
 * k zobrazování, omezené a ostatní + důvody jako obecné kódy Googlu (bez názvů a částek).
 */
export async function campaignHealth(acc) {
  const out = { enabled: 0, eligible: 0, limited: 0, other: 0, reasons: {}, note: '' }
  let rows
  try {
    rows = await gaql(acc, "SELECT campaign.id, campaign.primary_status, campaign.primary_status_reasons FROM campaign WHERE campaign.status = 'ENABLED'")
  } catch (e) {   // podrobný stav Google nevydal → aspoň jestli kampaň běží (serving_status)
    out.note = String(e.message || e).replace(/\d{5,}/g, '…').slice(0, 200)
    rows = (await gaql(acc, "SELECT campaign.id, campaign.serving_status FROM campaign WHERE campaign.status = 'ENABLED'"))
      .map((r) => ({ campaign: { primaryStatus: r.campaign?.servingStatus === 'SERVING' ? 'ELIGIBLE' : String(r.campaign?.servingStatus || '') } }))
  }
  out.enabled = rows.length
  for (const r of rows) {
    const st = String(r.campaign?.primaryStatus || '')
    if (st === 'ELIGIBLE') out.eligible += 1
    else if (st === 'LIMITED') out.limited += 1
    else out.other += 1
    if (st !== 'ELIGIBLE') for (const x of r.campaign?.primaryStatusReasons || []) out.reasons[x] = (out.reasons[x] || 0) + 1
  }
  return out
}
/** Denní čísla kampaní (den bez provozu Google nevrací). */
export async function campaignDays(acc, from, to) {
  const q = `SELECT ${CAMPAIGN_FIELDS}, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value, segments.date FROM campaign WHERE segments.date BETWEEN '${from}' AND '${to}' AND campaign.status != 'REMOVED'`
  return (await gaql(acc, q)).map((r) => ({ ...campaignRow(r), day: r.segments.date,
    impressions: Number(r.metrics?.impressions || 0), clicks: Number(r.metrics?.clicks || 0), cost_czk: fromMicros(r.metrics?.costMicros),
    conversions: Number(r.metrics?.conversions || 0), conv_value_czk: Number(r.metrics?.conversionsValue || 0) }))
}
/** Podíl zobrazení ve vyhledávání a jeho ztráta kvůli rozpočtu, den po dni (jen u kampaní, kde ho Google počítá). */
export async function campaignShares(acc, from, to) {
  const q = `SELECT campaign.id, segments.date, metrics.search_impression_share, metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share FROM campaign WHERE segments.date BETWEEN '${from}' AND '${to}' AND campaign.status != 'REMOVED'`
  const n = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : null)
  return (await gaql(acc, q)).map((r) => ({ id: String(r.campaign.id), day: r.segments.date, share: n(r.metrics?.searchImpressionShare),
    lost_budget: n(r.metrics?.searchBudgetLostImpressionShare), lost_rank: n(r.metrics?.searchRankLostImpressionShare) }))
    .filter((x) => x.share != null || x.lost_budget != null)
}
/** Hledané výrazy za období (součet), jen ty, které něco stály. */
export async function searchTerms(acc, from, to) {
  const q = `SELECT search_term_view.search_term, campaign.id, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM search_term_view WHERE segments.date BETWEEN '${from}' AND '${to}' AND metrics.cost_micros > 0`
  const sum = new Map()
  for (const r of await gaql(acc, q)) {
    const key = `${r.campaign.id}|${r.searchTermView.searchTerm}`
    const x = sum.get(key) || { term: r.searchTermView.searchTerm, campaign_id: String(r.campaign.id), impressions: 0, clicks: 0, cost_czk: 0, conversions: 0 }
    x.impressions += Number(r.metrics?.impressions || 0); x.clicks += Number(r.metrics?.clicks || 0)
    x.cost_czk += fromMicros(r.metrics?.costMicros); x.conversions += Number(r.metrics?.conversions || 0)
    sum.set(key, x)
  }
  return [...sum.values()].sort((a, b) => b.cost_czk - a.cost_czk).slice(0, 300)
}

const res = (acc, kind, id) => `customers/${digits(acc.customer_id)}/${kind}/${id}`
export const setBudget = (acc, budgetId, czk, validateOnly) => call(acc, 'campaignBudgets:mutate', { validateOnly,
  operations: [{ updateMask: 'amount_micros', update: { resourceName: res(acc, 'campaignBudgets', budgetId), amountMicros: toMicros(czk) } }] })
export const setStatus = (acc, campaignId, status, validateOnly) => call(acc, 'campaigns:mutate', { validateOnly,
  operations: [{ updateMask: 'status', update: { resourceName: res(acc, 'campaigns', campaignId), status: status === 'paused' ? 'PAUSED' : 'ENABLED' } }] })
export const addNegative = (acc, campaignId, text, match, validateOnly) => call(acc, 'campaignCriteria:mutate', { validateOnly,
  operations: [{ create: { campaign: res(acc, 'campaigns', campaignId), negative: true, keyword: { text, matchType: String(match || 'phrase').toUpperCase() } } }] })
export const removeCriterion = (acc, resourceName, validateOnly) => call(acc, 'campaignCriteria:mutate', { validateOnly, operations: [{ remove: resourceName }] })

// Zakládání kampaní (ads/build.js): jeden nedělitelný zápis kampaně se vším všudy + číselník oblastí.
/** Má každá zapnutá sestava vyhledávací kampaně obrázek? (společný pro kampaň, vlastní u sestavy, jinak společný pro účet). Bez nich se nespouští. */
export async function imageCover(acc, campaignId) {
  const id = digits(campaignId) || 0, on = "field_type = 'AD_IMAGE'"
  const groups = await gaql(acc, `SELECT campaign.id, ad_group.id FROM ad_group WHERE campaign.id = ${id} AND ad_group.status = 'ENABLED'`)
  const cover = (missing) => ({ ok: groups.length > 0 && missing === 0, groups: groups.length, missing })
  if ((await gaql(acc, `SELECT campaign.id, campaign_asset.asset FROM campaign_asset WHERE campaign.id = ${id} AND campaign_asset.${on} AND campaign_asset.status = 'ENABLED'`)).length) return cover(0)
  const have = new Set((await gaql(acc, `SELECT campaign.id, ad_group.id, ad_group_asset.asset FROM ad_group_asset WHERE campaign.id = ${id} AND ad_group_asset.${on} AND ad_group_asset.status = 'ENABLED'`)).map((r) => String(r.adGroup?.id)))
  const missing = groups.filter((r) => !have.has(String(r.adGroup?.id))).length
  if (!missing) return cover(0)
  return cover((await gaql(acc, `SELECT customer_asset.asset FROM customer_asset WHERE customer_asset.${on} AND customer_asset.status = 'ENABLED'`)).length ? 0 : missing)
}
export const mutateAll = (acc, mutateOperations, validateOnly) => call(acc, 'googleAds:mutate', { validateOnly, partialFailure: false, mutateOperations })
/** Zápis do jedné služby (např. „assets“, „customAudiences“) — pro to, co společný zápis neumí. */
export const mutate = (acc, service, operations, validateOnly = false) => call(acc, `${service}:mutate`, { validateOnly, operations })
const GEO_FIELDS = 'geo_target_constant.id, geo_target_constant.name, geo_target_constant.country_code, geo_target_constant.target_type, geo_target_constant.status'
export const geoConstants = (acc, ids) => gaql(acc, `SELECT ${GEO_FIELDS} FROM geo_target_constant WHERE geo_target_constant.id IN (${ids.map(Number).filter(Number.isInteger).join(', ')})`)
export const czRegions = (acc) => gaql(acc, `SELECT ${GEO_FIELDS} FROM geo_target_constant WHERE geo_target_constant.country_code = 'CZ' AND geo_target_constant.target_type = 'Region' AND geo_target_constant.status = 'ENABLED'`)

// ── Měření: akce „zaplacená rezervace“, do které náš server nahrává (ads/conversions.js) ──
const actionName = (name) => String(name).replace(/['\\]/g, '')
/** Číslo konverzní akce pro nahrávání ze serveru podle názvu; null = zatím neexistuje. */
export async function findUploadAction(acc, name) {
  const rows = await gaql(acc, `SELECT conversion_action.id, conversion_action.status, conversion_action.type FROM conversion_action WHERE conversion_action.name = '${actionName(name)}'`)
  const live = rows.find((r) => r.conversionAction?.status !== 'REMOVED' && r.conversionAction?.type === 'UPLOAD_CLICKS')
  return live ? String(live.conversionAction.id) : null
}
/** Tělo akce „zaplacená rezervace“: VEDLEJŠÍ (nabídky neřídí, dokud ji kampaň nedostane jako svůj cíl nebo ji majitel neoznačí jako hlavní). */
export const PAID_ACTION_NAME = 'MotoGo24 – zaplacená rezervace (server)'
export const uploadActionBody = (name) => ({ name: actionName(name), type: 'UPLOAD_CLICKS', category: 'PURCHASE',
  status: 'ENABLED', primaryForGoal: false, countingType: 'MANY_PER_CLICK', clickThroughLookbackWindowDays: '90',
  valueSettings: { defaultValue: 0, defaultCurrencyCode: 'CZK', alwaysUseDefaultValue: false } })
/** Založí ji. validateOnly = jen zkouška. */
export async function createUploadAction(acc, name, validateOnly = false) {
  const d = await call(acc, 'conversionActions:mutate', { validateOnly, operations: [{ create: uploadActionBody(name) }] })
  return validateOnly ? null : String(d.results?.[0]?.resourceName || '').split('/').pop()
}
