import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { loadRefundById, refundLinkState } from '../accounting/crypto/cryptoRefundApi'
import { fmtCrypto, fmtCzk, fmtDateTime, refundStatusOf, shortTx, txUrl } from '../accounting/crypto/cryptoFormat'
import { CopyBtn, ExtLink, Pill } from '../accounting/crypto/cryptoUi'
import { cryptoLink } from '../../lib/financeLinks'
import { useRefundSplit } from './subRefundSplit'

// Vratka předplatného placeného kryptoměnou (R2 nález 1). Server při odstoupení / vratce založí skutečnou krypto
// vratku a zapíše ji do subscription_refunds.crypto_refund_id: zákazník dostane e-mail s odkazem pro zadání adresy
// (/vratka-krypto), obsluha vratku odešle a potvrdí ve Finance → Krypto → Vratky (s ID transakce).
//  • propojená vratka → její stav, množství, adresa a odkaz do Finance → Krypto → Vratky
//  • zčásti kryptoměnou, zbytek převodem → obě části zvlášť (kolik kryptem, kolik zbývá poslat na účet)
//  • zatím nepropojená → jasný stav „čeká na adresu zákazníka“ (žádný odkaz do prázdného přehledu)
const open = (r) => ['pending', 'failed'].includes(r.status)
const link = { color: '#2563eb', fontWeight: 700, fontSize: 12 }

export default function SubCryptoRefund({ refund: r }) {
  const [cr, setCr] = useState(null)
  const id = r.method === 'crypto' ? r.crypto_refund_id || null : null
  useEffect(() => {
    let on = true
    setCr(null)
    if (id) loadRefundById(id).then(x => { if (on && x.ok) setCr(x.row) })
    return () => { on = false }
  }, [id, r.status])
  const split = useRefundSplit(r)
  if (r.method !== 'crypto') return null
  if (!id) {
    if (!open(r)) return null
    return (
      <div className="text-xs font-bold" data-sub-crypto-refund="awaiting" style={{ color: '#b45309' }}>
        Čeká na adresu zákazníka — odkaz pro její zadání dostává e-mailem. Po zadání se vratka objeví ve Finance → Krypto → Vratky.
      </div>
    )
  }
  const waiting = cr && cr.status === 'awaiting_address'
  // zpevnění serveru: platnost odkazu pro zadání adresy a část, kterou kryptem nejde vrátit (bez nich beze změny)
  const linkState = cr && ['awaiting_address', 'ready'].includes(cr.status) ? refundLinkState(cr) : null
  const uncovered = cr && cr.status !== 'cancelled' ? Number(cr.uncovered_czk) || 0 : 0
  // krypto část odeslaná, vratka předplatného přesto otevřená = zbývá doplatit převodem (částky z přehledu vratek, jinak z krypto vratky)
  const rest = split && !split.cryptoOpen ? split.remainder : (open(r) && cr && cr.status === 'sent' ? uncovered : 0)
  return (
    <div className="text-xs space-y-0.5" data-sub-crypto-refund={cr ? cr.status : 'linked'} style={{ color: '#1a2e22', overflowWrap: 'anywhere' }}>
      {cr && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Pill s={refundStatusOf(cr.status)} /> <b>{fmtCrypto(cr.amount_crypto, cr.asset)}</b>
          {cr.status === 'ready' && <CopyBtn value={cr.address} label="Kopírovat adresu" />}
        </div>
      )}
      {waiting && <div className="font-bold" style={{ color: '#b45309' }}>Čeká na adresu zákazníka (dostal e-mail s odkazem).</div>}
      {linkState && linkState.expired && <div className="font-bold" data-sub-crypto-link="expired" style={{ color: '#dc2626' }}>Odkaz pro zadání adresy vypršel {fmtDateTime(linkState.at)} — prodlužte ho, nebo adresu zadejte sami ve Finance → Krypto → Vratky.</div>}
      {rest > 0 ? (
        <div className="font-bold" data-sub-refund-split style={{ color: '#b45309' }}>
          Kryptoměnou vráceno {fmtCzk(split && !split.cryptoOpen ? split.cryptoPart : Number(cr?.amount_czk) || 0)} · ZBÝVÁ PŘEVODEM {fmtCzk(rest)}{r.bank_account ? ` na účet ${r.bank_account}` : ' — číslo účtu vyžádejte od zákazníka'}. Po odeslání převodu potvrďte „Odesláno“.
        </div>
      ) : uncovered > 0 && <div className="font-bold" data-sub-crypto-uncovered style={{ color: '#b45309' }}>Kryptoměnou nejde vrátit vše: {fmtCzk(Number(cr?.amount_czk) || 0)} kryptoměnou, zbývá {fmtCzk(uncovered)} — pošlete je převodem na účet.</div>}
      {cr && cr.address && !waiting && <div className="font-mono">{cr.address}</div>}
      {cr && cr.status === 'sent' && cr.sent_txid && <div>transakce <ExtLink href={txUrl(cr.asset, cr.sent_txid)}><span className="font-mono">{shortTx(cr.sent_txid)}</span> ↗</ExtLink></div>}
      <Link to={cryptoLink('refunds')} style={link}>{open(r) && !(rest > 0) ? 'Vyřídit ve Finance → Krypto → Vratky ↗' : 'Finance → Krypto → Vratky ↗'}</Link>
    </div>
  )
}
