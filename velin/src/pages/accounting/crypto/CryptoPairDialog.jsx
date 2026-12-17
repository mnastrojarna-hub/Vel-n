import { useState, useEffect } from 'react'
import Modal from '../../../components/ui/Modal'
import Button from '../../../components/ui/Button'
import { pairCandidates, pairTransaction, processRequest } from './cryptoApi'
import { pairCandidatesOther, pairCross, pairCrossAvailable } from './cryptoHardening'
import { KIND, errorText, fmtCrypto, fmtCzk, fmtDateTime, reqStatusOf, shortTx } from './cryptoFormat'
import { Pill, Spinner, TargetLink, inputCls, inputStyle } from './cryptoUi'

// Ruční spárování nespárovaného převodu s požadavkem téže mince (návrh = nejbližší částka a čas).
// Po spárování potvrdí cíl edge crypto-sync (akce process) stejnými rutinami jako automatika.
// Umí-li to server (admin_crypto_pair_cross), jde převod připsat i platbě v JINÉ minci — server nejdřív vrátí
// přepočet (nic neuloží) a obsluha ho musí výslovně potvrdit.
export default function CryptoPairDialog({ tx, onClose, onDone, onOpenRequest }) {
  const [rows, setRows] = useState(null)
  const [pick, setPick] = useState(null)
  const [accept, setAccept] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [crossOk, setCrossOk] = useState(false)
  const [other, setOther] = useState(false)
  const [quote, setQuote] = useState(null) // přepočet od serveru pro vybranou platbu v jiné minci

  useEffect(() => { let on = true; pairCrossAvailable().then(v => { if (on) setCrossOk(v) }); return () => { on = false } }, [])
  useEffect(() => {
    let on = true
    setRows(null); setPick(null); setQuote(null); setErr(null)
    ;(other ? pairCandidatesOther(tx) : pairCandidates(tx)).then(r => { if (on) setRows(r.ok ? r.rows : []) })
    return () => { on = false }
  }, [tx, other])

  const sel = rows?.find(r => r.id === pick)
  // jiná mince než převod — nebo to tak vidí server (asset_mismatch s nabídkou přepočtu i mimo přepínač)
  const cross = !!sel && (sel.asset !== tx.asset || !!quote)
  const lower = sel && !cross && Number(tx.amount) < Number(sel.amount_crypto)
  const lowerCross = cross && quote && Number(quote.credit_amount) < Number(sel.amount_crypto)

  async function go() {
    if (!sel || busy) return
    setBusy(true); setErr(null)
    if (cross && !quote) {
      // první krok: server jen spočítá přepočet dnešním kurzem (asset_mismatch + credit_amount), nic neukládá
      const q = await pairTransaction(tx.id, sel.id, false, note)
      setBusy(false)
      if (!q.ok && q.code === 'asset_mismatch' && q.data?.confirm_with && q.data.credit_amount != null) { setQuote(q.data); return }
      setErr(q.ok ? 'Server převod spároval bez přepočtu — obnovte stránku a zkontrolujte platbu.' : errorText(q.code === 'asset_mismatch' ? 'rate_stale' : q.code))
      return
    }
    const r = cross ? await pairCross(tx.id, sel.id, accept, note) : await pairTransaction(tx.id, sel.id, accept, note)
    // server vidí převod v jiné minci než platbu → nic neuložil a nabízí přepočet: ukázat ho a nechat obsluhu potvrdit
    if (!r.ok && !cross && r.code === 'asset_mismatch' && r.data?.confirm_with && r.data.credit_amount != null) { setBusy(false); setQuote(r.data); return }
    if (!r.ok && r.code === 'other_request_has_money' && r.data?.other_request_id && onOpenRequest) {
      const other = r.data.other_request_id
      setBusy(false)
      setErr(<>{errorText(r.code)} <button type="button" onClick={() => onOpenRequest(other)} className="underline cursor-pointer" style={{ background: 'none', border: 'none', padding: 0, color: '#2563eb', fontWeight: 800 }}>Otevřít tu platbu ↗</button></>)
      return
    }
    // kurz mezi výpočtem a potvrzením zestárl → přepočet zahodit, obsluha ho po synchronizaci spočítá znovu
    if (!r.ok && cross && r.code === 'rate_stale') { setBusy(false); setQuote(null); setErr(errorText(r.code)); return }
    if (!r.ok) { setBusy(false); setErr(errorText(r.code)); return }
    let text = 'Převod spárován.'
    if (r.data?.ready) {
      const p = await processRequest(sel.id)
      text = p.ok ? 'Převod spárován a platba potvrzena.' : p.missing
        ? 'Převod spárován — potvrzení provede automatická synchronizace (serverová část zatím nezná ruční spuštění).'
        : 'Převod spárován, ale potvrzení cíle selhalo — zkuste „Synchronizovat teď“.'
    } else if (r.data?.status === 'review') text = 'Převod spárován — platba dál čeká na rozhodnutí v záložce K vyřešení.'
    else text = 'Převod spárován — čeká na dostatek potvrzení sítě.'
    setBusy(false)
    onDone(text)
  }

  return (
    <Modal open onClose={busy ? () => {} : onClose} title="Spárovat převod s platbou" wide stickyHeader>
      <p className="mb-3" style={{ fontSize: 13 }}>
        Převod <b>{fmtCrypto(tx.amount, tx.asset)}</b> ze {fmtDateTime(tx.block_time || tx.first_seen_at)} · <span className="font-mono">{shortTx(tx.txid)}</span>
      </p>
      {!rows ? <Spinner /> : rows.length === 0 ? <p className="mb-3" style={{ fontSize: 13, color: '#4a6357' }}>{other ? 'Žádná nezaplacená platba v jiné minci.' : 'Žádná nezaplacená platba této mince — převod můžete ignorovat (s poznámkou).'}</p> : (
        <div className="mb-3" style={{ maxHeight: 320, overflow: 'auto' }}>
          {rows.map(q => (
            <label key={q.id} className="flex items-start gap-2 p-2 mb-1 rounded-btn cursor-pointer" style={{ background: pick === q.id ? '#e8fde8' : '#f8fbfa', border: '1px solid #e3efe9', fontSize: 13 }}>
              <input type="radio" checked={pick === q.id} disabled={busy} onChange={() => { setPick(q.id); setQuote(null); setAccept(false); setErr(null) }} className="mt-1 accent-[#1a8a18]" />
              <div className="min-w-0">
                <b>{fmtCrypto(q.amount_crypto, q.asset)}</b> ({fmtCzk(q.amount_czk)}) · {KIND[q.kind] || q.kind} · <Pill s={reqStatusOf(q.status)} />
                <div style={{ color: '#4a6357' }}>vytvořeno {fmtDateTime(q.created_at)} · <TargetLink bookingId={q.booking_id} orderId={q.order_id} /></div>
              </div>
            </label>
          ))}
        </div>
      )}
      {crossOk && (
        <label className="flex items-center gap-2 mb-2" style={{ fontSize: 13 }}>
          <input type="checkbox" checked={other} disabled={busy} onChange={e => setOther(e.target.checked)} className="accent-[#1a8a18]" />
          Zákazník zaplatil jinou mincí, než si vybral — ukázat platby v jiných mincích
        </label>
      )}
      {cross && quote && (
        <div className="p-2 mb-2 rounded-btn" style={{ background: '#fef3c7', border: '1px solid #fcd34d', fontSize: 13, color: '#92400e', lineHeight: 1.5 }} data-pair-cross="quote">
          Převod <b>{fmtCrypto(tx.amount, tx.asset)}</b> má dnešním kurzem hodnotu <b>{fmtCzk(quote.value_czk)}</b> a platbě se připíše jako <b>{fmtCrypto(quote.credit_amount, sel.asset)}</b> (očekáváno {fmtCrypto(sel.amount_crypto, sel.asset)}).
          Pokračováním přepočet potvrzujete.
        </div>
      )}
      {(lower || lowerCross) && (
        <label className="flex items-center gap-2 mb-2" style={{ fontSize: 13, color: '#b45309', fontWeight: 700 }}>
          <input type="checkbox" checked={accept} onChange={e => setAccept(e.target.checked)} className="accent-[#1a8a18]" />
          {lowerCross ? 'Připsaná částka je nižší než očekávaná' : 'Převod je nižší než očekávaná částka'} — přesto ho přijmout jako plnou platbu
        </label>
      )}
      <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={500} placeholder="Poznámka (nepovinná)" className={inputCls} style={inputStyle} />
      {err && <div className="mt-2" style={{ color: '#dc2626', fontSize: 13, fontWeight: 700 }}>{err}</div>}
      <div className="flex justify-end gap-2 mt-4">
        <Button onClick={onClose} disabled={busy}>Zpět</Button>
        <Button green onClick={go} disabled={busy || !sel}>{busy ? 'Pracuji…' : cross ? (quote ? 'Potvrdit přepočet a spárovat' : 'Spočítat přepočet') : 'Spárovat'}</Button>
      </div>
    </Modal>
  )
}
