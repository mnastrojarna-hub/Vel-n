// Seznam se stránkováním (sklad, e-shop, slevy a poukazy): uložené filtry, načtení strany, výběr řádků, hromadný zápis.
import { useState, useEffect, useRef, useCallback } from 'react'
import { ask, tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { bulkUpdate, bulkDelete } from '../../lib/bulkActions'

export const PER_PAGE = 25

/** Filtry uložené v prohlížeči + číslo strany (změna filtru vrací na první). */
export function useStoredFilters(key, defaults) {
  const [filters, setFilters] = useState(() => {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem(key) || '{}') } } catch { return defaults }
  })
  const [page, setPage] = useState(1)
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(filters)) } catch { /* plné nebo blokované úložiště */ } }, [key, filters])
  const change = (patch) => { setPage(1); setFilters(f => ({ ...f, ...patch })) }
  return { filters, change, reset: () => change(defaults), page, setPage }
}

/**
 * Řádky jedné strany. `loader` vrací { rows, total } nebo vyhodí chybu; `deps` = kdy načíst znovu;
 * `setPage` = strana, která zůstala prázdná (řádky někdo smazal), se vrátí na první.
 * `reload(true)` = tichá obnova bez kolečka. Opožděná odpověď na starší filtr se zahodí.
 */
export function useRows(loader, deps, setPage) {
  const [data, setData] = useState({ rows: [], total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const turn = useRef(0)
  const current = useRef(loader)
  current.current = loader
  const reload = useCallback(async (quiet = false) => {
    const mine = ++turn.current
    if (quiet !== true) setLoading(true)
    setError(null)
    try {
      const r = await current.current()
      if (mine === turn.current) { setData(r); if (!r.rows.length) setPage?.(1) }
    } catch (e) { if (mine === turn.current) setError(e) }
    if (mine === turn.current) setLoading(false)
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reload() }, deps)   // eslint-disable-line react-hooks/exhaustive-deps
  return { ...data, totalPages: Math.ceil(data.total / PER_PAGE), loading, error, reload }
}

/** Dotaz omezený na jednu stranu → { rows, total }; chyba = výjimka. */
export async function pageOf(query, page) {
  const { data, count, error } = await query.range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
  if (error?.code === 'PGRST103') return { rows: [], total: 0 }   // strana za koncem seznamu
  if (error) throw error
  return { rows: data || [], total: count || 0 }
}

/** Výběr řádků: drží i přes strany a pamatuje si jejich data (export dřív uměl jen zobrazenou stranu). */
export function useSelection(rows) {
  const [picked, setPicked] = useState(() => new Map())
  const setSelectedIds = (ids) => setPicked(prev => {
    const known = new Map([...prev, ...rows.map(r => [r.id, r])])
    return new Map([...ids].map(id => [id, known.get(id) || { id }]))
  })
  return { selectedIds: new Set(picked.keys()), setSelectedIds, ids: [...picked.keys()], picked: [...picked.values()], clear: () => setPicked(new Map()) }
}

/** Hromadný zápis nad výběrem: `patch` = změna, null = smazání; `question` = { text, … } potvrzení předem. */
export async function bulkWrite(table, sel, patch, audit, question) {
  if (question && !(await ask(question.text, question))) return false
  const r = patch ? await bulkUpdate(table, sel.ids, patch, audit) : await bulkDelete(table, sel.ids, audit)
  if (r.error) { await tell(staffErr(r.error, 'Změna se nepodařila.'), { danger: true }); return false }
  sel.clear()
  return true
}
