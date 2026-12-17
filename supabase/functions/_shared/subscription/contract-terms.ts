// ===== _shared/subscription/contract-terms.ts =====
// Proměnné smlouvy o předplatném / dodatku, které řídí Velín (2026-12-17, sql-navrhy/20261217b_sub_contract_template_vars.sql):
// lhůty a počty z Předplatné → Nastavení (`_sub_cfg()`, app_settings.subscription vč. `dunning`) a základ dopravy z kopie
// tarifu na předplatném. Ve smlouvě tak nic z toho není natvrdo — změna ve Velínu se promítne do další vystavené smlouvy.
// Stejné hodnoty skládá web (motogo-web-php/subscription-contract.php, náhled smlouvy) — při změně upravit OBĚ místa.
// Výchozí hodnoty = _sub_cfg_defaults() (20261215a02), použijí se, když nastavení chybí / nejde načíst.
import type { Row } from './core.ts'

export const TERMS_DEFAULTS: Row = {
  period_months: 12, pending_days: 7, withdrawal_days: 14, late_cancel_hours: 48, self_service_delivery: false,
  renewal_notice_days: [30, 7], renewal_charge_days_before: 3, switch_grace_days: 3,
  dunning: { reminder_days: [0, 10, 30], suspend_day: 30, accelerate_day: 60, accelerated_due_days: 15, cancel_booking_hours_before: 24 },
}

const int = (v: unknown, def: number, min = 0): number => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n >= min ? n : def
}
const num = (n: unknown) => new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 }).format(Number(n) || 0).replace(/\s/g, ' ')
/** „1 den“ / „3 dny“ / „30 dnů“ (po „nejméně“, „a znovu“). */
export const daysCs = (n: number) => `${n} ${n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dnů'}`
const TIMES = ['jednou', 'jednou', 'dvakrát', 'třikrát', 'čtyřikrát', 'pětkrát', 'šestkrát', 'sedmkrát', 'osmkrát', 'devětkrát', 'desetkrát']
export const timesCs = (n: number) => TIMES[Math.max(1, n)] || `${n}krát`

/** [30, 7] → „30 dnů a znovu 7 dnů“ (dny před koncem období, sestupně). */
export function renewalNoticeLabel(list: unknown): string {
  const d = [...new Set((Array.isArray(list) ? list : []).map((x) => int(x, -1)).filter((x) => x > 0))].sort((a, b) => b - a)
  const [first, ...rest] = (d.length ? d : (TERMS_DEFAULTS.renewal_notice_days as number[])).map(daysCs)
  if (!rest.length) return first
  const tail = rest.length === 1 ? rest[0] : `${rest.slice(0, -1).join(', ')} a ${rest[rest.length - 1]}`
  return `${first} a znovu ${tail}`
}

/**
 * Hodnoty proměnných řízených Velínem. `cfg` = výsledek _sub_cfg() (chybějící klíče → výchozí), `sub` = řádek předplatného
 * nebo tarif (delivery_base_fee; NULL = běžný základ podle ceníku). Vše jako text, nic prázdného.
 */
export function termVars(cfg: Row | null | undefined, sub: Row | null | undefined): Record<string, string> {
  const c = { ...TERMS_DEFAULTS, ...(cfg || {}) } as Row
  const dn = { ...(TERMS_DEFAULTS.dunning as Row), ...((c.dunning && typeof c.dunning === 'object' ? c.dunning : {}) as Row) }
  const suspend = int(dn.suspend_day, 30)
  const reminders = (Array.isArray(dn.reminder_days) ? dn.reminder_days : []).map((x) => int(x, -1)).filter((x) => x >= 0 && x <= suspend).length
  const wd = int(c.withdrawal_days, 14, 1)
  const base = sub?.delivery_base_fee
  const selfService = c.self_service_delivery === true
  return {
    period_months: String(int(c.period_months, 12, 1)),
    pending_days: String(int(c.pending_days, 7, 1)),
    withdrawal_days: String(wd),
    first_use_day: String(wd + 1),
    late_cancel_hours: String(int(c.late_cancel_hours, 48)),
    switch_grace_days: String(int(c.switch_grace_days, 3)),
    switch_grace_days_label: daysCs(int(c.switch_grace_days, 3)),
    renewal_charge_days_label: daysCs(int(c.renewal_charge_days_before, 3)),
    renewal_notice_days_label: renewalNoticeLabel(c.renewal_notice_days),
    booking_cancel_hours: String(int(dn.cancel_booking_hours_before, 24)),
    dunning_suspend_day: String(suspend),
    dunning_reminders_label: timesCs(reminders),
    dunning_accelerate_after_days: String(Math.max(0, int(dn.accelerate_day, 60) - suspend)),
    dunning_accelerated_due_days: String(int(dn.accelerated_due_days, 15)),
    delivery_base_fee_label: base == null || base === '' ? 'základní poplatek podle ceníku' : `základní poplatek ${num(base)} Kč`,
    self_service_delivery_text: selfService ? '; i ze samoobslužných poboček' : '',
    self_service_delivery_clause: selfService
      ? ' a může si přistavení a odvoz objednat i z poboček samoobslužných, ze kterých je jinak Poskytovatel nenabízí' : '',
  }
}
