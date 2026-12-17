// Popisky sekce Předplatné (stavy, platby, vratky) — jen čeština (Velín). Formáty: subscriptionFmt.js, chybové kódy:
// subscriptionErrors.js, časová osa: subscriptionEvents.js — vše se odtud vyváží dál, importy zůstávají beze změny.

export const STATUS = {
  pending: { label: 'Čeká na platbu', color: '#b45309', bg: '#fef3c7' },
  active: { label: 'Aktivní', color: '#15803d', bg: '#dcfce7' },
  suspended: { label: 'Pozastavené', color: '#b91c1c', bg: '#fee2e2' },
  defaulted: { label: 'Zesplatněné', color: '#fff', bg: '#b91c1c' },
  ended: { label: 'Ukončené', color: '#475569', bg: '#f1f5f9' },
  cancelled: { label: 'Zrušené', color: '#475569', bg: '#f1f5f9' },
}
export const statusOf = (s) => STATUS[s] || { label: s ? 'Jiný stav' : '—', color: '#475569', bg: '#f1f5f9' }

export const PAY_KIND = {
  installment: 'Měsíční splátka', annual: 'Roční platba', renewal: 'Obnovení', upgrade: 'Vyšší tarif',
  accelerated: 'Zesplatněný zbytek', debt: 'Dlužné splátky',
}
export const PAY_STATUS = { paid: 'Zaplaceno', failed: 'Neprošlo', refunded: 'Vráceno', void: 'Zneplatněno' }
export const DEBT_KIND = { installments: 'Dlužné splátky (konec pozastavení)', accelerated: 'Zesplatnění zbytku období' }
export const DEBT_STATUS = { open: 'Otevřená', paid: 'Zaplacená', written_off: 'Odepsaná' }
export const REFUND_REASON = {
  withdrawal: 'Odstoupení do 14 dnů', admin: 'Obsluha', late_payment: 'Pozdní / nečekaná platba', duplicate: 'Dvojí platba',
  overpayment: 'Přeplatek', renewal_unused: 'Zaplacené obnovení, které se nevyužilo',
}
export const REFUND_STATUS = { pending: 'Čeká na odeslání', sent: 'Odesláno', failed: 'Selhalo', cancelled: 'Zrušeno' }
export const SOURCE = { web: 'Web', app: 'Aplikace (Android)', app_ios: 'Aplikace (iPhone)', velin: 'Velín' }
const LANG = { cs: 'čeština', en: 'angličtina', de: 'němčina', nl: 'nizozemština', es: 'španělština', fr: 'francouzština', pl: 'polština', uk: 'ukrajinština' }
export const langLabel = (l) => LANG[l] || '—'

/** Popisek z číselníku; neznámá hodnota nikdy neukáže syrový kód ze serveru. */
export const lbl = (map, v, other = 'jiné') => (v == null || v === '' ? '—' : map[v] || other)

/** „3 dny navíc, z toho 1 prominut obsluhou“ — dny nad limit tarifu (celkem = zaplacené + prominuté). */
const daysWord = (n) => (n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní')
export function extraDaysText(total, waived) {
  const t = Number(total) || 0, w = Math.min(Math.max(Number(waived) || 0, 0), t)
  if (t <= 0) return ''
  return `${t} ${daysWord(t)} navíc${w > 0 ? `, z toho ${w} prominuto obsluhou` : ''}`
}

/** Měsíční pravidelný příjem z předplatného (roční / 12). */
export function monthlyValue(s) {
  if (s.billing === 'annual') return Number(s.price_period || 0) / 12
  return Number(s.monthly_price || 0)
}
export const isLive = (s) => ['pending', 'active', 'suspended', 'defaulted'].includes(s?.status)
/** Měsíční předplatné bez připojené karty u platební brány (stejné pravidlo jako `needs_card` serveru — p04). */
export const needsCard = (s) => !!s && ['active', 'suspended'].includes(s.status) && s.billing === 'monthly' && !s.stripe_subscription_id
export const NEEDS_CARD_TEXT = 'Karta není připojená — zákazník ji musí zadat znovu'
/** Roční předplatné, které má od dalšího období přejít na měsíční platbu, ale zákazník kartu ještě nezadal. */
export const switchNeedsCard = (s) => !!s && s.status === 'active' && s.billing === 'annual' && s.next_billing === 'monthly' && !s.switch_bound_at

// odkazy pro zákazníka (web): koupě předplatného a „Moje předplatné“ (správa, zadání karty)
const WEB = (import.meta?.env?.VITE_WEB_BASE_URL || 'https://www.motogo24.cz').replace(/\/$/, '')
export const BUY_LINK = WEB + '/predplatne'
export const MANAGE_LINK = WEB + '/moje-predplatne'

export * from './subscriptionFmt'
export * from './subscriptionErrors'
export * from './subscriptionEvents'
