/**
 * MCP — veřejný pohled na motorky (audit 2026-12-20).
 * Ven jde JEN allowlist polí: nikdy VIN, SPZ, číslo boxu, nákupní cena, servis, STK, kauce ani syrový řádek DB.
 * Katalog = active + maintenance (jako web, supabase.php fetchMotos): zimní servis motorku z nabídky nevyřazuje,
 * servisní dny blokuje kalendář (get_moto_booked_dates). Přívěsný vozík (is_trailer) není motorka.
 */
type Row = Record<string, unknown>

export const PUBLIC_STATUSES = ['active', 'maintenance']
export const DAY_KEYS = ['price_mon', 'price_tue', 'price_wed', 'price_thu', 'price_fri', 'price_sat', 'price_sun']
export const CATEGORY_ENUM = ['cestovni', 'naked', 'supermoto', 'scootery', 'chopper', 'detske']

const SPEC_FIELDS = [
  'id', 'brand', 'category', 'year', 'color', 'engine_cc', 'engine_type', 'power_kw', 'power_hp', 'torque_nm',
  'top_speed_kmh', 'weight_kg', 'seat_height_mm', 'fuel_tank_l', 'fuel_consumption_l100km', 'fuel_type',
  'transmission', 'drivetrain', 'brake_type', 'has_abs', 'has_asc', 'seats_count', 'license_required',
  'license_groups', 'ideal_usage', 'image_url', 'images', 'min_rental_days', 'max_rental_days', ...DAY_KEYS,
]
const TEXT_FIELDS = ['description', 'features', 'suitable_for', 'color', 'transmission', 'engine_type', 'fuel_type', 'brake_type']

/** Řidičák zákazníka → skupiny, které smí řídit (ČR). B zahrnuje AM a v ČR i 125 cm³ automat (u motorky jako skupina B). */
const LICENSE_COVERS: Record<string, string[]> = {
  A: ['A', 'A2', 'A1', 'AM', 'N'], A2: ['A2', 'A1', 'AM', 'N'], A1: ['A1', 'AM', 'N'],
  AM: ['AM', 'N'], B: ['B', 'AM', 'N'], N: ['N'],
}

export function displayName(m: Row): string {
  const brand = String(m.brand ?? '').trim(), model = String(m.model ?? '').trim()
  if (!brand || model.toLowerCase().startsWith(brand.toLowerCase())) return model || brand
  return `${brand} ${model}`
}

export function minDayPrice(m: Row): number | null {
  const p = DAY_KEYS.map((k) => Number(m[k] || 0)).filter((x) => x > 0)
  return p.length ? Math.min(...p) : null
}

/** Skupiny motorky (license_groups, jinak license_required). */
function motoGroups(m: Row): string[] {
  const g = Array.isArray(m.license_groups) ? (m.license_groups as unknown[]).map(String) : []
  return g.length ? g : [String(m.license_required ?? '')]
}

/** Smí zákazník s řidičákem `lic` řídit motorku? */
export function licenseFits(m: Row, lic: string): boolean {
  const covers = LICENSE_COVERS[lic] ?? [lic]
  return motoGroups(m).some((g) => covers.includes(g))
}

function stripHtml(t: string): string {
  return t.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim()
}

export function inServiceNow(m: Row): boolean { return m.status === 'maintenance' }

/** Veřejný detail motorky v jazyce zákazníka. */
export function publicMoto(m: Row, lang: string): Row {
  const out: Row = { name: displayName(m) }
  for (const k of SPEC_FIELDS) if (m[k] !== null && m[k] !== undefined) out[k] = m[k]
  const tr = (m.translations as Row | null)?.[lang] as Row | undefined
  for (const k of TEXT_FIELDS) {
    const v = lang !== 'cs' && tr && tr[k] ? tr[k] : m[k]
    if (v !== null && v !== undefined && v !== '') out[k] = typeof v === 'string' ? stripHtml(v) : v
  }
  out.min_price_per_day = minDayPrice(m)
  out.deposit = 0
  out.availability_note = inServiceNow(m)
    ? 'Currently in seasonal service/storage — still bookable for future dates; blocked days are returned by motogo_get_availability.'
    : 'Bookable — check exact dates with motogo_get_availability.'
  const br = m.branches as Row | null
  if (br) out.branch = { name: br.name, address: br.address, city: br.city, latitude: br.gps_lat, longitude: br.gps_lng }
  return out
}

/** Veřejná pobočka — bez branch_code, poznámek, e-mailu a duplicitních souřadnic. */
const BRANCH_FIELDS = ['id', 'name', 'address', 'city', 'zip', 'phone', 'type', 'is_open']
export function publicBranch(b: Row): Row {
  const out: Row = {}
  for (const k of BRANCH_FIELDS) if (b[k] !== null && b[k] !== undefined) out[k] = b[k]
  if (b.gps_lat != null && b.gps_lng != null) out.location = { latitude: Number(b.gps_lat), longitude: Number(b.gps_lng) }
  return out
}

/** Kontrola termínu pro kalkulaci: platná data, konec >= začátek, max 90 dní. */
export function checkRange(start: unknown, end: unknown): { ok: true; s: Date; e: Date } | { ok: false; code: string; message: string } {
  const re = /^\d{4}-\d{2}-\d{2}$/
  if (typeof start !== 'string' || !re.test(start) || typeof end !== 'string' || !re.test(end)) {
    return { ok: false, code: 'INVALID_DATE', message: 'start_date and end_date must be YYYY-MM-DD.' }
  }
  const s = new Date(start + 'T00:00:00Z'), e = new Date(end + 'T00:00:00Z')
  if (isNaN(s.getTime()) || isNaN(e.getTime()) || s.toISOString().slice(0, 10) !== start || e.toISOString().slice(0, 10) !== end) {
    return { ok: false, code: 'INVALID_DATE', message: 'Invalid calendar date.' }
  }
  if (e < s) return { ok: false, code: 'INVALID_DATE_RANGE', message: 'end_date must be on or after start_date.' }
  if ((e.getTime() - s.getTime()) / 86400000 > 90) return { ok: false, code: 'RANGE_TOO_LONG', message: 'Quotes are limited to 90 days; contact MotoGo24 for longer rentals.' }
  return { ok: true, s, e }
}

/** Překrývá termín některý blokovaný úsek z get_moto_booked_dates? */
export function blockedOverlaps(ranges: unknown, start: string, end: string): Row[] {
  if (!Array.isArray(ranges)) return []
  return (ranges as Row[]).filter((r) => {
    const a = String(r.start_date ?? r.start ?? r.from ?? '').slice(0, 10)
    const b = String(r.end_date ?? r.end ?? r.to ?? a).slice(0, 10)
    return a && a <= end && b >= start
  })
}
