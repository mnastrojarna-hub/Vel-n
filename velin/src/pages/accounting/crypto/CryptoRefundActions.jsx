import { useState, useEffect } from 'react'
import Button from '../../../components/ui/Button'
import { cancelRefund, mailRefundAddressRequest, refundActionsAvailable, refundLinkState, refundMailMissing, renewRefundLink } from './cryptoRefundApi'
import { errorText, fmtCrypto, fmtDateTime } from './cryptoFormat'
import { RefundAddressDialog, RefundSentDialog } from './CryptoRefundDialogs'
import CryptoNoteDialog from './CryptoNoteDialog'

// Akce nad OTEVŘENOU krypto vratkou (karta vratky v detailu rezervace / objednávky i fronta Finance → Krypto → Vratky):
// „Vratka odeslána“, adresa od obsluhy, žádost o adresu znovu, prodloužení odkazu pro zadání adresy, zrušení vratky.
// Prodloužení a zrušení se ukážou jen když je server umí (refundActionsAvailable) — jinak karta vypadá jako dřív.
// `done(text, tone)` = hotovo (zpráva + obnovení dat); `onChanged()` = jen obnovit data.
export default function CryptoRefundActions({ refund: f, done, onChanged }) {
  const [dlg, setDlg] = useState(null)
  const [busy, setBusy] = useState(null) // 'mail' | 'renew'
  const [msg, setMsg] = useState(null)
  const [hard, setHard] = useState(false)
  useEffect(() => { let on = true; refundActionsAvailable().then(v => { if (on) setHard(v) }); return () => { on = false } }, [])

  const finish = (text, tone = 'ok') => { setDlg(null); done(text, tone) }
  const link = refundLinkState(f)

  // zákazník e-mail s odkazem ztratil / nedostal → poslat žádost o adresu znovu (edge; starší nasazení tlačítko skryje)
  async function remind() {
    if (busy) return
    setBusy('mail'); setMsg(null)
    const r = await mailRefundAddressRequest(f.id)
    setBusy(null)
    setMsg(r.ok && r.data?.mailed ? { text: 'Žádost o adresu odeslána zákazníkovi.' }
      : { bad: true, text: r.missing ? 'Opětovné odeslání bude dostupné po nasazení serverové části.' : 'E-mail se neodeslal — vyžádejte si adresu od zákazníka jinak a zadejte ji tlačítkem „Zadat adresu“.' })
  }
  async function renew() {
    if (busy) return
    setBusy('renew'); setMsg(null)
    const r = await renewRefundLink(f.id)
    setBusy(null)
    if (r.missing) { setMsg({ bad: true, text: 'Prodloužení odkazu bude dostupné po nasazení serverové části.' }); return }
    if (!r.ok) { setMsg({ bad: true, text: errorText(r.code) }); return }
    const d = r.data || {}
    const mailed = d.mailed === true || d.mail_queued === true
    finish(`Odkaz pro zadání adresy prodloužen${d.token_expires_at ? ` do ${fmtDateTime(d.token_expires_at)}` : ' o 60 dní'}. ${mailed ? 'Zákazníkovi odchází e-mail s odkazem.'
      : 'E-mail se zákazníkovi NEODESLAL — pošlete mu žádost o adresu znovu, nebo si adresu vyžádejte jinak.'}`, mailed ? 'ok' : 'warn')
  }
  async function cancel(note) {
    const r = await cancelRefund(f.id, note)
    if (r.missing) return { ok: false, text: 'Zrušení vratky bude dostupné po nasazení serverové části.' }
    if (!r.ok) return { ok: false, text: errorText(r.code) }
    const d = r.data || {}
    finish(d.credit_note_id ? 'Vratka kryptoměnou zrušena. Částka z dobropisu se vrátila mezi vratky k odeslání převodem na účet.'
      : d.request_id ? 'Vratka kryptoměnou zrušena. Platba se vrátila do záložky K vyřešení — rozhodněte o ní znovu.' : 'Vratka kryptoměnou zrušena.')
    return { ok: true }
  }

  return (
    <>
      {link && link.expired && (
        <div className="mt-1 font-bold" data-refund-link="expired" style={{ color: '#dc2626' }}>
          Odkaz, kterým zákazník zadává adresu, vypršel {fmtDateTime(link.at)} — sám už adresu nezadá ani nezmění. {hard ? 'Prodlužte odkaz (zákazník dostane nový e-mail), nebo adresu zadejte sami.' : 'Adresu zadejte sami („Zadat adresu“).'}
        </div>
      )}
      {link && link.soon && !link.expired && (
        <div className="mt-1 font-bold" data-refund-link="soon" style={{ color: '#b45309' }}>Odkaz pro zadání adresy platí už jen do {fmtDateTime(link.at)}.</div>
      )}
      <div className="flex flex-wrap gap-2 mt-2">
        {f.status === 'ready' && <Button small green onClick={() => setDlg('sent')}>Vratka odeslána</Button>}
        <Button small onClick={() => setDlg('address')}>{f.address ? 'Změnit adresu' : 'Zadat adresu'}</Button>
        {f.status === 'awaiting_address' && !refundMailMissing() && <Button small onClick={remind} disabled={!!busy}>{busy === 'mail' ? 'Odesílám…' : 'Poslat žádost o adresu znovu'}</Button>}
        {hard && link && (link.expired || link.soon) && <Button small onClick={renew} disabled={!!busy}>{busy === 'renew' ? 'Prodlužuji…' : 'Prodloužit odkaz pro zadání adresy'}</Button>}
        {hard && <Button small onClick={() => setDlg('cancel')} disabled={!!busy} style={{ color: '#b91c1c' }}>Zrušit vratku</Button>}
        {msg && <span className="self-center font-bold" style={{ fontSize: 12, color: msg.bad ? '#b91c1c' : '#15803d' }}>{msg.text}</span>}
      </div>
      {dlg === 'address' && <RefundAddressDialog refund={f} onClose={() => setDlg(null)} onDone={finish} />}
      {dlg === 'sent' && <RefundSentDialog refund={f} onClose={() => setDlg(null)} onDone={finish} onStale={() => onChanged && onChanged()} />}
      {dlg === 'cancel' && (
        <CryptoNoteDialog title="Zrušit vratku kryptoměnou" confirmLabel="Zrušit vratku" required danger onConfirm={cancel} onClose={() => setDlg(null)}
          text={<>Vratka <b>{fmtCrypto(f.amount_crypto, f.asset)}</b> se zruší a kryptoměnou se zákazníkovi nic nepošle. Použijte jen při omylu, nebo když jste se
            se zákazníkem dohodli na jiném způsobu vrácení{f.credit_note_id ? ' — částka z dobropisu se pak vrátí mezi vratky k odeslání převodem na účet' : ''}.
            Zákazník o zrušení e-mail nedostane, dejte mu vědět sami. Zrušení nejde vzít zpět.</>} />
      )}
    </>
  )
}
