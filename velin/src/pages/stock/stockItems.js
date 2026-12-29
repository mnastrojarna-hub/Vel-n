// Sklad — slovník kategorií, hranice „pod minimem“ a načtení seznamu. Jen čtení.
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/branchFleet'
import { PER_PAGE, pageOf } from './listState'

export const CATEGORIES = [
  { value: 'material', label: 'Materiál' },
  { value: 'inventory', label: 'Zboží' },
  { value: 'supplies', label: 'Spotřební materiál' },
  { value: 'prislusenstvi', label: 'Výbava' },
]
export const categoryLabel = (c) => CATEGORIES.find(x => x.value === c)?.label || c || '—'

// Pod minimem = jen položky, které minimum mají nastavené (stejně počítá zvonek v horní liště)
export const isLow = (i) => (i.min_stock || 0) > 0 && (i.stock || 0) <= i.min_stock

// čárka, závorky a % mají ve filtru databáze vlastní význam — v hledaném textu by dotaz rozbily
export const cleanSearch = (s) => String(s || '').replace(/[,()%\\"]/g, ' ').trim()

function listQuery(filters, options) {
  let q = supabase.from('inventory').select('*, suppliers(name)', options)
  const s = cleanSearch(filters.search)
  if (s) q = q.or(`name.ilike.%${s}%,sku.ilike.%${s}%`)
  if (filters.category) q = q.eq('category', filters.category)
  return q.order('name').order('id')
}

/**
 * Jedna strana skladu → { rows, total }. Filtr zásob porovnává dva sloupce, což databáze přes rozhraní neumí:
 * v tom případě se načte vše a stránkuje se tady (dřív se filtrovala jen právě načtená strana).
 */
export async function loadStock(filters, page) {
  const only = filters.stocks?.length === 1 ? filters.stocks[0] : null
  if (!only) return pageOf(listQuery(filters, { count: 'exact' }), page)
  const all = (await fetchAllRows(() => listQuery(filters))).filter(i => (only === 'low') === isLow(i))
  return { rows: all.slice((page - 1) * PER_PAGE, page * PER_PAGE), total: all.length }
}

/** Kolik položek je v celém skladu pod minimem (číslo ze zvonku). */
export async function countLow() {
  const rows = await fetchAllRows(() => supabase.from('inventory').select('id, stock, min_stock').gt('min_stock', 0).order('id'))
  return rows.filter(isLow).length
}
