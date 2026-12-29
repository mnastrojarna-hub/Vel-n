// Dokumenty → Vygenerované dokumenty: popisky a načítání seznamu (hledání a typ platí pro VŠECHNY dokumenty, ne jen pro stránku).
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/branchFleet'
import { applyScope } from '../../lib/docScope'
import { withBookingKind, kindCol } from './bookingKindQuery'

export const PER_PAGE = 25

export const TYPE_LABELS = {
  vop: 'VOP',
  rental_contract: 'Smlouva',
  gear_rental_contract: 'Smlouva o nájmu výbavy',
  handover_protocol: 'Předávací protokol',
  damage_protocol: 'Protokol o poškození',
}
export const TYPE_OPTIONS = Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))

// Typ dokumentu — primárně z napárované šablony, jinak z filled_data
// (elektronické protokoly se ukládají s template_id=null a typ/název nesou
// v filled_data._doc_type / _doc_name).
export const resolveDocType = (d) => d._template?.type || d.filled_data?._doc_type || d.doc_type || null
const docName = (d) => d._template?.name || d.filled_data?._doc_name || d.doc_name || ''
export const resolveDocLabel = (d) => TYPE_LABELS[resolveDocType(d)] || docName(d) || '—'

const ok = (res) => { if (res?.error) throw res.error; return res }

async function loadTemplates(ids, cols) {
  if (!ids.length) return {}
  const { data } = ok(await supabase.from('document_templates').select(cols).in('id', ids))
  return Object.fromEntries((data || []).map(t => [t.id, t]))
}

/** Čísla dokumentů, které vyhovují hledání a typům (lehké řádky bez obsahu dokumentu). */
async function matchingIds({ search, types, sort, scopeOr }) {
  const rows = await fetchAllRows(() => applyScope(supabase.from('generated_documents')
    .select('id, template_id, created_at, doc_type:filled_data->>_doc_type, doc_name:filled_data->>_doc_name, profiles(full_name)')
    .order('id'), scopeOr))
  const tpl = await loadTemplates([...new Set(rows.map(d => d.template_id).filter(Boolean))], 'id, name, type')
  const s = search.trim().toLowerCase()
  const dir = sort === 'date_asc' ? 1 : -1
  return rows.map(d => ({ ...d, _template: tpl[d.template_id] || null }))
    .filter(d => !types.length || types.includes(resolveDocType(d)))
    .filter(d => !s || `${resolveDocLabel(d)}\n${docName(d)}\n${d.profiles?.full_name || ''}`.toLowerCase().includes(s))
    .sort((a, b) => dir * String(a.created_at || '').localeCompare(String(b.created_at || '')))
    .map(d => d.id)
}

/** Stránka seznamu: { docs, total }. Bez hledání a typů stránkuje databáze. */
export async function loadGeneratedPage({ page, search, types, sort, scopeOr }) {
  const from = (page - 1) * PER_PAGE
  const ids = search.trim() || types.length ? await matchingIds({ search, types, sort, scopeOr }) : null
  if (ids && !ids.slice(from, from + PER_PAGE).length) return { docs: [], total: ids.length }
  // booking_kind (štítek „Jen výbava“) — bez migrace 20261023a se dotaz zopakuje bez něj (bookingKindQuery)
  const { data, count } = ok(await withBookingKind((withKind) => {
    const q = supabase.from('generated_documents')
      .select(`*, profiles(full_name), bookings(id, start_date${kindCol(withKind)}, motorcycles:moto_id(model))`, { count: 'exact' })
      .order('created_at', { ascending: sort === 'date_asc' })
    return ids ? q.in('id', ids.slice(from, from + PER_PAGE)) : applyScope(q.range(from, from + PER_PAGE - 1), scopeOr)
  }))
  const tpl = await loadTemplates([...new Set((data || []).map(d => d.template_id).filter(Boolean))], 'id, name, type, content_html')
  return { docs: (data || []).map(d => ({ ...d, _template: tpl[d.template_id] || null })), total: ids ? ids.length : (count || 0) }
}
