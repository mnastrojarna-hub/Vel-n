// Sklik — API Fénix v1 (REST). Klíč SKLIK_API_KEY (Nastavení → Správa klíčů API Fénix, práva „rw“ pro zápis).
// Peníze jsou v haléřích. Změny umí „dryRun“ (zkouška nanečisto). Napsáno podle dokumentace api.sklik.cz.
import { http, sleep, addDays } from '../db.js'
import { env, UserError } from '../env.js'

const BASE = 'https://api.sklik.cz/v1'
let cached = { token: '', until: 0 }

async function token() {
  if (cached.token && Date.now() < cached.until) return cached.token
  const r = await http(`${BASE}/user/token`, { method: 'POST',
    headers: { Authorization: `Bearer ${env('SKLIK_API_KEY')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials' })
  if (!r.ok || !r.data.access_token) throw new UserError(`Sklik přihlášení selhalo: HTTP ${r.status} ${r.text.slice(0, 200)}`)
  cached = { token: r.data.access_token, until: Date.now() + 50 * 60_000 }
  return cached.token
}

async function call(method, pathAndQuery, body) {
  for (let i = 0; i < 4; i++) {
    const r = await http(`${BASE}${pathAndQuery}`, { method,
      headers: { Authorization: `Bearer ${await token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined }, 60000)
    if (r.status === 429) { await sleep((Number(r.headers.get('Retry-After')) || 2) * 1000); continue }
    if (!r.ok) throw new Error(`Sklik: HTTP ${r.status} ${JSON.stringify(r.data?.detail || r.text).slice(0, 300)}`)
    return r.data
  }
  throw new Error('Sklik: opakovaně překročen limit požadavků.')
}

const kc = (hal) => Math.round(Number(hal || 0)) / 100
const row = (c) => ({ id: String(c.id), name: c.name || '', status: String(c.status || '').toLowerCase(), channel: c.type || '',
  budget_czk: c.budget?.dayBudget == null ? null : kc(c.budget.dayBudget), meta: { type: c.type || null, shared_budget: false } })
const COLS = ['id', 'name', 'status', 'type', 'budget.dayBudget']

export async function campaigns() {
  const q = new URLSearchParams([...COLS.map((a) => ['a', a]), ['isDeleted', 'false'], ['limit', '1000']])
  return ((await call('GET', `/sklik/campaigns/?${q}`)).items || []).map(row)
}

/** Denní čísla kampaní; API dá na jeden dotaz nejvýš ~měsíc, proto po 28 dnech. */
export async function campaignDays(from, to) {
  const out = []
  for (let a = from; a <= to; a = addDays(a, 28)) {
    const b = addDays(a, 27) > to ? to : addDays(a, 27)
    const q = new URLSearchParams([...COLS, 'impressions', 'clicks', 'totalMoney', 'conversions', 'conversionValue'].map((x) => ['a', x]))
    q.set('statisticsDateFrom', a); q.set('statisticsDateTo', b); q.set('statisticsGranularity', 'daily')
    q.set('isDeleted', 'false'); q.set('limit', '1000')
    for (const c of (await call('GET', `/sklik/campaigns/?${q}`)).items || []) {
      const day = String(c.firstDate || c.date || '').slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
      out.push({ ...row(c), day, impressions: Number(c.impressions || 0), clicks: Number(c.clicks || 0), cost_czk: kc(c.totalMoney),
        conversions: Number(c.conversions || 0), conv_value_czk: kc(c.conversionValue) })
    }
  }
  return out
}

const dry = (d) => (d ? '?dryRun=true' : '')
export const setBudget = (id, type, czk, dryRun) => call('PATCH', `/sklik/campaigns/${id}/${dry(dryRun)}`, { type, budget: { dayBudget: Math.round(czk * 100) } })
export const setStatus = (id, type, status, dryRun) => call('PATCH', `/sklik/campaigns/${id}/${dry(dryRun)}`, { type, status: status === 'paused' ? 'suspend' : 'active' })
const MATCH = { broad: 'negative', phrase: 'negativePhrase', exact: 'negativeExact' }
export const addNegative = (id, text, match) => call('POST', `/sklik/campaigns/${id}/negative-keywords/`, { negativeKeywords: [{ name: text, matchType: MATCH[match] || 'negativePhrase' }] })
