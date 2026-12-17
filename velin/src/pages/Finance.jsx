import { useState, useEffect, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FINANCE_TAB_PARAM } from '../lib/financeLinks'
import { supabase } from '../lib/supabase'
import { debugAction } from '../lib/debugLog'
import { useDebugMode } from '../hooks/useDebugMode'
import { useIsMobile } from '../hooks/useIsMobile'
import ErrorBoundary from '../components/ErrorBoundary'
import { classifyEntry, isTestInvoice, isVoidInvoice, summarizeInvoices, sumInvoiceRevenue } from '../lib/revenueUtils'
import FinanceOverview from './FinanceOverview'
import FinancePrehledTab from './FinancePrehledTab'
import BankBadge from './accounting/bank/BankBadge'
import CryptoBadge from './accounting/crypto/CryptoBadge'

// Lazy-load accounting tabs to isolate crashes
const InvoicesTab = lazy(() => import('./accounting/InvoicesTab'))
const TaxTab = lazy(() => import('./accounting/TaxTab'))
const ReceivedInvoicesTab = lazy(() => import('./accounting/ReceivedInvoicesTab'))
const CashRegisterTab = lazy(() => import('./accounting/CashRegisterTab'))
const FinancialEventsTab = lazy(() => import('./accounting/FinancialEventsTab'))
const ExceptionsTab = lazy(() => import('./accounting/ExceptionsTab'))
// EmployeesTab presunut na /zamestnanci
const ShortTermAssetsTab = lazy(() => import('./accounting/ShortTermAssetsTab'))
const LongTermAssetsTab = lazy(() => import('./accounting/LongTermAssetsTab'))
const LiabilitiesTab = lazy(() => import('./accounting/LiabilitiesTab'))
const SuppliersTab = lazy(() => import('./accounting/SuppliersTab'))
const AutoOrdersTab = lazy(() => import('./accounting/AutoOrdersTab'))
const InventoryTab = lazy(() => import('./Inventory'))
const PaymentsTab = lazy(() => import('./accounting/PaymentsTab'))
const DeliveryNotesTab = lazy(() => import('./accounting/DeliveryNotesTab'))
const ContractsTab = lazy(() => import('./accounting/ContractsTab'))
const CreditNotesTab = lazy(() => import('./accounting/CreditNotesTab'))
// Banka = pohyby na účtu u Fio, nespárované platby, čekající platby, platnost API tokenu (vlastní složka accounting/bank)
const BankTab = lazy(() => import('./accounting/bank/BankTab'))
// Krypto = platby kryptoměnou (požadavky, k vyřešení, vratky, peněženky) — accounting/crypto; bez SQL jen klidná hláška
const CryptoTab = lazy(() => import('./accounting/crypto/CryptoTab'))

// Objednávky přesunuty do Logistika zboží (/logistika → Objednávky)
const FINANCE_TABS = ['Přehled', 'Faktury', 'Dobropisy', 'Dodací listy', 'Smlouvy', 'Účetnictví', 'Faktury přijaté', 'Platby', 'Banka', 'Krypto', 'Pokladna', 'Sklad']

const ACCOUNTING_SUBTABS = [
  { id: 'events', label: 'Finanční události' },
  { id: 'exceptions', label: 'Výjimky' },
  { id: 'short_assets', label: 'Krátkodobý majetek' },
  { id: 'long_assets', label: 'Dlouhodobý majetek' },
  { id: 'liabilities', label: 'Závazky' },
  { id: 'suppliers', label: 'Dodavatelé' },
]

