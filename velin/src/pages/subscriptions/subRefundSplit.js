// Vratka předplatného zčásti kryptoměnou, zbytek převodem (P12c §10): rozpad čte z jednotného přehledu vratek
// (admin_open_refunds — řádek `subscription` nese crypto_part_czk / crypto_sent_czk / remainder_czk; dokud je krypto
// vratka otevřená, je v přehledu jen řádek `manual_crypto` se subscription_refund_id a uncovered_czk).
// Bez RPC / bez těchto polí vrací null a místa se chovají jako dřív.
import { useOpenRefunds } from '../booking/refundBadgeStore'

const n = (v) => Number(v) || 0

export function refundSplit(rows, refundId) {
  if (!refundId) return null
  const own = (rows || []).find(r => r.kind === 'subscription' && r.refund_id === refundId)
  if (own && own.remainder_czk != null && n(own.crypto_part_czk) > 0) {
    // krypto část je odeslaná (jinak by řádek v přehledu nebyl) → zbývá převod
    return { cryptoOpen: false, total: n(own.amount_czk), cryptoPart: n(own.crypto_part_czk), cryptoSent: n(own.crypto_sent_czk), remainder: n(own.remainder_czk) }
  }
  const cr = (rows || []).filter(r => r.kind === 'manual_crypto' && r.subscription_refund_id === refundId)
  if (cr.length) {
    const unc = Math.max(...cr.map(r => n(r.uncovered_czk)))
    return { cryptoOpen: true, total: null, cryptoPart: cr.reduce((a, r) => a + n(r.amount_czk), 0), cryptoSent: 0, remainder: unc }
  }
  return null
}

/** Rozpad vratky předplatného na krypto část a zbytek převodem; null = žádný rozpad (nebo přehled není k dispozici). */
export function useRefundSplit(refund) {
  const active = !!refund && refund.method === 'crypto' && ['pending', 'failed'].includes(refund.status)
  const open = useOpenRefunds(active)
  return active && open.available ? refundSplit(open.rows, refund.id) : null
}
