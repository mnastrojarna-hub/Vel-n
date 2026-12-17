import { assetOf, fmtCrypto } from '../accounting/crypto/cryptoFormat'

// Výrazný štítek „VRATKA · 1 250 Kč“ / „VRATKA · 0,00123 BTC“ v přehledu rezervací (K4 §3). Data = řádek
// z admin_open_refunds (b._refund z refundBadgeStore.withRefundInfo); bez nich nic nevykreslí.
const KIND_TEXT = {
  manual_bank: 'vrátit převodem na účet',
  manual_crypto: 'vrátit v kryptoměně',
  card_pending: 'vratka na kartu — zpracovává Stripe',
  undecided: 'zrušená zaplacená — rozhodněte „s vratkou / bez vratky“',
  overpaid: 'přeplatek k vrácení',
  subscription: 'vratka předplatného (Předplatné → Vratky)',
}

export function refundAmountText(r) {
  if (r.kind === 'manual_crypto' || (r.kind === 'overpaid' && r.asset)) return fmtCrypto(r.amount_crypto, r.asset)
  // vratka předplatného zčásti kryptoměnou: k vyřízení zbývá jen část převodem (remainder_czk)
  if (r.kind === 'subscription' && Number(r.crypto_part_czk) > 0 && r.remainder_czk != null) return `${Number(r.remainder_czk).toLocaleString('cs-CZ')} Kč`
  return Number(r.amount_czk) > 0 ? `${Number(r.amount_czk).toLocaleString('cs-CZ')} Kč` : ''
}
const czk = (n) => `${Number(n).toLocaleString('cs-CZ')} Kč`
/** Popis řádku; u krypto vratky navíc část, kterou kryptem nejde pokrýt (jde převodem), a vypršelý odkaz pro adresu. */
export function refundKindText(r) {
  const base = KIND_TEXT[r.kind] || 'jiná vratka'
  const extra = []
  if (r.kind === 'manual_bank' && Number(r.crypto_part_czk) > 0) extra.push(`zbytek — ${czk(r.crypto_part_czk)} se vrací kryptoměnou`)
  if (r.kind === 'subscription' && Number(r.crypto_part_czk) > 0) extra.push(`zbytek převodem — ${czk(r.crypto_part_czk)} z celkových ${czk(r.amount_czk)} vráceno kryptoměnou`)
  if (r.kind === 'manual_crypto' && r.subscription_refund_id) extra.push('vratka předplatného')
  if (r.kind === 'manual_crypto' && Number(r.uncovered_czk) > 0) extra.push(`+ ${czk(r.uncovered_czk)} převodem na účet`)
  if (r.kind === 'manual_crypto' && r.token_expired === true && r.status === 'awaiting_address') extra.push('odkaz pro zadání adresy vypršel')
  return extra.length ? `${base} (${extra.join(', ')})` : base
}

export default function RefundDueTag({ info, fs = 'text-sm' }) {
  if (!info?.main) return null
  const r = info.main
  const soft = r.kind === 'card_pending' && !r.overdue
  const amt = refundAmountText(r)
  const title = info.all.map(x => `${refundKindText(x)}${refundAmountText(x) ? ` · ${refundAmountText(x)}` : ''}${x.overdue ? ' · PO LHŮTĚ' : ''}${x.asset ? ` (${assetOf(x.asset).net})` : ''}`).join('\n')
  return (
    <span className={`inline-block ml-1 rounded-btn ${fs} font-extrabold tracking-wide uppercase whitespace-nowrap`} title={title}
      style={{ padding: '3px 8px', background: soft ? '#f3f4f6' : '#dc2626', color: soft ? '#475569' : '#fff', border: soft ? '1px solid #d1d5db' : 'none' }}>
      {r.overdue && !soft ? '! ' : ''}VRATKA{amt ? ` · ${amt}` : ''}{info.all.length > 1 ? ` +${info.all.length - 1}` : ''}
    </span>
  )
}
