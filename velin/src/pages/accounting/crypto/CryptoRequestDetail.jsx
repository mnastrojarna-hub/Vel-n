import { useState, useEffect } from 'react'
import Modal from '../../../components/ui/Modal'
import { loadRequest, loadRequestTransactions, loadTarget } from './cryptoApi'
import { KIND, addrUrl, assetOf, fmtCrypto, fmtCzk, fmtDateTime, fmtRate, reasonText, reqStatusOf, shortTx, txUrl } from './cryptoFormat'
import { CopyBtn, ExtLink, Pill, Spinner, TargetLink } from './cryptoUi'

function Row({ label, children }) {
  return (
    <div className="flex flex-wrap gap-x-3 py-1.5" style={{ borderBottom: '1px solid #eef4f0', fontSize: 13 }}>
      <div className="font-extrabold" style={{ color: '#4a6357', minWidth: 150 }}>{label}</div>
      <div className="min-w-0 flex-1" style={{ color: '#0f1a14', overflowWrap: 'anywhere' }}>{children}</div>
    </div>
  )
}

// Detail požadavku na platbu: cíl, očekáváno vs. přijato, kurz, adresa, převody s odkazem do prohlížeče sítě.
export default function CryptoRequestDetail({ id, onClose }) {
  const [q, setQ] = useState(null)
  const [txs, setTxs] = useState([])
  const [target, setTarget] = useState(null)
  const [err, setErr] = useState(null)

  useEffect(() => {
    let on = true
    ;(async () => {
      const r = await loadRequest(id)
      if (!on) return
      if (!r.ok || !r.row) { setErr('Požadavek se nepodařilo načíst.'); return }
      setQ(r.row)
      const [t, tg] = await Promise.all([loadRequestTransactions(id), loadTarget(r.row)])
      if (!on) return
      setTxs(t.ok ? t.rows : [])
      setTarget(tg)
    })()
    return () => { on = false }
  }, [id])

  const a = q ? assetOf(q.asset) : null
  const who = target?.row ? (target.row.customer_name || target.row.profiles?.full_name || target.row.profiles?.email || target.row.customer_email || '') : ''
  return (
    <Modal open onClose={onClose} title="Platba kryptoměnou" wide stickyHeader>
      {err ? <p style={{ color: '#dc2626' }}>{err}</p> : !q ? <Spinner /> : (
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-3"><Pill s={reqStatusOf(q.status)} />{q.reason && <span style={{ fontSize: 13, color: '#b45309', fontWeight: 700 }}>{reasonText(q.reason)}</span>}</div>
          <Row label="Co se platí">{KIND[q.kind] || q.kind}{q.change_kind ? ` (${q.change_kind})` : ''} · <TargetLink bookingId={q.booking_id} orderId={q.order_id} />{who ? ` · ${who}` : ''}</Row>
          <Row label="Mince a síť">{a.name} · {a.net} · {q.match_mode === 'address' ? 'vlastní adresa pro platbu' : 'pevná adresa + jedinečná částka'}</Row>
          <Row label="Adresa"><span className="font-mono">{q.address}</span> <CopyBtn value={q.address} /> <ExtLink href={addrUrl(q.asset, q.address)}>prohlížeč sítě ↗</ExtLink></Row>
          <Row label="Očekáváno">{fmtCrypto(q.amount_crypto, q.asset)} = {fmtCzk(q.amount_czk)} (kurz {fmtRate(q.rate_czk)} / {a.sym})</Row>
          <Row label="Přijato">{fmtCrypto(q.received_crypto, q.asset)}{q.confirmations != null ? ` · potvrzení ${q.confirmations} / ${q.min_confirmations}` : ''}</Row>
          <Row label="Vytvořeno / platnost">{fmtDateTime(q.created_at)} → {fmtDateTime(q.expires_at)}{q.source ? ` · ${q.source}` : ''}</Row>
          {q.detected_at && <Row label="Zachyceno">{fmtDateTime(q.detected_at)}</Row>}
          {q.paid_at && <Row label="Zaplaceno">{fmtDateTime(q.paid_at)}</Row>}
          {q.followup === 'overpaid' && <Row label="Přeplatek">{q.followup_done_at ? `vyřízeno ${fmtDateTime(q.followup_done_at)}` : 'k rozhodnutí obsluhy (Finance → Krypto → K vyřešení)'}</Row>}
          {q.note && <Row label="Poznámky">{q.note}</Row>}
          <div className="mt-4 mb-2 text-xs font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Převody ({txs.length})</div>
          {txs.length === 0 ? <p style={{ fontSize: 13, color: '#4a6357' }}>Zatím žádný převod.</p> : txs.map(t => (
            <div key={t.id} className="p-2 mb-1.5 rounded-btn" style={{ background: '#f8fbfa', border: '1px solid #e3efe9', fontSize: 13 }}>
              <b>{fmtCrypto(t.amount, t.asset)}</b> · potvrzení {t.confirmations} · {fmtDateTime(t.block_time || t.first_seen_at)} · <ExtLink href={txUrl(t.asset, t.txid)}><span className="font-mono">{shortTx(t.txid)}</span> ↗</ExtLink>
              {t.status !== 'matched' && <span style={{ color: '#b45309', fontWeight: 700 }}> · {t.status}</span>}
              {t.note && <div style={{ color: '#4a6357' }}>{t.note}</div>}
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}
