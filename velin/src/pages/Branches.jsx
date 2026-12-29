import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import SearchInput from '../components/ui/SearchInput'
import { Empty, LoadError, Loading } from '../components/ui/States'
import { useIsMobile } from '../hooks/useIsMobile'
import { useKioskAlerts } from '../hooks/useKioskAlerts'
import { StatCard } from './BranchHelpers'
import BranchModal from './BranchModal'
import FleetUpdatesBlock from './FleetUpdates'
import BranchesListMobile from './BranchesListMobile'
import BranchesTable from './pobocky/BranchesTable'
import { branchHref, legacyBranchHref } from './pobocky/branchLinks'
import { useBranchesList } from './pobocky/useBranchesList'

// ─── Pobočky: seznam. Klik na pobočku otevře její stránku /pobocky/:id (pages/pobocky/BranchPage.jsx). ───
const FILTERS = [
  { key: 'all', label: 'Vše', fits: () => true },
  { key: 'open', label: 'Otevřené', fits: b => b.is_open },
  { key: 'closed', label: 'Zavřené', fits: b => !b.is_open },
  { key: 'active', label: 'Aktivní', fits: b => b.active !== false },
  { key: 'inactive', label: 'Neaktivní', fits: b => b.active === false },
]
const sum = (o, pick = v => v) => Object.values(o).reduce((s, v) => s + pick(v), 0)

export default function Branches() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const list = useBranchesList()
  const { branches, stats, bookingStats, errors, loading } = list
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState(null)   // pobočka | {} = nová
  const isMobile = useIsMobile()                 // < 1024 px: karty místo tabulky
  const kiosk = useKioskAlerts()                 // poplach samoobsluhy (dveře bez kódu) → štítek v řádku pobočky
  const alertsByBranch = {}
  for (const a of kiosk.alerts) (alertsByBranch[a.branch_id] ||= []).push(a)

  // Dřívější odkazy /pobocky?branch=<id>&tab=<n> → stránka pobočky
  const legacy = legacyBranchHref(params)
  useEffect(() => { if (legacy) navigate(legacy, { replace: true }) }, [legacy, navigate])
  if (legacy) return <Loading />

  const q = search.trim().toLowerCase()
  const fits = FILTERS.find(f => f.key === filter).fits
  const filtered = branches.filter(b => fits(b) && (!q || [b.name, b.city, b.address, b.branch_code, b.phone].some(v => (v || '').toLowerCase().includes(q))))
  // Zavřená pobočka s motorkami = ušlý pronájem (DB branch_is_closed) → hlásíme nahoře
  const blocked = branches.filter(b => !b.is_open && (stats[b.id]?.total || 0) > 0)
  const open = b => navigate(branchHref(b.id))
  const n = (failed, v) => (failed || loading ? '—' : v)

  return (
    <div>
      {/* Telefon: 2 sloupce, poslední karta přes celou šířku */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5 max-md:[&>:last-child]:col-span-2">
        <StatCard label="Celkem poboček" value={n(errors.branches, branches.length)} color="#0f1a14" />
        <StatCard label="Otevřené" value={n(errors.branches, branches.filter(b => b.is_open).length)} color="#1a8a18" />
        <StatCard label="Motorek celkem" value={n(errors.motos, sum(stats, v => v.total))} color="#2563eb" />
        <StatCard label="Aktivních motorek" value={n(errors.motos, sum(stats, v => v.active))} color="#b45309" />
        <StatCard label="Aktivní rezervace" value={n(errors.bookings, sum(bookingStats))} color="#8b5cf6" />
      </div>

      <div className="flex items-center gap-3 mb-5 flex-wrap">
        <div className="max-lg:w-full"><SearchInput value={search} onChange={setSearch} placeholder="Hledat pobočku, kód, město…" fullWidth={isMobile} /></div>
        <div className="flex flex-wrap lg:flex-nowrap gap-1">
          {FILTERS.map(f => (
            <button key={f.key} onClick={() => setFilter(f.key)} aria-pressed={filter === f.key}
              className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer border-none max-lg:min-h-[40px]"
              style={{ padding: '6px 12px', background: filter === f.key ? '#1a2e22' : '#f1faf7', color: filter === f.key ? '#74FB71' : '#1a2e22' }}>{f.label}</button>
          ))}
        </div>
        <div className="ml-auto"><Button green onClick={() => setEditing({})}>+ Nová pobočka</Button></div>
      </div>

      {blocked.length > 0 && (
        <div className="mb-4 p-3 rounded-card text-[13px]" style={{ background: '#fee2e2', color: '#dc2626' }}>
          <strong>Zavřené pobočky s motorkami — tyto motorky nejdou zarezervovat:</strong>{' '}
          {blocked.map(b => `${b.name} (${stats[b.id]?.total || 0})`).join(', ')}.
          {' '}Pokud pobočka normálně funguje, přepněte ji ve sloupci Provoz na „Otevřená“. Sezónní zavření zadejte na stránce pobočky → Nastavení → Zavírací období.
        </div>
      )}
      <LoadError error={errors.branches} what="pobočky" onRetry={list.load} />
      <LoadError error={errors.motos || errors.bookings || errors.closures} what="počty motorek, rezervací nebo zavírací období" onRetry={list.load} />
      <LoadError error={kiosk.error} what="poplachy samoobsluhy" onRetry={kiosk.reload} />

      {loading ? <Loading /> : branches.length === 0 ? !errors.branches && (
        <Card><Empty action={<Button green onClick={() => setEditing({})}>+ Vytvořit pobočku</Button>}>Zatím nemáte žádnou pobočku.</Empty></Card>
      ) : isMobile
        ? <BranchesListMobile list={list} filtered={filtered} alertsByBranch={alertsByBranch} onOpen={open} onEdit={setEditing} />
        : <BranchesTable list={list} filtered={filtered} alertsByBranch={alertsByBranch} onOpen={open} onEdit={setEditing} />}

      <FleetUpdatesBlock />

      {editing && (
        <BranchModal existing={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.load() }} />
      )}
    </div>
  )
}
