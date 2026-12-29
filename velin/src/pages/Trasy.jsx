import { useState, Component } from 'react'
import { supabase } from '../lib/supabase'
import { debugAction } from '../lib/debugLog'
import Button from '../components/ui/Button'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { Loading, Empty, LoadError } from '../components/ui/States'
import SearchInput from '../components/ui/SearchInput'
import { ask, tell } from '../lib/ask'
import { staffErr } from '../lib/staffError'
import { num, plural } from '../lib/format'
import { once } from './sos/once'
import useTrasyData, { logAudit } from './TrasyData'
import TrasyPending from './TrasyPending'
import TrasyTabulka from './TrasyTabulka'
import { StatCard, SmallBtn } from './BranchHelpers'
import TrasyModal, { computeGeometry } from './TrasyModal'
import TrasyReviewsModal from './TrasyReviewsModal'
import TrasyKatalogMist from './TrasyKatalogMist'
import TrasyPoiDuplicates from './TrasyPoiDuplicates'
import TrasyRecenze from './TrasyRecenze'
import TrasyJizdy from './TrasyJizdy'
import { TrasyRouteCards } from './TrasyMobileCards'
import { useIsMobile, useMediaQuery } from '../hooks/useIsMobile'

// ─── Error boundary (stejný vzor jako Branches) ──────────────────────
class TrasyErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { hasError: false, error: null } }
  static getDerivedStateFromError(error) { return { hasError: true, error } }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 24 }}>
          <div className="p-4 rounded-card" style={{ background: '#fee2e2', color: '#dc2626' }}>
            <p className="font-bold mb-2">Chyba při zobrazení tras</p>
            <p className="text-sm mb-3">Zkuste to znovu. Když to nepomůže, načtěte stránku znovu.</p>
            <button onClick={() => { this.setState({ hasError: false, error: null }) }}
              className="rounded-btn text-sm font-bold cursor-pointer"
              style={{ padding: '6px 14px', background: '#dc2626', color: '#fff', border: 'none' }}>
              Zkusit znovu
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export default function TrasyPage() {
  return (
    <TrasyErrorBoundary>
      <Trasy />
    </TrasyErrorBoundary>
  )
}

const TYPE_LABEL = { loop: 'Okruh', poi: 'Za body zájmu' }
const DIFF_LABEL = { easy: 'Lehká', medium: 'Střední', hard: 'Náročná' }

