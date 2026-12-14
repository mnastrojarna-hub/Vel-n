// Přistavení ze samoobslužné pobočky (P9b, P11b §6) — předání s obsluhou: obsluha vydá motorku a výbavu na kiosku
// kódy rezervace a protokol tam vykliká (= PŘEDVYPLNĚNÍ, bookings.handover_prefill / handover_prefilled_at, zapisuje edge
// submit-handover-protocol); zákazník protokol PODEPISUJE JEN ve Velínu (nadiktuje kód motorky) a podpisem se aktivuje.
// Bez SQL předplatného (sloupce chybí) nebo s vypnutým app_settings.subscription.self_service_delivery = dnešní chování.
import { subscriptionState, sdEnabled } from '../subscriptions/subscriptionProbe'

/** Strana s přistavením / odvozem: metoda 'delivery' NEBO vyplněná adresa (web ukládá 'store' + adresu — P11b 6.6). */
export function isDeliverySide(method, address) {
  return method === 'delivery' || !!String(address || '').trim()
}

/** SD = samoobslužná pobočka + přistavení (ne SOS náhrada, ne výpůjčka jen výbavy) + vypínač zapnutý. */
export function isSdBooking(b, branchType) {
  if (!b || b.booking_kind === 'gear' || b.sos_replacement) return false
  if (branchType !== 'samoobslužná') return false
  if (!sdEnabled(subscriptionState()) || !('handover_prefilled_at' in b)) return false
  return isDeliverySide(b.pickup_method, b.pickup_address)
}

/** Odvoz z adresy u samoobslužné pobočky (vrácení „Označit jako vrácené“ bez kódu a bez pravidla 2 h). */
export function isSdReturn(b, branchType) {
  if (!b || b.booking_kind === 'gear' || branchType !== 'samoobslužná') return false
  if (!sdEnabled(subscriptionState()) || !('handover_prefilled_at' in b)) return false
  return isDeliverySide(b.return_method, b.return_address)
}

/**
 * Předvyplnění z kiosku pro elektronický protokol ve Velínu — null, když není (nebo už je podepsáno).
 * Tolerantní k tvaru: { form:{checks, damage, notes, mileage, accessories}, mileage?, signed_at?, device_id? } i plochý formulář.
 */
export function kioskPrefill(b) {
  if (!b?.handover_prefilled_at || b.handover_protocol_filled_at) return null
  const raw = b.handover_prefill && typeof b.handover_prefill === 'object' ? b.handover_prefill : {}
  const form = raw.form && typeof raw.form === 'object' ? raw.form : raw
  const km = raw.mileage ?? raw.km ?? form.mileage
  return {
    at: raw.signed_at || b.handover_prefilled_at,
    checks: form.checks && typeof form.checks === 'object' ? form.checks : {},
    damage: form.damage && typeof form.damage === 'object' ? { checked: !!form.damage.checked, desc: String(form.damage.desc || '') } : null,
    notes: typeof form.notes === 'string' ? form.notes : '',
    mileage: km != null && String(km).trim() ? String(km).replace(/[^\d]/g, '') : '',
    accessories: Array.isArray(form.accessories) ? form.accessories : null,
  }
}

/** Zaškrtnutí výbavy podle kiosku (párování přes sloupec `field`, např. helmet_size). */
export function applyAccessoryPrefill(items, pfAcc) {
  if (!Array.isArray(pfAcc) || !pfAcc.length) return items
  const byField = Object.fromEntries(pfAcc.filter(a => a && a.field).map(a => [a.field, a]))
  return items.map(i => (i.field && byField[i.field] && typeof byField[i.field].checked === 'boolean' ? { ...i, checked: byField[i.field].checked } : i))
}
