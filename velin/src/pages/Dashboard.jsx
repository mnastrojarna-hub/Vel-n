import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { debugAction, debugLog, debugError } from '../lib/debugLog'
import { useDebugMode } from '../hooks/useDebugMode'
import AiDashboardWidget from '../components/ai/AiDashboardWidget'
import PickupsReturns from './booking/PickupsReturns'
import QuickCheckInModal from './booking/QuickCheckInModal'
import Stat from '../components/ui/Stat'
import { Loading, LoadError } from '../components/ui/States'
import BannerEditor from './DashboardBannerEditor'
import KioskAlertsBanner from '../components/KioskAlertsBanner'
import RefundsDueBanner from '../components/RefundsDueBanner'
import SubAlertsBanner from './subscriptions/SubAlertsBanner'
import { useKioskAlerts } from '../hooks/useKioskAlerts'
import { czk, num, pct } from '../lib/format'
import { REVENUE_HINT, UTIL_HINT } from '../lib/metrics'
import { loadDashboard, loadUtilization, dashboardView } from './dashboard/dashboardData'
import {
  RevenueChartCard, BookingRowsCard, ModificationsCard, PaymentsCard, FinanceCard,
  ShopOrdersCard, ServiceCard, StkCard, EmailsCard, DocsCard, VisitorsCard, AiConvCard,
  MessagesCard, SosCard,
} from './dashboard/DashboardWidgets'

const EVERY = 120000, UTIL_EVERY = 600000   // vytížení čte celou historii rezervací → stačí jednou za 10 minut
const short = v => (v == null ? '—' : v >= 1e6 ? `${num(v / 1e6)} mil. Kč` : v >= 1000 ? `${num(v / 1000, 0)} tis. Kč` : czk(v, { round: true }))

const Pair = ({ children, first = false }) => <div className={`grid grid-cols-1 lg:grid-cols-2 gap-4 ${first ? '' : 'mt-4'}`}>{children}</div>

