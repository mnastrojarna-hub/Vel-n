import { supabase } from './supabase'
import { TASK_BY_ID, TASK_ID_BY_LABEL } from '../components/fleet/serviceCatalog'
import { staffErr } from './staffError'
import { withBigServiceChecks } from './serviceDue'
import { ask } from './ask'
import { dateText } from './format'

export * from './serviceDue'   // hlídání km, stavy, texty

// Sdílené helpery servisní knížky (Velín → Servis, detail motorky → Servis).
// Zdroj dat: maintenance_log (záznamy), maintenance_schedules + RPC get_service_due (plány / hlídání),
// maintenance_invoices (faktury). Hlídání km a stavy = serviceDue.js.

export const SERVICE_TYPE_LABELS = { regular: 'Pravidelný servis', extraordinary: 'Mimořádný servis', repair: 'Oprava', inspection: 'Inspekce' }
export const LOG_TYPE_LABELS = {
  oil_change: 'Výměna oleje', tire_change: 'Výměna pneumatik', brake_check: 'Kontrola brzd',
  full_service: 'Kompletní servis', repair: 'Oprava', inspection: 'STK / Inspekce',
  stk: 'STK a emise', winter_service: 'Velký zimní servis',
}

export const fmtDate = (d) => d ? new Date(d).toLocaleDateString('cs-CZ') : '—'
export const fmtKm = (km, unit = 'km') => (km === null || km === undefined || km === '') ? '—' : `${Number(km).toLocaleString('cs-CZ')} ${unit}`
export const fmtMoney = (n) => (n === null || n === undefined || n === '' || Number(n) === 0) ? '—' : `${Number(n).toLocaleString('cs-CZ')} Kč`
export const unitLabel = (moto) => (moto?.tracking_unit === 'mh' ? 'MH' : 'km')
export const todayIso = () => new Date().toLocaleDateString('sv-SE')
export const isoDateOf = (d) => d ? String(d).slice(0, 10) : ''
export const tomorrowIso = () => { const d = new Date(); d.setDate(d.getDate() + 1); return d.toLocaleDateString('sv-SE') }
/** Cena servisu: nahraná faktura má přednost před odhadem (cost). */
export const effectiveCost = (l) => Number(l?.invoiced_amount) > 0 ? Number(l.invoiced_amount) : (Number(l?.cost) || 0)

// Naplánovaný servis × půjčování: viz lib/serviceTerm.js
let supportedPromise = null
/** Umí databáze potvrzování termínu? (zjistí se jednou za načtení stránky) */
export function termSupported() {
  if (!supportedPromise) {
    supportedPromise = supabase.from('maintenance_log').select('term_confirmed_at').limit(1)
      // 42703 = sloupec v databázi není (platí do obnovení stránky); jiná chyba (výpadek) se zkusí příště znovu
      .then(({ error }) => { if (error && error.code !== '42703') supportedPromise = null; return !error }, () => { supportedPromise = null; return false })
  }
  return supportedPromise
}

/** Jen plán bez potvrzeného termínu? Záznam bez sloupce term_confirmed_at (starší databáze) = není plán. */
export function isPlanOnly(log) {
  return !!log && 'term_confirmed_at' in log && !log.completed_date && log.status === 'pending' && !log.term_confirmed_at && !log.is_urgent
}

export const isLogCompleted = (l) => l?.status === 'completed' || !!l?.completed_date
export const logStartDate = (l) => (l?.service_date || l?.created_at || '').slice(0, 10)
/** Stav záznamu pro UI: completed / in_service / planned */
export function logState(l) {
  if (isLogCompleted(l)) return 'completed'
  if (l?.service_date && String(l.service_date).slice(0, 10) > todayIso()) return 'planned'
  return l?.status === 'pending' ? 'planned' : 'in_service'
}
export const LOG_STATE = {
  completed: { label: 'Dokončeno', color: '#166534', bg: '#dcfce7' },
  in_service: { label: 'V servisu', color: '#b45309', bg: '#fef3c7' },
  planned: { label: 'Naplánováno', color: '#4f46e5', bg: '#eef2ff' },
}

