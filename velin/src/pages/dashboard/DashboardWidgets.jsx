import Card from '../../components/ui/Card'
import Badge from '../../components/ui/Badge'
import MiniChart from '../../components/ui/MiniChart'
import { getDisplayStatus, STATUS_MAP } from '../../components/ui/StatusBadge'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { describeHistoryEntry } from '../booking/bookingConstants'
import { SEVERITY_MAP } from '../SOSConstants'
import { czk, dateText as fmtD, num } from '../../lib/format'
import { REVENUE_HINT } from '../../lib/metrics'

const INVOICE_TYPE_LABELS = {
  advance: 'ZF', proforma: 'ZF', payment_receipt: 'DP', final: 'KF',
  shop_proforma: 'Shop ZF', shop_final: 'Shop KF', credit_note: 'DB', received: 'Přijatá',
}
const SHOP_STATUS_LABELS = {
  new: 'Nová', confirmed: 'Potvrzena', processing: 'Zpracovává se', shipped: 'Odeslána',
  delivered: 'Doručena', cancelled: 'Zrušena', returned: 'Vrácena', refunded: 'Peníze vráceny',
}
const SERVICE_STATUS = {
  pending: { label: 'Naplánován', color: '#92400e', bg: '#fef3c7' },
  in_service: { label: 'Probíhá', color: '#1d4ed8', bg: '#dbeafe' },
  completed: { label: 'Dokončen', color: '#1a8a18', bg: '#dcfce7' },
}
const EMAIL_STATUS = {
  sent: { label: 'Odesláno', color: '#1a8a18' }, queued: { label: 'Ve frontě', color: '#b45309' },
  failed: { label: 'Chyba', color: '#dc2626' }, bounced: { label: 'Nedoručeno', color: '#dc2626' },
}
const fmtKc = v => czk(v, { round: true })
const fmtDT = (d) => d ? new Date(d).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'

export function WidgetCard({ icon, title, onOpen, children }) {
  return (
    <Card>
      {/* mobil/tablet (< lg): mezera mezi nadpisem a odkazem, „Zobrazit →“ nezalomit + větší dotyková plocha (záporný okraj = stejná výška hlavičky) */}
      <div className="flex items-center justify-between mb-2.5 max-lg:gap-2">
        <div className="text-[13px] font-extrabold max-lg:min-w-0" style={{ color: '#0f1a14' }}>{icon} {title}</div>
        {onOpen && (
          <button onClick={onOpen} className="text-[11px] font-extrabold uppercase tracking-wide cursor-pointer max-lg:shrink-0 max-lg:whitespace-nowrap max-lg:min-h-[36px] max-lg:-my-2 max-lg:pl-3"
            style={{ background: 'none', border: 'none', color: '#1a8a18' }}>
            Zobrazit →
          </button>
        )}
      </div>
      {children}
    </Card>
  )
}

export function Row({ onClick, title, sub, right, badge }) {
  return (
    <div onClick={onClick}
      className={`flex items-center mb-1.5 max-sm:flex-wrap ${onClick ? 'cursor-pointer hover:brightness-95 transition-all' : ''}`}
      style={{ padding: '8px 10px', background: '#f1faf7', borderRadius: 12, fontSize: 12 }}>
      {/* mobil/tablet (< lg): celý text se zalamuje místo oříznutí na jeden řádek — jinak by zmizela data (termín, e-mail…) */}
      <div className="flex-1 min-w-0 max-sm:basis-auto">
        <div className="font-bold lg:truncate max-lg:[overflow-wrap:anywhere]" style={{ color: '#0f1a14' }}>{title}</div>
        {sub && <div className="text-sm lg:truncate max-lg:[overflow-wrap:anywhere]" style={{ color: '#1a2e22' }}>{sub}</div>}
      </div>
      {/* telefon (< 640 px): když se dlouhý text nevejde vedle částky/štítku, ty se zalomí pod něj (text má celou šířku) */}
      <div className="text-right ml-2 shrink-0 max-sm:ml-auto max-sm:mt-1 max-sm:flex max-sm:items-center max-sm:gap-2 max-sm:empty:hidden">
        {right && <div className="font-extrabold" style={{ color: '#3dba3a' }}>{right}</div>}
        {badge}
      </div>
    </div>
  )
}

