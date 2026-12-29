import { Link } from 'react-router-dom'
import { cryptoLink } from '../../lib/financeLinks'
import { assetOf, fmtCrypto, fmtCzk, fmtDateTime, fmtRate, rawCrypto, refundStatusOf, addrUrl, txUrl, shortTx } from '../accounting/crypto/cryptoFormat'
import { tell } from '../../lib/ask'
import { refundLinkState } from '../accounting/crypto/cryptoRefundApi'
import { CopyBtn, ExtLink, Pill, TargetLink } from '../accounting/crypto/cryptoUi'
import CryptoRefundActions from '../accounting/crypto/CryptoRefundActions'

// Karta „Vratka kryptoměnou“ (detail rezervace i fronta Finance → Krypto → Vratky): mince, množství a adresa
// ke zkopírování, částka v Kč, kurz PŮVODNÍ platby, lhůta, stav, část nekrytá kryptem (jde převodem) a platnost
// odkazu pro zadání adresy. Akce nad otevřenou vratkou (odesláno, adresa, žádost znovu, prodloužení odkazu,
// zrušení) jsou v CryptoRefundActions.
export default function CryptoRefundCard({ refund: f, onChanged, notify, showTarget = false }) {
  const a = assetOf(f.asset)
  const open = ['awaiting_address', 'ready'].includes(f.status)
  const overdue = open && f.due_at && Date.parse(f.due_at) < Date.now()
  const link = open ? refundLinkState(f) : null
  const uncovered = Number(f.uncovered_czk) || 0
  const done = async (text, tone = 'ok') => { if (notify) notify(tone, text); else if (tone !== 'ok') await tell(text, { danger: tone === 'error', title: tone === 'error' ? undefined : 'Upozornění' }); onChanged && onChanged() }
  return (
    <div className="p-3 mb-2 rounded-card" data-crypto-refund={f.status} style={{ background: open ? '#fff7f7' : '#fff', border: `${open ? 2 : 1}px solid ${open ? '#fca5a5' : '#d4e8e0'}`, fontSize: 13 }}>
      <div className="flex flex-wrap items-center gap-2 mb-1.5">
        <span className="font-black uppercase tracking-wide" style={{ color: open ? '#b91c1c' : '#1a2e22' }}>Vratka kryptoměnou</span>
        <Pill s={refundStatusOf(f.status)} />
        {overdue && <Pill s={{ label: '! Po lhůtě', color: '#fff', bg: '#dc2626' }} />}
        {showTarget ? <TargetLink bookingId={f.booking_id} orderId={f.order_id} />
          : <Link to={cryptoLink('refunds')} style={{ color: '#2563eb', fontWeight: 700, fontSize: 12 }}>Finance → Krypto → Vratky ↗</Link>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        Vrátit <b style={{ fontSize: 15 }}>{fmtCrypto(f.amount_crypto, f.asset)}</b> <CopyBtn value={rawCrypto(f.amount_crypto)} label="Kopírovat množství" />
        <span style={{ color: '#4a6357' }}>· {a.net} · {fmtCzk(f.amount_czk)} · kurz původní platby {fmtRate(f.rate_czk)} / {a.sym}</span>
      </div>
      {uncovered > 0 && f.status !== 'cancelled' && (
        <div className="mt-1 font-bold" data-refund-uncovered style={{ color: '#b45309' }}>
          Kryptoměnou nejde vrátit vše (vrací se jen to, co kryptoměnou přišlo): zbývá {fmtCzk(uncovered)} — tuto část pošlete zákazníkovi převodem na účet.
        </div>
      )}
      <div className="mt-1" style={{ overflowWrap: 'anywhere' }}>
        {f.address ? <>na adresu <span className="font-mono font-bold">{f.address}</span> <CopyBtn value={f.address} label="Kopírovat adresu" /> <ExtLink href={addrUrl(f.asset, f.address)}>↗</ExtLink>
          <span style={{ color: '#4a6357' }}> (zadal{f.address_set_by === 'admin' ? 'a obsluha' : ' zákazník'} {fmtDateTime(f.address_set_at)})</span></>
          : <span style={{ color: '#b45309', fontWeight: 700 }}>Čeká na adresu od zákazníka (dostal e-mail s odkazem).</span>}
      </div>
      <div className="mt-1" style={{ color: overdue ? '#dc2626' : '#4a6357', fontWeight: overdue ? 700 : 500 }}>
        Lhůta: {fmtDateTime(f.due_at)} · založeno {fmtDateTime(f.created_at)}
        {link && !link.expired && !link.soon && <> · odkaz pro zadání adresy platí do {fmtDateTime(link.at)}</>}
        {f.status === 'sent' && <> · odesláno {fmtDateTime(f.sent_at)} · <ExtLink href={txUrl(f.asset, f.sent_txid)}><span className="font-mono">{shortTx(f.sent_txid)}</span> ↗</ExtLink></>}
      </div>
      {f.note && <div className="mt-1" style={{ color: '#4a6357' }}>{f.note}</div>}
      {open && <CryptoRefundActions refund={f} done={done} onChanged={onChanged} />}
    </div>
  )
}
