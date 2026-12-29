// Načtení podkladů pro Analýzu — jedno místo, stejná data pro všechny záložky (výsledek se minutu drží, ať přepnutí
// záložky nenačítá znovu). Tržby = lib/metrics (doklady), vytížení = lib/metrics (moto-dny).
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { loadInvoices, loadFleetData } from '../../lib/metrics'
import { fetchAllRows } from '../../lib/branchFleet'
import { subBookingCols } from '../../lib/subBookings'
import { debugError } from '../../lib/debugLog'

const MOTO_COLS = ', purchase_price, purchase_mileage, mileage'
const BOOKING_COLS = ', mileage_start, mileage_end, rating, returned_at, picked_up_at, ended_by_sos'

const LOADERS = {
  invoices: () => loadInvoices(),
  fleet: async () => {
    const sub = await subBookingCols()
    try { return await loadFleetData({ bookingCols: BOOKING_COLS + sub, motoCols: MOTO_COLS }) }
    catch (e) { if (!sub) throw e; return loadFleetData({ bookingCols: BOOKING_COLS, motoCols: MOTO_COLS }) }
  },
  branches: () => fetchAllRows(() => supabase.from('branches').select('id, name, city, location, type, active').order('name').order('id')),
  // dokončené servisy s cenou (servisní kniha) — bez testovacích
  services: () => fetchAllRows(() => supabase.from('maintenance_log').select('id, moto_id, service_date, completed_date, status, cost, invoiced_amount, is_test')
    .eq('status', 'completed').not('is_test', 'is', true).order('id')),
  // přijaté stavy tachometru zadané při vrácení
  returns: () => fetchAllRows(() => supabase.from('moto_odometer_readings').select('moto_id, booking_id, km, unit, recorded_at')
    .eq('kind', 'return').eq('status', 'accepted').order('recorded_at').order('id')),
  // dnešní ceník motorek (Plánování)
  prices: () => fetchAllRows(() => supabase.from('motorcycles').select('id, price_mon, price_weekday').order('id')),
  entries: () => fetchAllRows(() => supabase.from('accounting_entries').select('id, type, amount, date, category, description').order('id')),
  customers: () => fetchAllRows(() => supabase.from('profiles').select('id, full_name, email, city, license_group, created_at')
    .not('is_test_account', 'is', true).order('id')),
  // útrata reklamy po dnech (jen když ji Marketing stahuje)
  ads: () => fetchAllRows(() => supabase.from('mkt_ad_snapshots').select('id, day, cost_czk').eq('level', 'campaign').gt('cost_czk', 0).order('id')),
}

const TTL = 60000
const cache = {}
function get(part) {
  const c = cache[part]
  if (c && Date.now() - c.at < TTL) return c.promise
  const promise = LOADERS[part]()
  cache[part] = { at: Date.now(), promise }
  promise.catch(() => { delete cache[part] })
  return promise
}

/** Podklady pro obrazovku: `parts` = klíče LOADERS. → { loading, d: { část: data | null }, err: { část: chyba }, reload } */
export function useAnalyza(parts) {
  const key = parts.join(',')
  const [state, setState] = useState({ loading: true, d: {}, err: {} })
  const [round, setRound] = useState(0)
  useEffect(() => {
    let alive = true
    setState(s => ({ ...s, loading: true }))
    const list = key.split(',')
    Promise.allSettled(list.map(get)).then(res => {
      if (!alive) return
      const d = {}, err = {}
      res.forEach((r, i) => {
        if (r.status === 'fulfilled') d[list[i]] = r.value
        else { d[list[i]] = null; err[list[i]] = r.reason; debugError('Analyza', `load.${list[i]}`, r.reason) }
      })
      setState({ loading: false, d, err })
    })
    return () => { alive = false }
  }, [key, round])
  const reload = useCallback(() => { for (const p of key.split(',')) delete cache[p]; setRound(n => n + 1) }, [key])
  return { ...state, reload }
}

const WHAT = { invoices: 'doklady (tržby)', fleet: 'motorky a rezervace', branches: 'pobočky', services: 'servisní knihu', returns: 'stavy tachometru při vrácení', prices: 'ceník motorek', entries: 'výdaje', customers: 'zákazníky', ads: 'útratu reklamy' }
/** Název toho, co se nepodařilo načíst — pro <LoadError what=…>. */
export const failedWhat = (err) => Object.keys(err).map(k => WHAT[k] || k).join(', ')