/** Poslední dokončený servis každé motorky (RPC, bez stahování celého logu). */
export async function fetchLastServicePerMoto() {
  const { data } = await supabase.rpc('get_last_service_per_moto')
  return Object.fromEntries((data || []).map(r => [r.moto_id, r]))
}

/** Založí / doplní plány základního standardu (po přidání motorky, ručně z knížky). */
export async function applyServicePresets(motoId = null) {
  const { data, error } = await supabase.rpc('service_plan_apply_presets', { p_moto_id: motoId, p_reset: false })
  if (error) throw error
  return data
}

/**
 * „Vše v pořádku k dnešku“: plány po termínu / blíží se / neověřené (motorka, nebo NULL = flotila) dostanou
 * „naposledy provedeno“ = dnes při aktuálním stavu tachometru (stav převzatý z jiné evidence). Plány v pořádku
 * se nemění, dokončený servisní záznam baseline znovu přepíše.
 */
export async function acceptServiceState(motoId = null, note = null) {
  const { data, error } = await supabase.rpc('service_plan_accept_state', { p_moto_id: motoId, p_note: note })
  if (error) throw error
  if (data && data.ok === false) throw new Error(staffErr(data.error ? data : 'forbidden'))
  return data
}

/**
 * Kontrola rezervací před zahájením servisu (motorka v servisu nejde půjčit). Plán na jindy se neptá — viz lib/serviceTerm.js.
 * Probíhající pronájem = potvrdit, kolidující nadcházející rezervace = upozornit. Vrací false = zrušeno.
 */
export async function confirmServiceStart(motoId, date, label = 'servis') {
  const today = todayIso()
  const start = date || today
  // plán na jindy nic neblokuje — rezervace se kontrolují až při potvrzení termínu (service_confirm_term)
  if (start > today && await termSupported()) return true
  if (start <= today) {
    const { data: active } = await supabase.from('bookings').select('id, end_date, profiles(full_name)').eq('moto_id', motoId).eq('status', 'active').gte('end_date', today)
    if (active?.length > 0 && !(await ask(`Motorka má ${active.length} probíhající pronájem (${active.map(b => b.profiles?.full_name || '?').join(', ')}). ${label} ji vyřadí z půjčování. Pokračovat?`))) return false
  }
  const { data: future } = await supabase.from('bookings').select('id, start_date, end_date, profiles(full_name)').eq('moto_id', motoId).in('status', ['pending', 'reserved']).gte('end_date', start).order('start_date').limit(5)
  if (future?.length > 0) {
    const lines = future.map(b => `  ${b.profiles?.full_name || '?'}: ${dateText(b.start_date)} – ${dateText(b.end_date)}`).join('\n')
    if (!(await ask(`Upozornění — rezervace od ${dateText(start)} dál (${future.length}):\n${lines}\nMotorka musí být ze servisu zpět včas, nebo nabídněte náhradu. Naplánovat přesto?`, { title: 'Motorka má rezervace' }))) return false
  }
  return true
}

/** Vytvoří plánovaný servisní záznam z plánu (hlídání → „Naplánovat“). Vrací null, když obsluha zruší. */
export async function planServiceFromDue(d, { date, note } = {}) {
  const task = TASK_BY_ID[d.task_key]
  const items = await withBigServiceChecks(d.moto_id, [{ label: task?.label || d.label, done: false, note: '', key: d.task_key || undefined }])
  const service_date = date || tomorrowIso()   // nikdy tiše „dnes“ = okamžité vyřazení z půjčování
  if (!(await confirmServiceStart(d.moto_id, service_date, 'Plánovaný servis'))) return null
  const future = service_date > todayIso()
  const payload = {
    moto_id: d.moto_id, service_type: 'regular', status: future ? 'pending' : 'in_service',
    service_date, scheduled_date: service_date, items,
    description: note || `Plánovaný servis: ${task?.label || d.label}`,
  }
  const { data, error } = await supabase.from('maintenance_log').insert(payload).select('id').single()
  if (error) throw error
  await audit('service_planned_from_due', { moto_id: d.moto_id, task_key: d.task_key, log_id: data?.id })
  return data
}

