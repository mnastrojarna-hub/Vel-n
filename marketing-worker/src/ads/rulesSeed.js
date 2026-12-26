// Trvalá pravidla majitele pro správce kampaní ze souboru seed/ads/pravidla.md → tabulka mkt_ad_rules.
// Přidá jen pravidla, která v databázi ještě nejsou (porovnává znění bez ohledu na velikost písmen a mezery);
// existující nemění a vypnutá nezapíná. Řádek „- NAHRAZENO: <staré znění>“ = majitel pravidlo změnil: staré znění se
// v databázi vypne (jen pravidlo majitele s nezměněným textem). Volá úloha „seed“.
import fs from 'node:fs/promises'

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase()
const RETIRED = /^\s*-\s+NAHRAZENO:\s*(.{8,600})$/

/** Řádky začínající „- “ → seznam pravidel (bez duplicit). */
export function parseRules(text) {
  const out = [], seen = new Set()
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^\s*-\s+(.{8,600})$/.exec(line)
    if (!m || RETIRED.test(line) || seen.has(norm(m[1]))) continue
    seen.add(norm(m[1])); out.push(m[1].trim())
  }
  return out
}

/** Stará znění, která majitel nahradil. */
export const parseRetired = (text) => String(text || '').split(/\r?\n/).map((l) => RETIRED.exec(l)?.[1]?.trim()).filter(Boolean)
/** Řádky z databáze, které se mají vypnout: zapnuté pravidlo majitele se zněním shodným s nahrazeným. */
export const toRetire = (retired, rows) => { const gone = new Set(retired.map(norm)); return rows.filter((r) => r.active !== false && r.source === 'owner' && gone.has(norm(r.body))) }

/** Která pravidla ze souboru v databázi chybí. */
export const missingRules = (wanted, existing) => { const have = new Set(existing.map(norm)); return wanted.filter((r) => !have.has(norm(r))) }

export async function seedRules(sb, must, file) {
  let text = ''
  try { text = await fs.readFile(file, 'utf8') } catch { return 0 }
  const have = must(await sb.from('mkt_ad_rules').select('id, body, source, active'), 'pravidla správce') || []
  const off = toRetire(parseRetired(text), have)
  if (off.length) must(await sb.from('mkt_ad_rules').update({ active: false }).in('id', off.map((r) => r.id)), 'vypnutí nahrazených pravidel')
  const add = missingRules(parseRules(text), have.map((r) => r.body))
  if (add.length) must(await sb.from('mkt_ad_rules').insert(add.map((body) => ({ body, source: 'owner' }))), 'nová pravidla správce')
  return add.length
}
