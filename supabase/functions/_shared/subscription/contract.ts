// ===== _shared/subscription/contract.ts =====
// Smlouva o předplatném a dodatek (P13 A6, E5; text P5a + P5b). Šablona z document_templates (`subscription_contract_<úhrada>`,
// pak `subscription_contract`; upravitelná ve Velínu), a když řádek chybí / je vypnutý / prázdný, VESTAVĚNÁ kopie téhož
// textu (contract-text-*.ts) — potvrzení koupě tak nikdy neodejde bez smlouvy. Česká verze je závazná (čl. 16.3).
// Odstavce `data-only="annual|monthly"` se tisknou jen u dané úhrady; nevyplněná `{{…}}` se nikdy nevytiskne.
import { fmtDate, rpc, type Row, type Sb } from './core.ts'
import { termVars } from './contract-terms.ts'
import { CONTRACT_HTML_A } from './contract-text-a.ts'
import { CONTRACT_HTML_B } from './contract-text-b.ts'
import { CONTRACT_HTML_C } from './contract-text-c.ts'
import { AMENDMENT_HTML } from './contract-text-d.ts'

export const BUILTIN_CONTRACT_HTML = [CONTRACT_HTML_A, CONTRACT_HTML_B, CONTRACT_HTML_C].join('\n')
export { AMENDMENT_HTML }

/** `1 234` — částky ve smlouvě bez měny (text šablony má „Kč“ za proměnnou). */
const num = (n: unknown) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 }).format(Number(n) || 0).replace(/\s/g, ' ')
const day = (v: unknown) => fmtDate(String(v || '').slice(0, 10), 'cs')
/** Údaj o totožnosti do smlouvy: prázdný → „—“ (smlouva se vystaví i tak; Velín ho doplní novým vystavením). */
const dash = (v: unknown) => String(v ?? '').trim() || '—'
/** Datum z profilu (license_expiry je text): ISO → „1. 5. 2030“, jiný zápis beze změny. */
const dayOr = (v: unknown) => dash(day(v) || String(v ?? '').trim())

/** Sloupce profilu s doklady — stejné jako u nájemní smlouvy (generate-document/vars.ts). */
const DOC_COLS = 'date_of_birth, id_number, license_number, license_expiry, license_group, id_verified_until, passport_verified_until'

/** Doplní k profilu doklady (volající často nese jen kontakt); nejde načíst → profil beze změny. */
async function withDocs(sb: Sb, userId: unknown, profile: Row | null): Promise<Row | null> {
  if (!userId) return profile
  try {
    const { data, error } = await sb.from('profiles').select(DOC_COLS).eq('id', String(userId)).maybeSingle()
    if (error || !data) return profile
    const out: Row = { ...(profile || {}) }
    for (const [k, v] of Object.entries(data as Row)) if (out[k] == null || out[k] === '') out[k] = v
    return out
  } catch { return profile }
}

/** Vypustí odstavce určené jiné úhradě a doplní proměnné; nic ve tvaru {{…}} v dokumentu nezůstane. */
export function fillContract(html: string, billing: string, vars: Record<string, string>): string {
  const other = billing === 'annual' ? 'monthly' : 'annual'
  let out = String(html || '').replace(new RegExp(`<(p|div|li|tr)\\b[^>]*\\bdata-only="${other}"[^>]*>[\\s\\S]*?</\\1>\\s*`, 'g'), '')
  out = out.replace(/\s*data-only="(annual|monthly)"/g, '')
  out = out.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k) => (vars[k] ?? ''))
  return out
}

/** Proměnné smlouvy: zákazník (profil — smlouva je vždy na jméno), kopie tarifu na předplatném a lhůty z Velína (`cfg` = _sub_cfg). */
export function contractVars(sub: Row, profile: Row | null, cfg: Row | null = null): Record<string, string> {
  const annual = sub.billing === 'annual'
  const terms = termVars(cfg, sub)
  return {
    ...terms,
    subscription_number: String(sub.number || ''), customer_name: String(profile?.full_name || ''),
    customer_birth_date: day(profile?.date_of_birth), customer_email: String(profile?.email || ''), customer_phone: String(profile?.phone || ''),
    customer_address: [profile?.street, profile?.city, profile?.zip, profile?.country].filter(Boolean).join(', '),
    // Totožnost a řidičské oprávnění — stejné proměnné i zdroje jako nájemní smlouva (generate-document/vars.ts).
    customer_dob: dash(day(profile?.date_of_birth)), customer_id_number: dash(profile?.id_number),
    customer_id_expiry: dash(day(profile?.id_verified_until || profile?.passport_verified_until)),
    customer_license: dash(profile?.license_number), customer_license_expiry: dayOr(profile?.license_expiry),
    customer_license_group: dash(Array.isArray(profile?.license_group) ? (profile?.license_group as unknown[]).join(', ') : profile?.license_group),
    plan_name: String(sub.plan_name || ''), max_rental_days: String(sub.max_rental_days ?? ''), pause_days: String(sub.pause_days ?? ''),
    max_future_bookings: String(sub.max_future_bookings ?? ''), price_monthly: num(sub.monthly_price), price_period: num(sub.price_period),
    annual_discount_pct: String(sub.annual_discount_pct ?? ''), delivery_km_rate: num(sub.delivery_km_rate),
    billing_label: annual ? `jednorázově — ${num(sub.price_period)} Kč` : `ve ${terms.period_months} měsíčních splátkách po ${num(sub.monthly_price)} Kč`,
    branches_label: sub.staffed_branches ? 'všechny pobočky — samoobslužné i s obsluhou' : 'samoobslužné pobočky',
    contract_date: day(sub.contract_at || new Date().toISOString()),
    consent_at: day(sub.consent_at || sub.contract_at || new Date().toISOString()), contract_place: 'Mezné',
  }
}

