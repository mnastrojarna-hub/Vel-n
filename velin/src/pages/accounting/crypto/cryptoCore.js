// Finance → Krypto: společné jádro volání backendu (PostgREST / RPC / edge crypto-sync) pro cryptoApi.js,
// cryptoRefundApi.js, cryptoWalletApi.js a cryptoHardening.js.
// Výsledek každého volání: { ok:true, data } | { ok:false, code, data? } + příznaky
//   missing — server věc NEZNÁ (chybí tabulka / sloupec / funkce / akce) → smí se použít starší cesta
//   lost    — odpověď nedorazila (akce mohla proběhnout) → NIKDY nepřepínat na jinou cestu, obsluha to zkusí znovu
// Veřejný klíč ani adresy se do ladicího logu neposílají (forLog), ani v argumentech (logArgs), ani v odpovědi.
import { supabase } from '../../../lib/supabase'
import { debugAction } from '../../../lib/debugLog'
import { isMissing } from '../bank/bankApi'

export const NIL_UUID = '00000000-0000-0000-0000-000000000000'
const EDGE_MISSING = ['crypto_unavailable', 'unknown_action', 'bad_action', 'invalid_action', 'not_found_action']
const PRIVATE = ['xpub', 'address', 'addresses']

/** Kopie odpovědi pro ladicí log — bez klíče peněženky a bez adres. */
function forLog(res) {
  const d = res && res.data
  if (!d || typeof d !== 'object') return res
  if (Array.isArray(d)) return { ...res, data: { rows: d.length } }
  if (!PRIVATE.some(k => k in d)) return res
  return { ...res, data: Object.fromEntries(Object.entries(d).filter(([k]) => !PRIVATE.includes(k))) }
}
/** debugAction vidí jen očištěnou kopii; volající dostane skutečnou odpověď. */
async function logged(label, fn, logArgs) {
  let real = null
  await debugAction('crypto.' + label, 'Krypto', async () => { real = await fn(); return forLog(real) }, logArgs)
  return real
}

function fromPostgrest({ data, error, status, count }) {
  if (error) {
    if (isMissing(error, status)) return { ok: false, missing: true, code: error.code || 'missing' }
    if (!status) return { ok: false, lost: true, code: 'network' }
    return { ok: false, code: status === 401 || status === 403 ? 'forbidden' : (error.code || 'error'), message: error.message }
  }
  if (data && typeof data === 'object' && !Array.isArray(data) && (data.success === false || (data.error && Object.keys(data).length === 1))) {
    return { ok: false, code: data.error || 'error', data }
  }
  return { ok: true, data, count }
}
export async function safe(fn) {
  try { return fromPostgrest(await fn()) } catch { return { ok: false, lost: true, code: 'network' } }
}
export const rpc = (name, args) => safe(() => supabase.rpc(name, args))
/** Akce obsluhy (auditované RPC). `logArgs` = co smí do logu — nikdy klíč ani adresa. */
export const rpcAction = (label, name, args, logArgs = args) => safe(() => logged(label, () => supabase.rpc(name, args), logArgs))

/** Edge crypto-sync. `need` = klíč, který úspěšná odpověď musí mít (jinak starší nasazení akci nezná). */
export async function cryptoEdge(body, need = null, log = true) {
  let data = null
  let status = 200
  try {
    const call = () => supabase.functions.invoke('crypto-sync', { body })
    const res = log ? await logged(body.action, call, { action: body.action, asset: body.asset || null }) : await call()
    data = res?.data ?? null
    if (res?.error) {
      const ctx = res.error.context
      status = Number(ctx?.status) || 0
      if (!status) return { ok: false, lost: true, code: 'network' }
      try { data = await ctx.json() } catch { data = null }
    }
  } catch { return { ok: false, lost: true, code: 'network' } }
  const code = (data && (data.error || data.code)) || null
  if (status === 404 || EDGE_MISSING.includes(code) || (status === 400 && !code)) return { ok: false, missing: true, code: code || 'missing' }
  if (status === 401 || status === 403) return { ok: false, code: 'forbidden' }
  if (data && data.success === false) return { ok: false, code: code || 'error', data }
  if (status >= 400 || !data || typeof data !== 'object') return { ok: false, code: code || `http_${status}`, data }
  if (need && !(need in data)) return { ok: false, missing: true, code: 'old_edge' }
  return { ok: true, data }
}

// Akce jdou PŘEDNOSTNĚ přes edge crypto-sync (kontrola adresy podle sítě vč. kontrolního součtu, e-mail zákazníkovi,
// audit pod účtem obsluhy); přímé RPC je jen cesta pro nasazení, kde edge akci ještě nezná (odpověď „neznámá akce“).
const edgeUnknown = new Set()
export const edgeActionUnknown = (action) => edgeUnknown.has(action)
export const noteEdgeUnknown = (action) => { edgeUnknown.add(action) }
export async function edgeFirst(body, fallback) {
  if (!edgeUnknown.has(body.action)) {
    const r = await cryptoEdge(body)
    if (!r.missing) return { ...r, viaEdge: true }
    edgeUnknown.add(body.action)
  }
  return fallback()
}

/** Zjištění „umí to server?“: odpověď platí do obnovení stránky, souběžné dotazy sdílí jedno volání.
 *  `probe()` vrací true / false; null = nejasné (výpadek) → teď nenabízet, příště zkusit znovu. */
export function capability(probe) {
  let known = null
  let pending = null
  return () => {
    if (known !== null) return Promise.resolve(known)
    if (!pending) {
      pending = probe().then(v => { if (v === true || v === false) known = v; return v === true }, () => false)
        .finally(() => { pending = null })
    }
    return pending
  }
}

// Sloupce přidané zpevněním (SQL 20261214d1) se čtou jen když je databáze má — jinak se dotaz zopakuje bez nich.
// Chybí-li celá tabulka, 10 minut se na ni neptáme (detail rezervace by jinak posílal dva marné dotazy).
const noExtras = new Set()
const tableMissing = new Map()
export async function selectCols(table, base, extra, build) {
  const until = tableMissing.get(table) || 0
  if (Date.now() < until) return { ok: false, missing: true, code: 'missing' }
  if (!noExtras.has(table)) {
    const r = await safe(() => build(supabase.from(table), `${base}, ${extra}`))
    if (!r.missing) return r
  }
  const b = await safe(() => build(supabase.from(table), base))
  if (b.ok) noExtras.add(table)
  else if (b.missing) tableMissing.set(table, Date.now() + 600000)
  return b
}
