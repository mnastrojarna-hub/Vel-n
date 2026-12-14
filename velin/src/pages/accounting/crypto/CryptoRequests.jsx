import { useState, useEffect, useRef, useCallback } from 'react'
import { Table, TRow, TH, TD } from '../../../components/ui/Table'
import Pagination from '../../../components/ui/Pagination'
import { TAB_ROW } from '../FinanceAStack'
import { loadRequests } from './cryptoApi'
import { KIND, REQ_FILTERS, assetOf, fmtCrypto, fmtCzk, fmtDateTime, reqStatusOf, shortTx } from './cryptoFormat'
import { Notice, Pill, Spinner, TargetLink, inputStyle } from './cryptoUi'
import CryptoRequestDetail from './CryptoRequestDetail'

const PER_PAGE = 25

// Čekající a přijaté platby kryptoměnou (crypto_payment_requests) — filtr stavů, hledání adresy / ID transakce /
// UUID rezervace či objednávky, detail s převody a odkazy do prohlížeče sítě. Jen přehled.
export default function CryptoRequests({ tick, now }) {
  const [filter, setFilter] = useState('open')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [state, setState] = useState('loading')
  const [openId, setOpenId] = useState(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const my = ++seq.current
    const r = await loadRequests({ filter, search, page, perPage: PER_PAGE })
    if (my !== seq.current) return
    if (r.ok) { setRows(r.rows); setTotal(r.total); setState('ready') }
    else setState(s => (s === 'ready' ? s : r.missing ? 'missing' : 'error'))
  }, [filter, search, page])

  useEffect(() => { const t = setTimeout(load, search ? 350 : 0); return () => clearTimeout(t) }, [load, search])
  useEffect(() => { if (tick) load() }, [tick]) // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'missing') return <Notice>Přehled plateb bude dostupný po nasazení databázové části.</Notice>
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {REQ_FILTERS.map(([k, l]) => (
          <button key={k} onClick={() => { setFilter(k); setPage(1) }} className="rounded-btn text-xs font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[36px]"
            style={{ padding: '5px 12px', border: '1px solid #d4e8e0', background: filter === k ? '#74FB71' : '#f1faf7', color: '#1a2e22' }}>{l}</button>
        ))}
        <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} placeholder="Adresa, ID transakce nebo UUID rezervace…"
          className="rounded-btn text-sm outline-none" style={{ ...inputStyle, width: 300, maxWidth: '100%' }} />
      </div>
      {state === 'loading' ? <Spinner /> : state === 'error' ? <Notice tone="bad">Platby se nepodařilo načíst. <button onClick={load} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zkusit znovu</button></Notice> : (
        <>
          <Table stack="tablet">
            <thead><TRow header><TH>Vytvořeno</TH><TH>Co se platí</TH><TH>Mince</TH><TH>Očekáváno</TH><TH>Přijato</TH><TH>Stav</TH><TH>Platnost</TH></TRow></thead>
            <tbody>
              {rows.map(q => {
                const st = reqStatusOf(q.status)
                const recv = Number(q.received_crypto) || 0
                return (
                  <tr key={q.id} className={`${TAB_ROW} cursor-pointer hover:bg-[#f1faf7]`} style={{ borderBottom: '1px solid #d4e8e0' }} onClick={() => setOpenId(q.id)}>
                    <TD>{fmtDateTime(q.created_at)}</TD>
                    <TD><div className="font-bold">{KIND[q.kind] || q.kind}</div><div onClick={e => e.stopPropagation()}><TargetLink bookingId={q.booking_id} orderId={q.order_id} /></div></TD>
                    <TD>{assetOf(q.asset).name}<div style={{ fontSize: 11, color: '#4a6357' }}>{q.match_mode === 'address' ? 'vlastní adresa' : 'jedinečná částka'}</div></TD>
                    <TD bold style={{ whiteSpace: 'nowrap' }}>{fmtCrypto(q.amount_crypto, q.asset)}<div style={{ fontSize: 11, color: '#4a6357', fontWeight: 500 }}>{fmtCzk(q.amount_czk)}</div></TD>
                    <TD style={{ whiteSpace: 'nowrap', color: recv > 0 && recv < Number(q.amount_crypto) ? '#b45309' : '#0f1a14' }}>
                      {recv > 0 ? fmtCrypto(recv, q.asset) : '—'}
                      {(q.txids || []).length > 0 && <div style={{ fontSize: 11, color: '#4a6357', fontFamily: 'monospace' }}>{shortTx(q.txids[0])}{q.txids.length > 1 ? ` +${q.txids.length - 1}` : ''}</div>}
                    </TD>
                    <TD><Pill s={st} />{q.followup === 'overpaid' && !q.followup_done_at && <div className="mt-1"><Pill s={{ label: 'Přeplatek', color: '#b45309', bg: '#fef3c7' }} /></div>}</TD>
                    <TD style={{ color: ['pending', 'detected'].includes(q.status) && Date.parse(q.expires_at) < now ? '#dc2626' : '#0f1a14' }}>{q.paid_at ? `zaplaceno ${fmtDateTime(q.paid_at)}` : `do ${fmtDateTime(q.expires_at)}`}</TD>
                  </tr>
                )
              })}
              {rows.length === 0 && <tr><TD colSpan={7} label="">Žádné platby v tomto filtru.</TD></tr>}
            </tbody>
          </Table>
          <Pagination page={page} totalPages={Math.ceil(total / PER_PAGE)} onPageChange={setPage} />
        </>
      )}
      {openId && <CryptoRequestDetail id={openId} onClose={() => setOpenId(null)} />}
    </div>
  )
}
