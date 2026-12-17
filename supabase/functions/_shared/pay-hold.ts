// ===== _shared/pay-hold.ts =====
// Lhůta na zaplacení převodem a schopnosti kanálu ZE SERVERU (SQL 20261219a: RPC get_payment_capabilities,
// app_settings.payment_hold). Sjednocení plateb web × appka (2026-12-17): jedna lhůta pro všechny platby
// převodem, nastavuje se ve Velínu → Finance → Banka; edge ji nikde nedrží jako konstantu.
// BEZ nasazeného SQL (RPC neexistuje) platí dnešní lhůty (LEGACY_HOLD) a převod jen na webu — volající se
// chová přesně jako dřív. Nic tu nezapisuje.

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>
export type PaySource = 'web' | 'app' | 'app_ios'
/** booking = rezervace motorky / výbavy, change = doplatek úpravy a „přidat kus“, order = e-shop, poukaz, předplatné */
export type HoldKind = 'booking' | 'change' | 'order'
export type BankKindKey = 'booking' | 'gear' | 'change' | 'gear_add' | 'shop' | 'voucher' | 'subscription_annual' | 'subscription_payment'

/** Dnešní lhůty v minutách — platí, dokud server neohlásí jiné. */
export const LEGACY_HOLD: Record<HoldKind, number> = { booking: 240, change: 60, order: 10080 }
/** Rezervace z appky bez vyžádaného okna. */
export const LEGACY_APP_BOOKING_MIN = 30

export const paySource = (v: unknown): PaySource => (v === 'app' || v === 'app_ios' ? v : 'web')
export const isAppSource = (v: unknown): v is 'app' | 'app_ios' => v === 'app' || v === 'app_ios'

const isObj = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)

/** Schopnosti kanálu; null = server je (ještě) nevrací → dnešní chování. Nikdy nevyhodí. */
export async function loadPayCaps(sb: Sb, source: PaySource = 'web'): Promise<Row | null> {
  try {
    const { data, error } = await sb.rpc('get_payment_capabilities', { p_source: source })
    if (error || !isObj(data) || !isObj(data.hold)) return null
    return data
  } catch { return null }
}

/** Lhůta v minutách pro druh platby z odpovědi serveru; bez ní dnešní hodnota. */
export function holdMinutesFrom(caps: Row | null | undefined, kind: HoldKind): number {
  const h = isObj(caps) && isObj(caps.hold) ? caps.hold : null
  const v = Number(h?.[`${kind}_minutes`])
  return Number.isFinite(v) && v >= 5 && v <= 43200 ? Math.round(v) : LEGACY_HOLD[kind]
}

/** Jednotná lhůta je zapnutá (app_settings.payment_hold existuje)? */
export const holdUnified = (caps: Row | null | undefined): boolean =>
  isObj(caps) && isObj(caps.hold) && caps.hold.unified === true

/** Smí kanál platit převodem daný druh platby? Web: ano i bez SQL (dnešní stav). Appka: jen když to server ohlásí. */
export function bankAllowed(caps: Row | null | undefined, source: PaySource, kind: BankKindKey): boolean {
  const b = isObj(caps) && isObj(caps.bank_transfer) ? caps.bank_transfer : null
  if (source === 'web') return b ? b[kind] !== false : true
  return !!b && b.enabled === true && b[kind] === true
}

export async function holdMinutes(sb: Sb, kind: HoldKind, source: PaySource = 'web'): Promise<number> {
  return holdMinutesFrom(await loadPayCaps(sb, source), kind)
}

type Lang = 'cs' | 'en' | 'de' | 'es' | 'fr' | 'nl' | 'pl' | 'uk'
const UNITS: Record<Lang, { min: string; hours: string; days: string }> = {
  cs: { min: 'minut', hours: 'hodin', days: 'dnů' },
  en: { min: 'minutes', hours: 'hours', days: 'days' },
  de: { min: 'Minuten', hours: 'Stunden', days: 'Tagen' },
  es: { min: 'minutos', hours: 'horas', days: 'días' },
  fr: { min: 'minutes', hours: 'heures', days: 'jours' },
  nl: { min: 'minuten', hours: 'uur', days: 'dagen' },
  pl: { min: 'minut', hours: 'godzin', days: 'dni' },
  uk: { min: 'хвилин', hours: 'годин', days: 'днів' },
}

/** „4 hodin“ / „90 minut“ / „7 dnů“ — tvar po předložce (do / within / innerhalb von …). Pod 2 hodiny
 *  vždy v minutách (žádné jednotné číslo), celé dny od 2 dnů ve dnech. */
export function holdText(lang: string | null | undefined, minutes: number): string {
  const u = UNITS[(lang && lang in UNITS ? lang : 'cs') as Lang]
  const m = Math.max(1, Math.round(Number(minutes) || 0))
  if (m >= 2880 && m % 1440 === 0) return `${m / 1440} ${u.days}`
  if (m >= 120 && m % 60 === 0) return `${m / 60} ${u.hours}`
  return `${m} ${u.min}`
}

/** Doba v 1. / 4. pádě: „odkaz je platný 4 hodiny“, „valid for 3 hours“ (holdText je tvar po předložce). */
export function holdSpan(lang: string | null | undefined, minutes: number): string {
  const l = (lang && lang in UNITS ? lang : 'cs') as Lang
  const m = Math.max(1, Math.round(Number(minutes) || 0))
  const few = (n: number) => n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)
  if (m >= 2880 && m % 1440 === 0) {
    const d = m / 1440
    const w = l === 'cs' ? (d <= 4 ? 'dny' : 'dní') : l === 'uk' ? (few(d) ? 'дні' : 'днів') : l === 'de' ? 'Tage' : UNITS[l].days
    return `${d} ${w}`
  }
  if (m >= 120 && m % 60 === 0) {
    const h = m / 60
    const w = l === 'cs' ? (h <= 4 ? 'hodiny' : 'hodin') : l === 'pl' ? (few(h) ? 'godziny' : 'godzin')
      : l === 'uk' ? (few(h) ? 'години' : 'годин') : UNITS[l].hours
    return `${h} ${w}`
  }
  return `${m} ${UNITS[l].min}`
}

/** Splatnost na zálohové faktuře (česky jako dosud): „do 4 hodin od vystavení“, „do 7 dnů od vystavení“. */
export const dueNote = (minutes: number): string => `do ${holdText('cs', minutes)} od vystavení`

/** Doplní do textu zástupné „{hold}“ lhůtu v jazyce zákazníka. */
export const withHold = (text: string, lang: string | null | undefined, minutes: number): string =>
  text.split('{hold}').join(holdText(lang, minutes))

/** Lhůta v celých hodinách pro staré klienty (`due_hours`). */
export const dueHours = (minutes: number): number => Math.max(1, Math.ceil(minutes / 60))
