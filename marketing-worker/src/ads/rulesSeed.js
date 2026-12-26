// Trvalá pravidla majitele pro správce kampaní ze souboru seed/ads/pravidla.md → tabulka mkt_ad_rules.
// Přidá jen pravidla, která v databázi ještě nejsou (porovnává znění bez ohledu na velikost písmen a mezery);
// existující nemění a vypnutá nezapíná. Volá úloha „seed“.
import fs from 'node:fs/promises'

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase()

/** Řádky začínající „- “ → seznam pravidel (bez duplicit). */
export function parseRules(text) {
  const out = [], seen = new Set()
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^\s*-\s+(.{8,600})$/.exec(line)
    if (!m || seen.has(norm(m[1]))) continue
    seen.add(norm(m[1])); out.push(m[1].trim())
  }
  return out
}

/** Která pravidla ze souboru v databázi chybí. */
export const missingRules = (wanted, existing) => { const have = new Set(existing.map(norm)); return wanted.filter((r) => !have.has(norm(r))) }

export async function seedRules(sb, must, file) {
  let text = ''
  try { text = await fs.readFile(file, 'utf8') } catch { return 0 }
  const have = must(await sb.from('mkt_ad_rules').select('body'), 'pravidla správce') || []
  const add = missingRules(parseRules(text), have.map((r) => r.body))
  if (add.length) must(await sb.from('mkt_ad_rules').insert(add.map((body) => ({ body, source: 'owner' }))), 'nová pravidla správce')
  return add.length
}