function Trasy() {
  const data = useTrasyData()
  const { routes, poiCounts, catalogCount, loading, error, rideTotals, pendingPois, setPendingPois, reviewStats, reviewTotals, geoIds, load, loadReviewStats, loadRideTotals } = data
  // ?tab=rides je proklik z detailu rezervace na „Jízdy zákazníků“
  const [tab, setTab] = useTabParam(['routes', 'catalog', 'duplicates', 'reviews', 'rides'], { page: 'Trasy' })
  const [search, setSearch] = useState('')
  const [countryFilter, setCountryFilter] = useState('all')
  const [sortBy, setSortBy] = useState('default')       // řazení seznamu tras
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [openingRoute, setOpeningRoute] = useState(null)       // id trasy, jejíž detail se dotahuje
  const [reviewsFor, setReviewsFor] = useState(null)
  const [selected, setSelected] = useState(new Set())          // hromadný výběr tras
  const [bulkGeo, setBulkGeo] = useState(null)                 // {done,total} při dopočtu map
  const isMobile = useIsMobile()                               // < 1024 px: karty místo tabulky
  const isPhone = useMediaQuery('(max-width: 639px)')
  // Chyba akce = okno (dřív byla vidět jen v záložce Trasy, i když akce běžela jinde)
  const failed = (what, e) => tell(`${what} ${staffErr(e)}`, { danger: true })

  /** Otevření detailu trasy — plný řádek (geometry, waypoints, galerie,
   *  překlady) se dotáhne AŽ TEĎ, seznam ho nenosí.
   *
   *  POZOR: modal ukládá waypoints/images/geometry zpět z předaného řádku, takže
   *  se NIKDY nesmí otevřít nad odlehčeným řádkem ze seznamu — uložení by trase
   *  ta data vymazalo. Když se detail nedotáhne, modal se neotevře a vypíše se chyba. */
  async function openRoute(route) {
    if (!route?.id) return
    setOpeningRoute(route.id)
    try {
      const { data, error: err } = await supabase.from('routes').select('*').eq('id', route.id).maybeSingle()
      if (err) throw err
      if (!data) throw new Error('Trasa už v databázi není (mezitím smazána?).')
      setEditing(data)
      setShowModal(true)
    } catch (e) {
      await failed('Trasu se nepodařilo otevřít.', e)
    } finally {
      setOpeningRoute(null)
    }
  }

  const handleDelete = route => once('trasa-smazat', async () => {
    const n = poiCounts[route.id] || 0
    if (!(await ask(`Opravdu chcete smazat trasu „${route.name}“?${n ? `\n\nSmaže se i ${plural(n, 'bod', 'body', 'bodů')} zájmu.` : ''}`, { title: 'Smazat trasu?', danger: true }))) return
    try {
      // route_pois mají ON DELETE CASCADE, ale smažeme explicitně pro jistotu
      await supabase.from('route_pois').delete().eq('route_id', route.id)
      const result = await debugAction('routes.delete', 'Trasy', () =>
        supabase.from('routes').delete().eq('id', route.id)
      , { route_id: route.id, name: route.name })
      if (result?.error) throw result.error
      await logAudit('route_deleted', { name: route.name })
      load()
    } catch (e) { await failed('Trasu se nepodařilo smazat.', e) }
  })

  async function toggleActive(route) {
    const next = !route.is_active
    try {
      const { error: err } = await supabase
        .from('routes')
        .update({ is_active: next, updated_at: new Date().toISOString() })
        .eq('id', route.id)
      if (err) throw err
      await logAudit(next ? 'route_activated' : 'route_deactivated', { name: route.name })
      load()
    } catch (e) {
      await failed('Stav trasy se nepodařilo změnit.', e)
    }
  }

  async function setPoiStatus(poi, status) {
    try {
      const { error: err } = await supabase.from('user_pois')
        .update({ status, updated_at: new Date().toISOString() }).eq('id', poi.id)
      if (err) throw err
      setPendingPois(ps => ps.filter(p => p.id !== poi.id))
      await logAudit(status === 'approved' ? 'user_poi_approved' : 'user_poi_rejected', { name: poi.name })
    } catch (e) {
      await failed('Stav místa se nepodařilo změnit.', e)
    }
  }

  async function rejectRoute(route) {
    try {
      const { error: err } = await supabase.from('routes')
        .update({ status: 'rejected', is_active: false, updated_at: new Date().toISOString() }).eq('id', route.id)
      if (err) throw err
      await logAudit('route_rejected', { name: route.name })
      load()
    } catch (e) {
      await failed('Trasu se nepodařilo zamítnout.', e)
    }
  }

  // ── Hromadná správa tras ──
  const toggleSel = (id) => setSelected(prev => {
    const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n
  })

  async function bulkSetActive(active) {
    const ids = [...selected]
    try {
      const { error: err } = await supabase.from('routes')
        .update({ is_active: active, updated_at: new Date().toISOString() }).in('id', ids)
      if (err) throw err
      await logAudit(active ? 'routes_bulk_published' : 'routes_bulk_hidden', { count: ids.length })
      setSelected(new Set())
      load()
    } catch (e) { await failed('Vybrané trasy se nepodařilo změnit.', e) }
  }

  const bulkDelete = () => once('trasy-smazat', async () => {
    const ids = [...selected]
    if (!(await ask(`Opravdu chcete NEVRATNĚ smazat ${plural(ids.length, 'trasu', 'trasy', 'tras')} včetně jejich bodů zájmu?`, { title: 'Smazat vybrané trasy?', danger: true }))) return
    try {
      await supabase.from('route_pois').delete().in('route_id', ids)
      const { error: err } = await supabase.from('routes').delete().in('id', ids)
      if (err) throw err
      await logAudit('routes_bulk_deleted', { count: ids.length })
      setSelected(new Set())
      load()
    } catch (e) { await failed('Vybrané trasy se nepodařilo smazat.', e) }
  })

  /** Hromadný dopočet geometrie (mapy) přes Mapy.com pro vybrané trasy.
   *  Přeskakuje trasy, které už geometrii mají nebo nemají aspoň 2 waypointy.
   *  Ukládá i reálnou délku/čas z routingu (zpřesní odhady generátoru). */
  const bulkComputeMaps = () => once('trasy-mapy', async () => {
    // Waypointy nese jen plný řádek — dotáhnou se pro VYBRANÉ trasy bez mapy.
    const candidates = [...selected].filter(id => !geoIds.has(id))
    let targets = []
    if (candidates.length > 0) {
      const { data, error: err } = await supabase.from('routes')
        .select('id, name, route_type, waypoints').in('id', candidates)
      if (err) { await failed('Body tras se nepodařilo načíst.', err); return }
      targets = (data || []).filter(r => Array.isArray(r.waypoints) && r.waypoints.length >= 2)
    }
    if (targets.length === 0) { await tell('Vybrané trasy už mapu mají (nebo nemají dost bodů).'); return }
    setBulkGeo({ done: 0, total: targets.length })
    let okCount = 0
    for (const r of targets) {
      try {
        const geo = await computeGeometry(null, r.waypoints, r.route_type)
        if (geo && geo.coordinates) {
          const patch = { geometry: { coordinates: geo.coordinates }, updated_at: new Date().toISOString() }
          if (geo.length_m) patch.distance_km = Math.round(geo.length_m / 1000)
          if (geo.duration_s) patch.duration_min = Math.round(geo.duration_s / 60)
          const { error: err } = await supabase.from('routes').update(patch).eq('id', r.id)
          if (!err) okCount++
        }
      } catch {}
      setBulkGeo(g => g ? { ...g, done: g.done + 1 } : g)
      await new Promise(res => setTimeout(res, 350)) // šetrně k Mapy API
    }
    await logAudit('routes_bulk_geometry', { requested: targets.length, ok: okCount })
    setBulkGeo(null)
    setSelected(new Set())
    load()
  })

  const pendingRoutes = routes.filter(r => r.status === 'pending')

  // Všechny státy napříč trasami (pro filtr „projíždí státem")
  const allCountries = Array.from(
    new Set(routes.flatMap(r => Array.isArray(r.countries) ? r.countries : []))
  ).sort((a, b) => a.localeCompare(b, 'cs'))

  const filtered = routes.filter(r => {
    if (countryFilter !== 'all' && !(Array.isArray(r.countries) && r.countries.includes(countryFilter))) return false
    if (!search) return true
    const s = search.toLowerCase()
    return (r.name || '').toLowerCase().includes(s) ||
      (r.description || '').toLowerCase().includes(s) ||
      (Array.isArray(r.countries) && r.countries.join(' ').toLowerCase().includes(s))
  })

  // Řazení nad už vyfiltrovaným seznamem (client-side). Hodnocení bere průměr
  // ze spočítaných reviewStats; trasy bez recenzí jdou na konec.
  const sorted = [...filtered].sort((a, b) => {
    switch (sortBy) {
      case 'name': return (a.name || '').localeCompare(b.name || '', 'cs')
      case 'distance': return (b.distance_km || 0) - (a.distance_km || 0)
      case 'duration': return (b.duration_min || 0) - (a.duration_min || 0)
      case 'rating': return (reviewStats[b.id]?.avg || 0) - (reviewStats[a.id]?.avg || 0)
      case 'newest': return new Date(b.created_at || 0) - new Date(a.created_at || 0)
      default: return 0
    }
  })

  const List = isMobile ? TrasyRouteCards : TrasyTabulka
  const cnt = v => (v == null ? '—' : num(v))
  const activeCount = routes.filter(r => r.is_active).length
  const loopCount = routes.filter(r => r.route_type === 'loop').length
  const totalPois = Object.values(poiCounts).reduce((s, v) => s + v, 0)

  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 xl:grid-cols-7 gap-3 mb-5 max-sm:gap-2 max-sm:[&_.rounded-card]:!p-3 max-sm:[&_.mb-2]:!mb-1">
        <div onClick={() => setTab('routes')} className="cursor-pointer" title="Zobrazit trasy">
          <StatCard label="Tras celkem" value={error ? '—' : num(routes.length)} color="#0f1a14" />
        </div>
        <StatCard label="Publikované" value={error ? '—' : num(activeCount)} color="#1a8a18" />
        <StatCard label="Okruhy" value={error ? '—' : num(loopCount)} color="#2563eb" />
        <StatCard label="Body zájmu tras" value={num(totalPois)} color="#8b5cf6" />
        <div onClick={() => setTab('catalog')} className="cursor-pointer" title="Otevřít katalog míst">
          <StatCard label="Katalog míst" value={cnt(catalogCount)} color="#0d9488" />
        </div>
        <div onClick={() => setTab('reviews')} className="cursor-pointer" title="Recenze a komentáře tras">
          <StatCard label="Recenze tras" value={reviewTotals ? `${num(reviewTotals.count)} · 💬 ${num(reviewTotals.comments)}` : '—'} color="#f59e0b" />
        </div>
        <div onClick={() => setTab('rides')} className="cursor-pointer" title="Projeté jízdy zákazníků z appky">
          <StatCard label="Jízdy zákazníků" value={rideTotals ? `${num(rideTotals.count)} · 🌍 ${num(rideTotals.public)}` : '—'} color="#db2777" />
        </div>
      </div>

      <Tabs active={tab} onChange={setTab} tabs={[
        { key: 'routes', label: `Trasy (${error ? '—' : num(routes.length)})` },
        { key: 'catalog', label: `Katalog míst (${cnt(catalogCount)})` },
        { key: 'duplicates', label: 'Duplicitní místa' },
        { key: 'reviews', label: `Recenze tras (${cnt(reviewTotals?.count)})` },
        { key: 'rides', label: `Jízdy zákazníků (${cnt(rideTotals?.count)})` },
      ]} />

      {tab === 'catalog' ? (
        <TrasyKatalogMist />
      ) : tab === 'duplicates' ? (
        <TrasyPoiDuplicates />
      ) : tab === 'rides' ? (
        <TrasyJizdy onChanged={loadRideTotals} />
      ) : tab === 'reviews' ? (
        <TrasyRecenze
          routes={routes}
          onOpenRoute={openRoute}
          onChanged={loadReviewStats}
        />
      ) : (
      <>
      <div className="flex items-center gap-3 mb-5 flex-wrap">
        <SearchInput value={search} onChange={setSearch} placeholder="Hledat trasu…" fullWidth={isPhone} />
        {allCountries.length > 0 && (
          <select
            value={countryFilter}
            onChange={e => setCountryFilter(e.target.value)}
            className="rounded-btn text-sm font-bold outline-none cursor-pointer max-sm:flex-1 max-sm:min-w-0"
            style={{ padding: '7px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
            <option value="all">🌍 Všechny státy</option>
            {allCountries.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
        <select
          value={sortBy}
          onChange={e => setSortBy(e.target.value)}
          title="Řadit dle"
          className="rounded-btn text-sm font-bold outline-none cursor-pointer max-sm:flex-1 max-sm:min-w-0"
          style={{ padding: '7px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
          <option value="default">↕ Řadit dle…</option>
          <option value="name">Název (A–Z)</option>
          <option value="distance">Délka</option>
          <option value="duration">Čas</option>
          <option value="rating">Hodnocení</option>
          <option value="newest">Nejnovější</option>
        </select>
        <div className="ml-auto max-sm:basis-full">
          <Button green className="max-sm:w-full max-sm:justify-center" onClick={() => { setEditing(null); setShowModal(true) }}>+ Nová trasa</Button>
        </div>
      </div>

      {/* < 1024 px: lišta hromadných akcí drží nahoře při scrollu — jinak by po zaškrtnutí
          karty dole v seznamu nebyla vidět (je nad komunitními návrhy i celým seznamem). */}
      {selected.size > 0 && (
        <div className="mb-4 flex items-center gap-3 flex-wrap rounded-card max-lg:gap-2 max-lg:[&>button]:min-h-[36px] max-lg:sticky max-md:-top-3 md:max-lg:-top-6 max-lg:z-20 max-lg:shadow-[0_6px_20px_rgba(15,26,20,.18)]"
          style={{ background: '#eef6ff', border: '1px solid #bfdbfe', padding: '10px 14px' }}>
          <span className="text-sm font-extrabold" style={{ color: '#1d4ed8' }}>
            Vybráno tras: {selected.size}
          </span>
          <SmallBtn color="#1a8a18" onClick={() => bulkSetActive(true)}>Publikovat vybrané</SmallBtn>
          <SmallBtn color="#b45309" onClick={() => bulkSetActive(false)}>Skrýt vybrané</SmallBtn>
          <SmallBtn color="#0d9488" onClick={bulkComputeMaps}>
            {bulkGeo ? `Dopočítávám mapy… ${bulkGeo.done}/${bulkGeo.total}` : 'Dopočítat mapy'}
          </SmallBtn>
          <SmallBtn color="#dc2626" onClick={bulkDelete}>Smazat vybrané</SmallBtn>
          <button onClick={() => setSelected(new Set())} className="text-sm font-bold cursor-pointer"
            style={{ background: 'none', border: 'none', color: '#6b7280' }}>✕ Zrušit výběr</button>
        </div>
      )}

      <TrasyPending pendingRoutes={pendingRoutes} pendingPois={pendingPois} error={data.pendingErr} onRetry={load}
        onOpenRoute={openRoute} onRejectRoute={rejectRoute} onPoiStatus={setPoiStatus} />

      {error ? <LoadError error={error} onRetry={load} what="trasy" /> : loading ? <Loading /> : routes.length === 0 ? (
        <Empty hint="Vytvořte první doporučenou trasu." action={<Button green onClick={() => { setEditing(null); setShowModal(true) }}>+ Vytvořit trasu</Button>}>
          Zatím žádné trasy.
        </Empty>
      ) : (
        <List rows={sorted} filtered={filtered} selected={selected} setSelected={setSelected}
          toggleSel={toggleSel} poiCounts={poiCounts} reviewStats={reviewStats} openingRoute={openingRoute}
          onOpen={openRoute} onToggleActive={toggleActive} onDelete={handleDelete} onReviews={setReviewsFor}
          typeLabel={TYPE_LABEL} emptyText={filtered.length === 0 ? 'Žádné trasy neodpovídají filtru' : ''} />
      )}
      </>
      )}

      {showModal && (
        <TrasyModal
          existing={editing}
          onClose={() => { setShowModal(false); setEditing(null) }}
          onSaved={() => { setShowModal(false); setEditing(null); load() }}
        />
      )}

      {reviewsFor && (
        <TrasyReviewsModal
          route={reviewsFor}
          onClose={() => setReviewsFor(null)}
          onChanged={loadReviewStats}
        />
      )}
    </div>
  )
}

export { TYPE_LABEL, DIFF_LABEL }
