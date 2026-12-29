import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction, debugError } from '../../lib/debugLog'
import { fetchAllRows } from '../../lib/branchFleet'
import { summarizeInvoices } from '../../lib/revenueUtils'
import { invoiceSearchOrFilter } from '../../lib/invoiceSearch'
import { useDocScope, invoiceScopeOr, applyScope, invoiceInScope } from '../../lib/docScope'
import { withBookingKind, kindCol } from '../documents/bookingKindQuery'

export const PER_PAGE = 25
const LS_KEY = 'velin_acc_invoices_filters'
export const DEFAULTS = { search: '', types: [], statuses: [], sort: 'date_desc' }
function saved() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(LS_KEY) || '{}') } } catch { return DEFAULTS }
}

/** Seznam dokladů po stránkách + souhrn za všechny doklady zvoleného vystavitele. */
export function useInvoices() {
  const [filters, setAll] = useState(saved)
  const [page, setPage] = useState(1)
  const [scope, setScopeRaw, scopeInfo] = useDocScope()
  const [list, setList] = useState({ loading: true, rows: [], total: 0, error: null })
  const [sum, setSum] = useState({ all: null, error: null })
  const run = useRef(0)
  useEffect(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(filters)) } catch { /* plné nebo blokované úložiště nesmí shodit stránku */ } }, [filters])

  const load = useCallback(async () => {
    const id = ++run.current
    setList(s => ({ ...s, loading: true }))
    try {
      // číslo dokladu, variabilní symbol, jméno / e-mail na dokladu i dnešní zákazník (lib/invoiceSearch)
      const orFilter = await invoiceSearchOrFilter(filters.search)
      const { data, count, error } = await debugAction('invoices.list', 'FinanceInvoices', () => withBookingKind(kind => {
        let q = supabase.from('invoices')
          .select(`*, profiles:customer_id(full_name, email, is_test_account), bookings:booking_id(id, start_date, is_test, modification_history, sos_incident_id${kindCol(kind)}, motorcycles:moto_id(model))`, { count: 'exact' })
        if (filters.types?.length) q = q.in('type', filters.types.includes('advance') ? [...filters.types, 'proforma'] : filters.types)
        if (filters.statuses?.length) q = q.in('status', filters.statuses)
        q = applyScope(q, invoiceScopeOr(scope, scopeInfo), orFilter)
        return q.order(filters.sort.startsWith('amount') ? 'total' : 'issue_date', { ascending: filters.sort.endsWith('_asc'), nullsFirst: false }).order('id')
          .range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
      }))
      if (error) throw error
      if (id === run.current) setList({ loading: false, rows: data || [], total: count || 0, error: null })
    } catch (error) {
      debugError('FinanceInvoices', 'load', error)
      if (id === run.current) setList({ loading: false, rows: [], total: 0, error })
    }
  }, [filters, page, scope, scopeInfo])
  useEffect(() => { if (scopeInfo !== undefined) load() }, [load, scopeInfo])

  const loadSum = useCallback(async () => {
    try {
      const rows = await fetchAllRows(() => supabase.from('invoices')
        .select('id, status, total, type, issue_date, booking_id, order_id, issuer_ico:issuer_snapshot->>ico, bookings:booking_id(is_test), profiles:customer_id(is_test_account)').order('id'))
      setSum({ all: rows.map(r => ({ ...r, issuer_snapshot: r.issuer_ico ? { ico: r.issuer_ico } : null })), error: null })
    } catch (error) { debugError('FinanceInvoices', 'summary', error); setSum({ all: null, error }) }
  }, [])
  useEffect(() => { loadSum() }, [loadSum])

  const change = (fn) => { setPage(1); fn() }
  return {
    ...list, page, setPage, pages: Math.ceil(list.total / PER_PAGE),
    filters, setFilter: (k, v) => change(() => setAll(f => ({ ...f, [k]: v }))), reset: () => change(() => setAll({ ...DEFAULTS })),
    scope, scopeInfo, setScope: (v) => change(() => setScopeRaw(v)),
    summary: sum.all && scopeInfo !== undefined ? summarizeInvoices(sum.all.filter(r => invoiceInScope(r, scope, scopeInfo))) : null,
    summaryError: sum.error, reload: () => Promise.all([load(), loadSum()]),
  }
}
