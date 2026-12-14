import { useState } from 'react'
import Button from '../../components/ui/Button'
import { assetOf, fmtCrypto, fmtCzk, fmtDateTime, fmtRate, rawCrypto, refundStatusOf, addrUrl, txUrl, shortTx } from '../accounting/crypto/cryptoFormat'
import { CopyBtn, ExtLink, Pill, TargetLink } from '../accounting/crypto/cryptoUi'
import { RefundAddressDialog, RefundSentDialog } from '../accounting/crypto/CryptoRefundDialogs'

// Karta „Vratka kryptoměnou“ (detail rezervace i fronta Finance → Krypto → Vratky): mince, množství a adresa
// ke zkopírování, částka v Kč, kurz PŮVODNÍ platby, lhůta, stav; akce „Zadat adresu“ a „Vratka odeslána“ (s ID transakce).
export default function CryptoRefundCard({ refund: f, onChanged, notify, showTarget = false }) {
  const [dlg, setDlg] = useState(null)
  const a = assetOf(f.asset)
  const open = ['awaiting_address', 'ready'].includes(f.status)
  const overdue = open && f.due_at && Date.parse(f.due_at) < Date.now()
  const done = (text, tone = 'ok') => { setDlg(null); if (notify) notify(tone, text); else if (tone !== 'ok') window.alert(text); onChanged && onChanged() }
  return (
    <div className="p-3 mb-2 rounded-card" style={{ background: open ? '#fff7f7' : '#fff', border: `${open ? 2 : 1}px solid ${open ? '#fca5a5' : '#d4e8e0'}`, fontSize: 13 }}>
      <div className="flex flex-wrap items-center gap-2 mb-1.5">
        <span className="font-black uppercase tracking-wide" style={{ color: open ? '#b91c1c' : '#1a2e22' }}>Vratka kryptoměnou</span>
        <Pill s={refundStatusOf(f.status)} />
        {overdue && <Pill s={{ label: '! Po lhůtě', color: '#fff', bg: '#dc2626' }} />}
        {showTarget && <TargetLink bookingId={f.booking_id} orderId={f.order_id} />}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        Vrátit <b style={{ fontSize: 15 }}>{fmtCrypto(f.amount_crypto, f.asset)}</b> <CopyBtn value={rawCrypto(f.amount_crypto)} label="Kopírovat množství" />
        <span style={{ color: '#4a6357' }}>· {a.net} · {fmtCzk(f.amount_czk)} · kurz původní platby {fmtRate(f.rate_czk)} / {a.sym}</span>
      </div>
      <div className="mt-1" style={{ overflowWrap: 'anywhere' }}>
        {f.address ? <>na adresu <span className="font-mono font-bold">{f.address}</span> <CopyBtn value={f.address} label="Kopírovat adresu" /> <ExtLink href={addrUrl(f.asset, f.address)}>↗</ExtLink>
          <span style={{ color: '#4a6357' }}> (zadal{f.address_set_by === 'admin' ? 'a obsluha' : ' zákazník'} {fmtDateTime(f.address_set_at)})</span></>
          : <span style={{ color: '#b45309', fontWeight: 700 }}>Čeká na adresu od zákazníka (dostal e-mail s odkazem).</span>}
      </div>
      <div className="mt-1" style={{ color: overdue ? '#dc2626' : '#4a6357', fontWeight: overdue ? 700 : 500 }}>
        Lhůta: {fmtDateTime(f.due_at)} · založeno {fmtDateTime(f.created_at)}
        {f.status === 'sent' && <> · odesláno {fmtDateTime(f.sent_at)} · <ExtLink href={txUrl(f.asset, f.sent_txid)}><span className="font-mono">{shortTx(f.sent_txid)}</span> ↗</ExtLink></>}
      </div>
      {f.note && <div className="mt-1" style={{ color: '#4a6357' }}>{f.note}</div>}
      {open && (
        <div className="flex flex-wrap gap-2 mt-2">
          {f.status === 'ready' && <Button small green onClick={() => setDlg('sent')}>Vratka odeslána</Button>}
          <Button small onClick={() => setDlg('address')}>{f.address ? 'Změnit adresu' : 'Zadat adresu'}</Button>
        </div>
      )}
      {dlg === 'address' && <RefundAddressDialog refund={f} onClose={() => setDlg(null)} onDone={done} />}
      {dlg === 'sent' && <RefundSentDialog refund={f} onClose={() => setDlg(null)} onDone={done} />}
    </div>
  )
}
