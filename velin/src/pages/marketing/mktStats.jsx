import { useMemo } from 'react'
import { useTableSort, sortRows } from '../../components/sortableTable'
import { Table, TRow, TD } from '../../components/ui/Table'

// Společné kousky pohledů Výsledků: dlaždice s čísly, vodorovné pruhy a tabulka s řazením klepnutím na hlavičku.
export const pct1 = (n, d) => (d > 0 ? `${((n / d) * 100).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} %` : '—')

/** items = [{ label, value, sub, hint, color }] */
export function Tiles({ items, cols = 'lg:grid-cols-4' }) {
  return (
    <div className={`grid gap-3 grid-cols-2 ${cols}`}>
      {items.filter(Boolean).map(t => (
        <div key={t.label} className="rounded-card p-3" title={t.hint} style={{ background: '#f1faf7', border: '1px solid #d4e8e0', minWidth: 0 }}>
          <div className="text-xs font-bold" style={{ color: '#4b5563' }}>{t.label}</div>
          <div className="text-xl font-extrabold" style={{ color: t.color || '#0f1a14', fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{t.value}</div>
          {t.sub && <div className="text-xs" style={{ color: '#6b7280' }}>{t.sub}</div>}
        </div>
      ))}
    </div>
  )
}

/** Vodorovné pruhy. rows = [{ label, value, color, note }]; šířka = podíl z `max` (výchozí nejdelší řádek). */
export function HBars({ rows, max, text = (r) => r.value.toLocaleString('cs-CZ') }) {
  const top = max || Math.max(1, ...rows.map(r => r.value))
  return (
    <div className="flex flex-col gap-2.5">
      {rows.map(r => (
        <div key={r.label}>
          <div className="flex justify-between gap-3 text-sm mb-1">
            <span className="font-bold" style={{ color: '#1a2e22' }}>{r.label}</span>
            <span className="text-right" style={{ color: '#4b5563', fontVariantNumeric: 'tabular-nums' }}><span className="whitespace-nowrap">{text(r)}</span>{r.note && <span style={{ color: '#b91c1c' }}> {r.note}</span>}</span>
          </div>
          <div style={{ background: '#f1faf7', borderRadius: 6, height: 14, overflow: 'hidden' }}>
            <div style={{ width: `${Math.max(r.value > 0 ? 1.5 : 0, Math.min(100, (r.value / top) * 100))}%`, height: '100%', background: r.color || '#1a8a18', borderRadius: 6 }} />
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * Tabulka s řazením klepnutím na hlavičku; na telefonu karty. columns = [{ key, label, right, str, value(row), cell(row), full, bold, noSort }],
 * `foot` = hotové řádky pod tabulkou (součty se neřadí).
 */
export function SortTable({ columns, rows, rowKey, foot = null, onRow, active, stack = true }) {
  const { sort, toggle } = useTableSort(columns)
  const list = useMemo(() => sortRows(rows, columns, sort), [rows, columns, sort])
  return (
    <Table stack={stack}>
      <thead><TRow header>
        {columns.map(c => (
          <th key={c.key} className="text-sm font-extrabold" aria-sort={sort?.key === c.key ? (sort.dir === 'desc' ? 'descending' : 'ascending') : undefined}
            style={{ padding: '10px 14px', color: '#1a2e22', textAlign: c.right ? 'right' : 'left', whiteSpace: 'nowrap', cursor: c.noSort ? 'default' : 'pointer', userSelect: 'none' }}
            title={c.noSort ? undefined : 'Seřadit podle sloupce'} onClick={() => !c.noSort && toggle(c.key)}>
            {c.label}{sort?.key === c.key ? (sort.dir === 'desc' ? ' ▼' : ' ▲') : ''}
          </th>
        ))}
      </TRow></thead>
      <tbody>
        {list.map((r, i) => (
          <tr key={rowKey ? rowKey(r) : i} onClick={onRow ? () => onRow(r) : undefined} style={{ borderBottom: '1px solid #eef5f1', cursor: onRow ? 'pointer' : undefined, ...(active?.(r) ? { background: '#f1faf7' } : {}) }}>
            {columns.map(c => (
              <TD key={c.key} bold={c.bold} label={c.label || undefined} className={c.full ? 'mg-stack-full' : undefined} color={c.color?.(r)}
                style={c.right ? { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } : { overflowWrap: 'anywhere' }}>{c.cell(r)}</TD>
            ))}
          </tr>
        ))}
        {foot}
      </tbody>
    </Table>
  )
}
