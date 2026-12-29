import { supabase } from './supabase'
import { TASK_BY_ID } from '../components/fleet/serviceCatalog'

// Hlídání servisu — JEN podle km / motohodin od posledního servisu (jinak od nákupu), nikdy podle času ani odhadem.
// Stav počítá DB (RPC get_service_due). Úkony bez km intervalu se samy nehlídají, kontrolují se při velkém servisu.

export const DUE_STATE = {
  overdue:  { label: 'Po termínu',  color: '#dc2626', bg: '#fee2e2', border: '#fca5a5', order: 0 },
  due_soon: { label: 'Do 1 000 km', color: '#b45309', bg: '#fef3c7', border: '#fde68a', order: 1 },
  ok:       { label: 'V pořádku',   color: '#1a8a18', bg: '#dcfce7', border: '#86efac', order: 2 },
  unknown:  { label: 'Chybí km',    color: '#6b7280', bg: '#f3f4f6', border: '#e5e7eb', order: 3 },
  no_interval: { label: 'Bez intervalu', color: '#9ca3af', bg: '#f9fafb', border: '#e5e7eb', order: 4 },
}
export const BASELINE_LABELS = {
  log: 'z dokončeného servisu', acquisition: 'od nákupu motorky', manual: 'zadáno ručně', unknown: 'chybí km — doplňte poslední provedení',
}
export const SOURCE_LABELS = { preset: 'dle výrobce', default: 'standard', manual: 'ručně' }

/** Popis zbývajících km plánu (z řádku get_service_due). */
export function dueText(d, unit = 'km') {
  if (d.km_remaining === null || d.km_remaining === undefined) return 'chybí km posledního servisu'
  return d.km_remaining <= 0 ? `${Math.abs(d.km_remaining).toLocaleString('cs-CZ')} ${unit} po termínu` : `za ${Number(d.km_remaining).toLocaleString('cs-CZ')} ${unit}`
}
export const intervalText = (d, unit = 'km') => (d.interval_km ? `po ${Number(d.interval_km).toLocaleString('cs-CZ')} ${unit}` : '—')

// „Blíží se“ = zbývá nejvýš 1 000 km (10 motohodin), u kratších intervalů nejvýš polovina intervalu — stejně jako DB.
export const SOON_KM = 1000
export const SOON_MH = 10

/**
 * Databáze před přechodem na servis podle km ještě vrací i časové lhůty a odhady (sloupec avg_daily_km je vyplněný).
 * Tady se z nich nechá jen to, co platí i v nové databázi: řádky s km intervalem, skutečné km, stav jen z km.
 * Nová databáze vrací časové sloupce prázdné → řádky projdou beze změny.
 */
export function kmOnlyDue(rows) {
  return (rows || []).filter(r => Number(r.interval_km) > 0).map(r => {
    if (r.avg_daily_km === null || r.avg_daily_km === undefined) return r
    const rem = r.km_estimated ? null : r.km_remaining
    const soon = Math.min(r.tracking_unit === 'mh' ? SOON_MH : SOON_KM, Math.floor(r.interval_km / 2))
    return {
      ...r, interval_days: null, next_date: null, days_remaining: null, est_date: null, planned_date: null, avg_daily_km: null,
      km_estimated: false, last_km: r.km_estimated ? null : r.last_km, next_km: r.km_estimated ? null : r.next_km, km_remaining: rem ?? null,
      state: rem === null || rem === undefined ? 'unknown' : rem <= 0 ? 'overdue' : rem <= soon ? 'due_soon' : 'ok',
    }
  })
}

/** Hlídání intervalů (DB). p_moto_id null = celá flotila. */
export async function fetchServiceDue(motoId = null) {
  const { data, error } = await supabase.rpc('get_service_due', { p_moto_id: motoId })
  if (error) throw error
  return kmOnlyDue(data)
}