async function template(sb: Sb, types: string[]): Promise<Row | null> {
  for (const type of types) {
    try {
      const { data } = await sb.from('document_templates').select('*').eq('type', type).eq('active', true).order('version', { ascending: false }).limit(1)
      if (Array.isArray(data) && data[0] && String(data[0].content_html || data[0].html_content || '').trim()) return data[0] as Row
    } catch { /* vestavěný text */ }
  }
  return null
}

type Render = (html: string, title: string) => Promise<Uint8Array | null>

/** Nastavení předplatného z Velína (_sub_cfg); nejde načíst → null = výchozí hodnoty (contract-terms.ts). */
async function loadTerms(sb: Sb, cfg: Row | null | undefined): Promise<Row | null> {
  if (cfg) return cfg
  const r = await rpc(sb, '_sub_cfg', {})
  return r.data && !r.error ? ((r.data.value ?? r.data) as Row) : null
}

async function store(sb: Sb, sub: Row, html: string, title: string, tplId: unknown, filled: Row, render: Render): Promise<{ path: string; id: string } | null> {
  const id = crypto.randomUUID()
  let pdf: Uint8Array | null = null
  try { pdf = await render(html, title) } catch { pdf = null }
  const path = pdf ? `generated/${id}.pdf` : `generated/${id}.html`
  const body = pdf ? new Blob([pdf as unknown as BlobPart], { type: 'application/pdf' }) : new Blob([html], { type: 'text/html' })
  const up = await sb.storage.from('documents').upload(path, body, { upsert: true, contentType: pdf ? 'application/pdf' : 'text/html' })
  if (up?.error) return null
  const { error } = await sb.from('generated_documents').insert({ id, template_id: tplId ?? null, booking_id: null, customer_id: sub.user_id, filled_data: filled, pdf_path: path })
  return error ? null : { path, id }
}

/** Smlouva o předplatném — jednou na předplatné (contract_doc_id). null = jen technická chyba (úložiště / DB) → zkusit znovu. */
export async function contractFor(sb: Sb, sub: Row, profile: Row | null, render: Render, cfg: Row | null = null): Promise<{ path: string; id: string; builtin: boolean } | null> {
  try {
    if (sub.contract_doc_id) {
      const { data } = await sb.from('generated_documents').select('id, pdf_path').eq('id', sub.contract_doc_id).maybeSingle()
      if (data?.pdf_path) return { path: String(data.pdf_path), id: String(data.id), builtin: false }
    }
    const tpl = await template(sb, [`subscription_contract_${String(sub.billing || '')}`, 'subscription_contract'])
    const vars = contractVars(sub, await withDocs(sb, sub.user_id, profile), await loadTerms(sb, cfg))
    const html = fillContract(tpl ? String(tpl.content_html || tpl.html_content) : BUILTIN_CONTRACT_HTML, String(sub.billing || ''), vars)
    const doc = await store(sb, sub, html, 'Smlouva o předplatném ' + vars.subscription_number, tpl?.id,
      { ...vars, _doc_type: 'subscription_contract', _subscription_id: sub.id, _lang: 'cs', _builtin_text: !tpl }, render)
    if (!doc) return null
    try { await sb.from('subscriptions').update({ contract_doc_id: doc.id }).eq('id', sub.id) } catch { /* ignore */ }
    return { ...doc, builtin: !tpl }
  } catch { return null }
}

/** Dodatek při přechodu na vyšší tarif — jednou na platbu doplatku (filled_data._payment_id). null = nevystaven. */
export async function amendmentFor(sb: Sb, sub: Row, profile: Row | null, p: Row, previousPlan: string, render: Render, cfg: Row | null = null): Promise<{ path: string; id: string } | null> {
  try {
    if (!p?.id) return null
    const { data: old } = await sb.from('generated_documents').select('id, pdf_path').eq('customer_id', sub.user_id).eq('filled_data->>_payment_id', String(p.id)).limit(1)
    if (old?.[0]?.pdf_path) return { path: String(old[0].pdf_path), id: String(old[0].id) }
    const tpl = await template(sb, ['subscription_amendment'])
    const vars: Record<string, string> = { ...contractVars(sub, await withDocs(sb, sub.user_id, profile), await loadTerms(sb, cfg)), previous_plan_name: previousPlan, upgrade_amount: num(p.amount), effective_date: day(p.paid_at || new Date().toISOString()),
      amendment_date: day(p.paid_at || new Date().toISOString()), period_end: day(sub.ends_at) }
    const html = fillContract(tpl ? String(tpl.content_html || tpl.html_content) : AMENDMENT_HTML, String(sub.billing || ''), vars)
    return await store(sb, sub, html, 'Dodatek ke smlouvě o předplatném ' + vars.subscription_number, tpl?.id,
      { ...vars, _doc_type: 'subscription_amendment', _subscription_id: sub.id, _payment_id: String(p.id), _lang: 'cs' }, render)
  } catch { return null }
}
