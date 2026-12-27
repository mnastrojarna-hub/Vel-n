// Dotazy na server (edge mkt-admin; výchozí akce meta_media = záloha podkladů z Facebooku a Instagramu).
// Token Meta zná jen server; pracovník od něj dostává řádky a adresy obrázků po stránkách.
import { SUPABASE_URL } from '../db.js'
import { env, UserError } from '../env.js'

export const MAX_PAGES = 80
export const hide = (s) => String(s || '').replace(/\d{5,}/g, '…').slice(0, 300)
export const safe = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50)

/** Dotaz na server (edge mkt-admin). Vrací { ok, items, next } nebo { ok: false, error, missing }. */
export async function askServer(body, fetcher = fetch, action = 'meta_media') {
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  const r = await fetcher(`${SUPABASE_URL}/functions/v1/mkt-admin`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }, body: JSON.stringify({ ...body, action }) })
  const d = await r.json().catch(() => ({}))
  if (d.error === 'unknown_action') throw new UserError('Server tuto akci ještě neumí — funkce mkt-admin není nasazená v nové verzi.')
  if (d.error === 'unknown_part' || d.error === 'unknown_view') return { ok: false, error: 'server tuto část ještě neumí (funkce mkt-admin se nasazuje) — zkuste to za pár minut' }
  if (!r.ok || d.success !== true) throw new Error(`server odpověděl ${r.status}${d.error ? ` (${hide(d.error)})` : ''}`)
  return d
}

/** Všechny stránky jedné části → { items, error?, missing?, partial?, scope? }. Další stránky se čtou stejnou podobou dotazu jako první (variant). */
export async function all(ask, part, id, extra = {}) {
  const items = []
  let after = '', pages = 0, variant, scope
  do {
    const d = await ask({ part, ...(id ? { id } : {}), ...extra, ...(after ? { after } : {}), ...(variant != null ? { variant } : {}) })
    if (d.ok !== true) return { items, error: hide(d.error || 'neznámá chyba'), missing: d.missing === true, scope }
    items.push(...(d.items || [])); after = d.next || ''; pages++
    if (d.variant != null) variant = d.variant
    if (d.scope) scope = d.scope
  } while (after && pages < MAX_PAGES)
  return { items, partial: Boolean(after), scope }
}

/** Příspěvky stránky. Když Facebook odmítne značku další stránky, pokračuje se podle data (starší než nejstarší stažený). */
export async function allPosts(ask, id) {
  const first = await all(ask, 'posts', id)
  if (!first.error || !first.items.length) return first
  const items = first.items, seen = new Set(items.map((p) => p.id))
  for (let pages = 0; pages < MAX_PAGES * 2; pages++) {
    const oldest = Math.min(...items.map((p) => Date.parse(p.created)).filter(Number.isFinite))
    if (!Number.isFinite(oldest)) return { items, error: first.error }
    const d = await ask({ part: 'posts', id, until: String(Math.floor(oldest / 1000) - 1) })
    if (d.ok !== true) return { items, error: hide(d.error || 'neznámá chyba') }
    const fresh = (d.items || []).filter((p) => !seen.has(p.id))
    if (!fresh.length) return { items }
    for (const p of fresh) { seen.add(p.id); items.push(p) }
  }
  return { items, partial: true }
}

/** Ohlas příspěvků Instagramu po dávkách → { by: Map(id → údaje), note? }. */
export async function igStats(ask, ids) {
  const by = new Map()
  for (let i = 0; i < ids.length; i += 25) {
    const d = await ask({ part: 'ig_insights', ids: ids.slice(i, i + 25) })
    if (d.ok !== true) return { by, note: hide(d.error || 'neznámá chyba') }
    for (const x of d.items || []) by.set(x.id, x)
    if (d.limited) return { by, note: `Facebook omezil počet dotazů — podrobný ohlas má jen ${by.size} příspěvků` }
  }
  return { by }
}
