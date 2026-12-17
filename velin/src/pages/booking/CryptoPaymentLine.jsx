import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { loadBookingPayments } from '../accounting/crypto/cryptoApi'
import { assetOf, fmtCrypto, fmtCzk, fmtRate, txUrl, shortTx, reqStatusOf, KIND } from '../accounting/crypto/cryptoFormat'
import { cryptoLink } from '../../lib/financeLinks'

// Detail rezervace → Platba → „Způsob platby“: u platby kryptoměnou řádek „0,001234 BTC · kurz … · transakce“
// (K4 §3, P13 D). Data z crypto_payment_requests podle booking_id; bez SQL krypta nebo bez platby nic nevykreslí.
export default function CryptoPaymentLine({ bookingId, paymentStatus }) {
  const [rows, setRows] = useState([])
  useEffect(() => {
    let on = true
    setRows([])
    if (!bookingId) return undefined
    loadBookingPayments(bookingId).then(r => { if (on && r.ok) setRows(r.rows) })
    return () => { on = false }
  }, [bookingId, paymentStatus])
  if (!rows.length) return null
  return (
    <div className="mt-1 space-y-1" data-crypto-line>
      {rows.map(q => {
        const a = assetOf(q.asset)
        const amount = Number(q.received_crypto) > 0 ? q.received_crypto : q.amount_crypto
        const txids = Array.isArray(q.txids) ? q.txids.filter(Boolean) : []
        return (
          <div key={q.id} className="text-[11px] font-bold" style={{ color: '#4a5a52', overflowWrap: 'anywhere' }}>
            {fmtCrypto(amount, q.asset)} ({a.net}) = {fmtCzk(q.amount_czk)} · kurz {fmtRate(q.rate_czk)} / {a.sym}
            {q.kind && q.kind !== 'booking' ? ` · ${KIND[q.kind] || q.kind}` : ''}
            {q.status !== 'paid' && <span style={{ color: '#b45309' }}> · {reqStatusOf(q.status).label}</span>}
            {txids.map(t => (txUrl(q.asset, t)
              ? <span key={t}> · <a href={txUrl(q.asset, t)} target="_blank" rel="noopener noreferrer" title={t} className="font-mono" style={{ color: '#2563eb' }}>{shortTx(t)} ↗</a></span>
              : <span key={t} className="font-mono"> · {shortTx(t)}</span>))}
          </div>
        )
      })}
      <Link to={cryptoLink('requests')} className="inline-flex items-center gap-1 text-[11px] font-extrabold rounded-btn max-lg:min-h-[30px]"
        style={{ padding: '2px 6px', background: '#fef3c7', color: '#92400e', textDecoration: 'none', border: '1px solid #fcd34d' }}>
        Finance → Krypto ↗
      </Link>
    </div>
  )
}
