import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { debugLog } from '../lib/debugLog'
import ErrorBoundary from '../components/ErrorBoundary'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { Loading } from '../components/ui/States'
import CompanyTab from './government/CompanyTab'

// Majitel 2026-12-29: běžně je vidět jen „Firemní údaje“ — JEDINÉ místo, kde se upravuje app_settings.company_info
// (provozovatel a účet pro doklady, web a e-maily); posílá sem i upozornění banky. Ostatní záložky se nepoužívají,
// ale zůstávají: ukáže je odkaz pod stránkou nebo přímá adresa (?tab=pojistky …).
const TABS = [
  { key: 'firma', label: 'Firemní údaje', Screen: CompanyTab },
  { key: 'pojistky', label: 'Pojistky', Screen: lazy(() => import('./government/InsuranceTab')) },
  { key: 'datova-schranka', label: 'Datová schránka', Screen: lazy(() => import('./government/DataBoxTab')) },
  { key: 'vykazy', label: 'Výkazy a přiznání', Screen: lazy(() => import('./accounting/ReportsTab')) },
  { key: 'dan', label: 'Daňové přiznání', Screen: lazy(() => import('./accounting/TaxReturnsTab')) },
  { key: 'dph', label: 'Přiznání k DPH', Screen: lazy(() => import('./accounting/VATReturnsTab')) },
]

export default function Government() {
  const [params] = useSearchParams()
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), { page: 'Government' })
  const [showAll, setShowAll] = useState(() => !!params.get('tab') && tab !== 'firma')
  const top = useRef(null)
  useEffect(() => { debugLog('page.mount', 'Government') }, [])
  // odkaz je pod stránkou, záložky nahoře → po rozbalení je ukaž
  const toggle = () => { setShowAll(v => !v); setTab('firma'); if (!showAll) setTimeout(() => top.current?.scrollIntoView({ block: 'end' }), 0) }
  const { Screen } = TABS.find(t => t.key === tab)
  return (
    <div>
      <div ref={top} />
      {showAll && <Tabs tabs={TABS} active={tab} onChange={setTab} />}
      <Suspense fallback={<Loading />}><ErrorBoundary key={tab}><Screen /></ErrorBoundary></Suspense>
      <button type="button" onClick={toggle} className="mt-6 text-sm font-bold cursor-pointer underline max-lg:min-h-[40px]"
        style={{ color: '#6b7280', background: 'none', border: 'none', padding: 0 }}>
        {showAll ? 'Skrýt nepoužívané záložky' : 'Zobrazit i nepoužívané záložky (pojistky, datová schránka, výkazy a přiznání)'}
      </button>
    </div>
  )
}
