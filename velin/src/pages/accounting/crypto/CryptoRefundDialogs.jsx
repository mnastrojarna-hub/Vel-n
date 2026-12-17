import { useState } from 'react'
import Modal from '../../../components/ui/Modal'
import Button from '../../../components/ui/Button'
import { setRefundAddress } from './cryptoRefundApi'
import { addressShapeOk, assetOf, errorText, fmtCrypto } from './cryptoFormat'
import { inputCls, inputStyle } from './cryptoUi'

export { default as RefundSentDialog } from './CryptoRefundSentDialog'

const Label = ({ children }) => <label className="block text-xs font-extrabold uppercase tracking-wide mb-1 mt-3" style={{ color: '#1a2e22' }}>{children}</label>
const Err = ({ children }) => (children ? <div className="mt-2" style={{ color: '#dc2626', fontSize: 13, fontWeight: 700 }}>{children}</div> : null)

/** Obsluha zadá adresu, kterou zákazník sdělil telefonem / e-mailem (dvakrát + kontrola tvaru dle mince).
 *  Server adresu ověří podle sítě a kontrolního součtu; o každém nastavení / změně pošle zákazníkovi e-mail. */
export function RefundAddressDialog({ refund, onClose, onDone }) {
  const [a1, setA1] = useState('')
  const [a2, setA2] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [saved, setSaved] = useState(null) // uloženo s upozorněním — obsluha ho musí vzít na vědomí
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
    const d = r.data || {}
    // stejná adresa jako dosud: server nic nemění a e-mail neposílá (odpověď bez mail_queued)
    const same = d.changed === false && !('mail_queued' in d)
    const mail = d.mail_queued === true ? ' Zákazník dostane e-mail, že adresa pro vratku byla nastavena.'
      : d.mail_queued === false ? ' E-mail o nastavení adresy se zákazníkovi nepodařilo odeslat — dejte mu vědět sami.' : ''
    const out = same ? { text: 'Adresa je stejná jako dosud — nic se nezměnilo.', tone: 'ok' }
      : { text: `Adresa pro vratku uložena — vratka je připravená k odeslání.${mail}`, tone: d.mail_queued === false ? 'warn' : 'ok' }
    if (d.warning === 'no_checksum') setSaved(out)
    else onDone(out.text, out.tone)
  }
  if (saved) {
    return (
      <Modal open onClose={() => onDone(saved.text, saved.tone)} title="Adresa uložena — zkontrolujte ji">
        <div className="p-3 rounded-btn" data-refund-address-warning style={{ background: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', fontSize: 13, lineHeight: 1.55 }}>
          <b>Adresa je uložená, ale nejde u ní poznat překlep.</b> Byla zadaná jen malými (nebo jen velkými) písmeny, takže neobsahuje kontrolu,
          podle které se chyba v adrese pozná. Než vratku odešlete, porovnejte adresu na kartě vratky se zákazníkem <b>znak po znaku</b> —
          peníze poslané na špatnou adresu nejdou vrátit.
        </div>
        <div className="flex justify-end mt-4"><Button green onClick={() => onDone(saved.text, saved.tone)}>Rozumím, zkontroluji</Button></div>
      </Modal>
    )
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
