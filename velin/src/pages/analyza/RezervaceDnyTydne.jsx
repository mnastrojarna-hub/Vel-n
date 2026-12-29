import { isRealizedBooking } from '../../lib/revenueUtils'
import { isGearBooking } from '../../lib/bookingKind'
import { useTableSort, sortRows, TabScroll } from '../../components/sortableTable'
import { Section } from './analyzaUi'
import { isRetired } from '../../lib/branchFleet'
import { catLabel } from './analyzaCalc'

const DAYS_CS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne']
const DAYS_FULL = ['pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota', 'neděle']

// Matice den × kategorie se na telefonu/tabletu posouvá do strany ve vlastním obalu, první sloupec zůstává vlevo.
const STICKY_FIRST = 'px-3 max-lg:sticky max-lg:left-0 max-lg:bg-white max-lg:shadow-[4px_0_6px_-4px_rgba(0,0,0,.15)]'

const DAY_COLUMNS = [
  { label: 'Kategorie', key: 'label', str: true },
  ...DAYS_CS.map((d, i) => ({ label: d, key: `day${i}`, value: r => r.days[i], center: true })),
  { label: 'Celkem', key: 'total', center: true },
]

// Den v týdnu ze začátku rezervace — jen datumová část, bez posunu časovým pásmem.
function weekdayIndex(dateStr) {
  const [y, m, d] = String(dateStr || '').split('T')[0].split('-').map(Number)
  return y && m && d ? (new Date(y, m - 1, d).getDay() + 6) % 7 : null
}

// Buňka — sytost zelené podle podílu na maximu řádku.
function HeatCell({ count, rowMax, total, bold }) {
  const ratio = rowMax > 0 ? count / rowMax : 0
  return (
    <td className="py-2 px-2 lg:px-3 text-center" style={{ background: count > 0 ? `rgba(116,251,113,${(0.12 + ratio * 0.55).toFixed(2)})` : 'transparent' }}>
      <div style={{ fontWeight: bold || ratio === 1 ? 800 : 600, color: '#1a2e22' }}>{count}</div>
      <div className="max-lg:whitespace-nowrap" style={{ fontSize: 10, color: '#5b6b62' }}>{count > 0 ? `${(count / total * 100).toFixed(0)} %` : '—'}</div>
    </td>
  )
}

/** Výjezdy podle dne v týdnu za CELOU dobu (schválně nezávisle na období — krátký výsek by vzorec zkreslil). Výbava zvlášť. */
export default function RezervaceDnyTydne({ bookings, motorcycles }) {
  const daySort = useTableSort(DAY_COLUMNS, { key: 'total', dir: 'desc' })
  const category = Object.fromEntries((motorcycles || []).map(m => [m.id, isRetired(m) ? 'Trvale vyřazené motorky' : m.category ? catLabel(m.category) : 'Bez kategorie']))
  const rows = {}, all = { label: 'Všechny výjezdy', days: Array(7).fill(0), total: 0 }
  for (const b of (bookings || []).filter(isRealizedBooking)) {
    const i = weekdayIndex(b.start_date)
    if (i === null) continue
    const label = isGearBooking(b) ? 'Jen výbava' : category[b.moto_id] || 'Bez kategorie'
    for (const r of [(rows[label] ||= { label, days: Array(7).fill(0), total: 0 }), all]) { r.days[i]++; r.total++ }
  }
  if (all.total === 0) return null

  return (
    <Section title="Který den se vyjíždí" className="mb-5"
      hint={<>Zaplacené rezervace podle dne, kdy začínají — za celou dobu, nezávisle na zvoleném období. Nejčastěji: <b style={{ color: '#1a2e22' }}>{DAYS_FULL[all.days.indexOf(Math.max(...all.days))]}</b>.</>}>
      <TabScroll className="max-lg:overflow-x-auto" fade="all">
        <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #e5e7eb' }}>
              {DAY_COLUMNS.map(c => (
                <th key={c.key} className={`${c.center ? 'text-center px-2 lg:px-3' : `text-left ${STICKY_FIRST}`} font-bold py-2`} style={{ color: '#1a2e22', cursor: 'pointer', userSelect: 'none' }}
                  title="Seřadit podle sloupce" onClick={() => daySort.toggle(c.key)}>
                  {c.label}{daySort.sort?.key === c.key ? (daySort.sort.dir === 'desc' ? ' ▼' : ' ▲') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortRows(Object.values(rows), DAY_COLUMNS, daySort.sort).map(r => (
              <tr key={r.label} style={{ borderBottom: '1px solid #f3f4f6' }}>
                <td className={`py-2 font-semibold ${STICKY_FIRST}`}>{r.label}</td>
                {r.days.map((c, i) => <HeatCell key={i} count={c} rowMax={Math.max(...r.days)} total={r.total} />)}
                <td className="py-2 px-2 lg:px-3 text-center font-bold">{r.total}</td>
              </tr>
            ))}
            <tr style={{ borderTop: '2px solid #e5e7eb', background: '#f9fdfb' }}>
              <td className={`py-2 font-extrabold ${STICKY_FIRST}`} style={{ background: '#f9fdfb' }}>{all.label}</td>
              {all.days.map((c, i) => <HeatCell key={i} count={c} rowMax={Math.max(...all.days)} total={all.total} bold />)}
              <td className="py-2 px-2 lg:px-3 text-center font-extrabold">{all.total}</td>
            </tr>
          </tbody>
        </table>
      </TabScroll>
    </Section>
  )
}
