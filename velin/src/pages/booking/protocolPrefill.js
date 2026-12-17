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

const asObj = (v) => {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v
  if (typeof v === 'string' && v.trim().startsWith('{')) { try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : null } catch { return null } }
  return null
}
const asBool = (v) => (typeof v === 'boolean' ? v : v === 'true' || v === 1 ? true : v === 'false' || v === 0 ? false : null)

/** Kdo předvyplnil (P13 C7 `by`): text, nebo objekt { name | full_name | email | device_id | kiosk }; `by: 'kiosk'` + `device_id` = jednotka. */
function prefillBy(by, raw) {
  if (typeof by === 'string') return by.trim() === 'kiosk' ? (raw.device_id ? `jednotka ${String(raw.device_id).slice(0, 40)}` : '') : by.trim()
  const o = asObj(by) || {}
  return String(o.name || o.full_name || o.email || o.device_id || o.kiosk || raw.device_id || '').trim()
}

/**
 * Předvyplnění z kiosku pro elektronický protokol ve Velínu — null, když není (nebo už je podepsáno).
 * Smluvní tvar (P13 C7, zapisuje edge submit-handover-protocol, mode `kiosk_prefill`):
 *   { form: { checks, damage, notes, mileage, accessories, moto_equipment? }, mileage, signed_at, by: 'kiosk', device_id }
 * `form.moto_equipment` = výbava motorky z kiosku ([{ key, checked }] — kufr, držák telefonu, zámek, lékárnička…). Velín
 * tuhle sekci zvlášť nemá; položky se stejným klíčem jako „doplňková výbava“ protokolu (držák telefonu, kotoučový zámek)
 * se proto předvyplní do zaškrtnutí (jen když je kiosk neposlal přímo v `checks`), celý seznam je v `motoEquipment`.
 * Stav km: platí `mileage` na vrchní úrovni (číslo z jednotky), jinak `form.mileage`. Čtení zůstává tolerantní
 * i ke starším zápisům (plochý formulář, `km`, `device_id`, JSON uložený jako text).
 */
export function kioskPrefill(b) {
  if (!b?.handover_prefilled_at || b.handover_protocol_filled_at) return null
  const raw = asObj(b.handover_prefill) || {}
  const form = asObj(raw.form) || raw
  const km = raw.mileage ?? form.mileage ?? raw.km
  const checks = {}
  for (const [k, v] of Object.entries(asObj(form.checks) || {})) { const x = asBool(v); if (x !== null) checks[k] = x }
  const motoEquipment = {}
  for (const it of Array.isArray(form.moto_equipment) ? form.moto_equipment : []) {
    const x = it && typeof it.key === 'string' ? asBool(it.checked) : null
    if (x !== null) { motoEquipment[it.key] = x; if (!(it.key in checks)) checks[it.key] = x }
  }
  const dmg = asObj(form.damage)
  return {
    at: raw.signed_at || b.handover_prefilled_at,
    by: prefillBy(raw.by, raw),
    checks,
    damage: dmg ? { checked: asBool(dmg.checked) === true, desc: String(dmg.desc || '') } : null,
    notes: typeof form.notes === 'string' ? form.notes : '',
    mileage: km != null && String(km).trim() ? String(km).replace(/[^\d]/g, '') : '',
    accessories: Array.isArray(form.accessories) ? form.accessories : null,
    motoEquipment,
  }
}

/** Zaškrtnutí výbavy podle kiosku (párování přes sloupec `field`, např. helmet_size). */
export function applyAccessoryPrefill(items, pfAcc) {
  if (!Array.isArray(pfAcc) || !pfAcc.length) return items
  const byField = Object.fromEntries(pfAcc.filter(a => a && a.field).map(a => [a.field, a]))
  return items.map(i => { const x = i.field && byField[i.field] ? asBool(byField[i.field].checked) : null; return x === null ? i : { ...i, checked: x } })
}
