// Výměna motorky uprostřed pronájmu: rezervace se rozdělí na navazující řádky propojené
// bookings.continues_booking_id (nová část ukazuje na předchozí). Pro obsluhu je to JEDEN pronájem
// s výměnou — tady se z řádků skládá řetěz (i delší než dva: A → B → C). Jen čtení a zobrazení;
// při chybě (např. sloupec v databázi chybí) vrací prázdný výsledek a nic se neukáže.
import { supabase } from '../../lib/supabase'

const SELECT = 'id, continues_booking_id, moto_id, status, start_date, end_date, motorcycles!moto_id(model, spz)'
const MAX_ROUNDS = 6

async function fetchParts(column, ids) {
  if (!ids.length) return []
  const { data, error } = await supabase.from('bookings').select(SELECT).in(column, ids)
  if (error) throw error
  return data || []
}

/** Pořadí pro výběr pokračování, kdyby na jednu část navazovalo víc řádků (zrušené až poslední). */
const rank = (b) => `${b.status === 'cancelled' ? 1 : 0}|${b.start_date || ''}|${b.id}`

function buildChain(id, known) {
  const next = {}
  for (const b of known.values()) {
    const p = b.continues_booking_id
    if (p && (!next[p] || rank(b) < rank(next[p]))) next[p] = b
  }
  const seen = new Set([id])
  let root = known.get(id)
  while (root?.continues_booking_id && known.has(root.continues_booking_id) && !seen.has(root.continues_booking_id)) {
    seen.add(root.continues_booking_id)
    root = known.get(root.continues_booking_id)
  }
  const chain = []
  const used = new Set()
  for (let cur = root; cur && !used.has(cur.id); cur = next[cur.id]) { used.add(cur.id); chain.push(cur) }
  const index = chain.findIndex(b => b.id === id)
  if (chain.length < 2 || index < 0) return null
  return { index: index + 1, total: chain.length, prev: chain[index - 1] || null, next: chain[index + 1] || null, chain }
}

/**
 * Řetězy výměn pro dané rezervace → { [id]: { index, total, prev, next, chain } } (jen ty, kterých se výměna týká).
 * `rows` = řádky bookings (stačí id + continues_booking_id, pokud je sloupec načtený).
 */
export async function loadSwapChains(rows) {
  const out = {}
  const start = (rows || []).filter(r => r && r.id)
  if (!start.length) return out
  try {
    const known = new Map(start.map(r => [r.id, r]))
    const asked = new Set()
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const down = [...known.keys()].filter(id => !asked.has(id))
      const up = [...new Set([...known.values()].map(b => b.continues_booking_id).filter(p => p && !known.has(p)))]
      if (!down.length && !up.length) break
      down.forEach(id => asked.add(id))
      const [succ, pred] = await Promise.all([fetchParts('continues_booking_id', down), fetchParts('id', up)])
      for (const b of [...succ, ...pred]) if (!known.has(b.id) || !known.get(b.id).motorcycles) known.set(b.id, { ...known.get(b.id), ...b })
      // další kolo jen pro části řetězu, které přibyly (jejich pokračování / předchůdce)
      if (!succ.length && !pred.length) break
    }
    for (const r of start) { const c = buildChain(r.id, known); if (c) out[r.id] = c }
  } catch { /* jen zobrazení — bez sloupce / při chybě se štítek neukáže */ }
  return out
}

/** Seznam rezervací: doplní řádkům `_swap` ({ index, total, … }). */
export async function attachSwapChains(rows) {
  const map = await loadSwapChains(rows)
  for (const r of rows || []) r._swap = map[r.id] || null
  return rows
}
