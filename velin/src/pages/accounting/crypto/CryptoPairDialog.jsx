import { useState, useEffect } from 'react'
import Modal from '../../../components/ui/Modal'
import Button from '../../../components/ui/Button'
import { pairCandidates, pairTransaction, processRequest } from './cryptoApi'
import { KIND, errorText, fmtCrypto, fmtCzk, fmtDateTime, reqStatusOf, shortTx } from './cryptoFormat'
import { Pill, Spinner, TargetLink, inputCls, inputStyle } from './cryptoUi'

// Ruční spárování nespárovaného převodu s požadavkem téže mince (návrh = nejbližší částka a čas).
// Po spárování potvrdí cíl edge crypto-sync (akce process) stejnými rutinami jako automatika.
export default function CryptoPairDialog({ tx, onClose, onDone }) {
  const [rows, setRows] = useState(null)
  const [pick, setPick] = useState(null)
  const [accept, setAccept] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  useEffect(() => {
    let on = true
    pairCandidates(tx).then(r => { if (on) setRows(r.ok ? r.rows : []) })
    return () => { on = false }
  }, [tx])

  const sel = rows?.find(r => r.id === pick)
  const lower = sel && Number(tx.amount) < Number(sel.amount_crypto)

  async function go() {
    if (!sel) return
    setBusy(true); setErr(null)
    const r = await pairTransaction(tx.id, sel.id, accept, note)
    if (!r.ok) { setBusy(false); setErr(errorText(r.code)); return }
    let text = 'Převod spárován.'
    if (r.data?.ready) {
      const p = await processRequest(sel.id)
      text = p.ok ? 'Převod spárován a platba potvrzena.' : p.missing
        ? 'Převod spárován — potvrzení provede automatická synchronizace (serverová část zatím nezná ruční spuštění).'
        : 'Převod spárován, ale potvrzení cíle selhalo — zkuste „Synchronizovat teď“.'
    } else if (r.data?.status === 'review') text = 'Převod spárován — platba dál čeká na rozhodnutí (nižší částka).'
    else text = 'Převod spárován — čeká na dostatek potvrzení sítě.'
    setBusy(false)
    onDone(text)
  }

  return (
    <Modal open onClose={busy ? () => {} : onClose} title="Spárovat převod s platbou" wide stickyHeader>
      <p className="mb-3" style={{ fontSize: 13 }}>
        Převod <b>{fmtCrypto(tx.amount, tx.asset)}</b> ze {fmtDateTime(tx.block_time || tx.first_seen_at)} · <span className="font-mono">{shortTx(tx.txid)}</span>
      </p>
      {!rows ? <Spinner /> : rows.length === 0 ? <p style={{ fontSize: 13, color: '#4a6357' }}>Žádná nezaplacená platba této mince — převod můžete ignorovat (s poznámkou).</p> : (
        <div className="mb-3" style={{ maxHeight: 320, overflow: 'auto' }}>
          {rows.map(q => (
            <label key={q.id} className="flex items-start gap-2 p-2 mb-1 rounded-btn cursor-pointer" style={{ background: pick === q.id ? '#e8fde8' : '#f8fbfa', border: '1px solid #e3efe9', fontSize: 13 }}>
              <input type="radio" checked={pick === q.id} onChange={() => setPick(q.id)} className="mt-1 accent-[#1a8a18]" />
              <div className="min-w-0">
                <b>{fmtCrypto(q.amount_crypto, q.asset)}</b> ({fmtCzk(q.amount_czk)}) · {KIND[q.kind] || q.kind} · <Pill s={reqStatusOf(q.status)} />
                <div style={{ color: '#4a6357' }}>vytvořeno {fmtDateTime(q.created_at)} · <TargetLink bookingId={q.booking_id} orderId={q.order_id} /></div>
              </div>
            </label>
          ))}
        </div>
      )}
      {lower && (
        <label className="flex items-center gap-2 mb-2" style={{ fontSize: 13, color: '#b45309', fontWeight: 700 }}>
          <input type="checkbox" checked={accept} onChange={e => setAccept(e.target.checked)} className="accent-[#1a8a18]" />
          Převod je nižší než očekávaná částka — přesto ho přijmout jako plnou platbu
        </label>
      )}
      <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={500} placeholder="Poznámka (nepovinná)" className={inputCls} style={inputStyle} />
      {err && <div className="mt-2" style={{ color: '#dc2626', fontSize: 13, fontWeight: 700 }}>{err}</div>}
      <div className="flex justify-end gap-2 mt-4">
        <Button onClick={onClose} disabled={busy}>Zpět</Button>
        <Button green onClick={go} disabled={busy || !sel}>{busy ? 'Páruji…' : 'Spárovat'}</Button>
      </div>
    </Modal>
  )
}
