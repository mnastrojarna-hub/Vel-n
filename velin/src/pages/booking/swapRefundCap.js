// Strop vratky u rezervace po VÝMĚNĚ MOTORKY (řetěz částí přes bookings.continues_booking_id).
// Všechny platby a doklady celého pronájmu zůstávají na první části; ostatní části mají cenu a žádnou
// platbu. Z plateb jedné části proto smí obsluha vrátit jen to, co nedrží ostatní části — stejné pravidlo
// jako server (supabase/functions/process-refund/chain.ts):
//     zbývá k vrácení = (doklady o platbě − dobropisy této části) + Σ ostatní části (její peníze − co si drží)
//     co si drží = nezrušená část svou cenu; zrušená cenu − vratku storna, na kterou už je dobropis
// Velín počítá z dokladů (odhad pro dialog); skutečný strop vždy hlídá server. Rezervace mimo řetěz,
// chybějící sloupec nebo jakákoli chyba čtení → null = dnešní chování beze změny.
import { supabase } from '../../lib/supabase'
import { loadSwapChains } from './swapChain'

const num = (v) => Number(v) || 0

/**
 * → null (rezervace není částí výměny / nelze zjistit), jinak
 *   { limited, remaining, held, parts: [{ id, held }] } — `limited` = ostatní části drží část plateb této
 *   rezervace; `remaining` = kolik Kč z ní ještě lze vrátit; `held` = kolik Kč kryje ostatní části.
 */
export async function loadChainRefundCap(bookingId) {
  if (!bookingId) return null
  try {
    const self = await supabase.from('bookings').select('id, continues_booking_id, status').eq('id', bookingId).maybeSingle()
    if (self.error || !self.data) return null
    const chain = (await loadSwapChains([self.data]))[bookingId]
    if (!chain) return null
    const others = chain.chain.map(b => b.id).filter(id => id !== bookingId)
    const [bk, inv] = await Promise.all([
      supabase.from('bookings').select('id, status, total_price').in('id', others),
      supabase.from('invoices').select('booking_id, type, total').in('booking_id', [bookingId, ...others])
        .in('type', ['payment_receipt', 'credit_note']).neq('status', 'cancelled'),
    ])
    if (bk.error || inv.error || (bk.data || []).length !== others.length) return null
    const docs = {}
    for (const r of inv.data || []) {
      const d = docs[r.booking_id] || (docs[r.booking_id] = { dp: 0, cn: 0 })
      if (r.type === 'payment_receipt') d.dp += num(r.total); else d.cn += Math.abs(num(r.total))
    }
    const own = docs[bookingId]
    if (!own || !(own.dp > 0)) return { limited: false, remaining: 0, held: 0, parts: [] }   // bez dokladů o platbě strop neznám
    const cancelled = (bk.data || []).filter(b => b.status === 'cancelled').map(b => b.id)
    const back = {}
    if (cancelled.length) {
      const can = await supabase.from('booking_cancellations').select('booking_id, refund_amount').in('booking_id', cancelled)
      if (!can.error) for (const r of can.data || []) back[r.booking_id] = Math.max(back[r.booking_id] || 0, num(r.refund_amount))
    }
    let adj = 0
    const parts = []
    for (const b of bk.data || []) {
      const d = docs[b.id] || { dp: 0, cn: 0 }
      const price = Math.max(0, num(b.total_price))
      const reserve = b.status === 'cancelled' ? Math.max(0, price - Math.min(back[b.id] || 0, d.cn)) : price
      const partAdj = d.dp - d.cn - reserve
      adj += partAdj
      if (partAdj < 0) parts.push({ id: b.id, held: Math.round(-partAdj) })
    }
    const balance = Math.max(0, own.dp - own.cn)
    if (!(adj < 0)) return { limited: false, remaining: Math.floor(balance), held: 0, parts: [] }
    const remaining = Math.max(0, Math.floor(balance + adj))
    return { limited: true, remaining, held: Math.round(Math.min(balance, -adj)), parts }
  } catch { return null }
}

/** Nejvyšší částka pro dialog: mimo řetěz `total` (beze změny); v řetězu nejvýš už vrácené + co ještě lze vrátit. */
export function chainRefundMax(total, cap, done = 0) {
  return cap && cap.limited ? Math.max(0, Math.min(total, Math.round(done) + cap.remaining)) : total
}

/** Text chyby serveru `chain_reserved` (process-refund 409) pro obsluhu. */
export const CHAIN_RESERVED_TEXT = 'Z této části rezervace už není co vrátit — po výměně motorky kryjí zbývající platby navazující část pronájmu. '
  + 'Má-li zákazník dostat peníze zpět, stornujte nebo upravte i navazující část; tuto část potvrďte bez vratky (0 Kč).'
export const isChainReserved = (text) => /chain_reserved/.test(String(text || ''))