export default function Finance() {
  const debugMode = useDebugMode()
  const isMobile = useIsMobile()
  // Záložka jde otevřít odkazem /finance?tab=Krypto (lib/financeLinks.js) — odkazy „viz Finance → Krypto / Banka“
  // z ostatních stránek; klik na záložku adresu přepíše (replace), takže ji lze i zkopírovat. Neznámá hodnota = Přehled.
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get(FINANCE_TAB_PARAM)
  const [activeTab, setActiveTabState] = useState(() => (FINANCE_TABS.includes(tabParam) ? tabParam : 'Přehled'))
  useEffect(() => { if (tabParam && FINANCE_TABS.includes(tabParam)) setActiveTabState(tabParam) }, [tabParam])
  const setActiveTab = (t) => {
    setActiveTabState(t)
    setSearchParams(prev => {
      const n = new URLSearchParams(prev)
      if (t === 'Přehled') n.delete(FINANCE_TAB_PARAM); else n.set(FINANCE_TAB_PARAM, t)
      if (t !== 'Krypto') n.delete('view')
      return n
    }, { replace: true })
  }
  const [accountingSubTab, setAccountingSubTab] = useState('events')
  const [summary, setSummary] = useState({ revenue: 0, expense: 0, unpaid: 0, unpaidCount: 0 })
  const [transactions, setTransactions] = useState([])
  const [chartData, setChartData] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const defaultFilters = { period: 'month', types: [], category: '', search: '', sort: 'date_desc' }
  const [filters, setFilters] = useState(() => {
    try {
      const saved = localStorage.getItem('velin_finance_filters')
      if (saved) return { ...defaultFilters, ...JSON.parse(saved) }
    } catch {}
    return defaultFilters
  })
  useEffect(() => { try { localStorage.setItem('velin_finance_filters', JSON.stringify(filters)) } catch { /* plné/blokované úložiště nesmí shodit stránku */ } }, [filters])
  const [categories, setCategories] = useState([])
  const [detailTx, setDetailTx] = useState(null)
  const [recentInvoices, setRecentInvoices] = useState([])
  const [shopPayments, setShopPayments] = useState([])
  const [invoiceSums, setInvoiceSums] = useState({ zf: 0, dp: 0, kf: 0, shopZf: 0, shopKf: 0, rental: 0, eshop: 0, vouchers: 0, creditNotes: 0, creditNotesCount: 0 })

  useEffect(() => { loadData() }, [filters])

  async function loadData() {
    setLoading(true)
    setError(null)
    try {
      const results = await Promise.allSettled([loadSummary(), loadTransactions(), loadChart(), loadRecentInvoices(), loadShopPayments(), loadInvoiceSums()])
      const errors = results.filter(r => r.status === 'rejected').map(r => r.reason?.message || String(r.reason))
      if (errors.length > 0) setError(errors.join('; '))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  async function loadInvoiceSums() {
    const [invRes, shopRes, rentalRes, voucherRes] = await Promise.all([
      supabase.from('invoices').select('type, total, status, bookings:booking_id(is_test), profiles:customer_id(is_test_account)'),
      supabase.from('shop_orders').select('total').eq('payment_status', 'paid'),
      supabase.from('bookings').select('total_price').eq('status', 'completed').eq('payment_status', 'paid').eq('is_test', false),
      supabase.from('promo_code_usage').select('discount_amount'),
    ])
    // Vyřaď stornované/refundované i testovací doklady (z testovacích rezervací/účtů)
    const invs = (invRes.data || []).filter(i => !isVoidInvoice(i) && !isTestInvoice(i))
    const zf = invs.filter(i => ['advance', 'proforma'].includes(i.type)).reduce((s, i) => s + (i.total || 0), 0)
    const dp = invs.filter(i => i.type === 'payment_receipt').reduce((s, i) => s + (i.total || 0), 0)
    const kf = invs.filter(i => i.type === 'final').reduce((s, i) => s + (i.total || 0), 0)
    const shopZf = invs.filter(i => i.type === 'shop_proforma').reduce((s, i) => s + (i.total || 0), 0)
    const shopKf = invs.filter(i => i.type === 'shop_final').reduce((s, i) => s + (i.total || 0), 0)
    const eshop = (shopRes.data || []).reduce((s, o) => s + (o.total || 0), 0)
    const rental = (rentalRes.data || []).reduce((s, b) => s + (b.total_price || 0), 0)
    const vouchers = (voucherRes.data || []).reduce((s, v) => s + (v.discount_amount || 0), 0)
    const creditNotesArr = invs.filter(i => i.type === 'credit_note')
    const creditNotes = creditNotesArr.reduce((s, i) => s + Math.abs(i.total || 0), 0)
    const creditNotesCount = creditNotesArr.length
    setInvoiceSums({ zf, dp, kf, shopZf, shopKf, rental, eshop, vouchers, creditNotes, creditNotesCount })
  }

  async function loadRecentInvoices() {
    const sortField = filters.sort.startsWith('amount') ? 'total' : 'issue_date'
    const ascending = filters.sort.endsWith('_asc')
    const result = await supabase
      .from('invoices')
      .select('*, profiles:customer_id(full_name)')
      .order(sortField, { ascending, nullsFirst: false })
      .limit(20)
    console.log('[Finance] invoices query:', result.error ? 'ERR: ' + result.error.message : (result.data?.length || 0) + ' rows')
    if (result.error) console.error('[Finance] invoices error details:', result.error)
    setRecentInvoices(result.data || [])
  }

  async function loadShopPayments() {
    const sortField = filters.sort.startsWith('amount') ? 'total' : 'created_at'
    const ascending = filters.sort.endsWith('_asc')
    const { data } = await supabase
      .from('shop_orders')
      .select('*, profiles:customer_id(full_name)')
      .eq('payment_status', 'paid')
      .order(sortField, { ascending })
      .limit(20)
    setShopPayments(data || [])
  }

  async function loadSummary() {
    const now = new Date()
    const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10)
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    // Výdaje bereme z účetních záznamů, ale tržby (příjmy) NE — accounting_entries
    // se příjmy plní nespolehlivě (trigger bug), proto se měsíční tržby počítají
    // KANONICKY z faktur (DP + KF + shop_final − dobropisy), shodně s Dashboardem.
    const { data } = await supabase
      .from('accounting_entries')
      .select('type, amount, category, description')
      .gte('date', start)
    const expense = (data || []).filter(d => classifyEntry(d) === 'expense').reduce((s, d) => s + Math.abs(d.amount || 0), 0)

    // Faktury: měsíční tržby + neuhrazené zálohy (ZF bez odpovídajícího DP/KF).
    // `.order().limit()` je NUTNÝ — bez něj vrací PostgREST nedeterministických
    // max 1000 řádků v proměnlivém pořadí, takže měsíční tržby skákaly mezi
    // načteními. Bereme nejnovějších 1000 (shodně s Dashboardem) — tržby tohoto
    // měsíce jsou vždy mezi nejnovějšími fakturami, zdroj je tak stabilní i jednotný.
    const { data: inv } = await supabase
      .from('invoices')
      .select('type, status, total, issue_date, created_at, booking_id, order_id, bookings:booking_id(is_test), profiles:customer_id(is_test_account)')
      .order('created_at', { ascending: false }).limit(1000)
    const invoices = inv || []
    const invMonth = (i) => (i.issue_date || i.created_at || '').slice(0, 7)
    const revenue = sumInvoiceRevenue(invoices.filter(i => invMonth(i) === monthKey))
    const { unpaid, unpaidCount } = summarizeInvoices(invoices)
    setSummary({ revenue, expense, unpaid, unpaidCount })
  }

  async function loadTransactions() {
    const sortField = filters.sort.startsWith('amount') ? 'amount' : 'date'
    const ascending = filters.sort.endsWith('_asc')
    let query = supabase
      .from('accounting_entries')
      .select('*')
      .order(sortField, { ascending })
      .limit(200)
    if (filters.category) query = query.eq('category', filters.category)
    const { data, error: err } = await query
    if (err) throw err
    let results = data || []
    const cats = [...new Set(results.map(r => r.category).filter(Boolean))].sort()
    setCategories(cats)
    results = results.map(r => ({ ...r, _classified: classifyEntry(r) }))
    if (filters.types?.length > 0) {
      results = results.filter(r => filters.types.includes(r._classified))
    } else if (filters.type) {
      results = results.filter(r => r._classified === filters.type)
    }
    if (filters.search) {
      const s = filters.search.toLowerCase()
      results = results.filter(r =>
        (r.description || '').toLowerCase().includes(s) ||
        (r.category || '').toLowerCase().includes(s)
      )
    }
    setTransactions(results.slice(0, 50))
  }

  async function loadChart() {
    const months = []
    const now = new Date()
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      months.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        start: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('cs-CZ', { month: 'short' }),
      })
    }
    // Tržby z faktur (kanonický zdroj), výdaje z účetních záznamů — shodně s Dashboardem.
    // POZOR: faktury NEFILTRUJEME server-side přes `.gte('issue_date', …)` — faktury
    // s `issue_date = NULL` (měsíc se bere z fallbacku `created_at`) by v Postgresu
    // vypadly (`null >= x` = false) a graf by byl skoro prázdný, ač KPI ukazuje tržby.
    // Měsíc proto filtrujeme klientsky přes `invMonth` (stejně jako `loadSummary`).
    const [accRes, invRes] = await Promise.all([
      supabase.from('accounting_entries').select('type, amount, date, category, description').gte('date', months[0].start),
      supabase.from('invoices')
        .select('type, status, total, issue_date, created_at, order_id, bookings:booking_id(is_test), profiles:customer_id(is_test_account)')
        .order('created_at', { ascending: false }).limit(1000),
    ])
    const accData = accRes.data || []
    const allInv = invRes.data || []
    const invMonth = (i) => (i.issue_date || i.created_at || '').slice(0, 7)
    const chart = months.map(m => {
      const mEnd = new Date(new Date(m.start).getFullYear(), new Date(m.start).getMonth() + 1, 0).toISOString().slice(0, 10)
      const exp = accData.filter(d => d.date >= m.start && d.date <= mEnd && classifyEntry(d) === 'expense')
        .reduce((s, d) => s + Math.abs(d.amount || 0), 0)
      const rev = sumInvoiceRevenue(allInv.filter(i => invMonth(i) === m.key))
      return { label: m.label, revenue: rev, expense: exp }
    })
    setChartData(chart)
  }

  async function handleExport(format) {
    try {
      const result = await debugAction(`finance.export.${format}`, 'Finance', () =>
        supabase.functions.invoke('export-data', { body: { type: 'accounting_entries', format, filters } })
      , { format, filters })
      if (result?.error) throw result.error
      if (result?.data?.url) window.open(result.data.url, '_blank')
    } catch (e) {
      setError('Export selhal: ' + e.message)
    }
  }

  const fmt = (n) => (n || 0).toLocaleString('cs-CZ') + ' Kč'

  const TabLoader = () => (
    <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-brand-gd" /></div>
  )

  return (
    <ErrorBoundary>
    <div>
      {/* Záložky se zalamují do více řádků (všechny dosažitelné) — 12 záložek (vč. Banky a Krypta) se na jeden řádek
          vejde až od ~1560 px obsahu stránky (užší okna přetékala do strany); jeden řádek proto až od 1850 px */}
      <div className="flex flex-wrap min-[1850px]:flex-nowrap gap-2 mb-5">
        {FINANCE_TABS.map(t => (
          <button key={t} onClick={() => setActiveTab(t)}
            className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer whitespace-nowrap lg:whitespace-normal"
            style={{ padding: isMobile ? '10px 14px' : '8px 18px', background: activeTab === t ? '#74FB71' : '#f1faf7', color: activeTab === t ? '#1a2e22' : '#1a2e22', border: 'none', boxShadow: activeTab === t ? '0 4px 16px rgba(116,251,113,.35)' : 'none' }}>
            {t}{t === 'Banka' && <BankBadge />}{t === 'Krypto' && <CryptoBadge />}
          </button>
        ))}
      </div>

      <Suspense fallback={<TabLoader />}>
      {activeTab === 'Faktury' && <ErrorBoundary><InvoicesTab /></ErrorBoundary>}
      {activeTab === 'Dobropisy' && <ErrorBoundary><CreditNotesTab /></ErrorBoundary>}
      {activeTab === 'Dodací listy' && <ErrorBoundary><DeliveryNotesTab /></ErrorBoundary>}
      {activeTab === 'Smlouvy' && <ErrorBoundary><ContractsTab /></ErrorBoundary>}
      {activeTab === 'Faktury přijaté' && <ErrorBoundary><ReceivedInvoicesTab /></ErrorBoundary>}
      {activeTab === 'Platby' && <ErrorBoundary><PaymentsTab /></ErrorBoundary>}
      {activeTab === 'Banka' && <ErrorBoundary><BankTab /></ErrorBoundary>}
      {activeTab === 'Krypto' && <ErrorBoundary><CryptoTab /></ErrorBoundary>}
      {activeTab === 'Pokladna' && <ErrorBoundary><CashRegisterTab /></ErrorBoundary>}
      {activeTab === 'Sklad' && <ErrorBoundary><InventoryTab /></ErrorBoundary>}

      {activeTab === 'Účetnictví' && (
        <div>
          <div className="flex gap-1 mb-4 flex-wrap">
            {ACCOUNTING_SUBTABS.map(st => (
              <button key={st.id} onClick={() => setAccountingSubTab(st.id)}
                className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
                style={{
                  padding: isMobile ? '9px 14px' : '6px 14px',
                  background: accountingSubTab === st.id ? '#1a2e22' : '#f1faf7',
                  color: accountingSubTab === st.id ? '#74FB71' : '#1a2e22',
                  border: 'none',
                  boxShadow: accountingSubTab === st.id ? '0 2px 8px rgba(26,46,34,.25)' : 'none',
                }}>
                {st.label}
              </button>
            ))}
          </div>
          <ErrorBoundary>
          {accountingSubTab === 'events' && <FinancialEventsTab />}
          {accountingSubTab === 'exceptions' && <ExceptionsTab />}
          {accountingSubTab === 'short_assets' && <ShortTermAssetsTab />}
          {accountingSubTab === 'long_assets' && <LongTermAssetsTab />}
          {accountingSubTab === 'liabilities' && <LiabilitiesTab />}
          {accountingSubTab === 'suppliers' && <SuppliersTab />}
          </ErrorBoundary>
        </div>
      )}
      </Suspense>

      {activeTab === 'Přehled' && (
        <FinancePrehledTab
          filters={filters} setFilters={setFilters} categories={categories}
          summary={summary} chartData={chartData} recentInvoices={recentInvoices}
          shopPayments={shopPayments} invoiceSums={invoiceSums}
          transactions={transactions} detailTx={detailTx} setDetailTx={setDetailTx}
          handleExport={handleExport} error={error} loading={loading}
          debugMode={debugMode} fmt={fmt}
        />
      )}
    </div>
    </ErrorBoundary>
  )
}