export function Empty({ children }) {
  return <div className="text-sm font-medium py-3 text-center" style={{ color: '#1a2e22' }}>{children}</div>
}

// Část, která se nenačetla (null), se nesmí tvářit jako prázdná.
const NotLoaded = () => <div className="text-sm font-bold py-3 text-center" style={{ color: '#991b1b' }}>Nepodařilo se načíst</div>
const List = ({ rows, empty, render }) => (!rows ? <NotLoaded /> : rows.length === 0 ? <Empty>{empty}</Empty> : rows.map(render))

export function BookingRowsCard({ icon, title, bookings, nav, dateField }) {
  return (
    <WidgetCard icon={icon} title={title} onOpen={() => nav('/rezervace')}>
      <List rows={bookings} empty="Žádné rezervace" render={b => (
        <Row key={b.id} onClick={() => nav(`/rezervace/${b.id}`)}
          title={<>{b.customer_name || 'Zákazník'}{b.created_via_ai ? ' 🤖' : ''}{b.extends_booking_id ? <span className="ml-1 text-[9px] max-lg:text-[11px] font-extrabold px-1 py-0.5 rounded-btn align-middle" title={`Navazuje na rezervaci #${b.extends_booking_id.slice(-8).toUpperCase()} — prodloužení, ne nová rezervace`} style={{ background: '#e0e7ff', color: '#4338ca' }}>PRODLOUŽENÍ</span> : null}</>}
          sub={`${b.motorcycle_name || 'Motorka'} · ${fmtD(b.start_date)} – ${fmtD(b.end_date)}${dateField === 'created_at' ? ` · vytvořeno ${fmtDT(b.created_at)}` : ''}`}
          right={b.total_price ? fmtKc(b.total_price) : null}
          badge={STATUS_MAP[getDisplayStatus(b)] && <Badge {...STATUS_MAP[getDisplayStatus(b)]} />}
        />
      )} />
    </WidgetCard>
  )
}

export function RevenueChartCard({ data, nav }) {
  const fmtAxis = (v) => v >= 1_000_000 ? `${num(v / 1_000_000)} mil.` : v >= 1000 ? `${num(v / 1000)} tis.` : v
  return (
    <WidgetCard icon="📈" title="Tržby dle měsíců (z přijatých plateb)" onOpen={() => nav('/finance')}>
      {!data ? <NotLoaded /> : data.some(d => d.value > 0) ? (
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e0ede7" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 10, fontWeight: 700, fill: '#1a2e22' }} axisLine={false} tickLine={false} interval={0} />
            <YAxis tickFormatter={fmtAxis} tick={{ fontSize: 10, fontWeight: 700, fill: '#1a2e22' }} axisLine={false} tickLine={false} width={52} />
            <Tooltip cursor={{ fill: '#f1faf7' }}
              formatter={(v) => [czk(v), 'Tržby']}
              labelFormatter={(l, p) => p?.[0]?.payload?.full || l}
              contentStyle={{ borderRadius: 12, border: '1px solid #d4e8e0', fontSize: 12, fontWeight: 700 }} />
            <Bar dataKey="value" fill="#3dba3a" radius={[6, 6, 0, 0]} maxBarSize={30} />
          </BarChart>
        </ResponsiveContainer>
      ) : <Empty>Zatím žádné přijaté platby za posledních 12 měsíců</Empty>}
    </WidgetCard>
  )
}

