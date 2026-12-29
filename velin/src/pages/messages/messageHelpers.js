export const CHANNEL_LABELS = { sms: 'SMS', email: 'E-mail', whatsapp: 'WhatsApp' }
export const CHAR_LIMITS = { sms: 160, whatsapp: 1600 }

// Skupiny příjemců (ruční hromadné odeslání i kampaně)
export const BULK_SEGMENTS = [
  { value: 'all', icon: '📋', label: 'Všichni zákazníci', desc: 'Všichni s vyplněným kontaktem' },
  { value: 'vip', icon: '⭐', label: 'VIP zákazníci', desc: 'Skóre zákazníka nad 80' },
  { value: 'past_customers', icon: '🏍️', label: 'Minulí zákazníci', desc: 'Aspoň 1 dokončená rezervace' },
  { value: 'new_no_booking', icon: '👋', label: 'Noví bez rezervace', desc: 'Registrovaní, ale dosud si nepůjčili' },
]
export const CAMPAIGN_SEGMENTS = BULK_SEGMENTS.map(s => (s.value === 'all' ? { ...s, desc: 'Zákazníci se souhlasem s marketingem' } : s))

export const COUNTRY_OPTIONS = [
  { value: '', label: 'Všechny země' },
  { value: 'CZ', label: 'Česko' },
  { value: 'SK', label: 'Slovensko' },
  { value: 'DE', label: 'Německo' },
  { value: 'AT', label: 'Rakousko' },
  { value: 'PL', label: 'Polsko' },
]

export const LANGUAGE_OPTIONS = [
  { value: '', label: 'Všechny jazyky' },
  { value: 'cs', label: 'Čeština' },
  { value: 'en', label: 'English' },
  { value: 'de', label: 'Deutsch' },
  { value: 'es', label: 'Español' },
  { value: 'fr', label: 'Français' },
  { value: 'nl', label: 'Nederlands' },
  { value: 'pl', label: 'Polski' },
  { value: 'uk', label: 'Українська' },
]

const GSM7 = /^[A-Za-z0-9 @\u00a3\$\u00a5\u00e8\u00e9\u00f9\u00ec\u00f2\u00c7\n\u00d8\u00f8\r\u00c5\u00e5\u0394_\u03a6\u0393\u039b\u03a9\u03a0\u03a8\u03a3\u0398\u039e\u00c6\u00e6\u00df\u00c9 !"#\u00a4%&'()*+,\-./:;<=>?\u00a1\u00c4\u00d6\u00d1\u00dc\u00a7\u00bf\u00e4\u00f6\u00f1\u00fc\u00e0^{}\\[~\]|\u20ac]*$/

export function calcSmsSegments(text) {
  if (!text) return { chars: 0, segments: 0, perSegment: 160, isUcs2: false }
  const isUcs2 = !GSM7.test(text)
  const perSegment = isUcs2 ? (text.length > 70 ? 67 : 70) : (text.length > 160 ? 153 : 160)
  const segments = text.length === 0 ? 0 : Math.ceil(text.length / perSegment)
  return { chars: text.length, segments, perSegment, isUcs2 }
}

export function extractVariables(templateContent) {
  if (!templateContent) return []
  const matches = templateContent.match(/\{\{(\w+)\}\}/g)
  if (!matches) return []
  return [...new Set(matches.map(m => m.replace(/\{\{|\}\}/g, '')))]
}

export function replaceVariables(templateContent, vars) {
  if (!templateContent) return ''
  let result = templateContent
  Object.entries(vars).forEach(([key, val]) => {
    result = result.replaceAll(`{{${key}}}`, val || `{{${key}}}`)
  })
  return result
}

/** Celý text odeslané zprávy z historie (`body`); u e-mailu bez značek HTML. Náhled má jen prvních 160 znaků. */
export function fullText(log) {
  const body = log.body || ''
  if (log.channel !== 'email' || !body.includes('<')) return body || log.content_preview || '—'
  const doc = new DOMParser().parseFromString(body, 'text/html')
  doc.querySelectorAll('style,script,head').forEach(n => n.remove())
  doc.querySelectorAll('br,p,div,tr,h1,h2,h3,li').forEach(n => n.append('\n'))
  const text = (doc.body.textContent || '').split('\n').map(l => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return text || log.content_preview || '—'
}

/** Odhad ceny jedné SMS a jedné zprávy na WhatsApp (jen pro náhledy; skutečná cena je v historii zpráv). */
export const SMS_PRICE = 1.35
export const WA_PRICE = 2.5

/** Hledaný text do filtru `or(…ilike…)` — čárka, závorky a uvozovky by dotaz rozbily. */
export const likeTerm = s => String(s || '').replace(/[,()"\\%]/g, ' ').trim()
