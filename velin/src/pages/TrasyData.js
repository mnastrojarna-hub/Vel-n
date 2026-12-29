import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

/** Stránkovaný select (PostgREST vrací max 1000 řádků). Počet zjistí jedním
 *  `head` dotazem a stránky stáhne PARALELNĚ — sériový řetěz dotazů dělal ze
 *  stránky Trasy několikavteřinové čekání. `tweak` přidá filtry/řazení. */
export async function fetchAllRows(table, columns, tweak = q => q) {
  const { count, error: ce } = await tweak(
    supabase.from(table).select(columns, { count: 'exact', head: true }))
  if (ce) throw ce
  const total = count ?? 0
  if (total === 0) return []
  const pages = []
  for (let from = 0; from < total; from += 1000) pages.push(from)
  const results = await Promise.all(
    pages.map(from => tweak(supabase.from(table).select(columns)).range(from, from + 999)))
  const out = []
  for (const r of results) {
    if (r.error) throw r.error
    out.push(...(r.data || []))
  }
  return out
}

// Seznam tras záměrně BEZ těžkých sloupců (geometry, waypoints, images,
// translations) — u ~1400 tras to byly megabajty dat na každé otevření.
// Plný řádek se dotahuje až při otevření detailu ([openRoute]).
const ROUTE_LIST_COLUMNS =
  'id, name, description, route_type, distance_km, duration_min, difficulty, ' +
  'cover_image, countries, is_active, status, sort_order, created_at, mapy_url'

export async function logAudit(action, details) {
  try {
    const { data: { user } } = await supabase.auth.getUser()
    await supabase.from('admin_audit_log').insert({ admin_id: user?.id, action, new_data: details })
  } catch {}
}

/** Trasy: seznam + počty do dlaždic. Počet, který se nepodařilo zjistit, je null (na obrazovce „—“, ne 0). */
export default function useTrasyData() {
  const [routes, setRoutes] = useState([])
  const [poiCounts, setPoiCounts] = useState({})
  const [catalogCount, setCatalogCount] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [rideTotals, setRideTotals] = useState(null)      // jízdy zákazníků
  const [pendingPois, setPendingPois] = useState([])
  const [pendingErr, setPendingErr] = useState(null)
  const [reviewStats, setReviewStats] = useState({})
  const [reviewTotals, setReviewTotals] = useState(null)  // všechny recenze (i skryté)
  const [geoIds, setGeoIds] = useState(() => new Set())   // trasy, které UŽ mají spočítanou mapu

  useEffect(() => { load() }, [])

  /** Agregace recenzí tras: průměr/počet jen ze SCHVÁLENÝCH (dva sloupce),
   *  souhrnná čísla do dlaždice přes `head` počty (bez přenosu řádků).
   *  Volá se i po moderaci recenze — bez načítání zbytku stránky. */
  async function loadReviewStats() {
    try {
      const [rows, totalRes, commentsRes] = await Promise.all([
        fetchAllRows('route_reviews', 'route_id, rating', q => q.eq('status', 'approved')),
        supabase.from('route_reviews').select('id', { count: 'exact', head: true }),
        supabase.from('route_reviews').select('id', { count: 'exact', head: true })
          .not('review_text', 'is', null).neq('review_text', ''),
      ])
      if (totalRes.error || commentsRes.error) throw totalRes.error || commentsRes.error
      setReviewTotals({ count: totalRes.count ?? 0, comments: commentsRes.count ?? 0 })
      const agg = {}
      rows.forEach(r => {
        const a = agg[r.route_id] || { sum: 0, count: 0 }
        a.sum += r.rating; a.count += 1; agg[r.route_id] = a
      })
      const stats = {}
      Object.entries(agg).forEach(([id, a]) => { stats[id] = { avg: Math.round((a.sum / a.count) * 10) / 10, count: a.count } })
      setReviewStats(stats)
    } catch (e) { console.warn('[Trasy] route_reviews failed:', e.message); setReviewTotals(null) }
  }

  async function load() {
    setLoading(true)
    setError(null)
    // Nezávislé bloky běží PARALELNĚ — recenze už nečekají na trasy ani body zájmu.
    const routesTask = (async () => {
      setRoutes(await fetchAllRows('routes', ROUTE_LIST_COLUMNS,
        q => q.order('sort_order').order('distance_km').order('id')))
    })()

    // Které trasy už mají spočítanou mapu — vrací se JEN id (geometry samotná
    // je obrovská a v seznamu není k ničemu jinému potřeba).
    const geoTask = (async () => {
      try {
        let rows
        try {
          rows = await fetchAllRows('routes', 'id', q => q.not('geometry->coordinates', 'is', null))
        } catch {
          rows = await fetchAllRows('routes', 'id', q => q.not('geometry', 'is', null))
        }
        setGeoIds(new Set(rows.map(r => r.id)))
      } catch (e) { console.warn('[Trasy] geometry ids failed:', e.message) }
    })()

    // Počty bodů zájmu na trasu (stránky paralelně).
    const poiTask = (async () => {
      try {
        const rows = await fetchAllRows('route_pois', 'route_id')
        const c = {}
        rows.forEach(p => { c[p.route_id] = (c[p.route_id] || 0) + 1 })
        setPoiCounts(c)
      } catch (e) { console.warn('[Trasy] POI counts failed:', e.message) }
    })()

    // Katalog samostatných zajímavých míst (points_of_interest) — jen počet
    const catalogTask = (async () => {
      try {
        const { count, error: e } = await supabase
          .from('points_of_interest').select('id', { count: 'exact', head: true })
        if (e) throw e
        setCatalogCount(count ?? 0)
      } catch (e) { console.warn('[Trasy] catalog count failed:', e.message) }
    })()

    // Komunitní (uživatelské) body zájmu ke schválení
    const pendingTask = (async () => {
      try {
        const { data: up, error: e } = await supabase.from('user_pois').select('*').eq('status', 'pending').order('created_at', { ascending: false })
        if (e) throw e
        setPendingPois(up || []); setPendingErr(null)
      } catch (e) { console.warn('[Trasy] user_pois failed:', e.message); setPendingErr(e) }
    })()

    const reviewsTask = loadReviewStats()

    // Projeté jízdy zákazníků (appka) — jen počty pro statistiku a záložku
    const ridesTask = loadRideTotals()

    try {
      await routesTask
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
    }
    // Doplňková data doběhnou na pozadí — tabulka je zobrazená hned.
    await Promise.allSettled([geoTask, poiTask, catalogTask, pendingTask, reviewsTask, ridesTask])
  }

  // Počty projetých jízd (celkem + zveřejněné) pro statistiku a název záložky.
  async function loadRideTotals() {
    try {
      const { count, error: e1 } = await supabase.from('user_rides')
        .select('id', { count: 'exact', head: true })
      const { count: pub, error: e2 } = await supabase.from('user_rides')
        .select('id', { count: 'exact', head: true })
        .eq('visibility', 'public').eq('status', 'approved')
      if (e1 || e2) throw e1 || e2
      setRideTotals({ count: count ?? 0, public: pub ?? 0 })
    } catch (e) { console.warn('[Trasy] user_rides count failed:', e.message); setRideTotals(null) }
  }

  return { routes, poiCounts, catalogCount, loading, error, rideTotals, pendingPois, setPendingPois, pendingErr, reviewStats, reviewTotals, geoIds, load, loadReviewStats, loadRideTotals }
}
