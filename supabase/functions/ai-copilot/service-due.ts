// Hlídání servisu pro AI — stejná čísla jako Velín → Servis → K řešení (RPC get_service_due, jen podle km / motohodin).
import type { SB } from './tools-constants.ts'

// deno-lint-ignore no-explicit-any
type R = Record<string, any>

/** Plány s km intervalem: stav overdue / due_soon (≤ 1 000 km nebo 10 MH, nejvýš polovina intervalu) / ok / unknown (chybí km). */
export async function serviceDueKm(sb: SB): Promise<{ rows: R[]; error?: string }> {
  const { data, error } = await sb.rpc('get_service_due', { p_moto_id: null })
  if (error) return { rows: [], error: `get_service_due: ${error.message}` }
  const rows = ((data || []) as R[]).filter((r) => Number(r.interval_km) > 0).map((r) => {
    // databáze před přechodem na km ještě přimíchává časové lhůty a odhady → stav znovu jen ze skutečných km
    const rem = r.km_estimated ? null : (r.km_remaining ?? null)
    const soon = Math.min(r.tracking_unit === 'mh' ? 10 : 1000, Math.floor(r.interval_km / 2))
    return {
      moto_id: r.moto_id, model: r.model, spz: r.spz, task: r.label, unit: r.tracking_unit, interval_km: r.interval_km,
      current_km: r.current_km, last_service_km: r.km_estimated ? null : r.last_km, next_service_km: r.km_estimated ? null : r.next_km, km_remaining: rem,
      state: rem === null ? 'unknown' : rem <= 0 ? 'overdue' : rem <= soon ? 'due_soon' : 'ok', planned: !!r.open_log_id,
    }
  })
  return { rows }
}
