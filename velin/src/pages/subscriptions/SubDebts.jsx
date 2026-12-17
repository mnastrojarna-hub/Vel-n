import { useState, useEffect, useCallback } from 'react'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { Notice, Spinner } from '../accounting/crypto/cryptoUi'
import { listDebts } from './subscriptionApi'
import { DEBT_KIND, DEBT_STATUS, lbl, errText, fmtDate, fmtKc } from './subscriptionFormat'
import { DebtActions } from './SubRowActions'

// Pohledávky: dlužné splátky a zesplatněné zbytky období (vymáhání ručně, P1 §7) — výzva k úhradě, odpis.
// Zaplacení: platbou výzvy (objednávky) — pohledávku uhradí server sám.
export default function SubDebts({ onOpen, tick }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [all, setAll] = useState(false)
  const [own, setOwn] = useState(0)
  const load = useCallback(async () => {
    const r = await listDebts()
    if (r.ok) { setRows(r.data || []); setError(null) } else setError(errText(r))
  }, [])
  useEffect(() => { load() }, [load, tick, own])

  // chyba obnovy (realtime) nesmí zahodit tabulku s otevřeným dialogem — jen upozornění nad ní
  const errBox = error && <Notice tone="bad">Načtení pohledávek se nezdařilo — {error} <button onClick={load} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zkusit znovu</button></Notice>
  if (!rows) return errBox || <Spinner />
  const list = all ? rows : rows.filter(d => d.status === 'open')
  const sum = rows.filter(d => d.status === 'open').reduce((a, d) => a + Number(d.amount || 0), 0)
  return (
    <div className="space-y-3">
      {errBox}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <strong>Otevřeno celkem: {fmtKc(sum)}</strong>
        <label className="flex items-center gap-1.5 font-bold cursor-pointer"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Zobrazit i uhrazené a odepsané</label>
      </div>
      <Table stack="tablet">
        <thead><TRow header><TH>Předplatné</TH><TH>Zákazník</TH><TH>Druh</TH><TH>Částka</TH><TH>Splatnost</TH><TH>Stav</TH><TH>Akce</TH></TRow></thead>
        <tbody>
          {list.map(d => {
            const s = d.subscriptions || {}
            const late = d.status === 'open' && d.due_date && d.due_date < new Date().toISOString().slice(0, 10)
            return (
              <tr key={d.id} style={{ borderBottom: '1px solid #d4e8e0' }}>
                <TD mono><button onClick={() => onOpen(d.subscription_id)} className="cursor-pointer border-none p-0 font-extrabold underline" style={{ background: 'none', color: '#2563eb' }}>{s.number || '—'}</button> {s.plan_name || ''}</TD>
                <TD bold>{s.profiles?.full_name || '—'}<div className="text-xs font-normal" style={{ color: '#6b8c7a' }}>{s.profiles?.email} {s.profiles?.phone}</div></TD>
                <TD>{lbl(DEBT_KIND, d.kind, 'Jiná pohledávka')}</TD>
                <TD bold>{fmtKc(d.amount)}</TD>
                <TD color={late ? '#b91c1c' : undefined}>{fmtDate(d.due_date)}{late ? ' · po splatnosti' : ''}</TD>
                <TD>{lbl(DEBT_STATUS, d.status, 'Jiný stav')}</TD>
                <TD><DebtActions debt={d} onChanged={() => setOwn(x => x + 1)} /></TD>
              </tr>
            )
          })}
          {list.length === 0 && <TRow><TD colSpan={7}>Žádné pohledávky</TD></TRow>}
        </tbody>
      </Table>
    </div>
  )
}
