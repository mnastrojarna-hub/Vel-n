import { useState } from 'react'
import Card from '../../components/ui/Card'
import Pagination from '../../components/ui/Pagination'
import { Empty } from '../../components/ui/States'
import { czk } from '../../lib/format'
import { useTableSort, sortRows, SortableHeaderRow, STACK_WRAP, TabScroll, TAB_STICKY, stickyStripe } from '../../components/sortableTable'

// Společné kameny obrazovek Analýzy: dlaždice s číslem, karta s nadpisem a řaditelná tabulka (na telefonu karty).
export const GREEN = '#74FB71', DARK = '#1a2e22', MUTED = '#6b7280'
// posun do strany jen uvnitř tabulky (první sloupec zůstává vidět); čísla se nelámou, dlouhý název v prvním sloupci ano
const SCROLL = 'md:overflow-x-auto md:[&_td]:whitespace-nowrap lg:[&_td]:px-2 lg:[&_th]:px-2 lg:[&_td:first-child]:whitespace-normal lg:[&_td:first-child]:min-w-[150px] lg:[&_tr>:first-child]:sticky lg:[&_tr>:first-child]:left-0 lg:[&_tr>:first-child]:bg-white'
const H = { color: DARK, fontSize: 15 }

export function Tiles({ items, className = '' }) {
  return (
    <div className={`grid grid-cols-2 gap-3 lg:gap-4 mb-5 ${className.includes('grid-cols-') ? '' : 'lg:grid-cols-4'} ${className}`}>
      {items.filter(Boolean).map(k => (
        <Card key={k.label} style={{ padding: 16 }}>
          <div className="text-xs font-bold uppercase tracking-wide" style={{ color: MUTED }}>{k.label}</div>
          <div className="text-xl font-extrabold mt-1" style={{ color: k.color || '#1a8a18', overflowWrap: 'anywhere' }}>{k.value}</div>
          {k.sub && <div className="text-xs mt-1" style={{ color: MUTED }}>{k.sub}</div>}
        </Card>
      ))}
    </div>
  )
}

export function Section({ title, hint, children, className = 'mb-5', right = null }) {
  return (
    <Card className={className}>
      <div className="flex flex-wrap items-start gap-2 mb-1"><div className="font-extrabold flex-1 min-w-[180px]" style={H}>{title}</div>{right}</div>
      {hint && <Hint>{hint}</Hint>}
      <div className="mt-3">{children}</div>
    </Card>
  )
}
export const Hint = ({ children }) => <div className="text-xs" style={{ color: MUTED, lineHeight: 1.5 }}>{children}</div>

/** Delší vysvětlení čísel, na klepnutí (ať na telefonu nezabere půl obrazovky). */
export const Help = ({ children }) => (
  <details className="text-xs" style={{ color: MUTED, lineHeight: 1.5 }}>
    <summary className="font-bold cursor-pointer max-lg:py-2" style={{ color: '#1a8a18' }}>Jak se to počítá</summary>
    <div className="mt-1">{children}</div>
  </details>
)

/** Zbývá po servisu; servis bez ceny → „nejvýš“ (skutečné číslo je nižší). */
export const LeftAmount = ({ value, missing }) => (value == null ? '—' : <b>{missing > 0 && value > 0 ? 'nejvýš ' : ''}{czk(value, { round: true })}</b>)

/** Proužek podílu s číslem (vytížení, návratnost). */
export function Bar100({ ratio, text }) {
  if (ratio == null) return '—'
  return (
    <span className="flex items-center gap-2 max-md:inline-flex max-md:w-[150px]">
      <span style={{ flex: 1, height: 8, borderRadius: 4, background: '#e5e7eb', minWidth: 48, display: 'block' }}>
        <span style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%`, height: '100%', borderRadius: 4, background: GREEN, display: 'block' }} />
      </span>
      <span className="font-bold whitespace-nowrap">{text}</span>
    </span>
  )
}

/**
 * Řaditelná tabulka. Sloupec = { label, key, str?, value?(r), cell?(r), title? }; `footer` = řádky pod tabulkou
 * (součty, neřadí se) se stejnými klíči; `hint` je vidět vždy, `help` = delší vysvětlení na klepnutí. První sloupec je na tabletu přilepený, na telefonu nadpis karty.
 */
export function DataTable({ title, hint, help, columns, rows, sort: initial = null, footer = [], rowKey = r => r.id, onRow, pageSize = 0, empty = 'Za zvolené období tu nic není.', children }) {
  const cols = columns.filter(Boolean)
  const { sort, toggle } = useTableSort(cols, initial)
  const [page, setPage] = useState(1)
  const sorted = sortRows(rows, cols, sort)
  const pages = pageSize ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1, cur = Math.min(page, pages)
  const shown = pageSize ? sorted.slice((cur - 1) * pageSize, cur * pageSize) : sorted
  const cell = (c, r) => (c.cell ? c.cell(r) : r[c.key] ?? '—')
  return (
    <div className={`bg-white rounded-card shadow-card mb-5 ${STACK_WRAP}`}>
      {title && <div className="font-extrabold" style={H}>{title}</div>}
      {(hint || help) && <div className="mt-1 mb-3">{hint && <Hint>{hint}</Hint>}{help && <Help>{help}</Help>}</div>}
      {children}
      {rows.length === 0 ? <Empty compact>{empty}</Empty> : (
        <TabScroll className={SCROLL}>
          <table className="w-full text-sm mg-stack" style={{ borderCollapse: 'collapse' }}>
            <thead><SortableHeaderRow columns={cols} sort={sort} toggle={k => { setPage(1); toggle(k) }} stickyFirst /></thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={rowKey(r)} onClick={onRow ? () => onRow(r) : undefined} style={{ borderBottom: '1px solid #f3f4f6', background: i % 2 ? '#f9fdfb' : undefined, cursor: onRow ? 'pointer' : undefined }}>
                  {cols.map((c, j) => <td key={c.key} title={c.tip?.(r)} className={`py-2 px-3 ${j === 0 ? `font-semibold mg-stack-full ${TAB_STICKY}` : ''}`} style={j === 0 ? stickyStripe(i) : undefined}>{cell(c, r)}</td>)}
                </tr>
              ))}
              {footer.filter(Boolean).map(r => (
                <tr key={r.id} style={{ borderTop: r.total ? '2px solid #d4e8e0' : '1px solid #f3f4f6', background: r.total ? '#f1faf7' : undefined, fontWeight: r.total ? 800 : 500 }}>
                  {cols.map((c, j) => {
                    const v = j === 0 ? r.label : r[c.key] === undefined ? null : cell(c, r)
                    return <td key={c.key} className={`py-2 px-3 ${j === 0 ? `mg-stack-full ${TAB_STICKY}` : v == null ? 'mg-hide-phone' : ''}`} style={j === 0 && r.total ? { background: '#f1faf7' } : undefined}>{v}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </TabScroll>
      )}
      {pageSize > 0 && <Pagination page={cur} totalPages={pages} onPageChange={setPage} />}
    </div>
  )
}
