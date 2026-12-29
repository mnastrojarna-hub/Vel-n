import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loading, LoadError } from '../components/ui/States'
import Button from '../components/ui/Button'
import { useDebugMode } from '../hooks/useDebugMode'
import { czk } from '../lib/format'
import { REVENUE_HINT } from '../lib/metrics'
import { SummaryCard } from './financeHelpers'
import { PERIODS, periodRange, loadFinanceData, financeOverview, financeChart } from './finance/financeData'
import { RevenueParts, DocTypes, ExpenseParts, MonthChart } from './finance/OverviewNumbers'
import { InvoicesTable, ShopPaymentsTable, EntriesTable } from './finance/OverviewTables'
import { SortSelect, ResetButton } from './finance/financeUi'

const LS_KEY = 'velin_finance_filters'
const DEFAULTS = { period: 'month', types: [], category: '', search: '', sort: 'date_desc' }
function savedFilters() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(LS_KEY) || '{}') } } catch { return DEFAULTS }
}

/** Finance → Přehled. Zvolené období platí pro všechna čísla i tabulky; co se ho netýká, má to napsané u sebe. */
export default function FinancePrehledTab() {
  const debugMode = useDebugMode()
  const [filters, setFilters] = useState(savedFilters)
  const [state, setState] = useState({ loading: true, data: null, failed: [], error: null })
  useEffect(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(filters)) } catch { /* plné nebo blokované úložiště nesmí shodit stránku */ } }, [filters])

  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true }))
    setState({ loading: false, ...(await loadFinanceData()) })
  }, [])
  useEffect(() => { load() }, [load])

  const { data, failed, error } = state
  const range = useMemo(() => periodRange(filters.period), [filters.period])
  const o = useMemo(() => (data ? financeOverview(data, range) : null), [data, range])
  const chart = useMemo(() => (data ? financeChart(data) : []), [data])
  const label = PERIODS.find(p => p.value === filters.period)?.label || PERIODS[0].label
  const profit = o && o.revenue !== null && o.expenses ? o.revenue - o.expenses.total : null

  return <>
    <div className="flex flex-wrap items-center gap-2 mb-5" role="group" aria-label="Období">
      {PERIODS.map(p => {
        const on = filters.period === p.value
        return (
          <button key={p.value} type="button" aria-pressed={on} onClick={() => setFilters(f => ({ ...f, period: p.value }))}
            className="rounded-btn text-sm font-extrabold cursor-pointer max-lg:min-h-[40px]"
            style={{ padding: '8px 16px', background: on ? '#1a2e22' : '#f1faf7', color: on ? '#74FB71' : '#1a2e22', border: 'none' }}>{p.label}</button>
        )
      })}
      <span className="text-sm px-1" style={{ color: '#6b7280' }}>{range.label}</span>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <SortSelect value={filters.sort} onChange={v => setFilters(f => ({ ...f, sort: v }))} />
        <ResetButton onClick={() => setFilters({ ...DEFAULTS })} />
        <Button small onClick={load} disabled={state.loading}>{state.loading && data ? 'Načítám…' : 'Obnovit'}</Button>
      </div>
    </div>

    {error && <LoadError error={error} onRetry={load} what={failed.join(', ')} />}
    {!o ? <Loading label="Načítám doklady a účetní záznamy…" /> : <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-2">
        <SummaryCard label={`Tržby · ${label.toLowerCase()}`} value={czk(o.revenue)} color="#1a8a18" />
        <SummaryCard label={`Výdaje · ${label.toLowerCase()}`} value={czk(o.expenses?.total)} color="#dc2626" />
        <SummaryCard label={`Zisk · ${label.toLowerCase()}`} value={czk(profit)} color={profit === null || profit >= 0 ? '#1a8a18' : '#dc2626'} />
        <SummaryCard label="Neuhrazené zálohy · k dnešku" value={czk(o.unpaid)} count={o.unpaidCount} color="#b45309" />
      </div>
      <p className="text-sm mb-5" style={{ color: '#6b7280' }}>{REVENUE_HINT.replace('Stejné číslo jako ve Finance.', 'Stejné číslo ukazuje i Přehled dne.')} Neuhrazené zálohy = vystavené zálohové faktury, ke kterým ještě nepřišla platba, bez ohledu na období.</p>
      <div className="grid grid-cols-1 xl:grid-cols-2 xl:gap-5 items-start">
        <RevenueParts parts={o.parts} range={range} />
        <ExpenseParts expenses={o.expenses} range={range} />
      </div>
      <MonthChart chart={chart} />
      {debugMode && (
        <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA Finance</strong>
          <div>invoices: {data.invoices?.length ?? 'chyba'} · accounting_entries: {data.entries?.length ?? 'chyba'} · shop_orders: {data.orders?.length ?? 'chyba'}</div>
          <div>v období: {o.invoiceRows.length} dokladů, {o.entryRows.length} účetních záznamů, {o.orderRows.length} objednávek</div>
        </div>
      )}
      <DocTypes docTypes={o.docTypes} discounts={o.discounts} range={range} />
      {data.invoices && <InvoicesTable rows={o.invoiceRows} sort={filters.sort} range={range} />}
      {data.orders && <ShopPaymentsTable rows={o.orderRows} sort={filters.sort} range={range} />}
      {data.entries && <EntriesTable rows={o.entryRows} filters={filters} setFilters={setFilters} range={range} />}
    </>}
  </>
}
