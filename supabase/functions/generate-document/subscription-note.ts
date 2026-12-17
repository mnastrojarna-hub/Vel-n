// ===== generate-document/subscription-note.ts =====
// Výpůjčka z předplatného (P13 E5, R18): nájemní smlouva / předávací protokol rezervace se `subscription_id` nese
// rámeček „hrazeno předplatným“ s počtem dní v tarifu, dny navíc, přistavením a celkovou částkou. Text česky z
// document_templates `rental_contract_subscription_note` (upravitelný ve Velínu), jinak vestavěná kopie; v cizojazyčném
// dokumentu vestavěný překlad. Rezervace bez předplatného / DB bez sloupců předplatného → prázdný řetězec (dnešní stav).
import { RENTAL_SUB_NOTE_HTML } from '../_shared/subscription/contract-text-d.ts'

// deno-lint-ignore no-explicit-any
type Any = any
export const SUB_NOTE_SLUGS = new Set(['rental_contract', 'handover_protocol'])
export const SUB_NOTE_TEMPLATE = 'rental_contract_subscription_note'

// [titulek, tarif, smlouva č., řádek „hrazeno“, dny navíc, přistavení, další služby, celkem]
const L: Record<string, string[]> = {
  en: ['Rental under the MotoGo24 Subscription', 'plan', 'subscription agreement no.', 'Motorcycle rent and gear hire within the plan ({d} days) are <strong>covered by the subscription — 0 CZK</strong>.',
    'Days beyond the plan', 'Delivery and collection', 'Other paid services', 'Total payable for this rental'],
  de: ['Miete im Rahmen des MotoGo24 Abonnements', 'Tarif', 'Abonnementvertrag Nr.', 'Motorradmiete und Ausrüstungsverleih im Tarifumfang ({d} Tage) sind <strong>durch das Abonnement gedeckt — 0 CZK</strong>.',
    'Tage über den Tarif hinaus', 'Zustellung und Abholung', 'Weitere kostenpflichtige Leistungen', 'Für diese Miete insgesamt zu zahlen'],
  es: ['Alquiler con la Suscripción MotoGo24', 'tarifa', 'contrato de suscripción n.º', 'El alquiler de la moto y del equipamiento dentro de la tarifa ({d} días) está <strong>cubierto por la suscripción — 0 CZK</strong>.',
    'Días fuera de la tarifa', 'Entrega y recogida', 'Otros servicios de pago', 'Total a pagar por este alquiler'],
  fr: ['Location dans le cadre de l’Abonnement MotoGo24', 'formule', 'contrat d’abonnement n°', 'La location de la moto et de l’équipement dans la limite de la formule ({d} jours) est <strong>couverte par l’abonnement — 0 CZK</strong>.',
    'Jours au-delà de la formule', 'Livraison et reprise', 'Autres services payants', 'Total à payer pour cette location'],
  nl: ['Verhuur binnen het MotoGo24 Abonnement', 'tarief', 'abonnementsovereenkomst nr.', 'De huur van de motor en de uitrusting binnen het tarief ({d} dagen) is <strong>gedekt door het abonnement — 0 CZK</strong>.',
    'Dagen buiten het tarief', 'Bezorgen en ophalen', 'Overige betaalde diensten', 'Totaal te betalen voor deze verhuur'],
  pl: ['Wypożyczenie w ramach Abonamentu MotoGo24', 'taryfa', 'umowa abonamentowa nr', 'Najem motocykla i wypożyczenie wyposażenia w zakresie taryfy ({d} dni) są <strong>pokryte abonamentem — 0 CZK</strong>.',
    'Dni ponad taryfę', 'Dostawa i odbiór', 'Inne płatne usługi', 'Łącznie do zapłaty za to wypożyczenie'],
  uk: ['Прокат у межах Передплати MotoGo24', 'тариф', 'договір передплати №', 'Оренда мотоцикла та прокат спорядження в межах тарифу ({d} днів) <strong>покриваються передплатою — 0 CZK</strong>.',
    'Дні понад тариф', 'Доставка та вивезення', 'Інші платні послуги', 'Усього до сплати за цей прокат'],
}

const num = (n: unknown) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 }).format(Number(n) || 0).replace(/\s/g, ' ')
const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] as string))

