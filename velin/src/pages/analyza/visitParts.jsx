import Card from '../../components/ui/Card'
import { Empty } from '../../components/ui/States'
import { safeHttpUrl } from '../../lib/htmlEscape'
import { num } from '../marketing/mktUi'
import { SortTable, pct1 } from '../marketing/mktStats'

// Společné kousky návštěvnosti (lidé i roboti): přepínač, seznam stránek a webů.
const code = { background: '#f1faf7', padding: '2px 6px', borderRadius: 4, overflowWrap: 'anywhere' }
export const sorted = (o) => Object.entries(o || {}).map(([k, v]) => [k, Number(v)]).sort((a, b) => b[1] - a[1])
export const share = (total) => (r) => `${num(r.value)} (${pct1(r.value, total)})`

export const Pill = ({ on, onClick, children }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className="rounded-btn text-xs font-extrabold cursor-pointer px-3 py-1.5 max-lg:min-h-[40px]" style={{ border: 'none', background: on ? '#74FB71' : '#f1faf7', color: '#1a2e22' }}>{children}</button>
)
export function List({ title, col, note, rows, mono, link }) {
  const cell = (r) => {
    const url = link && /^https?:\/\//i.test(r.label) ? safeHttpUrl(r.label) : null, text = mono ? <code style={code}>{r.label || '—'}</code> : r.label || '—'
    return url ? <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: '#1a8a18' }}>{text}</a> : text
  }
  return (
    <div>
      <div className="mb-2"><b className="text-sm">{title}</b>{note && <div className="text-xs" style={{ color: '#6b7280' }}>{note}</div>}</div>
      {rows.length ? <SortTable rows={rows} columns={[{ key: 'label', label: col, str: true, full: true, cell }, { key: 'count', label: 'Zobrazení', right: true, bold: true, cell: r => num(r.count) }]} /> : <Card><Empty compact>V tomto období žádná data.</Empty></Card>}
    </div>
  )
}
