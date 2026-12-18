// Pojistky `create_booking_request` (audit 2026-12-18): rezervace z chatu musí vzniknout
// se STEJNOU cenou a pravidly jako z rezervačního formuláře na webu, jinak ji chat nezaloží.
// - příplatkovou výbavu ocení server z `accessory_types` (cenu nikdy neurčuje model),
// - přistavení / vrácení na adrese a vozík jdou jen přes formulář (cenu přistavení počítá web),
// - slevový kód / dárkový poukaz se ověří a pošle jako `p_discounts` (dřív se poukaz tiše zahodil),
// - čas vyzvednutí má stejný předstih jako web (přistavení 6 h, obslužná 1 h, samoobsluha 0),
// - odmítnutí z `create_web_booking` (vrací ho v DATECH) se nikdy nevydá za vytvořenou rezervaci.
// deno-lint-ignore-file no-explicit-any

type Sb = any

const GEAR_KEYS = ['passenger_gear', 'boots_rider', 'boots_passenger'] as const
type GearKey = typeof GEAR_KEYS[number]
// Názvy položek stejné jako ve webovém formuláři (lang/cs.php rez.gear.item.*) — Velín je tak čte stejně.
const GEAR_NAMES: Record<GearKey, string> = {
  passenger_gear: 'Výbava spolujezdce',
  boots_rider: 'Boty řidič',
  boots_passenger: 'Boty spolujezdce',
}

const FORM_ONLY = 'Tohle v chatu nezakládej: přistavení nebo vrácení na adrese, přívěsný vozík a další doplňky (top case, GPS…) jdou jen přes rezervační formulář — cenu přistavení spočítá podle adresy. Zavolej redirect_to_booking a zákazníkovi řekni, že zbytek dokončí ve formuláři (motorka a termín budou předvyplněné). Cenu přistavení z hlavy neuváděj.'

function gearKeyOf(e: Record<string, unknown>): GearKey | null {
  const t = String(e.type || e.key || '').trim().toLowerCase()
  if ((GEAR_KEYS as readonly string[]).includes(t)) return t as GearKey
  const n = String(e.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (!n) return null
  const boots = /\bbot|boot|stiefel|bota|buty|черев/.test(n)
  const pass = /spolujezd|passenger|beifahr|pasaj|passag|pasazer|duo|пасаж/.test(n)
  if (boots) return pass ? 'boots_passenger' : 'boots_rider'
  if (pass) return 'passenger_gear'
  return null
}

/** Příplatková výbava → položky pro p_extras s cenou ze serveru, nebo chyba pro model. */
export async function normalizeExtras(sb: Sb, raw: unknown, rentalDays: number): Promise<{ extras: Array<{ name: string; unit_price: number }> } | { error: string }> {
  const list = Array.isArray(raw) ? (raw as Array<Record<string, unknown>>) : []
  if (!list.length) return { extras: [] }
  const keys: GearKey[] = []
  for (const e of list) {
    const k = gearKeyOf(e || {})
    if (!k) return { error: `Položku „${String(e?.name || e?.type || '?')}“ v chatu přidat nejde. ${FORM_ONLY}` }
    if (!keys.includes(k)) keys.push(k)
  }
  const { data, error } = await sb.from('accessory_types').select('key, price_czk, pricing_unit, is_active').in('key', keys)
  if (error) return { error: 'Ceník výbavy se nepodařilo načíst — rezervaci teď nevytvářej, zkus to za chvíli nebo pošli zákazníka přes redirect_to_booking.' }
  const out: Array<{ name: string; unit_price: number }> = []
  for (const k of keys) {
    const row = (data || []).find((r: Record<string, unknown>) => r.key === k)
    if (!row || row.is_active === false) return { error: `${GEAR_NAMES[k]} teď nejde přiobjednat. Řekni to zákazníkovi a nabídni rezervaci bez ní.` }
    const unit = String(row.pricing_unit || 'per_booking')
    const price = unit === 'free' ? 0 : Number(row.price_czk || 0) * (unit === 'per_day' ? Math.max(1, rentalDays) : 1)
    out.push({ name: GEAR_NAMES[k], unit_price: price })
  }
  return { extras: out }
}

/** Ověří slevový kód / dárkový poukaz a vrátí p_discounts ve tvaru webového formuláře. */
export async function buildDiscounts(sb: Sb, code: unknown): Promise<{ discounts: Array<{ kind: string; code: string }> | null } | { error: string }> {
  const c = String(code || '').trim()
  if (!c) return { discounts: null }
  const { data: promo } = await sb.rpc('validate_promo_code', { p_code: c })
  if (promo && (promo as Record<string, unknown>).valid) return { discounts: [{ kind: 'promo_code', code: c.toUpperCase() }] }
  const { data: vch } = await sb.rpc('validate_voucher_code', { p_code: c })
  if (vch && (vch as Record<string, unknown>).valid) return { discounts: [{ kind: 'voucher', code: c.toUpperCase() }] }
  return { error: `Kód „${c}“ není platný (neexistuje, vypršel nebo je vyčerpaný). Rezervaci jsem NEVYTVOŘIL. Řekni to zákazníkovi a zeptej se, jestli chce pokračovat bez kódu, nebo kód zkontroluje.` }
}

function pragueNowUtcMs(): number {
  const now = new Date()
  try {
    const p: Record<string, string> = {}
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now).forEach((x) => { p[x.type] = x.value })
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute)
  } catch { return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours(), now.getUTCMinutes()) }
}

