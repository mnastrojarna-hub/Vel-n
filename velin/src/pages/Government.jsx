import { useState, useEffect, lazy, Suspense } from 'react'
import { debugLog } from '../lib/debugLog'
import ErrorBoundary from '../components/ErrorBoundary'
import InsuranceTab from './government/InsuranceTab'
import DataBoxTab from './government/DataBoxTab'
import CompanyTab from './government/CompanyTab'

const VATReturnsTab = lazy(() => import('./accounting/VATReturnsTab'))
const TaxReturnsTab = lazy(() => import('./accounting/TaxReturnsTab'))
const ReportsTab = lazy(() => import('./accounting/ReportsTab'))

// Majitel 2026-12-29: sekce se nepoužívá → běžně je vidět jen „Firemní údaje“. Ty schovat nejde: je to
// JEDINÉ místo, kde se upravuje app_settings.company_info (provozovatel a účet pro doklady, web, e-maily),
// a posílá sem i upozornění banky („Velín → Státní správa → Firemní údaje“). Ostatní záložky zůstávají
// beze změny — ukáže je odkaz pod stránkou.
const MAIN_TAB = 'Firemní údaje'
const TABS = ['Pojistky', 'Datová schránka', MAIN_TAB, 'Výkazy a přiznání', 'Daňové přiznání', 'Přiznání k DPH']

export default function Government() {
  const [tab, setTab] = useState(MAIN_TAB)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => { debugLog('page.mount', 'Government') }, [])

  return (
    <div>
      {showAll && (
        <div className="flex gap-2 mb-5 flex-wrap">
          {TABS.map(t => (
            <button key={t} onClick={() => { debugLog('tab.switch', 'Government', { tab: t }); setTab(t) }}
              className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
              style={{
                padding: '8px 18px',
                background: tab === t ? '#74FB71' : '#f1faf7',
                color: '#1a2e22',
                border: 'none',
                boxShadow: tab === t ? '0 4px 16px rgba(116,251,113,.35)' : 'none',
              }}>
              {t}
            </button>
          ))}
        </div>
      )}

      {tab === 'Pojistky' && <InsuranceTab />}
      {tab === 'Datová schránka' && <DataBoxTab />}
      {tab === MAIN_TAB && <CompanyTab />}
      <Suspense fallback={<div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-brand-gd" /></div>}>
        <ErrorBoundary>
          {tab === 'Výkazy a přiznání' && <ReportsTab />}
          {tab === 'Daňové přiznání' && <TaxReturnsTab />}
          {tab === 'Přiznání k DPH' && <VATReturnsTab />}
        </ErrorBoundary>
      </Suspense>

      <div className="mt-6">
        <button type="button" onClick={() => { setShowAll(v => !v); setTab(MAIN_TAB) }}
          className="text-sm font-bold cursor-pointer" style={{ color: '#6b7280', background: 'none', border: 'none', padding: 0, textDecoration: 'underline' }}>
          {showAll
            ? 'Skrýt nepoužívané záložky'
            : 'Zobrazit i nepoužívané záložky (pojistky, datová schránka, výkazy a přiznání)'}
        </button>
      </div>
    </div>
  )
}
