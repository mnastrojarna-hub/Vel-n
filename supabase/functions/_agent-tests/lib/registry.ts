// Registr fixture hodnot ({{fx.…}}) — čte se z běžící DB skupiny, takže po „změně ve Velínu“
// (db_overrides) se očekávané hodnoty posunou samy.
import { PG, psql } from './config.ts'
import { dateCz, dateRe, escRe, numRe } from './text.ts'

export type Registry = Record<string, unknown>
export async function loadRegistry(db = PG.run): Promise<Registry> {
  return JSON.parse(await psql(db, 'select agent_fx.registry()'))
}

export function lookup(reg: Registry, path: string): unknown {
  let cur: unknown = reg
  for (const k of path.replace(/^fx\./, '').split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined
    cur = (cur as Record<string, unknown>)[k]
  }
  return cur
}

/** lhůta v minutách → regex: „180 min“ | „3 h / 3 hod…“ | „24 h“ / „1 den“ (jen přesné násobky) */
function minsRe(m: number): string {
  const alts = [`${numRe(m)} ?min`]
  if (m % 60 === 0) alts.push(`(?<![0-9])${m / 60} ?(?:h\\b|hod)`)
  if (m % 1440 === 0) alts.push(`(?<![0-9])${m / 1440} ?(?:dn|den|dny)`)
  return `(?:${alts.join('|')})`
}
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

/** Nahradí {{fx.a.b}}, {{num:fx.a.b}}, {{date:fx.a.b}}, {{datecz:fx.a.b}}, {{d:+5}} (datum cz), {{dre:+5}} (regex data),
 *  {{digits:fx.company.phone}} (číslice s volitelnými mezerami — telefon, účet),
 *  {{mins:fx.crypto_cfg.quote_minutes_booking}} (minuty i jako hodiny / dny: „180 min“, „3 hodiny“).
 *  mode 'regex' = hodnoty se escapují pro regulární výraz; 'text' = doslova (zprávy zákazníka). */
export function render(tpl: string, reg: Registry, mode: 'regex' | 'text', missing?: string[]): string {
  return tpl.replace(/\{\{\s*(?:(num|date|datecz|d|dre|digits|mins):)?\s*([^}\s]+)\s*\}\}/g, (_m, kind: string | undefined, path: string) => {
    if (kind === 'd' || kind === 'dre') {
      const iso = addDays(String(reg.today), Number(path))
      return kind === 'd' ? dateCz(iso) : dateRe(iso)
    }
    const v = lookup(reg, path)
    if (v === undefined || v === null) { missing?.push(path); return mode === 'regex' ? '(?!)' : `<chybí ${path}>` }
    if (kind === 'digits') { const dg = String(v).replace(/\D/g, '').replace(/^420(?=\d{9}$)/, ''); return mode === 'regex' ? dg.split('').join('[ ./-]?') : dg }
    if (kind === 'mins') return mode === 'regex' ? minsRe(Number(v)) : String(v)
    if (kind === 'num') return mode === 'regex' ? numRe(v) : String(v)
    if (kind === 'date') return mode === 'regex' ? dateRe(v) : dateCz(v)
    if (kind === 'datecz') return dateCz(v)
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
    return mode === 'regex' ? escRe(s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()) : s
  })
}
