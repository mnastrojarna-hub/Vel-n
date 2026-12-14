// ===== subscription-cron/crypto-refund-sub.ts — krypto vratka předplatného (R2 nález 1, P13 F-K FK4) =====
// Vratka předplatného placeného kryptem (odstoupení, platba, kterou nešlo přijmout): založí skutečnou krypto vratku
// (crypto_refund_open, K-4) nad objednávkou zaplacenou kryptem — zákazník dostane odkaz na zadání adresy — a propojí ji
// s řádkem subscription_refunds (`subscription_refund_set_crypto`; starší SQL: přímý zápis `crypto_refund_id`).
// Část, kterou kryptem vrátit NEJDE (`crypto_refunds.uncovered_czk`), vede SQL (P12c §5): řádek vratky předplatného se
// NEDĚLÍ ani nesnižuje — po odeslání krypto části zůstane otevřený (`pending`) s poznámkou o zbytku a SQL zapíše událost
// `refund_crypto_partial` → upozornění obsluze s oběma částkami (staff-events.ts). Tady se zbytek jen vrátí volajícímu
// (text „Co dál“ v upozornění obsluze k odstoupení / k nepoužité platbě); poznámku o zbytku připíše SQL při odeslání.
// Kryptem nejde vrátit nic → řádek zůstává otevřený a přepne se na převod (jinak by Velín čekal na adresu zákazníka).
// Vše idempotentní (crypto_refund_open vrací existující vratku, vazba se zapisuje jednou). Bez SQL krypta se nic
// nezakládá — řádek čeká na obsluhu jako dosud.
import { fmtCzk, round2, type Row, rpc } from '../_shared/subscription/core.ts'
import { adminNotice } from '../_shared/subscription/mail.ts'
import { appendNote } from '../_shared/subscription/refund.ts'
import { openCryptoRefund } from '../process-refund/crypto-refund.ts'
import type { H } from './ctx.ts'

export type SubCryptoRefund = { /** propojená krypto vratka (null = žádná) */ id: string | null
  /** Kč vracené kryptem */ covered: number; /** Kč, které zbývají k ručnímu převodu */ uncovered: number }

/** Pod 1 Kč se zbytek neřeší (zaokrouhlení kurzu) — stejná mez jako process-refund a SQL (`uncovered_czk > 1`). */
const TOLERANCE = 1

async function cryptoOrders(h: H, ref: Row): Promise<string[]> {
  const orders: string[] = []
  for (const o of [ref.order_id, h.sub.order_id]) if (o && !orders.includes(String(o))) orders.push(String(o))
  try {
    const { data } = await h.sb.from('shop_orders').select('id, payment_method, confirmed_at').eq('subscription_id', h.sub.id).eq('payment_status', 'paid')
      .order('confirmed_at', { ascending: false }).limit(10)
    for (const o of (data || []) as Row[]) if (/crypto/i.test(String(o.payment_method || '')) && !orders.includes(String(o.id))) orders.push(String(o.id))
  } catch { /* jen známé objednávky */ }
  return orders
}

const split = (total: number, un: unknown): { covered: number; uncovered: number } => {
  const uncovered = Number(un) > TOLERANCE ? Math.min(total, round2(Number(un))) : 0
  return { covered: round2(total - uncovered), uncovered }
}

/** Řádek přepnout na převod; vlastní poznámka jen do prázdné (poznámku SQL edge nemění — refund.ts `appendNote`). */
async function toBank(h: H, refId: unknown, note: string): Promise<void> {
  try {
    const { data } = await h.sb.from('subscription_refunds').select('note').eq('id', refId).maybeSingle()
    await h.sb.from('subscription_refunds').update({ method: 'bank', note: appendNote(data?.note, note, false) }).eq('id', refId).in('status', ['pending', 'failed'])
  } catch { /* řádek zůstává otevřený i tak */ }
}

export async function cryptoRefundFor(h: H, ref: Row): Promise<SubCryptoRefund> {
  const total = round2(Number(ref.amount || 0))
  if (ref.crypto_refund_id) {                                                   // už založeno dřív → jen stav
    let un: unknown = 0
    try { un = (await h.sb.from('crypto_refunds').select('uncovered_czk').eq('id', ref.crypto_refund_id).maybeSingle()).data?.uncovered_czk } catch { /* neznámé */ }
    return { id: String(ref.crypto_refund_id), ...split(total, un) }
  }
  if (String(ref.method) !== 'crypto') return { id: null, covered: 0, uncovered: total }                   // už přepnuto na převod
  let opened: Awaited<ReturnType<typeof openCryptoRefund>> = null
  // JEDNA krypto vratka na řádek (SQL vede jedinou vazbu): první objednávka, nad kterou ji jde založit, na celou částku
  for (const orderId of await cryptoOrders(h, ref)) {
    opened = await openCryptoRefund(h.sb, { orderId, amountCzk: total, email: String(h.profile?.email || '') || null,
      customerId: String(h.sub.user_id || '') || null, targetLabel: `Předplatné ${String(h.sub.number || '')}` })
    if (opened) break
  }
  const label = String(h.sub.number || '')
  if (!opened) {
    // kryptem nejde vrátit nic → celá částka zůstává otevřená k ručnímu převodu
    await toBank(h, ref.id, `krypto vratku nešlo založit — vraťte ${total} Kč převodem`)
    return { id: null, covered: 0, uncovered: total }
  }
  if (!opened.mailed && !opened.reused) {
    await adminNotice('Krypto vratka předplatného: e-mail s odkazem na zadání adresy se nepodařilo odeslat', [['Předplatné', label],
      ['Co dál', 'Finance → Krypto → Vratky: pošlete zákazníkovi odkaz znovu']])
  }
  const link = await rpc(h.sb, 'subscription_refund_set_crypto', { p_refund_id: ref.id, p_crypto_refund_id: opened.id })
  if (link.missing) {
    try { await h.sb.from('subscription_refunds').update({ crypto_refund_id: opened.id }).eq('id', ref.id).in('status', ['pending', 'failed']) } catch { /* vazbu doplní obsluha */ }
  } else if (link.error || link.data?.success !== true) {
    await adminNotice('Krypto vratku předplatného se nepodařilo propojit s vratkou — propojte ručně', [['Předplatné', label],
      ['Vratka', String(ref.id)], ['Krypto vratka', opened.id], ['Důvod', String(link.error || link.data?.error || 'neznámý')]])
  }
  return { id: opened.id, ...split(total, opened.uncovered_czk) }
}

/** Věta pro upozornění obsluze („Co dál“). */
export function cryptoRefundHow(c: SubCryptoRefund): string {
  if (!c.id) return `Krypto vratku se nepodařilo založit — ${fmtCzk(c.uncovered)} vraťte převodem a potvrďte ve Velínu → Předplatné → Vratky`
  const base = 'Krypto vratka založena — zákazník dostal odkaz na zadání adresy (Finance → Krypto → Vratky)'
  return c.uncovered > 0 ? `${base}; kryptem ${fmtCzk(c.covered)}, zbývajících ${fmtCzk(c.uncovered)} vraťte převodem — vratka zůstane po odeslání krypto části otevřená (Předplatné → Vratky)` : base
}
