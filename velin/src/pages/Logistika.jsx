import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { Loading, LoadError } from '../components/ui/States'
import GearSettingToggle from '../components/gear/GearSettingToggle'
import { STOCK_TOGGLE } from '../components/gear/gearToggleConfigs'
import Inventory from './Inventory'
import CalendarTab from './logistika/CalendarTab'
import WorklistTab from './logistika/WorklistTab'
import TransfersTab from './logistika/TransfersTab'
import ReceiveTab from './logistika/ReceiveTab'
import OrdersTab from './logistika/OrdersTab'
import SuppliersTab from './logistika/SuppliersTab'
import CatalogTab from './logistika/CatalogTab'
import { Sel } from './logistika/ui'
import { OPEN_STATUS, addDaysIso, todayIso } from './logistika/gear'

// Klíče záložek neměnit: vedou na ně odkazy z menu, zvonku a dalších obrazovek
const TABS = [
  { key: 'calendar', label: 'Kalendář výbavy' }, { key: 'worklist', label: 'Chybí kus' }, { key: 'transfers', label: 'Přesuny' },
  { key: 'stock', label: 'Sklad' }, { key: 'receive', label: 'Naskladnění' }, { key: 'orders', label: 'Objednávky dodavatelům' },
  { key: 'suppliers', label: 'Dodavatelé' }, { key: 'catalog', label: 'Číselník' },
]
const NEEDS_BRANCHES = ['calendar', 'worklist', 'transfers']

// Sklad a výbava — sklad, výbava na pobočkách, objednávky a dodavatelé na jednom místě
export default function Logistika() {
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), { page: 'Logistika' })
  const [branches, setBranches] = useState(null)
  const [error, setError] = useState(null)
  const [branchId, setBranchId] = useState('')
  const [from, setFrom] = useState(todayIso())
  const [to, setTo] = useState(addDaysIso(13))
  const [openCount, setOpenCount] = useState(0)

  const loadBranches = useCallback(async () => {
    setError(null)
    const { data, error: e } = await supabase.from('branches').select('id, name').order('name')
    if (e) { setError(e); return }
    setBranches(data || []); setBranchId(id => id || data?.[0]?.id || '')
  }, [])
  // Stejný dotaz jako odznak v menu → čísla se nemohou lišit
  const loadCount = useCallback(async () => {
    const { count, error: e } = await supabase.from('gear_shortages').select('id', { count: 'exact', head: true }).eq('status', OPEN_STATUS)
    if (!e) setOpenCount(count || 0)
  }, [])
  useEffect(() => { loadBranches(); loadCount() }, [loadBranches, loadCount])

  const waiting = NEEDS_BRANCHES.includes(tab) && !branches
  return (
    <div>
      <div className="flex items-start justify-between flex-wrap gap-3 mb-4">
        <p className="text-sm lg:pt-2" style={{ color: '#4a6357' }}>Výbava na pobočkách, centrální sklad, objednávky a dodavatelé na jednom místě.</p>
        <div className="flex items-start gap-2 flex-wrap">
          {/* Stejné nastavení jako Flotila → Půjčení výbavy */}
          <GearSettingToggle {...STOCK_TOGGLE} title="Kontrola skladu u výpůjček výbavy" compact component="Logistika" />
          {tab === 'calendar' && branches && (
            <Sel value={branchId} onChange={setBranchId} aria-label="Pobočka">
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Sel>
          )}
        </div>
      </div>

      <Tabs tabs={TABS.map(t => t.key === 'worklist' ? { ...t, badge: openCount } : t)} active={tab} onChange={setTab} />

      {NEEDS_BRANCHES.includes(tab) && <LoadError error={error} onRetry={loadBranches} what="pobočky" />}
      {waiting ? (error ? null : <Loading />)
        : tab === 'calendar' ? <CalendarTab branchId={branchId} from={from} to={to} setFrom={setFrom} setTo={setTo} />
        : tab === 'worklist' ? <WorklistTab branches={branches} onChanged={loadCount} />
        : tab === 'transfers' ? <TransfersTab branches={branches} />
        : tab === 'stock' ? <Inventory />
        : tab === 'receive' ? <ReceiveTab />
        : tab === 'orders' ? <OrdersTab />
        : tab === 'suppliers' ? <SuppliersTab />
        : <CatalogTab />}
    </div>
  )
}