export function ModificationsCard({ mods, nav }) {
  return (
    <WidgetCard icon="✏️" title="Poslední úpravy rezervací" onOpen={() => nav('/rezervace')}>
      <List rows={mods} empty="Žádné úpravy rezervací" render={m => {
        const e = m.lastMod
        // describeHistoryEntry popíše i změnu času, výbavy, motorky a místa
        const de = describeHistoryEntry(e)
        const what = e.free_move ? `posun zdarma → ${fmtD(e.to_start)} – ${fmtD(e.to_end)}`
          : de.changes.join(' · ')
        const diff = Number(e.price_diff ?? e.gross_diff)
        return (
          <Row key={m.id} onClick={() => nav(`/rezervace/${m.id}`)}
            title={`${m.customer_name || 'Zákazník'} · ${m.motorcycle_name || 'Motorka'}`}
            sub={`${fmtDT(e.at)} · ${what}`}
            right={Number.isFinite(diff) && diff !== 0 ? `${diff > 0 ? '+' : '−'}${fmtKc(Math.abs(diff))}` : null}
            badge={<Badge label={de.sourceLabel} color="#7c3aed" bg="#ede9fe" />}
          />
        )
      }} />
    </WidgetCard>
  )
}

export function PaymentsCard({ payments, nav }) {
  return (
    <WidgetCard icon="💳" title="Poslední přijaté platby" onOpen={() => nav('/finance')}>
      <List rows={payments} empty="Žádné přijaté platby" render={p => (
        <Row key={p.id} onClick={() => nav(p.booking_id ? `/rezervace/${p.booking_id}` : '/e-shop')}
          title={p.customer_name || (p.order_id ? 'E-shop objednávka' : 'Zákazník')}
          sub={`${p.number || '—'} · ${fmtD(p.issue_date || p.created_at)}`}
          right={fmtKc(p.total)}
          badge={<Badge label={p.order_id ? 'E-shop' : 'Rezervace'} color={p.order_id ? '#7c3aed' : '#0891b2'} bg={p.order_id ? '#ede9fe' : '#cffafe'} />}
        />
      )} />
    </WidgetCard>
  )
}

export function ShopOrdersCard({ orders, nav }) {
  return (
    <WidgetCard icon="🛒" title="E-shop — poslední nákupy" onOpen={() => nav('/e-shop')}>
      <List rows={orders} empty="Žádné objednávky" render={o => (
        <Row key={o.id} onClick={() => nav('/e-shop')}
          title={o.customer_name || 'Zákazník'}
          sub={`${o.order_number || '—'} · ${fmtDT(o.created_at)}`}
          right={fmtKc(o.total)}
          badge={<Badge label={`${SHOP_STATUS_LABELS[o.status] || o.status}${o.payment_status === 'paid' ? ' · zaplaceno' : ''}`}
            color={o.payment_status === 'paid' ? '#1a8a18' : '#92400e'} bg={o.payment_status === 'paid' ? '#dcfce7' : '#fef3c7'} />}
        />
      )} />
    </WidgetCard>
  )
}

export function ServiceCard({ logs, inServiceCount, nav }) {
  return (
    <WidgetCard icon="🔧" title={`Servis — stav a průběh (${inServiceCount ?? '—'} motorek v servisu)`} onOpen={() => nav('/servis')}>
      <List rows={logs} empty="Žádný otevřený servis" render={l => {
        const st = SERVICE_STATUS[l.status] || { label: l.status || '—', color: '#6b7280', bg: '#f3f4f6' }
        return (
          <Row key={l.id} onClick={() => nav('/servis')}
            title={<>{l.is_urgent ? '🚨 ' : ''}{l.motorcycle_name || 'Motorka'}</>}
            sub={`${l.description || l.service_type || 'Servis'} · ${fmtD(l.service_date)}${l.scheduled_date && l.scheduled_date !== l.service_date ? ` – ${fmtD(l.scheduled_date)}` : ''}`}
            badge={<Badge label={st.label} color={st.color} bg={st.bg} />}
          />
        )
      }} />
    </WidgetCard>
  )
}

