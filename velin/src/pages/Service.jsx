import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { debugAction, debugLog, debugError } from '../lib/debugLog'
import { useDebugMode } from '../hooks/useDebugMode'
import Card from '../components/ui/Card'
import ServiceOverview from './service/ServiceOverview'
import ActiveServiceTab from './service/ActiveServiceTab'
import ServiceLog from './service/ServiceLog'
import ServiceBookIndex from './service/ServiceBookIndex'
import ServiceProviderProfile from './service/ServiceProviderProfile'
import StkTab from './government/StkTab'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { LoadError } from '../components/ui/States'
import { czk, num, plural } from '../lib/format'
import { fetchServiceDueCount, effectiveCost } from '../lib/serviceBook'

const TABS = [
  { key: 'prehled', label: 'K řešení' }, { key: 'aktivni', label: 'V servisu' }, { key: 'kniha', label: 'Servisní knížka' }, { key: 'stk', label: 'STK a emise' },
]
const OLD_TABS = { planovane: 'prehled', log: 'kniha' }   // dřívější odkazy a záložky v prohlížeči

export default function Service() {
  const debugMode = useDebugMode()
  const [params, setParams] = useSearchParams()
  const [tab] = useTabParam(TABS.map(t => t.key), { aliases: OLD_TABS })
  // přepnutí záložky zároveň opustí „Všechny záznamy“
  const setTab = (k) => { debugLog('tab.switch', 'Service', { tab: k }); setParams(k === 'prehled' ? {} : { tab: k }, { replace: true }) }
  const showLog = tab === 'kniha' && (params.get('tab') === 'log' || params.get('zaznamy') === '1')
  const [stats, setStats] = useState({})
  const [statsErr, setStatsErr] = useState(null)

  useEffect(() => { debugLog('page.mount', 'Service'); loadStats() }, [])

  async function loadStats() {
    try {
      const [inService, openLogs, costs, due] = await debugAction('service.loadStats', 'Service', () => Promise.all([
        supabase.from('motorcycles').select('id', { count: 'exact', head: true }).eq('status', 'maintenance'),
        supabase.from('maintenance_log').select('id', { count: 'exact', head: true }).is('completed_date', null),
        supabase.from('maintenance_log').select('cost, invoiced_amount').eq('status', 'completed'),
        fetchServiceDueCount(),
      ]))
      const bad = [inService, openLogs, costs].find(r => r.error)
      if (bad) throw bad.error
      setStatsErr(null)
      const costArr = (costs.data || []).map(effectiveCost).filter(Boolean)
      setStats({
        inService: inService.count || 0, openLogs: openLogs.count || 0,
        overdue: due?.overdue || 0, dueSoon: due?.due_soon || 0, motosOverdue: due?.motos_overdue || 0,
        avgCost: costArr.length ? Math.round(costArr.reduce((s, c) => s + c, 0) / costArr.length) : 0,
      })
    } catch (err) { debugError('service.loadStats', 'Service', err); setStats({}); setStatsErr(err) }
  }

  const fmt = num   // nenačtené číslo = „—“, ne 0
  const Stat = ({ title, value, color = '#0f1a14', sub, onClick }) => (
    <Card style={onClick ? { cursor: 'pointer' } : undefined}>
      <div onClick={onClick}>
        <div className="text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{title}</div>
        <div className="text-xl font-extrabold" style={{ color }}>{value}</div>
        {sub && <div className="text-xs mt-1" style={{ color: '#6b7280' }}>{sub}</div>}
      </div>
    </Card>
  )

  return (
    <div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
        <Stat title="Po termínu" value={fmt(stats.overdue)} color={stats.overdue ? '#dc2626' : stats.overdue === 0 ? '#1a8a18' : '#6b7280'} sub={stats.motosOverdue ? `úkony u ${stats.motosOverdue === 1 ? '1 motorky' : `${fmt(stats.motosOverdue)} motorek`}` : 'servisních úkonů'} onClick={() => setTab('prehled')} />
        <Stat title="Do 1 000 km" value={fmt(stats.dueSoon)} color={stats.dueSoon ? '#b45309' : stats.dueSoon === 0 ? '#1a8a18' : '#6b7280'} sub="servisních úkonů" onClick={() => setTab('prehled')} />
        <Stat title="Motorky v servisu" value={fmt(stats.inService)} color="#b45309" sub={stats.openLogs == null ? 'otevřené záznamy' : plural(stats.openLogs, 'otevřený záznam', 'otevřené záznamy', 'otevřených záznamů')} onClick={() => setTab('aktivni')} />
        <Stat title="Průměrná cena servisu" value={czk(stats.avgCost)} sub="dokončené servisy" />
      </div>

      {debugMode && (
        <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA Service</strong><br />
          <div>inService: {stats.inService}, openLogs: {stats.openLogs}, overdue: {stats.overdue}, dueSoon: {stats.dueSoon}, motosOverdue: {stats.motosOverdue}, avgCost: {fmt(stats.avgCost)} · tab: {tab}</div>
        </div>
      )}

      {statsErr && <div className="mb-4"><LoadError error={statsErr} onRetry={loadStats} what="počty nahoře" /></div>}

      <Tabs tabs={TABS} active={tab} onChange={setTab} />

      <div className="mb-4"><ServiceProviderProfile /></div>

      {tab === 'prehled' && <ServiceOverview onRefresh={loadStats} onStk={() => setTab('stk')} />}
      {tab === 'aktivni' && <ActiveServiceTab onRefresh={loadStats} />}
      {tab === 'kniha' && (
        <Tabs small active={showLog ? 'zaznamy' : 'motorky'} tabs={[{ key: 'motorky', label: 'Podle motorek' }, { key: 'zaznamy', label: 'Všechny záznamy' }]}
          onChange={k => setParams(k === 'zaznamy' ? { tab: 'kniha', zaznamy: '1' } : { tab: 'kniha' }, { replace: true })} />
      )}
      {tab === 'kniha' && (showLog ? <ServiceLog /> : <ServiceBookIndex />)}
      {tab === 'stk' && <StkTab />}
    </div>
  )
}
