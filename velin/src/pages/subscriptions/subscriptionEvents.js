// Časová osa předplatného: každý druh události ze serveru (SQL `_sub_event`, edge subscription-*) česky + stručný
// popis jejích údajů. Neznámý druh dostane obecný popisek — syrový kód se obsluze neukazuje.
import { fmtDate, fmtKc } from './subscriptionFmt'
import { FIELD, REVIVE_BLOCK, ruleLabel, errText, knownErr } from './subscriptionErrors'

export const BILLING = { monthly: 'Měsíčně (karta)', annual: 'Ročně' }
export const CHANNEL = { card: 'Karta', bank: 'Převod / QR', crypto: 'Kryptoměna' }
/** Způsob úhrady jedné platby / vratky (širší než kanál předplatného). */
export const METHOD = { ...CHANNEL, cash: 'Hotově', bank_transfer: 'Převod / QR', subscription: 'Předplatné' }
export const CONFLICT = {
  pause: 'Kolize s pauzou po pozdním vrácení', validity: 'Mimo platnost předplatného', overdue: 'Neuhrazená platba',
  sub_pause: 'Kolize s pauzou po pozdním vrácení', sub_pause_between: 'Kolize s pauzou mezi výpůjčkami',
  sub_outside_validity: 'Mimo platnost předplatného', sub_payment_overdue: 'Neuhrazená platba', sub_ended: 'Předplatné skončilo',
}
export const conflictLabel = (c) => CONFLICT[c] || 'Kolize s pravidly předplatného'

export const EVENT = {
  created: 'Založeno', checkout_created: 'Zákazník otevřel platbu kartou', activated: 'Aktivováno', replaced: 'Nahrazeno novým / zrušeno',
  pending_expired: 'Nezaplaceno — vypršelo', payment_installment: 'Splátka přijata', payment_debt: 'Dluh uhrazen',
  payment_accelerated: 'Zesplatněný zbytek uhrazen', payment_failed: 'Platba neprošla', payment_reversed: 'Platba vrácena bankou / stornována',
  dunning_reminder: 'Upomínka', suspended: 'Pozastaveno pro neplacení', final_notice: 'Poslední výzva před zesplatněním', accelerated: 'Zesplatněno',
  renewal_notice: 'Upozornění na obnovení', renewal_stop: 'Stržení dalšího období zastaveno', renewal_unstop: 'Stržení dalšího období znovu povoleno',
  renewal_charge: 'Stržení obnovení', renewal_paid: 'Obnovení zaplaceno', renewal_failed: 'Obnovení neprošlo',
  renewal_shortfall: 'Obnovení zaplaceno jen zčásti', renewed: 'Obnoveno na další období', ended: 'Skončilo', conflict: 'Kolize výpůjčky',
  withdrawn: 'Odstoupení od smlouvy', upgraded: 'Vyšší tarif', auto_renew_on: 'Automatické obnovení zapnuto', auto_renew_off: 'Automatické obnovení vypnuto',
  early_start: 'Souhlas „čerpat hned“', next_plan_set: 'Tarif / platba dalšího období', billing_set: 'Způsob platby dalšího období nastaven',
  switch_monthly_request: 'Přechod na měsíční platbu — čeká na kartu zákazníka', switch_bound: 'Karta pro měsíční platbu připojena',
  switch_unbound: 'Přechod na měsíční platbu zrušen', card_bound: 'Karta připojena', card_lost: 'Karta odpojena — zákazník ji musí zadat znovu',
  stripe_void_invoice: 'Neplatné výzvy u platební brány zrušeny', late_payment_refund: 'Pozdní / nečekaná platba — zařazena k vrácení',
  not_revived: 'Pozdní platba předplatné neobnovila', revived: 'Obnoveno pozdní platbou', order_paid_failed: 'Platbu objednávky se nepodařilo zpracovat',
  refund_sent: 'Vratka odeslána', refund_failed: 'Vratka selhala', refund_cancelled: 'Vratka zrušena',
  refund_crypto_linked: 'Vratka propojena s krypto vratkou', refund_crypto_partial: 'Krypto vratka odeslána jen zčásti — zbytek převodem',
  admin_suspend: 'Obsluha: pozastaveno', admin_resume: 'Obsluha: obnoveno', admin_end: 'Obsluha: ukončeno', admin_cancel: 'Obsluha: zrušeno',
  admin_update: 'Obsluha: úprava', admin_debt_write_off: 'Obsluha: odpis pohledávky', admin_change: 'Obsluha: úprava výpůjčky',
  admin_set_billing: 'Obsluha: roční ↔ měsíční platba', admin_mark_paid: 'Obsluha: označeno jako zaplacené',
  admin_mark_paid_refused: 'Obsluha: zápis platby odmítnut — nic se nezapsalo',
  admin_booking_created: 'Obsluha: výpůjčka z předplatného', admin_booking: 'Obsluha: výpůjčka z předplatného',
  booking_applied: 'Výpůjčka z předplatného', booking_changed: 'Změna výpůjčky', booking_swapped: 'Výměna motorky', booking_cancelled: 'Zrušená výpůjčka',
  free_cancel: 'Storno výpůjčky zdarma', resend_contract: 'Znovu poslat smlouvu', resend_confirmation: 'Znovu poslat potvrzení',
  resend_payment_request: 'Znovu poslat výzvu k platbě', staff_alert: 'Upozornění pro obsluhu', tick_error: 'Chyba noční údržby předplatného',
}
export const eventLabel = (t) => EVENT[t] || (String(t || '').startsWith('resend_') ? 'Znovu odeslaný e-mail'
  : String(t || '').startsWith('admin_') ? 'Zásah obsluhy' : String(t || '').startsWith('payment_') ? 'Platba' : 'Jiná událost')

