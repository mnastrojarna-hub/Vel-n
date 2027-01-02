// ===== mcp-server/facts.ts =====
// Fakta pro externí AI nástroje (MCP) — audit i18n 2026-10-10 (AI-09): dřívější statické texty
// tvrdily „24/7 nonstop přes kódy" pro Mezná, jen jednu pobočku, výjezd do zahraničí bez omezení,
// storno „individuálně", A od 24 / 21 let a byly jen česky. Zdroj: závazná fakta majitele
// (_shared/agent-knowledge/owner-facts.ts), site.policies (foreign_travel) a FAQ z DB v jazyce
// klienta. Anglicky (MCP klient je mezinárodní); závazné je české znění VOP.

import { SUPPORT_HOURS_EN } from '../_shared/agent-knowledge/contact-hours.ts'
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { normLang, siteUrl } from '../_shared/agent-knowledge/site-url.ts'

export const LANG_ENUM = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk']

export function keyFacts(lang: unknown, foreignTravelCs?: string): Array<{ q: string; a: string }> {
  const L = normLang(lang, 'en')
  return [
    { q: 'Deposit?', a: 'None — MotoGo24 takes no deposit and blocks nothing on the card (0 CZK).' },
    { q: 'Damage / excess?', a: '100 % contractual damage cover: the renter\'s excess is 0 CZK when the rental conditions are kept (General Terms art. 7). Exceptions and theft rules are in art. 7 of the binding Czech General Terms — never promise "no liability whatsoever".' },
    { q: 'Branches and opening hours?', a: 'Two branches, both NONSTOP (pick-up and return any time 0–24 h according to the booking): Mezná 9, Pelhřimov — staffed (handover by staff at the booked time; earliest 1–6 h after booking and payment); Velké Němčice — 100 % self-service with access codes from the app/e-mail, 24/7. Delivery/collection to an address anywhere in Czechia only for motorcycles from Mezná; Velké Němčice motorcycles are picked up and returned only at that branch.' },
    { q: 'Phone support?', a: `+420 774 256 271 — general enquiries ${SUPPORT_HOURS_EN}; SOS line (breakdown, accident, theft during a rental) 24/7. The AI assistant on the website answers 24/7. During a rental you can also use the SOS button in the MotoGo24 app.` },
    { q: 'Return conditions?', a: 'No refuelling needed anywhere (a full tank is not required) — just do not return the motorcycle with the fuel reserve warning light on (at the self-service branch Velké Němčice it must not be on). Washing: only at the self-service branch Velké Němčice must the motorcycle be returned washed; at the staffed branch Mezná (also when returning at another agreed place) no washing is needed.' },
    { q: 'Fuel?', a: 'MotoGo24 does not manage the fuel level: the motorcycle is handed over with whatever is in the tank (never promise a full tank or a specific amount), the customer refuels on the way as needed. There is no refuelling fee or fuel charge.' },
    { q: 'Mileage / travel abroad?', a: `Unlimited kilometres within the Green Card countries. Binding Czech rule: ${foreignTravelCs || 'travel to Russia, Ukraine and Kosovo is forbidden.'}` },
    { q: 'Cancellation?', a: 'Per the binding Czech General Terms (art. 3): free up to 7 days (168 h) before the start; 2–7 days before = fee up to 50 %; less than 2 days or no-show = 100 %. A paid booking that has not been picked up can be moved free of charge to other dates of the same length (at the latest on the start day, if the motorcycle is available).' },
    { q: 'Payment and currency?', a: 'Prices are in CZK and everything is paid in advance online: card, Apple Pay, Google Pay; where offered also QR / bank transfer and cryptocurrency (the amount is set in CZK and converted at the moment of payment). EUR/PLN prices on the website are approximate. No cash.' },
    { q: 'Driving licence?', a: 'A1 from 16 (≤ 11 kW / 125 cc), A2 from 18 (≤ 35 kW), A from 24 (or from 20 with 2 years of A2); B allows 125 cc automatic scooters under Czech legal conditions; kids/off-road bikes need no licence (off public roads only). The renter must be 18+.' },
    { q: 'Gear?', a: 'With a motorcycle rental, rider gear (helmet, jacket, trousers, gloves) is included; boots and passenger gear cost extra (one price for the whole rental).' },
    { q: 'Gear only, without a motorcycle?', a: `Yes — riding gear (helmet, jacket, trousers, gloves, boots; single items or sets) can be rented on its own as a regular booking; current prices (first day and each further day) come from the live price list — tool motogo_gear_rental or ${siteUrl(L, '/pujceni-obleceni')}. Only an identity document (ID card or passport) and age 18+ are needed — no driving licence. Staffed branch Mezná: handover by staff; self-service branch Velké Němčice: a locker code (plus the gate key-box code) after payment and ID check, sizes and signature on the branch display, return confirmed on the display. No loyalty discount; gift vouchers can be used, promo codes unless limited to motorcycles.` },
    { q: 'Languages and legal documents?', a: `Website and documents in cs, en, de, es, fr, nl, pl, uk — the Czech version of the General Terms, rental contract and GDPR policy is binding (translations are informative). General Terms: ${siteUrl(L, '/dokumenty/obchodni-podminky')}` },
    { q: 'Mobile app?', a: 'Free MotoGo24 app on the App Store (iPhone) https://apps.apple.com/cz/app/id6806045151 and on Google Play (Android) https://play.google.com/store/apps/details?id=com.motogo24.app — booking, documents, access codes, reservation changes and the SOS button.' },
    { q: 'How to book?', a: `Online: ${siteUrl(L, '/katalog')} — the MCP tool motogo_booking_link returns a link to the booking form with the motorcycle and dates prefilled; the customer completes the booking and pays online there.` },
  ]
}

/** FAQ z DB (faq_items, jen published) v jazyce klienta, filtr dle klíčového slova. */
export async function dbFaq(sb: SupabaseClient, lang: unknown, query: string): Promise<Array<{ q: string; a: string }>> {
  const L = normLang(lang, 'en')
  const strip = (s: unknown) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  try {
    const { data } = await sb.from('faq_items').select('question, answer, translations, sort_order')
      .eq('published', true).order('category_key').order('sort_order')
    const out = ((data || []) as Array<Record<string, unknown>>).map((r) => {
      const tr = (r.translations as Record<string, { question?: string; answer?: string }> | null)?.[L] || {}
      return { q: strip(L !== 'cs' && tr.question ? tr.question : r.question), a: strip(L !== 'cs' && tr.answer ? tr.answer : r.answer) }
    }).filter((f) => f.q && f.a)
    const q = query.toLowerCase().trim()
    return q ? out.filter((f) => (f.q + ' ' + f.a).toLowerCase().includes(q)) : out
  } catch { return [] }
}

export async function foreignTravelCs(sb: SupabaseClient): Promise<string | undefined> {
  try {
    const { data } = await sb.from('app_settings').select('value').eq('key', 'site.policies').maybeSingle()
    const v = (data?.value as Record<string, unknown> | null)?.foreign_travel
    return typeof v === 'string' && v.trim() ? v.trim() : undefined
  } catch { return undefined }
}

/** Markdown pro resources motogo://about a motogo://policies. */
export function factsMarkdown(title: string, facts: Array<{ q: string; a: string }>): string {
  return `# ${title}\n\n` + facts.map((f) => `## ${f.q}\n\n${f.a}\n`).join('\n')
}
