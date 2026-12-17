import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { Notice, Spinner, CopyBtn } from '../accounting/crypto/cryptoUi'
import { listRefunds } from './subscriptionApi'
import { REFUND_REASON, REFUND_STATUS, METHOD, lbl, errText, fmtDT, fmtKc } from './subscriptionFormat'
import { RefundActions } from './SubRowActions'
import { cryptoLink } from '../../lib/financeLinks'
import SubCryptoRefund from './SubCryptoRefund'

// Vratky předplatného (odstoupení do 14 dnů, pozdní / nečekaná platba, obsluha). Karta → Stripe automaticky (edge);
// převod a kryptoměna → obsluha pošle ručně a potvrdí zde. Stejné řádky jsou i v jednotném přehledu vratek (admin_open_refunds).
export default function SubRefunds({ onOpen, tick }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [all, setAll] = useState(false)
  const [own, setOwn] = useState(0)
  const load = useCallback(async () => {
    const r = await listRefunds()
    if (r.ok) { setRows(r.data || []); setError(null) } else setError(errText(r))
  }, [])
  useEffect(() => { load() }, [load, tick, own])

  // chyba obnovy (realtime) nesmí zahodit tabulku s otevřeným dialogem — jen upozornění nad ní
  const errBox = error && <Notice tone="bad">Načtení vratek se nezdařilo — {error} <button onClick={load} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zkusit znovu</button></Notice>
  if (!rows) return errBox || <Spinner />
  const list = all ? rows : rows.filter(r => r.status === 'pending' || r.status === 'failed')
  return (
    <div className="space-y-3">
      {errBox}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span style={{ color: '#475569' }}>Lhůta pro vratku: do 14 dnů (odstoupení). Vratky kryptoměnou se posílají ve stejné minci: zákazník dostane e-mail s odkazem pro zadání adresy a vratka se pak vyřizuje (adresa, množství, ID transakce) ve <Link to={cryptoLink('refunds')} style={{ color: '#2563eb', fontWeight: 700 }}>Finance → Krypto → Vratky ↗</Link>.</span>
        <label className="flex items-center gap-1.5 font-bold cursor-pointer"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Zobrazit i vyřízené</label>
      </div>
      <Table stack="tablet">
        <thead><TRow header><TH>Předplatné</TH><TH>Zákazník</TH><TH>Důvod</TH><TH>Částka</TH><TH>Kam</TH><TH>Stav</TH><TH>Vznik</TH><TH>Akce</TH></TRow></thead>
        <tbody>
          {list.map(r => {
            const s = r.subscriptions || {}
            const overdue = ['pending', 'failed'].includes(r.status) && Date.parse(r.created_at) < Date.now() - 14 * 86400000
            return (
              <tr key={r.id} style={{ borderBottom: '1px solid #d4e8e0', background: overdue ? '#fee2e2' : undefined }}>
                <TD mono><button onClick={() => onOpen(r.subscription_id)} className="cursor-pointer border-none p-0 font-extrabold underline" style={{ background: 'none', color: '#2563eb' }}>{s.number || '—'}</button></TD>
                <TD bold>{s.profiles?.full_name || '—'}<div className="text-xs font-normal" style={{ color: '#6b8c7a' }}>{s.profiles?.email}</div></TD>
                <TD>{lbl(REFUND_REASON, r.reason, 'Jiný důvod')}{r.note ? <div className="text-xs" style={{ color: '#6b8c7a' }}>{r.note}</div> : null}</TD>
                <TD bold>{fmtKc(r.amount)}</TD>
                <TD>{lbl(METHOD, r.method, 'Jiný způsob')}{r.bank_account ? <div className="flex items-center gap-1 font-mono text-xs">{r.bank_account}<CopyBtn value={r.bank_account} /></div> : null}
                  <SubCryptoRefund refund={r} />
                  {r.method === 'bank' && !r.bank_account && <div className="text-xs font-bold" style={{ color: '#b45309' }}>číslo účtu chybí — vyžádejte od zákazníka</div>}</TD>
                <TD>{lbl(REFUND_STATUS, r.status, 'Jiný stav')}{r.sent_at ? ` ${fmtDT(r.sent_at)}` : ''}{overdue ? <div className="text-xs font-bold" style={{ color: '#b91c1c' }}>po lhůtě</div> : null}</TD>
                <TD>{fmtDT(r.created_at)}</TD>
                <TD><RefundActions refund={r} onChanged={() => setOwn(x => x + 1)} /></TD>
              </tr>
            )
          })}
          {list.length === 0 && <TRow><TD colSpan={8}>Žádné vratky k vyřízení</TD></TRow>}
        </tbody>
      </Table>
    </div>
  )
}
