// ===== _shared/subscription/docs.ts =====
// Doklady a smlouva předplatného (P2b §4, P6 §1, P11b 4.7).
//  • Platba KARTOU (Stripe faktura): doklad ve stejné řadě a podobě jako e-shop — „nosná“ objednávka e-shopu
//    (shop_orders se subscription_id, rovnou zaplacená a doručená → žádný e-mail e-shopu, žádné DB triggery platby)
//    + generate-invoice `shop_final`. Idempotentní podle subscription_meta.stripe_invoice_id.
//  • Převod / krypto: doklad vystaví potvrzení objednávky (trg_sub_order_paid → delivered → shop_final) — tady se jen najde.
//  • Smlouva a dodatek: contract.ts (šablona document_templates, jinak vestavěná kopie téhož textu — P13 A6).
import { fmtDate, FN_URL, round2, type Row, type Sb, type SubLang, svcHeaders } from './core.ts'
import { loadDiscountRow } from './discount-sync.ts'

const KIND_CS: Record<string, string> = {
  installment: 'splátka', annual: 'roční platba', renewal: 'další období', upgrade: 'přechod na vyšší tarif',
  accelerated: 'úhrada zbývající ceny', debt: 'úhrada dlužných splátek',
}

export function receiptLabel(sub: Row, p: Row): string {
  const kind = String(p.kind || 'installment')
  const what = kind === 'installment' && p.seq ? `splátka ${p.seq}/12` : (KIND_CS[kind] || kind)
  const per = sub.starts_at && sub.ends_at ? ` (období ${fmtDate(sub.starts_at, 'cs')} – ${fmtDate(sub.ends_at, 'cs')})` : ''
  return `MotoGo24 Předplatné ${String(sub.plan_name || '')} — ${what}${per}`
}

async function genShopFinal(orderId: string, lang: SubLang, fetchImpl: typeof fetch): Promise<{ number: string | null; path: string | null; id: string | null }> {
  try {
    const r = await fetchImpl(`${FN_URL()}/functions/v1/generate-invoice`, { method: 'POST', headers: svcHeaders(),
      body: JSON.stringify({ type: 'shop_final', order_id: orderId, send_email: false, language: lang }) })
    const j = await r.json().catch(() => ({})) as Row
    if (j?.success) return { number: (j.number as string) ?? null, path: (j.pdf_path as string) ?? null, id: (j.invoice_id as string) ?? (j.id as string) ?? null }
  } catch { /* ignore */ }
  return { number: null, path: null, id: null }
}

/** Platba prvního období snížená slevovým kódem / poukazem: doklad ukáže běžnou cenu a slevu s kódem (jako doklad
 *  objednávky u převodu). Bez slevy / bez SQL slev = běžná částka bez řádku slevy (dnešní doklad). */
export async function discountLine(sb: Sb, sub: Row, p: Row, amount: number): Promise<{ list: number; discount: number; codes: unknown[] | null }> {
  const none = { list: amount, discount: 0, codes: null }
  const kind = String(p.kind || '')
  if (kind !== 'installment' && kind !== 'annual') return none
  const d = await loadDiscountRow(sb, String(sub.id))
  if (!d || Number(d.discount_period_no || 1) !== Number(p.period_no || 1)) return none
  const list = round2(Number(kind === 'annual' ? d.price_period : d.monthly_price) || 0)
  return list > amount ? { list, discount: round2(list - amount), codes: d.discount_codes as unknown[] } : none
}

/** Doklad k platbě předplatného. `p` = řádek subscription_payments (kind, seq, amount, stripe_invoice_id, order_id). */
export async function receiptFor(sb: Sb, sub: Row, p: Row, profile: Row | null, lang: SubLang, fetchImpl: typeof fetch = fetch):
  Promise<{ number: string | null; path: string | null } | null> {
  let orderId = p.order_id ? String(p.order_id) : null
  if (!orderId && p.stripe_invoice_id) {
    const inv = String(p.stripe_invoice_id)
    try {
      const { data } = await sb.from('shop_orders').select('id').eq('subscription_id', sub.id).eq('subscription_meta->>stripe_invoice_id', inv).limit(1)
      if (Array.isArray(data) && data.length) orderId = String(data[0].id)
    } catch { /* ignore */ }
    if (!orderId) {
      const amount = round2(Number(p.amount || 0))
      if (amount <= 0) return null
      const dl = await discountLine(sb, sub, p, amount)
      const now = new Date().toISOString()
      const { data: o, error } = await sb.from('shop_orders').insert({
        customer_id: sub.user_id, customer_name: profile?.full_name ?? null, customer_email: profile?.email ?? null,
        customer_phone: profile?.phone ?? null, status: 'delivered', payment_status: 'paid', payment_method: 'card',
        subtotal: dl.list, shipping_cost: 0, discount: dl.discount, total: amount, language: lang, confirmed_at: now, delivered_at: now,
        subscription_id: sub.id, subscription_meta: { stripe_invoice_id: inv, kind: p.kind ?? null, seq: p.seq ?? null, period_no: p.period_no ?? null,
          ...(dl.codes ? { discount_codes: dl.codes } : {}) },
      }).select('id').single()
      if (error || !o?.id) return null
      orderId = String(o.id)
      try {
        await sb.from('shop_order_items').insert({ order_id: orderId, product_name: receiptLabel(sub, p),
          product_sku: `predplatne-${String(sub.plan_code || 'x')}-${String(p.kind || 'platba')}`, quantity: 1, unit_price: dl.list, total_price: dl.list })
      } catch { /* doklad se vystaví i z hlavičky */ }
    }
  }
  if (!orderId) return null
  const g = await genShopFinal(orderId, lang, fetchImpl)
  if (g.id && p.id) { try { await sb.from('subscription_payments').update({ invoice_id: g.id }).eq('id', p.id).is('invoice_id', null) } catch { /* ignore */ } }
  return g.path ? { number: g.number, path: g.path } : null
}

export { amendmentFor, contractFor } from './contract.ts'