/** Důvod konce (`subscriptions.cancel_reason`, událost `ended.reason`); volný text obsluhy se vrací tak, jak je. */
const END_REASON = {
  account_deleted: 'smazaný účet zákazníka', auto_renew_off: 'zákazník vypnul obnovení', pending_expired: 'nezaplaceno včas',
  replaced: 'nahrazeno novým předplatným', suspended_by_staff: 'skončilo pozastavené obsluhou', withdrawal: 'odstoupení od smlouvy',
  defaulted: 'zesplatněno — neuhrazeno', payment_overdue: 'neuhrazená platba', renewal_failed: 'obnovení se nepodařilo zaplatit',
  not_renewed: 'neobnoveno', admin: 'ukončila obsluha', admin_end: 'ukončila obsluha', admin_cancel: 'zrušila obsluha',
  card_lost: 'karta odpojena', renewal_paid: 'obnovení zaplaceno',
}
export function endReasonLabel(v) {
  const s = String(v || '').trim()
  if (!s) return ''
  return END_REASON[s] || (/^[a-z0-9_]+$/.test(s) ? 'jiný důvod' : s)
}

const WHAT = { purchase: 'první platba', renewal: 'obnovení', installment: 'měsíční splátka' }
const WHICH = { current: 'běžící období', next_period: 'další období', previous: 'dřívější karta' }
const MODE = { continued: 'pokračuje stejné období', first_activation: 'první aktivace', new_period: 'nové období' }
const val = (k, v) => (typeof v === 'boolean' ? (v ? 'ano' : 'ne') : v == null || v === '' ? '—'
  : k === 'ends_at' || k === 'usable_from' ? fmtDate(v) : k === 'plan_code' ? String(v).toUpperCase() : String(v))

/** Stručný popis údajů události (jen česky — technické identifikátory se nevypisují). */
export function eventDetail(e) {
  const d = e?.data || {}
  const parts = []
  if (d.note) parts.push(String(d.note))
  if (d.what) parts.push(WHAT[d.what] || (String(d.what).startsWith('debt:') ? 'pohledávka' : 'platba'))
  if (d.amount != null) parts.push(fmtKc(d.amount))
  if (d.fields && typeof d.fields === 'object') parts.push(Object.entries(d.fields).map(([k, v]) => `${FIELD[k] || 'další údaj'}: ${val(k, v)}`).join(', '))
  if (d.from && d.to) parts.push(`${String(d.from).toUpperCase()} → ${String(d.to).toUpperCase()}`)
  else if (d.plan || d.plan_code) parts.push(String(d.plan || d.plan_code).toUpperCase())
  if (d.billing) parts.push(BILLING[d.billing] || 'jiná platba')
  if (d.next_billing) parts.push(`další období: ${BILLING[d.next_billing] || 'jiná platba'}`)
  if (d.method || d.channel) parts.push(String(METHOD[d.method || d.channel] || 'jiný způsob úhrady').toLowerCase())
  if (Array.isArray(d.overridden) && d.overridden.length) parts.push(`přebito: ${d.overridden.map(ruleLabel).join(' ')}`)
  if (e?.type === 'admin_mark_paid_refused') parts.push(`důvod: ${errText({ code: d.error || 'error', data: { code: d.code } })}`)
  else if (e?.type === 'not_revived') parts.push(REVIVE_BLOCK[d.code] || 'předplatné je ukončené')
  else if (e?.type === 'conflict' && d.code) parts.push(conflictLabel(d.code))
  if (d.reason) parts.push(endReasonLabel(d.reason))
  if (d.which) parts.push(WHICH[d.which] || 'karta')
  if (d.mode) parts.push(MODE[d.mode] || 'obnoveno')
  if (d.revived) parts.push('předplatné obnoveno')
  if (d.needs_card) parts.push('zákazník nemá uloženou kartu')
  if (d.day != null) parts.push(`${d.day}. den`)
  if (d.due != null && d.paid != null) parts.push(`mělo být ${fmtKc(d.due)}, přišlo ${fmtKc(d.paid)}`)
  if (d.uncovered_czk != null) parts.push(`kryptoměnou ${fmtKc(d.covered_czk)}, zbývá převodem ${fmtKc(d.uncovered_czk)}`)
  if (d.refund_percent != null) parts.push(`vráceno ${d.refund_percent} %${d.refund_amount != null ? ` (${fmtKc(d.refund_amount)})` : ''}`)
  if (d.debt != null && Number(d.debt) > 0) parts.push(`pohledávka ${fmtKc(d.debt)}`)
  if (d.ends_at && !d.fields) parts.push(`do ${fmtDate(d.ends_at)}`)
  if (d.subject) parts.push(String(d.subject))
  if (d.error && e?.type !== 'admin_mark_paid_refused') parts.push(knownErr(String(d.error).replace(/^no_fallback_.*/, 'no_fallback_')) ? errText({ code: d.error }) : `technická zpráva: ${String(d.error).slice(0, 160)}`)
  return parts.join(' · ')
}
