// Finance → Krypto: akce a údaje ze zpevnění serveru (SQL 20261214d*). Každá si SAMA zjistí, jestli ji server
// umí — dokud ne, vrací { ok:false, missing:true }, ovládací prvek se schová nebo ukáže klidnou poznámku a Velín
// se chová jako před zpevněním. Zjištění platí do obnovení stránky (po nasazení SQL stačí Velín znovu načíst).
import { supabase } from '../../../lib/supabase'
import { REQ_COLS, loadWallets, resolveRequest, rpc, rpcAction, safe } from './cryptoApi'
import { maskKey } from './cryptoFormat'

const MISSING = { ok: false, missing: true, code: 'missing' }
const unsupported = new Set()
export const reviewActionKnown = (key) => !unsupported.has(key)

/** Nová rozhodnutí obsluhy (retry, to_review, accept z jiného důvodu než nedoplatek). Starší SQL je nezná a odpoví
 *  not_allowed, i když stav požadavku sedí (`okStatuses`) — nové SQL v takovém stavu not_allowed nikdy nevrací. */
export async function resolveNew(id, action, note, okStatuses, key = action) {
  if (unsupported.has(key)) return MISSING
  const r = await resolveRequest(id, action, note)
  if (!r.ok && r.code === 'not_allowed' && okStatuses.includes(r.data?.status)) { unsupported.add(key); return MISSING }
  return r
}

// ── Spárování převodu s platbou v JINÉ minci (admin_crypto_pair_cross; obsluha výslovně potvrdí přepočet) ──
let crossState = null
/** Zjištění bez vedlejších účinků: bez potvrzení (p_confirm=false) server nic nedělá a odpoví confirm_required. */
export async function pairCrossAvailable() {
  if (crossState !== null) return crossState
  const r = await rpc('admin_crypto_pair_cross', { p_tx_id: 0, p_request_id: '00000000-0000-0000-0000-000000000000', p_confirm: false })
  if (r.missing) crossState = false
  else if (r.code === 'confirm_required') crossState = true
  return crossState === true // nejasná odpověď (výpadek) → teď nenabízet, příště zkusit znovu
}
/** Nová rozhodnutí obsluhy (retry, to_review, accept pro každý důvod) přicházejí stejnou migrací jako pair_cross. */
export const hardeningAvailable = pairCrossAvailable
export const pairCross = (txId, requestId, accept, note) => rpcAction('pair_cross', 'admin_crypto_pair_cross',
  { p_tx_id: txId, p_request_id: requestId, p_confirm: true, p_accept: !!accept, p_note: note || null })
/** Nezaplacené platby v jiné minci než převod (nejbližší čas první) — jen pro párování s přepočtem. */
export async function pairCandidatesOther(tx) {
  const r = await safe(() => supabase.from('crypto_payment_requests').select(REQ_COLS).neq('asset', tx.asset)
    .in('status', ['pending', 'detected', 'expired', 'cancelled', 'review']).order('created_at', { ascending: false }).limit(60))
  if (!r.ok) return r
  const t = Date.parse(tx.block_time || tx.first_seen_at) || Date.now()
  const rows = (r.data || []).map(q => ({ ...q, _dt: Math.abs(Date.parse(q.created_at) - t) })).sort((a, b) => a._dt - b._dt)
  return { ok: true, rows: rows.slice(0, 10) }
}

// ── Peněženky: přednostně RPC admin_crypto_wallets (klíč zkrácený už serverem + čekací doba po změně klíče) ──
let walletsRpc = null
export async function loadWalletsAny() {
  if (walletsRpc !== false) {
    const r = await rpc('admin_crypto_wallets')
    if (r.ok && Array.isArray(r.data)) {
      walletsRpc = true
      // klíč dál jen zkráceně — celá hodnota se v prohlížeči nikde nedrží
      return { ok: true, rows: r.data.map(({ xpub, address, ...w }) => ({ ...w, key_masked: maskKey(w.mode === 'xpub' ? xpub : address), has_key: w.has_key ?? !!(xpub || address) })) }
    }
    if (!r.missing) return r.ok ? { ok: false, code: 'error' } : r
    walletsRpc = false
  }
  return loadWallets()
}
/** Čekací doba po změně klíče / adresy: čas, od kdy půjde minci zapnout (null = bez čekání). */
export const enableAfterOf = (w, now = Date.now()) => {
  const t = w && w.enable_after ? Date.parse(w.enable_after) : NaN
  return Number.isFinite(t) && t > now ? new Date(t) : null
}

// ── Stropy zakládání plateb (nové klíče nastavení). Starší SQL je odmítne jako bad_key → schovat a uložit zbytek. ──
export const LIMIT_KEYS = ['max_requests_per_hour', 'max_requests_per_target_day', 'max_requests_per_client_hour']
let limitsOff = false
export const limitsKnown = () => !limitsOff
export const noteLimitsMissing = () => { limitsOff = true }
