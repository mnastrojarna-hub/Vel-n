import { useState, useEffect } from 'react'
import Button from '../components/ui/Button'
import { supabase } from '../lib/supabase'
import { debugAction, debugLog, debugError } from '../lib/debugLog'
import { useDebugMode } from '../hooks/useDebugMode'
import { isRevenueEntry } from '../lib/revenueUtils'
import { fetchAllRows } from '../lib/branchFleet'
import RevenueChart from './statistics/RevenueChart'
import { FleetUtilization, TopMotoRevenue, BranchComparison } from './statistics/FleetCharts'
import { BookingsByStatus, CustomerRetention } from './statistics/BookingCharts'

export default function Statistics() {
  const debugMode = useDebugMode()
  const [error, setError] = useState(null)
  const [generating, setGenerating] = useState(false)
  const [stats, setStats] = useState({ bookings: 0, customers: 0, motos: 0, revenue: 0 })
  const [chartErrors, setChartErrors] = useState([])

  useEffect(() => { debugLog('page.mount', 'Statistics'); loadQuickStats() }, [])

  async function loadQuickStats() {
    try {
      const [bk, pr, mo, ae] = await debugAction('statistics.quickStats', 'Statistics', () => Promise.all([
        supabase.from('bookings').select('id', { count: 'exact', head: true }),
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        supabase.from('motorcycles').select('id', { count: 'exact', head: true }).eq('status', 'active'),
        // stránkovaně — PostgREST vrací max. 1000 řádků, součet by se tiše uřízl
        fetchAllRows(() => supabase.from('accounting_entries').select('type, amount, category, description').order('id')),
      ]))
      setStats({
        bookings: bk.count || 0,
        customers: pr.count || 0,
        motos: mo.count || 0,
        revenue: (ae || []).filter(e => isRevenueEntry(e)).reduce((s, e) => s + Math.abs(e.amount || 0), 0),
      })
    } catch (e) { debugError('statistics.quickStats', 'Statistics', e) }
  }

  async function handleGenerateReport() {
    debugLog('report.generate', 'Statistics', { action: 'start' })
    setGenerating(true)
    setError(null)
    try {
      // Edge generate-report vyžaduje period_from/period_to (dřív posíláno jen `period` → vždy 400)
      // a vrací JSON reportu (žádné `url`) → stáhne se jako soubor.
      const now = new Date()
      const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
      const { data, error } = await debugAction('report.generate', 'Statistics', () =>
        supabase.functions.invoke('generate-report', {
          body: { type: 'monthly', period_from: `${ym}-01`, period_to: `${ym}-${String(lastDay).padStart(2, '0')}` },
        })
      )
      if (error) throw error
      if (data?.success === false) throw new Error(staffErr(data))
      if (data?.url) { window.open(data.url, '_blank'); return }
      const blob = new Blob([JSON.stringify(data?.data ?? data, null, 2)], { type: 'application/json' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `motogo24-report-${ym}.json`
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    } catch (e) {
      debugError('report.generate', 'Statistics', e)
      setError('Generování reportu selhalo: ' + e.message)
    } finally {
      setGenerating(false)
    }
  }

  const fmt = (n) => (n || 0).toLocaleString('cs-CZ') + ' Kč'

  return (
    <div>
      <div className="flex items-center gap-3 mb-5 max-lg:flex-wrap">
        <Button green onClick={handleGenerateReport} disabled={generating}>
          {generating ? 'Generuji…' : 'Generovat report'}
        </Button>
        {error && <span className="text-sm" style={{ color: '#dc2626' }}>{error}</span>}
      </div>

      {/* DIAGNOSTIKA */}
      {debugMode && (
      <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
        <strong>DIAGNOSTIKA Statistics</strong><br/>
        <div>bookings: {stats.bookings}, customers: {stats.customers}, active motos: {stats.motos}</div>
        <div>total revenue (accounting): {fmt(stats.revenue)}</div>
        {chartErrors.length > 0 && <div style={{ color: '#dc2626' }}>Chart errors: {chartErrors.join(', ')}</div>}
      </div>
      )}

      {/* mobil/tablet (< lg): grafy pod sebou přes celou šířku — dvousloupec je na telefonu nečitelný */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="lg:col-span-2">
          <ChartWrapper name="RevenueChart" onError={e => setChartErrors(ce => [...ce, 'Revenue: ' + e])}>
            <RevenueChart />
          </ChartWrapper>
        </div>
        <ChartWrapper name="FleetUtilization" onError={e => setChartErrors(ce => [...ce, 'FleetUtil: ' + e])}>
          <FleetUtilization />
        </ChartWrapper>
        <ChartWrapper name="TopMotoRevenue" onError={e => setChartErrors(ce => [...ce, 'TopMoto: ' + e])}>
          <TopMotoRevenue />
        </ChartWrapper>
        <ChartWrapper name="BranchComparison" onError={e => setChartErrors(ce => [...ce, 'Branch: ' + e])}>
          <BranchComparison />
        </ChartWrapper>
        <ChartWrapper name="BookingsByStatus" onError={e => setChartErrors(ce => [...ce, 'Bookings: ' + e])}>
          <BookingsByStatus />
        </ChartWrapper>
        <div className="lg:col-span-2">
          <ChartWrapper name="CustomerRetention" onError={e => setChartErrors(ce => [...ce, 'Retention: ' + e])}>
            <CustomerRetention />
          </ChartWrapper>
        </div>
      </div>
    </div>
  )
}

import { Component } from 'react'
import { staffErr } from '../lib/staffError'

class ChartWrapper extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error: error.message }
  }
  componentDidCatch(error) {
    if (this.props.onError) this.props.onError(error.message)
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-4 rounded-card" style={{ background: '#fee2e2', color: '#dc2626', fontSize: 12 }}>
          <strong>{this.props.name}</strong>: Chyba při načítání grafu — {this.state.error}
        </div>
      )
    }
    return this.props.children
  }
}
