import { useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import { Empty } from '../../components/ui/States'
import { dateTimeText } from '../../lib/format'
import { Chip, ACCESSORIES_LABEL, doorLabel, doorEventLabel, isProtocolEvent, isInfoDenied } from '../BranchRpiUi'
import Group from './Group'

// ─── Provoz: Log otevření (branch_door_events) a Hlášení jednotky (kiosk_logs) ───
const ROW = 'flex items-center gap-2 p-2 rounded-lg text-sm flex-wrap lg:flex-nowrap'
const ROW_STYLE = { background: '#f8fcfa', border: '1px solid #d4e8e0' }
const KIND = { motorcycle: 'Motorka', accessories: ACCESSORIES_LABEL, service: 'Servis' }
const LEVEL = { info: ['Informace', 'gray'], warn: ['Upozornění', 'amber'], error: ['Chyba', 'red'], crash: ['Pád programu', 'red'] }
const FIRST = 8

/** Prvních 8 řádků + tlačítko „Ukázat všech N“. */
function Rows({ items, render }) {
  const [all, setAll] = useState(false)
  return (
    <>
      <div className="space-y-1">{(all ? items : items.slice(0, FIRST)).map(render)}</div>
      {items.length > FIRST && <div className="mt-2"><Button small onClick={() => setAll(a => !a)}>{all ? 'Ukázat méně' : `Ukázat všech ${items.length}`}</Button></div>}
    </>
  )
}

export function OpenLog({ events, doors, devices }) {
  const doorMap = Object.fromEntries(doors.map(d => [d.id, d]))
  const devMap = devices.length > 1 ? Object.fromEntries(devices.map(d => [d.id, d])) : {}
  return (
    <Group title="Log otevření" hint="Posledních 30 událostí: kdo si kódem otevřel, servisní otevření, podpis protokolu, dveře otevřené bez kódu.">
      {events.length === 0 ? <Empty compact>Zatím si tu nikdo neotevřel.</Empty> : (
        <Rows items={events} render={e => {
          // Zobrazení protokolu není otevření kóje — modře, ať se neplete s odemčením
          const proto = isProtocolEvent(e), info = isInfoDenied(e), label = doorEventLabel(e)
          return (
            <div key={e.id} className={ROW} style={ROW_STYLE}>
              <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, flexShrink: 0, background: proto ? '#2563eb' : e.success ? '#1a8a18' : info ? '#d97706' : '#dc2626' }} />
              <span className="font-bold" style={{ color: '#0f1a14' }}>{doorLabel(doorMap[e.door_id])}</span>
              <Chip>{KIND[e.kind] || e.kind || '—'}</Chip>
              {label && <span className="text-[13px]" style={{ color: proto ? '#2563eb' : '#1a2e22' }}>{proto ? '📝 ' : ''}{label}</span>}
              {e.booking_id && <Link to={`/rezervace/${e.booking_id}`} className="text-[12px] underline" style={{ color: '#2563eb' }}>#{String(e.booking_id).slice(-8).toUpperCase()}</Link>}
              {devMap[e.device_id]?.name && <span className="text-[12px]" style={{ color: '#6b8c7a' }}>{devMap[e.device_id].name}</span>}
              {!e.success && !info && <span className="text-[12px] font-bold" style={{ color: '#dc2626' }}>neúspěch</span>}
              <span className="ml-auto text-[12px] whitespace-nowrap" style={{ color: '#6b8c7a' }}>{dateTimeText(e.created_at)}</span>
            </div>
          )
        }} />
      )}
    </Group>
  )
}

export const errorsLast24h = logs => logs.filter(l => (l.level === 'error' || l.level === 'crash') && Date.now() - new Date(l.created_at).getTime() < 24 * 3600 * 1000).length

export function UnitMessages({ logs, devices }) {
  const devMap = devices.length > 1 ? Object.fromEntries(devices.map(d => [d.id, d])) : {}
  const errors = errorsLast24h(logs)
  return (
    <Group title="Hlášení jednotky" summary={errors > 0 && <Chip tone="red">chyb za 24 hodin: {errors}</Chip>}
      hint="Posledních 40 hlášení: výpadky internetu, zkoušky dveří, aktualizace a chyby.">
      {logs.length === 0 ? <Empty compact>Žádná hlášení — všechno běží bez chyb.</Empty> : (
        <Rows items={logs} render={l => {
          const [name, tone] = LEVEL[l.level] || [l.level, 'gray']
          return (
            <div key={l.id} className={ROW} style={ROW_STYLE}>
              <Chip tone={tone}>{name}</Chip>
              <span style={{ color: '#0f1a14', overflowWrap: 'anywhere', minWidth: 0 }}>{l.message}</span>
              <span className="ml-auto text-[12px] whitespace-nowrap" style={{ color: '#6b8c7a' }}>
                {l.source}{devMap[l.device_id]?.name ? ` · ${devMap[l.device_id].name}` : ''} · {dateTimeText(l.created_at)}
              </span>
            </div>
          )
        }} />
      )}
    </Group>
  )
}
