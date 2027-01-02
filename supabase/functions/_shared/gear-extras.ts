// ===== _shared/gear-extras.ts =====
// Doplňková výbava (nepromoky, páteřák, tankvaky, síť, kotoučový zámek; 2027-01-02, SQL 20270110c): číselník
// gear_extras, skutečný sklad gear_extras_stock (jen obslužná pobočka), výběr v bookings.gear_extras
// [{key, size, qty}]. K motorce zdarma, samostatně za kus. Vše tolerantní k nenasazenému SQL: chybějící
// tabulka / sloupec / RPC = prázdno → texty i doklady jako před změnou.
import { tierText } from './gear-price.ts'

// deno-lint-ignore no-explicit-any
type Any = any
export type GearExtraRow = {
  key: string; label: string; description?: string | null; sizes?: string[] | null
  price_first?: number; price_next?: number; price_long?: number; max_qty?: number; max_moto?: number
  is_active?: boolean; sort_order?: number; translations?: Record<string, { label?: string; description?: string }> | null
}
export type BookingExtra = { key: string; size: string; qty: number }

/** Celý číselník doplňků (i neaktivní — názvy na starších dokladech); chyba / chybějící tabulka = []. */
export async function loadGearExtraRows(sb: Any): Promise<GearExtraRow[]> {
  try {
    const { data, error } = await sb.from('gear_extras').select('*')
    if (error || !Array.isArray(data)) return []
    return (data as GearExtraRow[]).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  } catch { return [] }
}

/** bookings.gear_extras → [{key, size ('' bez velikosti), qty}]; chybějící sloupec / neplatné = []. */
export function bookingExtras(b: Any): BookingExtra[] {
  if (!Array.isArray(b?.gear_extras)) return []
  return (b.gear_extras as Any[]).filter((e) => e && typeof e === 'object' && typeof e.key === 'string' && e.key)
    .map((e) => ({
      key: String(e.key), size: e.size && String(e.size) !== 'UNI' ? String(e.size) : '',
      qty: Math.max(1, Math.trunc(Number(e.qty)) || 1),
    }))
}

export function extraLabel(rows: GearExtraRow[], key: string, lang = 'cs', fallback = ''): string {
  const r = rows.find((x) => x.key === key)
  return (lang !== 'cs' && r?.translations?.[lang]?.label) || r?.label || fallback || key
}

/** „Nepromoky L, 2× Páteřák“ — text doplňků rezervace v jazyce dokumentu ('' bez doplňků). */
export function bookingExtrasText(b: Any, rows: GearExtraRow[], lang = 'cs'): string {
  return bookingExtras(b).map((e) => `${e.qty > 1 ? `${e.qty}× ` : ''}${extraLabel(rows, e.key, lang)}${e.size ? ` ${e.size}` : ''}`).join(', ')
}

/** Položka doplňku pro AI nástroje (štítek v jazyce zákazníka, cena jako první den + další dny). */
export function offerExtra(r: GearExtraRow, lang: string): Any {
  const tr = lang !== 'cs' ? r.translations?.[lang] : null
  return {
    key: r.key, label: tr?.label || r.label || r.key,
    description: tr?.description || (lang === 'cs' ? r.description : null) || null,
    sizes: r.sizes || [], max_qty: r.max_qty ?? 1,
    price_first_day: Number(r.price_first ?? 0), price_next_day: Number(r.price_next ?? r.price_first ?? 0),
    price_from_8th_day: Number(r.price_long ?? r.price_next ?? r.price_first ?? 0),
    price_text: tierText(r.price_first, r.price_next, r.price_long, lang),
  }
}

/** Klíče nabízených doplňků: „Kontrolovat sklad“ vypnuté = všechny, zapnuté = kterých má některá pobočka aspoň kus; null = nejde přečíst. */
export async function stockedExtraKeys(sb: Any): Promise<Set<string> | null> {
  try {
    const chk = await sb.from('app_settings').select('value').eq('key', 'gear_stock_check').maybeSingle()
    if (!chk.error && chk.data?.value?.gear_rental !== true) {
      return new Set((await loadGearExtraRows(sb)).map((r) => String(r.key)))
    }
    const { data, error } = await sb.from('gear_extras_stock').select('key, quantity')
    if (error || !Array.isArray(data)) return null
    return new Set((data as Any[]).filter((s) => Number(s.quantity) > 0).map((s) => String(s.key)))
  } catch { return null }
}

/** Doplňky, které jdou ZDARMA k motorce (max_moto > 0) a pobočka je má ve skladu; jinak null = nenabízet. */
export async function motoExtrasOffer(sb: Any, lang: string): Promise<Any | null> {
  try {
    const rows = (await loadGearExtraRows(sb)).filter((r) => r.is_active !== false && Number(r.max_moto ?? 0) > 0)
    if (!rows.length) return null
    const inStock = await stockedExtraKeys(sb)
    if (!inStock) return null
    const items = rows.filter((r) => inStock.has(r.key)).map((r) => {
      const o = offerExtra(r, lang)
      return { key: o.key, label: o.label, description: o.description, max_qty: r.max_moto, price_kc: 0 }
    })
    if (!items.length) return null
    return {
      items,
      notice: 'Doplňková výbava k rezervaci MOTORKY je ZDARMA a přidává se přímo v rezervaci motorky (rezervační formulář nebo Upravit rezervaci). Jen u motorek z pobočky Mezná — co je v termínu volné, ukáže až formulář, konkrétní kus neslibuj. Na samoobslužné pobočce Velké Němčice se nenabízí. Kotoučový zámek je součástí každé motorky. Bez motorky se tytéž doplňky půjčují za cenu za kus → `get_gear_rental_offer` (`extras`).',
    }
  } catch { return null }
}
