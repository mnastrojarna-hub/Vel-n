// ===== subscription-cron/crypto-refund-sub.ts — krypto vratka předplatného (R2 nález 1, P13 F-K FK4) =====
// Vratka předplatného placeného kryptem (odstoupení, platba, kterou nešlo přijmout): založí skutečnou krypto vratku
// (crypto_refund_open, K-4) nad objednávkami zaplacenými kryptem — zákazník dostane odkaz na zadání adresy.
// Část, kterou kryptem vrátit NEJDE (`uncovered_czk`), se nesmí ztratit:
//  • krypto část: původní řádek subscription_refunds — `crypto_refund_id` + `amount` snížená na krytou část;
//  • zbytek: NOVÝ řádek subscription_refunds (method 'bank', status 'pending', stejný reason / order_id, poznámka
//    „zbytek krypto vratky <id>…“) = otevřená vratka k ručnímu převodu ve Velínu → Předplatné → Vratky;
//  • kryptem nejde vrátit nic: řádek zůstává otevřený a přepne se na method 'bank' (jinak by Velín hlásil
//    „čeká na adresu zákazníka“);
//  • obsluha dostane upozornění s oběma částkami (jednou na vratku).
// Vše idempotentní (crypto_refund_open vrací existující vratku, zbytek se hledá podle poznámky). Bez SQL krypta se
// nic nezakládá — řádek čeká na obsluhu jako dosud.
import { fmtCzk, round2, type Row } from '../_shared/subscription/core.ts'
import { adminNotice, adminNoticeOnce } from '../_shared/subscription/mail.ts'
import { openCryptoRefund } from '../process-refund/crypto-refund.ts'
import type { H } from './ctx.ts'

export type SubCryptoRefund = { /** první založená krypto vratka (null = žádná) */ id: string | null
  /** Kč vracené kryptem */ covered: number; /** Kč, které zbývají k ručnímu převodu */ uncovered: number }

export const REST_NOTE = (refundId: unknown) => `zbytek krypto vratky ${String(refundId)}`
/** Pod 1 Kč se zbytek neřeší (zaokrouhlení kurzu) — stejná mez jako process-refund. */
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

/** Otevřený řádek na zbytek k převodu (jednou — hledá se podle poznámky). true = existuje / založen. */
async function ensureRest(h: H, ref: Row, covered: number, uncovered: number): Promise<boolean> {
  const mark = REST_NOTE(ref.id)
  try {
    const { data: old } = await h.sb.from('subscription_refunds').select('id').eq('subscription_id', h.sub.id).like('note', mark + '%').limit(1)
    if (old?.length) return true
    const { error } = await h.sb.from('subscription_refunds').insert({ subscription_id: h.sub.id, reason: ref.reason, amount: uncovered, method: 'bank',
      status: 'pending', order_id: ref.order_id ?? null, note: `${mark} — kryptem ${covered} Kč, převodem zbývá ${uncovered} Kč` })
    return !error
  } catch { return false }
}

