/**
 * Filtr „Vystavitel“ v záložkách s doklady (Finance: Faktury, Dobropisy, Dodací listy, Smlouvy,
 * Faktury přijaté; Dokumenty: Faktury, Vygenerované). Rozhodnutí majitele 2026-12-17: doklady
 * dřívějšího provozovatele (živnost, před MotoGo24 s.r.o.) jsou v těchto seznamech skryté za filtrem,
 * výchozí = jen dnešní provozovatel. Přehledy, analýzy, detail rezervace / zákazníka beze změny.
 *
 * Co je „dřívější“:
 *  - vydaný doklad (`invoices`, typ ≠ received): `issuer_snapshot.ico` ≠ IČO dnešního provozovatele
 *    (dobropis dědí vystavitele opravovaného dokladu → dobropis ke staré faktuře je taky archiv);
 *  - přijatý doklad / dodací list / smlouva: datum dokladu před `company_info.valid_from`
 *    (u dodacího listu `delivery_date`, u smlouvy `valid_from`, jinak čas založení řádku);
 *  - vygenerovaný dokument (smlouva, protokol, VOP): založen před `company_info.valid_from`.
 * Bez `valid_from` / IČO (nastavení nejde načíst) se nefiltruje nic — nic se neschová omylem.
 */
import { useEffect, useState } from 'react'
import { loadCompanyInfo } from './company.js'

export const DOC_SCOPES = [
  { id: 'current', label: 'Vystavitel: s.r.o.' },
  { id: 'old', label: 'Archiv: dřívější provozovatel' },
  { id: 'all', label: 'Vystavitel: vše' },
]

/** { ico, ts (ISO), date (YYYY-MM-DD Praha) } nebo null, když chybí údaje pro rozlišení. */
export async function loadDocScopeInfo() {
  const ci = await loadCompanyInfo()
  const ico = String(ci?.ico || '').trim()
  const ms = Date.parse(ci?.valid_from || '')
  if (!ico || !Number.isFinite(ms)) return null
  const d = new Date(ms)
  return { ico, ts: d.toISOString(), date: d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }) }
}

/** [scope, setScope, info] — info je `undefined`, dokud se nenačte (seznam s načtením počká). */
export function useDocScope() {
  const [scope, setScope] = useState('current')
  const [info, setInfo] = useState(undefined)
  useEffect(() => {
    let on = true
    loadDocScopeInfo().then(v => { if (on) setInfo(v) }, () => { if (on) setInfo(null) })
    return () => { on = false }
  }, [])
  return [scope, setScope, info]
}

const active = (scope, info) => !!info && (scope === 'current' || scope === 'old')

/** Podmínka pro `invoices` (vydané podle vystavitele, přijaté podle data) jako tělo `or(...)`. */
export function invoiceScopeOr(scope, info) {
  if (!active(scope, info)) return null
  const { ico, date } = info
  return scope === 'current'
    ? `and(type.neq.received,or(issuer_snapshot.is.null,issuer_snapshot->>ico.eq.${ico})),and(type.eq.received,or(issue_date.is.null,issue_date.gte.${date}))`
    : `and(type.neq.received,issuer_snapshot->>ico.neq.${ico}),and(type.eq.received,issue_date.lt.${date})`
}

/** Podmínka podle data dokladu (`dateCol`, prázdné → čas založení `tsCol`) jako tělo `or(...)`. */
export function dateScopeOr(scope, info, dateCol, tsCol = 'created_at') {
  if (!active(scope, info)) return null
  const { date, ts } = info
  if (!dateCol) return scope === 'current' ? `${tsCol}.is.null,${tsCol}.gte.${ts}` : `${tsCol}.lt.${ts}`
  return scope === 'current'
    ? `${dateCol}.gte.${date},and(${dateCol}.is.null,or(${tsCol}.is.null,${tsCol}.gte.${ts}))`
    : `${dateCol}.lt.${date},and(${dateCol}.is.null,${tsCol}.lt.${ts})`
}

/** Spojí několik těl `or(...)` (AND mezi nimi) do jednoho argumentu pro `query.or()`. */
export function mergeOr(...parts) {
  const p = parts.filter(Boolean)
  if (p.length <= 1) return p[0] || null
  return `and(${p.map(x => `or(${x})`).join(',')})`
}

/** Přidá k dotazu filtr vystavitele (+ případné vlastní `or` hledání) — jedno volání `.or()`. */
export function applyScope(query, scopeOr, searchOr) {
  const f = mergeOr(scopeOr, searchOr)
  return f ? query.or(f) : query
}

/** Totéž v paměti (souhrny počítané z celého seznamu). */
export function invoiceInScope(row, scope, info) {
  if (!active(scope, info)) return true
  let old
  if (row.type === 'received') old = !!row.issue_date && row.issue_date < info.date
  else old = !!row.issuer_snapshot?.ico && String(row.issuer_snapshot.ico) !== info.ico
  return scope === 'old' ? old : !old
}

export function dateInScope(row, scope, info, dateCol, tsCol = 'created_at') {
  if (!active(scope, info)) return true
  const d = dateCol ? row[dateCol] : null
  const old = d ? d < info.date : (!!row[tsCol] && Date.parse(row[tsCol]) < Date.parse(info.ts))
  return scope === 'old' ? old : !old
}