export function StkCard({ stkExpiring, nav }) {
  return (
    <WidgetCard icon="🏛️" title="Blížící se STK" onOpen={() => nav('/servis?tab=stk')}>
      {!stkExpiring ? <NotLoaded /> : stkExpiring.length > 0 ? stkExpiring.slice(0, 4).map(m => {
        const days = Math.ceil((new Date(m.stk_valid_until) - new Date()) / 86400000)
        return (
          <div key={m.id} onClick={() => nav(`/flotila/${m.id}`)} className="flex items-center text-sm mb-1 cursor-pointer hover:brightness-95 max-lg:min-h-[40px]"
            style={{ padding: '6px 10px', background: days < 0 ? '#fee2e2' : '#fef3c7', borderRadius: 8 }}>
            <span className="font-bold" style={{ color: '#0f1a14' }}>{m.model}</span>
            <span className="ml-2 font-mono text-sm max-lg:whitespace-nowrap" style={{ color: '#1a2e22' }}>{m.spz}</span>
            <span className="ml-auto font-bold max-lg:whitespace-nowrap max-lg:pl-2" style={{ color: days < 0 ? '#dc2626' : '#b45309' }}>
              {days < 0 ? `${Math.abs(days)} dní po` : `za ${days} dní`}
            </span>
          </div>
        )
      }) : <div className="text-sm font-medium" style={{ color: '#1a8a18' }}>✅ V nejbližších 30 dnech žádná STK nevyprší</div>}
    </WidgetCard>
  )
}

export function EmailsCard({ emails, nav }) {
  return (
    <WidgetCard icon="📧" title="Odeslané e-maily" onOpen={() => nav('/dokumenty')}>
      <List rows={emails} empty="Žádné odeslané e-maily" render={e => (
        <Row key={e.id} onClick={() => nav('/dokumenty')}
          title={e.subject || e.template_slug || '—'}
          sub={`${e.recipient_email || '—'} · ${fmtDT(e.created_at)}`}
          badge={<span className="text-sm font-extrabold" style={{ color: EMAIL_STATUS[e.status]?.color || '#6b7280' }}>{EMAIL_STATUS[e.status]?.label || e.status}</span>}
        />
      )} />
    </WidgetCard>
  )
}

export function FinanceCard({ finance, nav }) {
  const ok = v => v == null || v >= 0
  const cells = [['Příjmy', finance.revenue, '#1a8a18', '#dcfce7'], ['Výdaje', finance.expense, '#dc2626', '#fee2e2'],
    ['Zisk', finance.profit, ok(finance.profit) ? '#1a8a18' : '#dc2626', ok(finance.profit) ? '#f0fdf4' : '#fef2f2'], ['Neuhrazené zálohy', finance.unpaid, '#b45309', '#fef3c7']]
  return (
    <WidgetCard icon="💰" title="Finance — měsíční přehled" onOpen={() => nav('/finance')}>
      <div className="grid grid-cols-2 gap-3" title={REVENUE_HINT}>
        {cells.map(([label, v, color, bg]) => (
          <div key={label} className="rounded-lg" style={{ padding: '10px 14px', background: bg }}>
            <div className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>{label}</div>
            <div className="text-lg font-extrabold" style={{ color }}>{czk(v)}</div>
          </div>
        ))}
      </div>
    </WidgetCard>
  )
}

export function DocsCard({ docs, nav }) {
  return (
    <WidgetCard icon="📄" title="Vystavené dokumenty" onOpen={() => nav('/dokumenty')}>
      <List rows={docs} empty="Žádné dokumenty" render={d => (
        <Row key={d.id} onClick={() => nav(d.booking_id ? `/rezervace/${d.booking_id}` : '/dokumenty')}
          title={`${d.number || '—'} · ${d.customer_name || 'Zákazník'}`}
          sub={fmtD(d.issue_date || d.created_at)}
          right={fmtKc(d.total)}
          badge={<Badge label={INVOICE_TYPE_LABELS[d.type] || d.type} color="#0891b2" bg="#cffafe" />}
        />
      )} />
    </WidgetCard>
  )
}

