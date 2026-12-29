// Společné kousky seznamu zákazníků pro tabulku i karty.
import { czk } from '../../lib/format'

/** Texty sloupců z rezervací; dokud se načítají „…“, po výpadku „?“ (nikdy falešná nula). */
export function statText(stats, id) {
  if (!stats || stats.failed) { const t = stats ? '?' : '…'; return { avgPrice: t, avgDays: t, topMoto: t, topBranch: t } }
  const s = stats[id] || {}
  return { avgPrice: czk(s.avgPrice, { round: true }), avgDays: s.avgDays == null ? '—' : `${Math.round(s.avgDays)} d`, topMoto: s.topMoto || '—', topBranch: s.topBranch || '—' }
}

/** Počet zaplacených rezervací; nezaplacené, zrušené a testovací jen jako malá poznámka. */
export function BookingCount({ stats, id }) {
  if (!stats || stats.failed) return stats ? '?' : '…'
  const s = stats[id] || { count: 0, other: 0 }
  return <span className="whitespace-nowrap">{s.count}{s.other > 0 && <span className="text-xs font-medium" style={{ color: '#6b7280' }} title="Nezaplacené, zrušené a testovací rezervace — do počtu ani průměru se nepočítají"> +{s.other}</span>}</span>
}

export function SourceTag({ source, empty = null }) {
  const cls = 'shrink-0 text-[10px] font-extrabold px-2 py-0.5 rounded-btn'
  if (source === 'app') return <span className={cls} style={{ background: '#dcfce7', color: '#16a34a' }}>APP</span>
  if (source === 'web') return <span className={cls} style={{ background: '#dbeafe', color: '#2563eb' }}>WEB</span>
  return empty
}