/** Předstih vyzvednutí jako web (MG._rezValidatePickupTime): přistavení 6 h, obslužná 1 h, samoobsluha 0. */
export function pickupLeadError(startDate: string, pickupTime: string, branchType: string | null): string | null {
  const d = String(startDate || '').slice(0, 10).split('-')
  const h = String(pickupTime || '').split(':')
  if (d.length !== 3 || !/^\d{1,2}$/.test(h[0] || '')) return null
  const lead = branchType === 'obslužná' ? 1 : 0
  const at = Date.UTC(+d[0], +d[1] - 1, +d[2], +h[0] || 0, +h[1] || 0)
  if (at - pragueNowUtcMs() >= lead * 3_600_000) return null
  return lead
    ? 'Čas vyzvednutí na téhle pobočce musí být nejdřív za 1 hodinu od teď (pražského času). Rezervaci jsem NEVYTVOŘIL — domluv se zákazníkem pozdější čas vyzvednutí.'
    : 'Čas vyzvednutí už je v minulosti. Rezervaci jsem NEVYTVOŘIL — domluv se zákazníkem čas vyzvednutí od teď dál.'
}

export const DELIVERY_NOT_IN_CHAT = { error: 'delivery_in_form', message: FORM_ONLY }

/** Odmítnutí z create_web_booking (vrací ho v datech) → srozumitelná chyba pro model. */
export function bookingRefusal(result: Record<string, unknown> | null): { error: string } | null {
  const raw = String(result?.error || '')
  if (!raw && result?.booking_id) return null
  const msg = String(result?.message || raw || 'neznámý důvod')
  const low = raw.toLowerCase()
  let hint = 'Řekni zákazníkovi, že se rezervaci nepodařilo vytvořit, a nabídni dokončení přes rezervační formulář (redirect_to_booking).'
  if (low.includes('overlap')) hint = 'Motorku v tomto termínu mezitím někdo obsadil — nabídni jiný termín nebo jinou motorku.'
  else if (low.includes('email_exists')) hint = 'Na tento e-mail už účet existuje — rezervaci dokončí po přihlášení přes rezervační formulář (redirect_to_booking), případně přes „Zapomenuté heslo“.'
  else if (low.includes('řp') || low.includes('license')) hint = 'Skupina řidičáku na tuhle motorku nestačí — nabídni motorku pro jeho skupinu ŘP.'
  else if (low.includes('procentní')) hint = 'Jde uplatnit jen jedna procentní sleva.'
  else if (low.includes('zavřen') || low.includes('closed') || low.includes('closure')) hint = 'Pobočka má v tomto termínu zavřeno — nabídni termín mimo zavírací období (get_branch_calendar).'
  return { error: `Rezervace NEBYLA vytvořena (${msg}). Netvrď, že je vytvořená, a neposílej platební odkaz ani platební údaje. ${hint}` }
}