export function VisitorsCard({ visitors, nav }) {
  const day = (label, d, color) => (
    <div><div className="text-sm font-medium" style={{ color: '#1a2e22' }}>{label}</div>
      <span className="text-xl font-black" style={{ color }}>{d.visitors.toLocaleString('cs-CZ')}</span>
      <span className="text-sm font-medium ml-1.5" style={{ color: '#1a2e22' }}>návštěvníků, {d.views.toLocaleString('cs-CZ')} stránek</span></div>
  )
  return (
    <WidgetCard icon="🌍" title="Návštěvnost webu" onOpen={() => nav('/analyza?tab=navstevnost')}>
      {!visitors ? <NotLoaded /> : (
        <>
          <div className="flex gap-5 mb-2 max-lg:flex-wrap max-lg:gap-y-1">{day('Dnes', visitors.today, '#1a8a18')}{day('Včera', visitors.yesterday, '#3b82f6')}</div>
          <MiniChart data={visitors.days} color="#3b82f6" height={42} />
          <div className="text-xs mt-1" style={{ color: '#6b7280' }}>Skuteční lidé po dnech, posledních 7 dní.</div>
        </>
      )}
    </WidgetCard>
  )
}

export function AiConvCard({ ai, nav }) {
  return (
    <WidgetCard icon="🤖" title="AI konverzace na webu (7 dní)" onOpen={() => nav('/analyza?tab=appka&pohled=konverzace')}>
      {!ai ? <NotLoaded /> : (
        <div className="flex gap-5 max-lg:flex-wrap max-lg:gap-y-1">
          <div><span className="text-xl font-black" style={{ color: '#7c3aed' }}>{ai.total}</span>
            <span className="text-sm font-medium ml-1.5" style={{ color: '#1a2e22' }}>konverzací</span></div>
          <div><span className="text-xl font-black" style={{ color: '#1a8a18' }}>{ai.bookings}</span>
            <span className="text-sm font-medium ml-1.5" style={{ color: '#1a2e22' }}>vedlo k rezervaci</span></div>
        </div>
      )}
    </WidgetCard>
  )
}

export function MessagesCard({ messages, unread, nav }) {
  return (
    <WidgetCard icon="💬" title={`Aktuální zprávy${unread > 0 ? ` (${unread} nepřečtených)` : ''}`} onOpen={() => nav('/zpravy')}>
      <List rows={messages} empty="Žádné zprávy od zákazníků" render={m => (
        <Row key={m.id} onClick={() => nav('/zpravy')}
          title={(m.content || '').slice(0, 70) || '—'}
          sub={fmtDT(m.created_at)}
          badge={!m.read_at && <Badge label="Nové" color="#7c3aed" bg="#ede9fe" />}
        />
      )} />
    </WidgetCard>
  )
}

export function SosCard({ sosList, sosCritical, nav }) {
  return (
    <WidgetCard icon="🚨" title="SOS incidenty" onOpen={() => nav('/sos')}>
      {!sosList ? <NotLoaded /> : sosList.length === 0 ? (
        <div className="text-sm font-medium" style={{ color: '#1a8a18' }}>Žádné aktivní incidenty</div>
      ) : (
        <>
          {sosCritical > 0 && (
            <div className="text-sm font-extrabold uppercase tracking-wide mb-1.5 animate-pulse" style={{ color: '#dc2626' }}>
              {sosCritical} kritických!
            </div>
          )}
          {sosList.slice(0, 4).map(s => (
            <Row key={s.id} onClick={() => nav('/sos')}
              title={s.title || s.type || 'Incident'}
              sub={fmtDT(s.created_at)}
              badge={<Badge label={SEVERITY_MAP[s.severity]?.label || s.severity || '—'} color={['critical', 'high'].includes(s.severity) ? '#dc2626' : '#b45309'}
                bg={['critical', 'high'].includes(s.severity) ? '#fee2e2' : '#fef3c7'} />}
            />
          ))}
        </>
      )}
    </WidgetCard>
  )
}
