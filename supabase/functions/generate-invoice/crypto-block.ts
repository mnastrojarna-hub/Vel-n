// ===== generate-invoice/crypto-block.ts =====
// Doklad zaplacený KRYPTOMĚNOU (K1 §6): místo bankovního účtu / platby kartou blok „Uhrazeno kryptoměnou“
// (mince a síť, množství, kurz v okamžiku platby, datum, transakce). Zdroj = zaplacený crypto_payment_requests:
//   rezervace / objednávka  payment_method = 'crypto' → poslední zaplacený požadavek cíle (booking / shop_order)
//   doklad úpravy (edit)    poslední zaplacený požadavek doplatku (surcharge / booking_change) za posledních 6 h
//                           (rozdílový doklad vzniká hned po potvrzení platby)
// Bez SQL krypta / bez zaplaceného požadavku → null = dnešní chování beze změny. Nikdy nevyhodí.
import { assetOf } from '../_shared/crypto/assets.ts'
import { fmtCrypto, numStr } from '../_shared/crypto/math.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>

export type CryptoPay = { label: string; rows: Array<[string, string]> }

const EDIT_WINDOW_MS = 6 * 3600_000
const fmtRate = (n: number) => n.toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ /g, ' ')
const fmtDay = (iso: unknown) => {
  const d = new Date(String(iso || ''))
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', year: 'numeric' })
}

export async function cryptoPaymentFor(sb: Sb, a: { bookingId?: string | null; orderId?: string | null; isShop: boolean; isEdit: boolean }): Promise<CryptoPay | null> {
  try {
    let q = sb.from('crypto_payment_requests').select('kind, asset, received_crypto, amount_crypto, amount_czk, rate_czk, txids, paid_at')
      .eq('status', 'paid')
    if (a.isShop) {
      if (!a.orderId) return null
      const { data: o } = await sb.from('shop_orders').select('payment_method').eq('id', a.orderId).maybeSingle()
      if (o?.payment_method !== 'crypto') return null
      q = q.eq('order_id', a.orderId).eq('kind', 'shop_order')
    } else {
      if (!a.bookingId) return null
      if (a.isEdit) {
        q = q.eq('booking_id', a.bookingId).in('kind', ['surcharge', 'booking_change'])
          .gte('paid_at', new Date(Date.now() - EDIT_WINDOW_MS).toISOString())
      } else {
        const { data: b } = await sb.from('bookings').select('payment_method').eq('id', a.bookingId).maybeSingle()
        if (b?.payment_method !== 'crypto') return null
        q = q.eq('booking_id', a.bookingId).eq('kind', 'booking')
      }
    }
    const { data, error } = await q.order('paid_at', { ascending: false }).limit(1)
    if (error || !Array.isArray(data) || !data.length) return null
    return cryptoRows(data[0] as Row)
  } catch { return null }
}

/** Řádky platebního bloku dokladu (česky, jako zbytek dokladu). */
export function cryptoRows(r: Row): CryptoPay | null {
  const a = assetOf(r.asset)
  if (!a) return null
  const got = Number(r.received_crypto) > 0 ? r.received_crypto : r.amount_crypto
  const tx = Array.isArray(r.txids) && r.txids.length ? String((r.txids as string[])[0]) : ''
  const rows: Array<[string, string]> = [
    ['Způsob platby', `Kryptoměnou (${a.symbol}, síť ${a.network})`],
    // přesně, co přišlo (místa sítě, bez koncových nul)
    ['Uhrazeno kryptoměnou', fmtCrypto(typeof got === 'number' ? numStr(got) : String(got ?? '0'), a.chainDecimals, a.symbol)],
    ['Kurz při platbě', `1 ${a.symbol} = ${fmtRate(Number(r.rate_czk) || 0)} Kč`],
  ]
  const day = fmtDay(r.paid_at)
  if (day) rows.push(['Datum úhrady', day])
  if (tx) rows.push(['Transakce', tx.length > 24 ? `${tx.slice(0, 12)}…${tx.slice(-8)}` : tx])
  return { label: `Kryptoměnou (${a.symbol})`, rows }
}