export async function cryptoRefundFor(h: H, ref: Row): Promise<SubCryptoRefund> {
  const total = round2(Number(ref.amount || 0))
  if (ref.crypto_refund_id) return { id: String(ref.crypto_refund_id), covered: total, uncovered: 0 }      // už vyřízeno dřív
  if (String(ref.method) !== 'crypto') return { id: null, covered: 0, uncovered: total }                   // už přepnuto na převod
  let firstId: string | null = null, left = total, mailFailed = false
  for (const orderId of await cryptoOrders(h, ref)) {
    if (left <= TOLERANCE) break
    const r = await openCryptoRefund(h.sb, { orderId, amountCzk: left, email: String(h.profile?.email || '') || null,
      customerId: String(h.sub.user_id || '') || null, targetLabel: `Předplatné ${String(h.sub.number || '')}` })
    if (!r) continue
    firstId = firstId || r.id
    if (!r.mailed && !r.reused) mailFailed = true
    const un = Number(r.uncovered_czk) > TOLERANCE ? round2(Number(r.uncovered_czk)) : 0
    left = un ? Math.min(left, un) : 0
  }
  const uncovered = left > TOLERANCE ? round2(left) : 0
  const covered = round2(total - uncovered)
  const label = String(h.sub.number || '')
  if (mailFailed) {
    await adminNotice('Krypto vratka předplatného: e-mail s odkazem na zadání adresy se nepodařilo odeslat', [['Předplatné', label],
      ['Co dál', 'Finance → Krypto → Vratky: pošlete zákazníkovi odkaz znovu']])
  }
  if (!firstId) {
    // kryptem nejde vrátit nic → celá částka zůstává otevřená k ručnímu převodu
    try {
      await h.sb.from('subscription_refunds').update({ method: 'bank', note: `krypto vratku nešlo založit — vraťte ${total} Kč převodem` })
        .eq('id', ref.id).in('status', ['pending', 'failed'])
    } catch { /* řádek zůstává otevřený i tak */ }
    await adminNoticeOnce(h.sb, String(h.sub.id), 'crypto_uncovered:' + String(ref.id), 'Vratku předplatného nejde poslat kryptem — vraťte ji převodem',
      [['Předplatné', label], ['Vratka celkem', fmtCzk(total)], ['Kryptem', fmtCzk(0)], ['Převodem zbývá', fmtCzk(total)],
        ['Co dál', 'Vyžádejte si od zákazníka číslo účtu, pošlete převod a potvrďte ve Velínu → Předplatné → Vratky']])
    return { id: null, covered: 0, uncovered: total }
  }
  // zbytek nejdřív (kdyby se nepodařil, částka původního řádku se nesnižuje — nic se neztratí)
  const rest = uncovered > 0 ? await ensureRest(h, ref, covered, uncovered) : true
  try {
    await h.sb.from('subscription_refunds').update({ crypto_refund_id: firstId,
      ...(uncovered > 0 && rest ? { amount: covered, note: `kryptem ${covered} Kč z ${total} Kč; zbytek ${uncovered} Kč převodem (samostatný řádek vratky)` } : {}),
      ...(uncovered > 0 && !rest ? { note: `kryptem jen ${covered} Kč z ${total} Kč — zbytek ${uncovered} Kč vraťte převodem` } : {}) }).eq('id', ref.id)
  } catch { /* vazbu doplní obsluha */ }
  if (uncovered > 0) {
    await adminNoticeOnce(h.sb, String(h.sub.id), 'crypto_uncovered:' + String(ref.id), 'Krypto vratka předplatného nepokrývá celou částku — zbytek vraťte převodem',
      [['Předplatné', label], ['Vratka celkem', fmtCzk(total)], ['Kryptem', fmtCzk(covered)], ['Převodem zbývá', fmtCzk(uncovered)],
        ['Co dál', rest ? 'Zbytek je ve Velínu → Předplatné → Vratky jako otevřená vratka převodem: vyžádejte si číslo účtu, pošlete převod a potvrďte'
          : 'Zbytek se NEPODAŘILO zapsat jako samostatnou vratku — pošlete ho převodem a poznamenejte u vratky ručně']])
  }
  return { id: firstId, covered, uncovered }
}

/** Věta pro upozornění obsluze („Co dál“). */
export function cryptoRefundHow(c: SubCryptoRefund): string {
  if (!c.id) return `Krypto vratku se nepodařilo založit — ${fmtCzk(c.uncovered)} vraťte převodem a potvrďte ve Velínu → Předplatné → Vratky`
  const base = 'Krypto vratka založena — zákazník dostal odkaz na zadání adresy (Finance → Krypto → Vratky)'
  return c.uncovered > 0 ? `${base}; kryptem ${fmtCzk(c.covered)}, zbývajících ${fmtCzk(c.uncovered)} vraťte převodem (Předplatné → Vratky)` : base
}
