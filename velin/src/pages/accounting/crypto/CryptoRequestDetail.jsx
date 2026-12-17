import { useState, useEffect } from 'react'
import Modal from '../../../components/ui/Modal'
import { loadRequest, loadRequestTransactions, loadTarget } from './cryptoApi'
import { KIND, addrUrl, assetOf, errorText, fmtCrypto, fmtCzk, fmtDateTime, fmtRate, reasonText, reqStatusOf, shortTx, txStatusText, txUrl } from './cryptoFormat'
import { hardeningAvailable, resolveNew, reviewActionKnown } from './cryptoHardening'
import CryptoNoteDialog from './CryptoNoteDialog'
import Button from '../../../components/ui/Button'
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
  const [hard, setHard] = useState(false)
  const [ask, setAsk] = useState(false)
  const [msg, setMsg] = useState(null)
  const [rev, setRev] = useState(0)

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
  }, [id, rev])
  useEffect(() => { let on = true; hardeningAvailable().then(v => { if (on) setHard(v) }); return () => { on = false } }, [])

  // „Zachyceno“ déle než hodinu a pořád nepotvrzeno → obsluha si platbu může vzít k rozhodnutí (jen když to server umí).
  const stuck = q && q.status === 'detected' && q.detected_at && Date.now() - Date.parse(q.detected_at) > 3600000
  async function toReview(note) {
    const r = await resolveNew(q.id, 'to_review', note, ['detected'])
    if (!r.ok && !r.missing) return { ok: false, text: errorText(r.code) }
    setAsk(false)
    setMsg(r.ok ? 'Platba předána k rozhodnutí — najdete ji v záložce K vyřešení.' : 'Tuto akci server zatím neumí — bude dostupná po nasazení úprav krypto plateb.')
    setRev(v => v + 1)
    return { ok: true }
  }

  const a = q ? assetOf(q.asset) : null
  const who = target?.row ? (target.row.customer_name || target.row.profiles?.full_name || target.row.profiles?.email || target.row.customer_email || '') : ''
  return (
    <>
    <Modal open onClose={onClose} title="Platba kryptoměnou" wide stickyHeader>
      {err ? <p style={{ color: '#dc2626' }}>{err}</p> : !q ? <Spinner /> : (
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-3"><Pill s={reqStatusOf(q.status)} />{q.reason && <span style={{ fontSize: 13, color: '#b45309', fontWeight: 700 }}>{reasonText(q.reason)}</span>}</div>
          <Row label="Co se platí">{KIND[q.kind] || q.kind}{q.change_kind ? ` (${q.change_kind})` : ''} · <TargetLink bookingId={q.booking_id} orderId={q.order_id} />{who ? ` · ${who}` : ''}</Row>
          <Row label="Mince a síť">{a.name} · {a.net} · {q.match_mode === 'address' ? 'vlastní adresa pro platbu' : 'pevná adresa + jedinečná částka'}</Row>
          <Row label="Adresa"><span className="font-mono">{q.address}</span> <CopyBtn value={q.address} /> <ExtLink href={addrUrl(q.asset, q.address)}>prohlížeč sítě ↗</ExtLink></Row>
          <Row label="Očekáváno">{fmtCrypto(q.amount_crypto, q.asset)} = {fmtCzk(q.amount_czk)} (kurz {fmtRate(q.rate_czk)} / {a.sym})</Row>
          <Row label="Přijato">{fmtCrypto(q.received_crypto, q.asset)}{q.confirmations != null ? ` · potvrzení ${q.confirmations} / ${q.min_confirmations}` : ''}</Row>
          {Number(q.pending_crypto) > 0 && (
            <Row label="Na cestě"><span data-crypto-pending><b>{fmtCrypto(q.pending_crypto, q.asset)}</b> — převod je v síti vidět, ale ještě není potvrzený. Do přijaté částky se započítá až po potvrzení; kdyby ze sítě zmizel, nepočítá se.</span></Row>
          )}
          <Row label="Vytvořeno / platnost">{fmtDateTime(q.created_at)} → {fmtDateTime(q.expires_at)}{q.source ? ` · ${q.source}` : ''}</Row>
          {q.detected_at && <Row label="Zachyceno">{fmtDateTime(q.detected_at)}</Row>}
          {q.paid_at && <Row label="Zaplaceno">{fmtDateTime(q.paid_at)}</Row>}
          {q.followup === 'overpaid' && <Row label="Přeplatek">{q.followup_done_at ? `vyřízeno ${fmtDateTime(q.followup_done_at)}` : 'k rozhodnutí obsluhy (Finance → Krypto → K vyřešení)'}</Row>}
          {q.note && <Row label="Poznámky">{q.note}</Row>}
          {stuck && hard && reviewActionKnown('to_review') && (
            <div className="mt-3"><Button small onClick={() => setAsk(true)}>Předat k rozhodnutí obsluhy</Button>
              <span className="ml-2" style={{ fontSize: 12, color: '#4a6357' }}>Platba je zachycená déle než hodinu a síť ji stále nepotvrdila.</span></div>
          )}
          {msg && <div className="mt-2" style={{ fontSize: 13, fontWeight: 700, color: '#1a2e22' }}>{msg}</div>}
          <div className="mt-4 mb-2 text-xs font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Převody ({txs.length})</div>
          {txs.length === 0 ? <p style={{ fontSize: 13, color: '#4a6357' }}>Zatím žádný převod.</p> : txs.map(t => (
            <div key={t.id} className="p-2 mb-1.5 rounded-btn" data-crypto-tx={t.status} style={{ background: '#f8fbfa', border: '1px solid #e3efe9', fontSize: 13, opacity: t.status === 'dropped' ? 0.75 : 1 }}>
              <b style={t.status === 'dropped' ? { textDecoration: 'line-through' } : undefined}>{fmtCrypto(t.amount, t.asset)}</b> · potvrzení {t.confirmations} · {fmtDateTime(t.block_time || t.first_seen_at)} · <ExtLink href={txUrl(t.asset, t.txid)}><span className="font-mono">{shortTx(t.txid)}</span> ↗</ExtLink>
              {t.status !== 'matched' && <span style={{ color: '#b45309', fontWeight: 700 }}> · {txStatusText(t.status)}</span>}
              {t.status === 'dropped' && <div style={{ color: '#b45309' }}>Převod se v síti přestal ukazovat dřív, než byl potvrzen (odesílatel ho nahradil nebo zahodil) — do přijaté částky se nepočítá. Objeví-li se znovu, započítá se sám.</div>}
              {t.credit_amount != null && <div style={{ color: '#4a6357' }}>Převod v jiné minci — platbě připsáno {fmtCrypto(t.credit_amount, q.asset)}.</div>}
              {t.note && <div style={{ color: '#4a6357' }}>{t.note}</div>}
            </div>
          ))}
        </div>
      )}
    </Modal>
    {ask && <CryptoNoteDialog title="Předat k rozhodnutí obsluhy" text="Platba se přesune do záložky K vyřešení, kde ji můžete přijmout, zpracovat znovu nebo vrátit." confirmLabel="Předat" required onConfirm={toReview} onClose={() => setAsk(false)} />}
    </>
  )
}