let dbKmOnly = false        // počítá už databáze jen podle km? Dokud ne, počty se berou z řádků (nejvýš jednou za 5 minut).
let oldCount = null
/** Počty pro odznak v menu, zvonek a Servis — vždy stejná čísla jako seznam „K řešení“. */
export async function fetchServiceDueCount() {
  if (!dbKmOnly) {
    if (oldCount && Date.now() - oldCount.at < 300000) return oldCount.value
    const { data, error } = await supabase.rpc('get_service_due', { p_moto_id: null })
    if (error) throw error
    dbKmOnly = !(data || []).some(r => r.avg_daily_km !== null && r.avg_daily_km !== undefined)
    if (!dbKmOnly) {
      const rows = kmOnlyDue(data).filter(r => ['active', 'maintenance', 'unavailable'].includes(r.moto_status))
      const free = rows.filter(r => !r.open_log_id)
      const value = {
        overdue: free.filter(r => r.state === 'overdue').length, due_soon: free.filter(r => r.state === 'due_soon').length,
        unknown: rows.filter(r => r.state === 'unknown').length, planned: rows.length - free.length,
        motos_overdue: new Set(free.filter(r => r.state === 'overdue').map(r => r.moto_id)).size,
      }
      oldCount = { at: Date.now(), value }
      return value
    }
  }
  const { data } = await supabase.rpc('get_service_due_count')
  return data || { overdue: 0, due_soon: 0, unknown: 0, planned: 0, motos_overdue: 0 }
}

/** Nejbližší hlídaný úkon každé motorky (seznam Flotily): { [moto_id]: řádek get_service_due s nejmenším zbytkem km }. */
export function nearestDueByMoto(rows) {
  const map = {}
  for (const r of rows || []) {
    if (r.km_remaining === null || r.km_remaining === undefined) continue
    if (!map[r.moto_id] || r.km_remaining < map[r.moto_id].km_remaining) map[r.moto_id] = r
  }
  return map
}

/** Úkony bez km intervalu (brzdová kapalina, baterie…) — samy se nehlídají, přidají se do velkého servisu motorky. */
export async function fetchBigServiceChecks(motoId) {
  const base = () => supabase.from('maintenance_schedules').select('id, task_key, description').eq('moto_id', motoId)
  const { data, error } = await base().eq('active', false).eq('at_full_service', true)
  if (!error) return (data || []).map(r => ({ ...r, removable: true }))
  const { data: old } = await base().eq('active', true).is('interval_km', null)   // databáze před změnou: plány jen s časovou lhůtou
  return (old || []).filter(r => !/\bstk\b/i.test(r.description || ''))
}
/** Úkoly velkého servisu (full_service v seznamu) doplněné o body kontroly, které v něm ještě nejsou. */
export async function withBigServiceChecks(motoId, items) {
  if (!items.some(i => i.key === 'full_service')) return items
  const have = new Set(items.flatMap(i => [i.key, i.label]).filter(Boolean))
  const extra = (await fetchBigServiceChecks(motoId).catch(() => []))
    .map(c => ({ label: TASK_BY_ID[c.task_key]?.label || c.description, done: false, note: '', key: c.task_key || undefined }))
    .filter(i => i.label && !have.has(i.key) && !have.has(i.label))
  return [...items, ...extra]
}

/** Seskupení řádků get_service_due podle motorky s počty stavů. */
export function groupDueByMoto(rows) {
  const map = {}
  for (const r of rows) {
    if (!map[r.moto_id]) map[r.moto_id] = { moto_id: r.moto_id, model: r.model, spz: r.spz, branch_id: r.branch_id, moto_status: r.moto_status, tracking_unit: r.tracking_unit, rows: [], overdue: 0, due_soon: 0, unknown: 0, planned: 0 }
    const g = map[r.moto_id]
    g.rows.push(r)
    if (r.open_log_id) g.planned++
    else if (r.state === 'overdue') g.overdue++
    else if (r.state === 'due_soon') g.due_soon++
    else if (r.state === 'unknown') g.unknown++
  }
  return Object.values(map).sort((a, b) => (b.overdue - a.overdue) || (b.due_soon - a.due_soon) || a.model.localeCompare(b.model, 'cs'))
}
