// Odznak Finance → Krypto (a podíl na odznaku položky menu Finance): počet věcí k vyřešení (review, nevyřízené
// selhání, přeplatky, nespárované převody, vratky připravené k odeslání). Vzor bankBadgeStore.js: sdílený singleton
// (jen RPC admin_crypto_overview), realtime kanál, kontrola po 2 min; dokud SQL chybí, 30 min se neptá vůbec.
import { supabase } from '../../../lib/supabase'

const SKIP_KEY = 'velin_crypto_missing_at'
const SKIP_MS = 30 * 60000
const listeners = new Set()
let state = { count: 0, alert: false }
let available = null
let channel = null
let poll = null
let timer = null
let running = false
let reportedAt = 0

const emit = () => listeners.forEach(fn => fn(state))

/** { count, alert } z přehledu; alert = vratka po lhůtě, selhávající synchronizace nebo kurzy starší 30 min. */
export function badgeFromOverview(o) {
  const n = (k) => Number(o?.[k]) || 0
  const sync = o?.sync || {}
  const enabled = (o?.assets || []).filter(a => a.enabled)
  const ratesOld = enabled.some(a => !a.rate_at || Date.now() - Date.parse(a.rate_at) > 30 * 60000)
  const failing = Number(sync.consecutive_failures) >= 5 || (enabled.length > 0 && (!sync.last_ok_at || Date.now() - Date.parse(sync.last_ok_at) > 20 * 60000))
  return {
    count: n('review') + n('failed_open') + n('overpaid') + n('unmatched') + n('refunds_ready'),
    alert: n('refunds_overdue') > 0 || failing || ratesOld,
  }
}
function skipUntil() {
  try { return Number(sessionStorage.getItem(SKIP_KEY) || 0) + SKIP_MS } catch { return 0 }
}
function remember(missing) {
  try { if (missing) sessionStorage.setItem(SKIP_KEY, String(Date.now())); else sessionStorage.removeItem(SKIP_KEY) } catch { /* soukromý režim */ }
}

function startLive() {
  if (channel || !listeners.size) return
  channel = supabase.channel('velin-crypto-badge')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crypto_payment_requests' }, () => schedule())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crypto_transactions' }, () => schedule())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crypto_refunds' }, () => schedule())
    .subscribe()
  poll = setInterval(() => { if (!document.hidden && Date.now() - reportedAt > 100000) recompute() }, 120000)
}
function stopLive() {
  clearTimeout(timer); clearInterval(poll)
  if (channel) supabase.removeChannel(channel)
  channel = null; poll = null
}

async function recompute() {
  if (running) return
  running = true
  try {
    const { data, error, status } = await supabase.rpc('admin_crypto_overview')
    if (!error && data && typeof data === 'object' && 'assets' in data) {
      available = true; remember(false); state = badgeFromOverview(data); startLive(); emit()
    } else if (status) {
      available = false; remember(true); state = { count: 0, alert: false }; stopLive(); emit()
    }
  } catch { /* odznak nesmí shodit menu */ } finally { running = false }
}
function schedule(delay = 1500) {
  clearTimeout(timer)
  timer = setTimeout(recompute, delay)
}

/** Odběr { count, alert }; vrací funkci pro odhlášení. */
export function subscribeCryptoBadge(fn) {
  listeners.add(fn)
  fn(state)
  if (available === true) startLive()
  else if (Date.now() > skipUntil()) recompute()
  return () => {
    listeners.delete(fn)
    if (!listeners.size) stopLive()
  }
}

/** Záložka Krypto právě načetla přehled — odznak ho převezme bez dalšího dotazu. */
export function reportCryptoOverview(overview) {
  if (!overview) return
  available = true
  reportedAt = Date.now()
  remember(false)
  state = badgeFromOverview(overview)
  startLive()
  emit()
}