/** Ruční baseline plánu („naposledy provedeno“) — km + datum. */
export async function setScheduleBaseline(scheduleId, { km, date }) {
  const { error } = await supabase.from('maintenance_schedules').update({
    last_service_km: km === '' || km === null || km === undefined ? null : Number(km),
    last_service_date: date || null, last_performed: date || null, baseline_source: 'manual',
  }).eq('id', scheduleId)
  if (error) throw error
  await audit('service_schedule_baseline_set', { schedule_id: scheduleId, km, date })
}

/**
 * „Provedeno“ z plánu údržby: založí DOKONČENÝ servisní záznam s tímto úkonem (datum + km) — DB trigger posune
 * plán, zvedne tachometr a technikem je přihlášený účet; s toLog=false se jen zapíše „naposledy provedeno“.
 * Výchozí = dnes + aktuální stav tachometru (zpětné provedení: jiné datum / km).
 */
export async function recordServiceDone(d, { km, date, toLog = true, note } = {}) {
  const day = date || todayIso()
  if (day > todayIso()) throw new Error('Datum provedení nemůže být v budoucnosti.')
  const kmNum = km === '' || km === null || km === undefined ? null : Number(km)
  if (kmNum !== null && (!Number.isFinite(kmNum) || kmNum < 0)) throw new Error('Neplatný stav tachometru.')
  if (toLog && kmNum === null && d.interval_km) throw new Error('Plán je podle km — zadejte stav tachometru při provedení.')
  if (!toLog) { await setScheduleBaseline(d.schedule_id, { km: kmNum, date: day }); return null }
  const task = TASK_BY_ID[d.task_key]
  const label = task?.label || d.label
  const payload = {
    moto_id: d.moto_id, service_type: 'regular', status: 'completed', service_date: day, completed_date: day,
    km_at_service: kmNum, items: [{ label, key: d.task_key || undefined, done: true, note: '' }],
    description: note || `Zapsáno z plánu údržby: ${label}`,
  }
  const { data, error } = await supabase.from('maintenance_log').insert(payload).select('id').single()
  if (error) throw error
  // plán bez klíče z katalogu trigger nepozná podle úkonu → baseline zapsat přímo
  if (!d.task_key) await setScheduleBaseline(d.schedule_id, { km: kmNum, date: day })
  // úkon byl i v naplánovaném / otevřeném servisu (společný servis) → z jeho checklistu ho odebrat, ať se nedělá znovu
  // (jediný úkon záznamu necháme — záznam zruší / dokončí obsluha)
  let removedFromOpen = false
  if (d.open_log_id && d.task_key) {
    const { data: open } = await supabase.from('maintenance_log').select('id, items, completed_date').eq('id', d.open_log_id).maybeSingle()
    const items = Array.isArray(open?.items) ? open.items : []
    const rest = items.filter(i => (i?.key || TASK_ID_BY_LABEL[i?.label]) !== d.task_key)
    if (open && !open.completed_date && rest.length > 0 && rest.length < items.length) {
      const { error: e2 } = await supabase.from('maintenance_log').update({ items: rest }).eq('id', open.id)
      removedFromOpen = !e2
    }
  }
  await audit('service_done_from_due', { moto_id: d.moto_id, task_key: d.task_key, schedule_id: d.schedule_id, log_id: data?.id, km: kmNum, date: day, removed_from_open_log: removedFromOpen ? d.open_log_id : null })
  return { ...data, removedFromOpen }
}

export async function audit(action, details) {
  try {
    const { data: { user } } = await supabase.auth.getUser()
    await supabase.from('admin_audit_log').insert({ admin_id: user?.id, action, new_data: details })
  } catch { /* audit nesmí shodit akci */ }
}
