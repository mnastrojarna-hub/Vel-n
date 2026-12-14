import { useState } from 'react'
import Modal from '../../../components/ui/Modal'
import Button from '../../../components/ui/Button'
import { markRefundSent, setRefundAddress } from './cryptoApi'
import { addressShapeOk, assetOf, errorText, fmtCrypto, txidShapeOk } from './cryptoFormat'
import { sendRefundSentMail } from './cryptoRefundMail'
import { inputCls, inputStyle } from './cryptoUi'

const Label = ({ children }) => <label className="block text-xs font-extrabold uppercase tracking-wide mb-1 mt-3" style={{ color: '#1a2e22' }}>{children}</label>
const Err = ({ children }) => (children ? <div className="mt-2" style={{ color: '#dc2626', fontSize: 13, fontWeight: 700 }}>{children}</div> : null)

/** Obsluha zadá adresu, kterou zákazník sdělil telefonem / e-mailem (dvakrát + kontrola tvaru dle mince). */
export function RefundAddressDialog({ refund, onClose, onDone }) {
  const [a1, setA1] = useState('')
  const [a2, setA2] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const a = assetOf(refund.asset)
  async function go() {
    if (busy) return
    const v = a1.trim()
    if (!addressShapeOk(refund.asset, v)) { setErr(`Adresa nemá tvar adresy ${a.name} v síti ${a.net}.`); return }
    if (v !== a2.trim()) { setErr('Adresy se neshodují — zadejte ji dvakrát stejně.'); return }
    setBusy(true); setErr(null)
    const r = await setRefundAddress(refund.id, v)
    setBusy(false)
    if (!r.ok) { setErr(errorText(r.code)); return }
    onDone('Adresa pro vratku uložena — vratka je připravená k odeslání.')
  }
  return (
    <Modal open onClose={busy ? () => {} : onClose} title="Zadat adresu pro vratku">
      <p style={{ fontSize: 13 }}>Vratka <b>{fmtCrypto(refund.amount_crypto, refund.asset)}</b> — síť <b>{a.net}</b>. Adresu zadejte jen od zákazníka (nikdy „odkud platba přišla“).</p>
      <Label>Adresa</Label>
      <input value={a1} onChange={e => setA1(e.target.value)} autoComplete="off" spellCheck={false} className={`${inputCls} font-mono`} style={inputStyle} />
      <Label>Adresa znovu (kontrola)</Label>
      <input value={a2} onChange={e => setA2(e.target.value)} autoComplete="off" spellCheck={false} className={`${inputCls} font-mono`} style={inputStyle} />
      <Err>{err}</Err>
      <div className="flex justify-end gap-2 mt-4">
        <Button onClick={onClose} disabled={busy}>Zpět</Button>
        <Button green onClick={go} disabled={busy}>{busy ? 'Ukládám…' : 'Uložit adresu'}</Button>
      </div>
    </Modal>
  )
}

/** „Vratka odeslána“: povinné ID transakce → admin_crypto_refund_sent → e-mail zákazníkovi. */
export function RefundSentDialog({ refund, onClose, onDone }) {
  const [txid, setTxid] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  async function go() {
    if (busy) return
    const t = txid.trim()
    if (!txidShapeOk(t)) { setErr('ID transakce nemá správný tvar (zkopírujte ho z peněženky).'); return }
    setBusy(true); setErr(null)
    const r = await markRefundSent(refund.id, t, note.trim())
    if (!r.ok) { setBusy(false); setErr(errorText(r.code)); return }
    // přes edge posílá e-mail server; přímé RPC (starší nasazení) → e-mail pošle Velín
    const m = r.viaEdge ? { sent: r.data?.mailed === true, error: 'server e-mail neodeslal' } : await sendRefundSentMail(refund, t)
    setBusy(false)
    onDone(m.sent ? 'Vratka označena jako odeslaná, zákazník dostal e-mail s ID transakce.'
      : `Vratka označena jako odeslaná. E-mail zákazníkovi se neodeslal (${m.error}) — pošlete mu ID transakce ručně.`, m.sent ? 'ok' : 'warn')
  }
  return (
    <Modal open onClose={busy ? () => {} : onClose} title="Vratka odeslána">
      <p style={{ fontSize: 13 }}>Potvrďte, že jste z peněženky odeslali <b>{fmtCrypto(refund.amount_crypto, refund.asset)}</b> na adresu <span className="font-mono" style={{ overflowWrap: 'anywhere' }}>{refund.address}</span>.</p>
      <Label>ID transakce (povinné)</Label>
      <input value={txid} onChange={e => setTxid(e.target.value)} autoComplete="off" spellCheck={false} className={`${inputCls} font-mono`} style={inputStyle} />
      <Label>Poznámka</Label>
      <input value={note} onChange={e => setNote(e.target.value)} maxLength={500} className={inputCls} style={inputStyle} />
      <Err>{err}</Err>
      <div className="flex justify-end gap-2 mt-4">
        <Button onClick={onClose} disabled={busy}>Zpět</Button>
        <Button green onClick={go} disabled={busy}>{busy ? 'Ukládám…' : 'Vratka odeslána'}</Button>
      </div>
    </Modal>
  )
}
