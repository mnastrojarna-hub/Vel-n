// ===== _shared/subscription/docs.ts =====
// Doklady a smlouva předplatného (P2b §4, P6 §1, P11b 4.7).
//  • Platba KARTOU (Stripe faktura): doklad ve stejné řadě a podobě jako e-shop — „nosná“ objednávka e-shopu
//    (shop_orders se subscription_id, rovnou zaplacená a doručená → žádný e-mail e-shopu, žádné DB triggery platby)
//    + generate-invoice `shop_final`. Idempotentní podle subscription_meta.stripe_invoice_id.
//  • Převod / krypto: doklad vystaví potvrzení objednávky (trg_sub_order_paid → delivered → shop_final) — tady se jen najde.
//  • Smlouva: document_templates `subscription_contract_<billing>` / `subscription_contract` (text P5a+P5b); bez šablony
//    se NEgeneruje (právní text se nevymýšlí) → e-mail počká / obsluha dostane upozornění.
import { fmtCzk, fmtDate, FN_URL, round2, type Row, type Sb, type SubLang, svcHeaders } from './core.ts'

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
      const now = new Date().toISOString()
      const { data: o, error } = await sb.from('shop_orders').insert({
        customer_id: sub.user_id, customer_name: profile?.full_name ?? null, customer_email: profile?.email ?? null,
        customer_phone: profile?.phone ?? null, status: 'delivered', payment_status: 'paid', payment_method: 'card',
        subtotal: amount, shipping_cost: 0, discount: 0, total: amount, language: lang, confirmed_at: now, delivered_at: now,
        subscription_id: sub.id, subscription_meta: { stripe_invoice_id: inv, kind: p.kind ?? null, seq: p.seq ?? null, period_no: p.period_no ?? null },
      }).select('id').single()
      if (error || !o?.id) return null
      orderId = String(o.id)
      try {
        await sb.from('shop_order_items').insert({ order_id: orderId, product_name: receiptLabel(sub, p),
          product_sku: `predplatne-${String(sub.plan_code || 'x')}-${String(p.kind || 'platba')}`, quantity: 1, unit_price: amount, total_price: amount })
      } catch { /* doklad se vystaví i z hlavičky */ }
    }
  }
  if (!orderId) return null
  const g = await genShopFinal(orderId, lang, fetchImpl)
  if (g.id && p.id) { try { await sb.from('subscription_payments').update({ invoice_id: g.id }).eq('id', p.id).is('invoice_id', null) } catch { /* ignore */ } }
  return g.path ? { number: g.number, path: g.path } : null
}

/** Smlouva o předplatném (PDF v bucketu documents) — jednou na předplatné (contract_doc_id). null = šablona chybí / chyba. */
export async function contractFor(sb: Sb, sub: Row, profile: Row | null, render: (html: string, title: string) => Promise<Uint8Array | null>):
  Promise<{ path: string; id: string } | null> {
  try {
    if (sub.contract_doc_id) {
      const { data } = await sb.from('generated_documents').select('id, pdf_path').eq('id', sub.contract_doc_id).maybeSingle()
      if (data?.pdf_path) return { path: String(data.pdf_path), id: String(data.id) }
    }
    let tpl: Row | null = null
    for (const type of [`subscription_contract_${String(sub.billing || '')}`, 'subscription_contract']) {
      const { data } = await sb.from('document_templates').select('*').eq('type', type).eq('active', true).order('version', { ascending: false }).limit(1)
      if (Array.isArray(data) && data[0] && String(data[0].content_html || data[0].html_content || '').trim()) { tpl = data[0]; break }
    }
    if (!tpl) return null
    const vars: Record<string, string> = {
      subscription_number: String(sub.number || ''), customer_name: String(profile?.full_name || ''),
      customer_birth_date: fmtDate(profile?.date_of_birth, 'cs'), customer_email: String(profile?.email || ''), customer_phone: String(profile?.phone || ''),
      customer_address: [profile?.street, profile?.city, profile?.zip, profile?.country].filter(Boolean).join(', '),
      plan_name: String(sub.plan_name || ''), max_rental_days: String(sub.max_rental_days ?? ''), pause_days: String(sub.pause_days ?? ''),
      max_future_bookings: String(sub.max_future_bookings ?? ''), price_monthly: fmtCzk(sub.monthly_price), price_period: fmtCzk(sub.price_period),
      annual_discount_pct: String(sub.annual_discount_pct ?? ''), delivery_km_rate: fmtCzk(sub.delivery_km_rate),
      billing_label: sub.billing === 'annual' ? `jednorázově — ${fmtCzk(sub.price_period)}` : `ve 12 měsíčních splátkách po ${fmtCzk(sub.monthly_price)}`,
      branches_label: sub.staffed_branches ? 'všechny pobočky — samoobslužné i s obsluhou' : 'samoobslužné pobočky',
      contract_date: fmtDate(String(sub.contract_at || new Date().toISOString()).slice(0, 10), 'cs'),
      consent_at: fmtDate(String(sub.consent_at || sub.contract_at || '').slice(0, 10), 'cs'), contract_place: 'Mezné',
    }
    let html = String(tpl.content_html || tpl.html_content || '')
    for (const [k, v] of Object.entries(vars)) html = html.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), v)
    const id = crypto.randomUUID()
    const pdf = await render(html, 'Smlouva o předplatném ' + vars.subscription_number)
    const path = pdf ? `generated/${id}.pdf` : `generated/${id}.html`
    const body = pdf ? new Blob([pdf as unknown as BlobPart], { type: 'application/pdf' }) : new Blob([html], { type: 'text/html' })
    const up = await sb.storage.from('documents').upload(path, body, { upsert: true, contentType: pdf ? 'application/pdf' : 'text/html' })
    if (up?.error) return null
    const { error } = await sb.from('generated_documents').insert({ id, template_id: tpl.id ?? null, booking_id: null, customer_id: sub.user_id,
      filled_data: { ...vars, _doc_type: 'subscription_contract', _subscription_id: sub.id, _lang: 'cs' }, pdf_path: path })
    if (error) return null
    try { await sb.from('subscriptions').update({ contract_doc_id: id }).eq('id', sub.id) } catch { /* ignore */ }
    return { path, id }
  } catch { return null }
}
