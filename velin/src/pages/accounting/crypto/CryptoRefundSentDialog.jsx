import { useState } from 'react'
import Modal from '../../../components/ui/Modal'
import Button from '../../../components/ui/Button'
import { loadRefundById, markRefundSent } from './cryptoRefundApi'
import { errorText, fmtCrypto, fmtDateTime, txidShapeOk } from './cryptoFormat'
import { sendRefundSentMail } from './cryptoRefundMail'
import { CopyBtn, inputCls, inputStyle } from './cryptoUi'

const Label = ({ children }) => <label className="block text-xs font-extrabold uppercase tracking-wide mb-1 mt-3" style={{ color: '#1a2e22' }}>{children}</label>

/**
 * „Vratka odeslána“: povinné ID transakce + adresa, na kterou obsluha poslala (ta, kterou dialog ukazuje).
 * Zákazník mohl adresu mezitím změnit → server odmítne (address_changed) a vrátí aktuální adresu: dialog ji ukáže
 * a obsluha ji musí výslovně potvrdit. Nikdy se neposílá znovu samo s novou adresou.
 * E-mail zákazníkovi posílá server (mailed / mail_queued); Velín ho posílá jen u staršího nasazení bez něj.
 */
export default function RefundSentDialog({ refund, onClose, onDone, onStale }) {
  const [txid, setTxid] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [addr, setAddr] = useState(refund.address || '')
  const [moved, setMoved] = useState(null) // { at } — zákazník mezitím změnil adresu
  const [agree, setAgree] = useState(false)

  function close() {
    if (busy) return
    if (moved && onStale) onStale() // karta vratky si načte aktuální adresu
    onClose()
  }
  async function go() {
    if (busy) return
    const t = txid.trim()
    if (!addr) { setErr('Vratka nemá adresu — zavřete okno a zadejte ji („Zadat adresu“).'); return }
    if (!txidShapeOk(t)) { setErr(errorText('bad_txid')); return }
    if (moved && !agree) { setErr('Potvrďte zaškrtnutím, že jste vratku poslali na novou adresu.'); return }
    setBusy(true); setErr(null)
    const r = await markRefundSent(refund.id, t, addr, note.trim())
    if (!r.ok && r.code === 'address_changed') {
      const fresh = await loadRefundById(refund.id)
      const row = (fresh.ok && fresh.row) || null
      setAddr((row && row.address) || r.data?.address || '')
      setMoved({ at: (row && row.address_set_at) || r.data?.address_set_at || null })
      setAgree(false); setBusy(false)
      return
    }
    if (!r.ok) { setBusy(false); setErr(errorText(r.code)); return }
    const d = r.data || {}
    const serverMail = d.mailed === true || d.mail_queued === true
    // edge e-mail zkusil sám (mailed:false = nepovedlo se); přímé RPC bez zařazeného e-mailu → pošle ho Velín
    const m = serverMail ? { sent: true } : r.viaEdge ? { sent: false, error: 'server e-mail neodeslal' }
      : await sendRefundSentMail({ ...refund, address: addr }, d.txid || t)
    setBusy(false)
    const rest = d.remainder_open === true ? ' Část vratky ještě zbývá poslat převodem na účet — rezervace proto zůstává ve stavu „Čeká na vrácení“, dokud neodejde i zbytek.' : ''
    onDone((m.sent ? 'Vratka označena jako odeslaná, zákazník dostal e-mail s ID transakce.'
      : `Vratka označena jako odeslaná. E-mail zákazníkovi se neodeslal (${m.error}) — pošlete mu ID transakce ručně.`) + rest, m.sent && !rest ? 'ok' : 'warn')
  }
  return (
    <Modal open onClose={close} title="Vratka odeslána">
      <p style={{ fontSize: 13 }}>Potvrďte, že jste z peněženky odeslali <b>{fmtCrypto(refund.amount_crypto, refund.asset)}</b> na adresu <span className="font-mono" data-refund-sent-address style={{ overflowWrap: 'anywhere' }}>{addr || '—'}</span>.</p>
      {moved && (
        <div className="p-3 mt-3 rounded-btn" data-refund-address-changed style={{ background: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', fontSize: 13, lineHeight: 1.55 }}>
          <b>Zákazník mezitím změnil adresu pro vratku{moved.at ? ` (${fmtDateTime(moved.at)})` : ''} — vratka se zatím NEPOTVRDILA.</b>
          <div className="mt-1">Nová adresa: <span className="font-mono font-bold" style={{ overflowWrap: 'anywhere' }}>{addr || '—'}</span> <CopyBtn value={addr} label="Kopírovat adresu" /></div>
          <div className="mt-1">Ještě jste neposlali? Pošlete na novou adresu a potvrďte znovu. Už jste poslali na původní adresu? Tady nepotvrzujte —
            domluvte se se zákazníkem (původní adresu může zadat znovu on svým odkazem, nebo vy tlačítkem „Změnit adresu“) a potvrďte až potom.</div>
          <label className="flex items-center gap-2 mt-2 font-bold cursor-pointer">
            <input type="checkbox" checked={agree} disabled={busy} onChange={e => { setAgree(e.target.checked); setErr(null) }} className="accent-[#1a8a18]" />
            Vratku jsem odeslal(a) na tuto novou adresu
          </label>
        </div>
      )}
      <Label>ID transakce (povinné)</Label>
      <input value={txid} onChange={e => setTxid(e.target.value)} autoComplete="off" spellCheck={false} className={`${inputCls} font-mono`} style={inputStyle} />
      <Label>Poznámka</Label>
      <input value={note} onChange={e => setNote(e.target.value)} maxLength={500} className={inputCls} style={inputStyle} />
      {err && <div className="mt-2" style={{ color: '#dc2626', fontSize: 13, fontWeight: 700 }}>{err}</div>}
      <div className="flex justify-end gap-2 mt-4">
        <Button onClick={close} disabled={busy}>Zpět</Button>
        <Button green onClick={go} disabled={busy || (!!moved && !agree)}>{busy ? 'Ukládám…' : moved ? 'Potvrdit s novou adresou' : 'Vratka odeslána'}</Button>
      </div>
    </Modal>
  )
}
