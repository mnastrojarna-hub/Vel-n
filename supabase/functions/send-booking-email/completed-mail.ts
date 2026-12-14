// ===== send-booking-email/completed-mail.ts =====
// Poděkování po dokončení (booking_completed / web_booking_completed) — P-V a předplatné (P11b 4.1, 8.2, P6 §3):
//  • kód VRACENI vzniká jen za první 3 jízdy (SQL) → prázdný `discount_code` = věta / blok o slevě z DB šablony pryč
//    (záložní texty v index.ts / i18n.ts ji už podmiňují),
//  • výpůjčka z předplatného bez KF (`subscription: true` z triggeru) → bez věty o přiložené faktuře + poznámka
//    „hrazeno předplatným“. Bez těchto polí (dnešní volání s kódem) se nic nemění.

const PH = /\{\{\s*discount_code\s*\}\}/

/** Z DB šablony (před dosazením) odstraní nejmenší <p> / <div> s {{discount_code}}; prázdné obalové <div> po něm taky. */
export function stripDiscountBlock(html: string): string {
  if (!PH.test(html)) return html
  let out = html
  for (let i = 0; i < 5 && PH.test(out); i++) {
    const m = /<(p|div|li|td)\b[^>]*>(?:(?!<\/?(?:p|div|li|td)\b)[\s\S])*?\{\{\s*discount_code\s*\}\}[\s\S]*?<\/\1>/i.exec(out)
    if (!m) { out = out.replace(PH, ''); break }
    out = out.slice(0, m.index) + out.slice(m.index + m[0].length)
  }
  for (let i = 0; i < 3; i++) out = out.replace(/<div\b[^>]*>\s*<\/div>/gi, '')
  return out
}

const INVOICE_WORDS = /fakt|invoice|rechnung|factu|рахун/i

const SUB_NOTE: Record<string, string> = {
  cs: 'Pronájem byl hrazen z vašeho předplatného MotoGo24{{plan}} — fakturu za něj proto nevystavujeme.',
  en: 'Your rental was covered by your MotoGo24 subscription{{plan}}, so no invoice is issued for it.',
  de: 'Die Miete war durch Ihr MotoGo24-Abonnement{{plan}} abgedeckt — daher wird keine Rechnung ausgestellt.',
  es: 'El alquiler estaba cubierto por tu suscripción MotoGo24{{plan}}, por eso no emitimos factura.',
  fr: 'La location était couverte par votre abonnement MotoGo24{{plan}} — aucune facture n’est donc émise.',
  nl: 'De huur viel onder je MotoGo24-abonnement{{plan}}, daarom sturen we geen factuur.',
  pl: 'Wypożyczenie zostało pokryte z Twojej subskrypcji MotoGo24{{plan}} — dlatego nie wystawiamy faktury.',
  uk: 'Оренду покрито вашою підпискою MotoGo24{{plan}}, тому рахунок не виставляємо.',
}

/** Po dosazení: u výpůjčky z předplatného bez faktury odebrat větu o přiložené faktuře a doplnit poznámku. */
export function subscriptionCompletedHtml(html: string, lang: string, plan: string, hasInvoice: boolean): string {
  if (hasInvoice) return html
  const out = html.replace(/<p\b[^>]*>(?:(?!<\/?p\b)[\s\S])*?<\/p>/gi, (p) =>
    INVOICE_WORDS.test(p.replace(/<[^>]+>/g, '')) && !/href=/i.test(p) ? '' : p)
  const note = (SUB_NOTE[lang] || SUB_NOTE.cs).replace('{{plan}}', plan ? ` ${escapeHtml(plan)}` : '')
  const p = `<p>${note}</p>`
  const idx = out.search(/<p\b[^>]*>[^<]*(Těšíme|Looking forward|Wir freuen|¡Nos vemos|Au plaisir|Tot ziens|Do zobaczenia|Чекаємо|S pozdravem|Best regards)/i)
  return idx >= 0 ? out.slice(0, idx) + p + out.slice(idx) : out + p
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
}

export const isCompletedType = (t: string) => t === 'booking_completed' || t === 'web_booking_completed'
