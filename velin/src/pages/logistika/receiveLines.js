// Naskladnění — řádky dokladu: kategorie, odhad druhu a velikosti, SKU. Čisté funkce bez zápisů.
import { buildSku, parseSku, normalizeSlug } from '../../lib/sku'
import { accSku } from '../BranchHelpers'

// Kategorie položky (skladová + účetní rovina). sized = výbava s velikostí; asset = jen finance
// (nenaskladňuje se); inv = inventory.category; skuCat = začátek SKU (pevná konvence).
export const ITEM_CATS = [
  { key: 'prislusenstvi_gear', label: 'Výbava s velikostí (helma, bunda, boty…)', sized: true, inv: 'prislusenstvi', skuCat: 'prislusenstvi' },
  { key: 'prislusenstvi', label: 'Výbava ostatní (zámek, páteřák, držák…)', inv: 'prislusenstvi', skuCat: 'prislusenstvi' },
  { key: 'zbozi', label: 'Zboží – e-shop', inv: 'inventory', skuCat: 'zbozi' },
  { key: 'dily', label: 'Náhradní díly – servis', inv: 'material', skuCat: 'dily' },
  { key: 'material', label: 'Materiál', inv: 'material', skuCat: 'material' },
  { key: 'spotrebni', label: 'Spotřební / režie', inv: 'supplies', skuCat: 'spotrebni' },
  { key: 'dlouhodoby', label: 'Dlouhodobý majetek (motorka…) – jen finance', asset: true, inv: 'inventory', skuCat: 'majetek' },
]
export const catDef = (k) => ITEM_CATS.find(c => c.key === k) || ITEM_CATS[1]
// Návrh kategorie z přečteného dokladu → naše klíče
const AI_CAT_MAP = { prislusenstvi: 'prislusenstvi', zbozi: 'zbozi', dily: 'dily', material: 'material', spotrebni: 'spotrebni' }

const TYPE_KEYWORDS = [
  ['boots', /\b(bot|boty|boot|obuv)/i], ['helmet', /\b(helm|p[řr]ilb)/i],
  ['gloves', /\b(rukav|glove)/i], ['pants', /\b(kalhot|pants)/i],
  ['jacket', /\b(bund|jacket)/i], ['balaclava', /\b(kukl|balaclava)/i],
]
function guessLine(desc) {
  const d = String(desc || ''); let type = ''
  for (const [t, re] of TYPE_KEYWORDS) { if (re.test(d)) { type = t; break } }
  let size = ''
  const num = d.match(/\b(3[3-9]|4[0-9])\b/)
  const alpha = d.match(/\b(XS|S|M|L|XL|XXL|2XL|3XL)\b/i)
  if (num) size = num[1]; else if (alpha) size = alpha[1].toUpperCase()
  return { type, size }
}

export function mkLine(name, price, qty) {
  const g = guessLine(name)
  return { name: name || '', qty: qty || 1, unit_price: price || 0, cat: g.type ? 'prislusenstvi_gear' : 'prislusenstvi', type: g.type, size: g.size, slug: name || '', color: '' }
}

// Číselník: položka podle názvu nebo aliasu (učí se z dřívějších oprav)
function catalogMatch(catalog, desc) {
  const k = normalizeSlug(desc || ''); if (!k) return null
  for (const r of catalog) { if ([r.name, ...(r.aliases || [])].filter(Boolean).map(normalizeSlug).includes(k)) return r }
  for (const r of catalog) { for (const a of [r.name, ...(r.aliases || [])]) { const ak = normalizeSlug(a); if (ak && ak.length > 3 && k.includes(ak)) return r } }
  return null
}

function catRowToLine(r, it) {
  const cat = r.category === 'prislusenstvi' ? ((r.size || r.type) ? 'prislusenstvi_gear' : 'prislusenstvi') : (AI_CAT_MAP[r.category] || 'prislusenstvi')
  const ps = parseSku(r.sku)
  return { name: it.description || r.name, qty: it.quantity || 1, unit_price: it.unit_price ?? it.amount ?? 0,
    cat, type: r.type || (ps?.type || ''), size: r.size || (ps?.size || it.size || ''),
    slug: cat === 'prislusenstvi_gear' ? '' : (ps && !ps.isAccessory ? ps.slug : (r.name || '')), color: it.color || '' }
}

/** Řádek z přečteného dokladu: nejdřív číselník (naučené), pak návrh z čtení dokladu. */
export function mkLineFromOcr(catalog, it) {
  const m = catalogMatch(catalog, it.original_description) || catalogMatch(catalog, it.description)
  if (m) return catRowToLine(m, it)
  const price = it.unit_price ?? it.amount ?? 0
  const p = it.sku_suggestion ? parseSku(it.sku_suggestion) : null
  if (p && p.isAccessory) return { name: it.description || '', qty: it.quantity || 1, unit_price: price, cat: 'prislusenstvi_gear', type: p.type || '', size: it.size || p.size || '', slug: '', color: it.color || '' }
  const aiCat = AI_CAT_MAP[it.category_suggestion] || (p && !p.isAccessory ? AI_CAT_MAP[p.category] : null) || 'prislusenstvi'
  const slug = (p && !p.isAccessory && p.slug) ? p.slug : (it.description || '')
  return { name: it.description || '', qty: it.quantity || 1, unit_price: price, cat: aiCat, type: '', size: it.size || '', slug, color: it.color || '' }
}

export function lineSku(l) {
  const d = catDef(l.cat)
  if (d.asset) return ''
  if (d.sized) return (l.type && l.size) ? accSku(l.type, l.size) : ''
  return l.slug ? buildSku(d.skuCat, l.slug) : ''
}