export default function Dashboard() {
  const debugMode = useDebugMode()
  const nav = useNavigate()
  const [state, setState] = useState(null)   // { raw, names, failed, error } — nenačtená část drží poslední známá data
  const [util, setUtil] = useState({ data: null, error: null })
  const utilAt = useRef(0)
  const [quickCheckIn, setQuickCheckIn] = useState(false)   // rychlé odbavení kódem motorky
  const [pickupsKey, setPickupsKey] = useState(0)           // znovu načíst Odjezdy a návraty po odbavení
  const kioskAlerts = useKioskAlerts({ notify: true })      // poplach samoobsluhy (dveře bez kódu) — hned, do potvrzení

  const load = useCallback(async ({ all = false } = {}) => {
    if (all || Date.now() - utilAt.current > UTIL_EVERY) {
      utilAt.current = Date.now()
      loadUtilization().then(data => setUtil({ data, error: null }))
        .catch(error => { utilAt.current = 0; debugError('Dashboard', 'dashboard.utilization', error); setUtil(u => ({ ...u, error })) })
    }
    const next = await debugAction('dashboard.fetchAll', 'Dashboard', loadDashboard)
    if (next.error) debugError('Dashboard', 'dashboard.fetchAll', next.error)
    setState(prev => ({ ...next, names: { ...prev?.names, ...next.names }, raw: Object.fromEntries(Object.entries(next.raw).map(([k, v]) => [k, v ?? prev?.raw[k] ?? null])) }))
  }, [])

  useEffect(() => {
    debugLog('page.mount', 'Dashboard')
    load({ all: true })
    const interval = setInterval(() => load(), EVERY)
    return () => clearInterval(interval)
  }, [load])

  if (!state) return <Loading />
  const d = dashboardView(state), s = d.statuses, u = util.data
  const failed = [...state.failed, util.error && 'vytížení motorek'].filter(Boolean)
  const tile = (path, stat, title) => <div onClick={() => nav(path)} title={title} className="cursor-pointer flex-1 flex" style={{ minWidth: 160 }}>{stat}</div>

  return (
    <div>
      <LoadError error={failed.length ? state.error || util.error : null} what={failed.join(', ')} onRetry={() => load({ all: true })} />
      <KioskAlertsBanner alerts={kioskAlerts.alerts} onAck={kioskAlerts.reload} onOpenBranch={id => nav(`/pobocky?branch=${id}&tab=4`)} />
      {/* nevyřízené vratky všech způsobů platby (bez SQL se nezobrazí) */}
      <RefundsDueBanner onOpen={nav} />
      <SubAlertsBanner onOpen={nav} />
      {/* tablet (640–1023 px): dlaždice v mřížce 3 + 3 místo 4 + 2 roztažených; telefon = flex-wrap (2 vedle sebe) */}
      <div className="flex gap-3.5 mb-5 flex-wrap sm:max-lg:grid sm:max-lg:grid-cols-3">
        {tile('/flotila', <Stat icon="🏍️" label="Aktivní motorky" value={d.totalMotos == null ? '—' : `${d.activeMotos}/${d.totalMotos}`}
          sub={u ? <>Dnes půjčeno {u.today.rented} z {u.today.available} motorek<br />vytížení tento měsíc {pct(u.month)}</> : util.error ? 'vytížení se nenačetlo' : 'počítám vytížení…'} />,
        `${UTIL_HINT} Dnes: z motorek, které dnes půjčit jde.`)}
        {tile('/finance', <Stat icon="💰" label="Tržby tento měsíc" value={short(d.monthRevenue)} color="#f59e0b" sub="z přijatých plateb" />, d.monthRevenue == null ? undefined : `${czk(d.monthRevenue)}. ${REVENUE_HINT}`)}
        {tile('/finance', <Stat icon="🗓️" label="Tržby minulý měsíc" value={short(d.lastMonthRevenue)} color="#f59e0b" sub="z přijatých plateb" />, d.lastMonthRevenue == null ? undefined : `${czk(d.lastMonthRevenue)}. ${REVENUE_HINT}`)}
        {tile('/rezervace', <Stat icon="📅" label="Akt. / Čekající" value={s ? `${s.active || 0} / ${s.pending || 0}` : '—'} color="#3b82f6"
          sub={s ? `rezervací · ${s.upcoming || 0} nadcházejících${s.not_picked_up ? ` · ${s.not_picked_up} nepřevzatých` : ''}` : 'rezervací'} />, 'Aktivní = motorka je právě u zákazníka. Čekající = čeká na platbu. Nadcházející = zaplacená, ještě nezačala.')}
        {tile('/zpravy', <Stat icon="💬" label="Nepřečtené" value={d.unreadMessages ?? '—'} sub="zpráv" color="#8b5cf6" />)}
        {tile('/sos', <Stat icon="🚨" label="Aktivní SOS" value={d.sosList ? d.sosList.length : '—'} sub={d.sosCritical > 0 ? `${d.sosCritical} kritických!` : 'incidentů'} color={!d.sosList || d.sosList.length > 0 ? '#dc2626' : '#1a8a18'} />)}
      </div>

      <div className="mb-4">
        <button onClick={() => setQuickCheckIn(true)} title="Odbavit odjezd kódem motorky (u výpůjčky jen výbavy kódem šatny) — bez hledání rezervace"
          className="cursor-pointer"
          style={{ background: '#74FB71', border: 'none', borderRadius: 12, padding: '11px 22px',
            fontSize: 14, fontWeight: 800, color: '#1a2e22', boxShadow: '0 4px 14px rgba(116,251,113,.35)' }}>
          🏍️ Odbavit (kódem motorky)
        </button>
      </div>

      <div className="mb-4">
        <PickupsReturns key={pickupsKey} compact onExpand={() => nav('/rezervace?view=odjezdy')} />
      </div>

      <Pair first>
        <RevenueChartCard data={d.revenueChart} nav={nav} />
        <BookingRowsCard icon="📅" title="Nejbližší události" bookings={d.events} nav={nav} />
      </Pair>
      <Pair>
        <BookingRowsCard icon="🆕" title="Poslední vytvořené rezervace" bookings={d.newBookings} nav={nav} dateField="created_at" />
        <ModificationsCard mods={d.modifications} nav={nav} />
      </Pair>
      <Pair>
        <PaymentsCard payments={d.payments} nav={nav} />
        <ShopOrdersCard orders={d.shopOrders} nav={nav} />
      </Pair>
      <Pair>
        <FinanceCard finance={d.finance} nav={nav} />
        <DocsCard docs={d.docs} nav={nav} />
      </Pair>
      <Pair>
        <ServiceCard logs={d.serviceLogs} inServiceCount={d.inServiceCount} nav={nav} />
        <StkCard stkExpiring={d.stkExpiring} nav={nav} />
      </Pair>
      <Pair>
        <EmailsCard emails={d.emails} nav={nav} />
        <MessagesCard messages={d.messages} unread={d.unreadMessages} nav={nav} />
      </Pair>
      <Pair>
        <VisitorsCard visitors={d.visitors} nav={nav} />
        <AiConvCard ai={d.ai} nav={nav} />
      </Pair>
      <div className="mt-4">
        <SosCard sosList={d.sosList} sosCritical={d.sosCritical} nav={nav} />
      </div>

      {d.lowStock > 0 && (
        <div className="flex gap-2.5 mt-4 flex-wrap">
          <div onClick={() => nav('/logistika?tab=stock')} className="text-sm font-bold cursor-pointer"
            style={{ background: '#fef3c7', borderRadius: 50, padding: '8px 18px', color: '#92400e' }}>
            ⚠️ {d.lowStock} položek pod minimem
          </div>
        </div>
      )}

      <div className="mt-4"><AiDashboardWidget /></div>
      <div className="mt-4"><BannerEditor /></div>

      {debugMode && (
        <div className="mt-4 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA Dashboard</strong><br />
          <div>nenačteno: {failed.join(', ') || 'nic'}</div>
          <div>motorky: {d.totalMotos} (aktivní {d.activeMotos}, v servisu {d.inServiceCount}), STK do 30 dní: {d.stkExpiring?.length}</div>
          <div>vytížení: {u ? `dnes ${u.today.rented}/${u.today.available} (servis ${u.today.inService}, zavřeno ${u.today.closed}), měsíc ${pct(u.month, 1)}` : 'nenačteno'}</div>
          <div>rezervace podle stavu: {JSON.stringify(s)}</div>
          <div>doklady: {state.raw.invoices?.length}, tržby tento měsíc {czk(d.monthRevenue)}, minulý {czk(d.lastMonthRevenue)}, výdaje {czk(d.finance.expense)}, neuhrazené zálohy {czk(d.finance.unpaid)}</div>
          <div>graf: {d.revenueChart?.filter(m => m.value > 0).length}/12 měsíců s tržbou</div>
          <div>platby {d.payments?.length}, dokumenty {d.docs?.length}, e-maily {d.emails?.length}, e-shop {d.shopOrders?.length}, otevřené servisy {d.serviceLogs?.length}</div>
          <div>web 7 dní: {d.visitors ? `${d.visitors.visitors} návštěvníků / ${d.visitors.views} zobrazení` : '—'}, AI konverzace {d.ai?.total ?? '—'}, zprávy {d.messages?.length} (nepřečtené {d.unreadMessages}), SOS {d.sosList?.length}</div>
        </div>
      )}
      {quickCheckIn && (
        <QuickCheckInModal
          open
          onClose={() => setQuickCheckIn(false)}
          onDone={() => { setQuickCheckIn(false); setPickupsKey(k => k + 1); load({ all: true }) }}
        />
      )}
    </div>
  )
}