/** Počet dní výpůjčky (včetně prvního i posledního dne). */
export function rentalDays(b: Any): number {
  const a = Date.parse(String(b?.start_date || '').slice(0, 10)), z = Date.parse(String(b?.end_date || '').slice(0, 10))
  return Number.isFinite(a) && Number.isFinite(z) && z >= a ? Math.round((z - a) / 86400000) + 1 : 0
}

export function subNoteVars(b: Any, sub: Any): Record<string, string> {
  // subscription_extra_days = VŠECHNY dny nad limit tarifu (zaplacené + odpuštěné obsluhou, P12c §10); platí se jen
  // neodpuštěné — odpuštěné se počítají mezi dny kryté předplatným. Sloupec `subscription_extra_waived` chybí → 0.
  const total = Math.max(0, Number(b?.subscription_extra_days) || 0)
  const waived = Math.min(total, Math.max(0, Number(b?.subscription_extra_waived) || 0))
  const extra = total - waived
  return {
    sub_plan_name: esc(sub?.plan_name || ''), sub_number: esc(sub?.number || ''),
    sub_covered_days: String(Math.max(0, rentalDays(b) - extra)), sub_extra_days: String(extra),
    sub_extra_price: num(b?.subscription_extra_paid), delivery_fee: num(b?.delivery_fee), extras_price: num(b?.extras_price), total_price: num(b?.total_price),
  }
}

/** Vyplněný rámeček (HTML). `tplHtml` = český text šablony z DB; cizí jazyk dokumentu → vestavěný překlad. */
export function renderSubNote(b: Any, sub: Any, docLang: string, tplHtml?: string | null): string {
  const v = subNoteVars(b, sub)
  const t = L[docLang]
  if (t) {
    return `<div class="subscription-note" style="border:1px solid #1a8a18;border-radius:6px;padding:8px 10px;margin:10px 0;font-size:12px">`
      + `<p style="margin:0 0 4px"><strong>${t[0]}</strong> — ${t[1]} ${v.sub_plan_name}, ${t[2]} ${v.sub_number}.</p>`
      + `<p style="margin:0 0 4px">${t[3].replace('{d}', v.sub_covered_days)}</p>`
      + `<p style="margin:0 0 4px">${t[4]}: ${v.sub_extra_days} — ${v.sub_extra_price} CZK. ${t[5]}: ${v.delivery_fee} CZK. ${t[6]}: ${v.extras_price} CZK.</p>`
      + `<p style="margin:0"><strong>${t[7]}: ${v.total_price} CZK.</strong></p></div>`
  }
  return String(tplHtml && tplHtml.trim() ? tplHtml : RENTAL_SUB_NOTE_HTML).replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k) => v[k] ?? '')
}

/** Vloží rámeček: na místo {{subscription_note}}, jinak za první nadpis dokumentu (starší šablony proměnnou nemají). */
export function placeSubNote(html: string, note: string): string {
  if (/\{\{\s*subscription_note\s*\}\}/.test(html)) return html.replace(/\{\{\s*subscription_note\s*\}\}/g, note)
  if (!note) return html
  const m = html.match(/<\/h[12]>/i)
  return m && m.index != null ? html.slice(0, m.index + m[0].length) + '\n' + note + html.slice(m.index + m[0].length) : note + html
}

/** Rámeček pro daný dokument; '' když se netýká (jiný dokument, rezervace bez předplatného, chybí tabulky). */
export async function subscriptionNote(sb: Any, booking: Any, slug: string, docLang: string): Promise<string> {
  try {
    if (!SUB_NOTE_SLUGS.has(slug) || !booking?.subscription_id) return ''
    const { data: sub, error } = await sb.from('subscriptions').select('number, plan_name').eq('id', booking.subscription_id).maybeSingle()
    if (error || !sub) return ''
    let tpl: string | null = null
    if (!L[docLang]) {
      try {
        const { data } = await sb.from('document_templates').select('content_html').eq('type', SUB_NOTE_TEMPLATE).eq('active', true).order('version', { ascending: false }).limit(1)
        tpl = (data?.[0]?.content_html as string) || null
      } catch { /* vestavěný text */ }
    }
    return renderSubNote(booking, sub, docLang, tpl)
  } catch { return '' }
}
