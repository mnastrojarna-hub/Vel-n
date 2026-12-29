import { lazy, Suspense } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { FINANCE_TAB_PARAM } from '../lib/financeLinks'
import { debugLog } from '../lib/debugLog'
import ErrorBoundary from '../components/ErrorBoundary'
import Tabs from '../components/ui/Tabs'
import { Loading } from '../components/ui/States'
import FinancePrehledTab from './FinancePrehledTab'
import { useFinanceBadges } from './finance/useFinanceBadges'

// Záložky se načítají až při otevření (a pád jedné neshodí ostatní). Názvy NEMĚNIT — odkazují na ně e-maily obsluze.
// Účetnictví má druhou úroveň (&cast=…). TaxTab.jsx (daňový přehled) záměrně zůstává v kódu bez záložky.
const TABS = {
  'Přehled': FinancePrehledTab,
  'Faktury': lazy(() => import('./finance/InvoicesTab')),
  'Dobropisy': lazy(() => import('./accounting/CreditNotesTab')),
  'Faktury přijaté': lazy(() => import('./accounting/ReceivedInvoicesTab')),
  'Banka': lazy(() => import('./accounting/bank/BankTab')),
  'Platby': lazy(() => import('./accounting/PaymentsTab')),
  'Krypto': lazy(() => import('./accounting/crypto/CryptoTab')),
  'Pokladna': lazy(() => import('./accounting/CashRegisterTab')),
  'Dodací listy': lazy(() => import('./accounting/DeliveryNotesTab')),
  'Smlouvy': lazy(() => import('./accounting/ContractsTab')),
  'Účetnictví': Accounting,
}
const PARTS = {
  events: ['Finanční události', lazy(() => import('./accounting/FinancialEventsTab'))],
  exceptions: ['Výjimky', lazy(() => import('./accounting/ExceptionsTab'))],
  short_assets: ['Krátkodobý majetek', lazy(() => import('./accounting/ShortTermAssetsTab'))],
  long_assets: ['Dlouhodobý majetek', lazy(() => import('./accounting/LongTermAssetsTab'))],
  liabilities: ['Závazky', lazy(() => import('./accounting/LiabilitiesTab'))],
}
const keys = Object.keys(TABS), partKeys = Object.keys(PARTS)

/** Přepnutí záložky v adrese; `drop` = parametry, které patří jen předchozí záložce (pohled Krypta, část Účetnictví). */
function useAddress() {
  const [params, setParams] = useSearchParams()
  const set = (param, value, first, drop = []) => setParams(prev => {
    const p = new URLSearchParams(prev)
    if (value === first) p.delete(param); else p.set(param, value)
    drop.forEach(d => p.delete(d))
    return p
  }, { replace: true })
  return [params, set]
}

export default function Finance() {
  const [params, set] = useAddress()
  const badges = useFinanceBadges()
  const wanted = params.get(FINANCE_TAB_PARAM)
  if (wanted === 'Sklad') return <Navigate to="/logistika?tab=stock" replace />
  const tab = keys.includes(wanted) ? wanted : keys[0]
  const Screen = TABS[tab]
  const open = (t) => {
    debugLog('tab.switch', 'Finance', { tab: t })
    set(FINANCE_TAB_PARAM, t, keys[0], ['cast', ...(t === 'Krypto' ? [] : ['view'])])
  }
  return (
    <ErrorBoundary>
      <Tabs tabs={keys.map(k => ({ key: k, label: k, badge: badges[k] }))} active={tab} onChange={open} />
      <Suspense fallback={<Loading />}><ErrorBoundary key={tab}><Screen /></ErrorBoundary></Suspense>
    </ErrorBoundary>
  )
}

function Accounting() {
  const [params, set] = useAddress()
  const wanted = params.get('cast')
  if (wanted === 'suppliers') return <Navigate to="/logistika?tab=suppliers" replace />
  const part = partKeys.includes(wanted) ? wanted : partKeys[0]
  const Screen = PARTS[part][1]
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 mb-4">
        <Tabs small className="!mb-0" tabs={partKeys.map(k => ({ key: k, label: PARTS[k][0] }))} active={part} onChange={k => set('cast', k, partKeys[0])} />
        <span className="text-sm py-2" style={{ color: '#6b7280' }}>Dodavatelé jsou v sekci <Link to="/logistika?tab=suppliers" className="font-bold" style={{ color: '#2563eb' }}>Sklad a výbava</Link></span>
      </div>
      <Suspense fallback={<Loading />}><ErrorBoundary key={part}><Screen /></ErrorBoundary></Suspense>
    </>
  )
}
