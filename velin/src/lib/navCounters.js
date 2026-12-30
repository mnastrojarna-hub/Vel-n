// Jedno místo pro počítadla v menu a ve zvonku (dřív si je Sidebar i Topbar počítaly zvlášť, každý jindy).
// Zprávy = nepřečtené od zákazníků · SOS = nevyřešené · výbava = otevřené chybějící kusy · poplachy samoobsluhy
// nepotvrzené · servis = motorky po termínu podle km. Nízké zásoby a STK jen do zvonku (stačí jednou za minutu).
// Když se číslo nepodaří načíst, zůstane poslední známé — výpadek nesmí vypadat jako „nic nečeká“.
import { supabase } from './supabase'
import { fetchServiceDueCount } from './serviceDue'

const EMPTY = { messages: 0, sos: 0, gear: 0, kiosk: 0, kioskBranch: null, service: 0, lowStock: 0, stkSoon: 0 }
let state = EMPTY, timer = null, channel = null, ticks = 0
const listeners = new Set()
const emit = (patch) => { state = { ...state, ...patch }; listeners.forEach(fn => fn(state)) }

const head = (table) => supabase.from(table).select('id', { count: 'exact', head: true })

async function loadFast() {
  const [msg, sos, gear, kiosk, svc] = await Promise.allSettled([
    head('messages').eq('direction', 'customer').is('read_at', null),
    head('sos_incidents').in('status', ['reported', 'acknowledged', 'in_progress']),
    head('gear_shortages').eq('status', 'open'),
    supabase.from('kiosk_alerts').select('id, branch_id', { count: 'exact' }).is('acknowledged_at', null).order('created_at', { ascending: false }).limit(1),
    fetchServiceDueCount(),
  ])
  const patch = {}
  const put = (key, r) => { if (r.status === 'fulfilled' && !r.value?.error) patch[key] = r.value?.count || 0 }
  put('messages', msg); put('sos', sos); put('gear', gear); put('kiosk', kiosk)
  if ('kiosk' in patch) patch.kioskBranch = kiosk.value.data?.[0]?.branch_id || null
  if (svc.status === 'fulfilled' && svc.value) patch.service = svc.value.motos_overdue || 0
  emit(patch)
}

async function loadSlow() {
  const [inv, stk] = await Promise.allSettled([
    supabase.from('inventory').select('id, stock, min_stock').gt('min_stock', 0),   // minimum 0 = zásoba se nehlídá
    supabase.from('motorcycles').select('id, stk_valid_until, license_required').neq('status', 'retired').not('stk_valid_until', 'is', null),
  ])
  const patch = {}
  if (inv.status === 'fulfilled' && !inv.value.error) patch.lowStock = (inv.value.data || []).filter(i => (i.min_stock || 0) > 0 && i.stock <= i.min_stock).length
  if (stk.status === 'fulfilled' && !stk.value.error) {
    const in30days = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    // bez trvale vyřazených a bez motorek, které STK nemají (dětské / bez ŘP) — stejně jako záložka Servis → STK
    patch.stkSoon = (stk.value.data || []).filter(m => m.license_required !== 'N' && m.stk_valid_until && m.stk_valid_until <= in30days).length
  }
  emit(patch)
}

function start() {
  loadFast(); loadSlow(); ticks = 0
  timer = setInterval(() => { loadFast(); if (++ticks % 4 === 0) loadSlow() }, 15000)
  channel = supabase.channel('nav-counters')
  for (const table of ['messages', 'sos_incidents', 'gear_shortages', 'kiosk_alerts', 'maintenance_log']) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => loadFast())
  }
  channel.subscribe()
}
function stop() {
  clearInterval(timer); if (channel) supabase.removeChannel(channel)
  timer = null; channel = null; state = EMPTY
}

/** Odběr počítadel; vrací funkci pro odhlášení. Dotazy běží jednou pro všechny odběratele. */
export function subscribeNavCounters(fn) {
  listeners.add(fn); fn(state)
  if (listeners.size === 1) start()
  return () => { listeners.delete(fn); if (!listeners.size) stop() }
}

/** Kam vede poplach dveří: rovnou na pobočku, které se týká. */
export const kioskAlertPath = (branchId) => (branchId ? `/pobocky/${branchId}` : '/pobocky')
