import { pragueDateStr } from '../../lib/latePickup'

// ─── Je pobočka otevřená? Přepínač „Otevřená / Zavřená“ + běžící zavírací období (datum podle Prahy). ───

export const pragueToday = () => pragueDateStr(new Date().toISOString())

/** Zavírací období, které na pobočce běží právě dnes (končí-li víc období, vrátí to nejdelší); jinak null. */
export function runningClosure(closures, branchId, today = pragueToday()) {
  return (closures || [])
    .filter(c => (!branchId || c.branch_id === branchId) && c.closed_from <= today && c.closed_to >= today)
    .sort((a, b) => String(b.closed_to).localeCompare(String(a.closed_to)))[0] || null
}

/** „15. 3.“; rok jen u dne vzdáleného půl roku a víc (jinak je jasný). */
export function shortDay(iso, today = pragueToday()) {
  if (!iso) return '—'
  const day = String(iso).slice(0, 10)
  const [y, m, d] = day.split('-')
  const far = Math.abs(new Date(day) - new Date(today)) > 180 * 86400000
  return `${Number(d)}. ${Number(m)}.${far ? ` ${y}` : ''}`
}

/** Štítek provozu do seznamu i hlavičky: { label, color, bg, sentence }. */
export function branchState(branch, closure) {
  if (!branch?.is_open) {
    return { label: 'Zavřená', color: '#dc2626', bg: '#fee2e2', sentence: 'Pobočka je zavřená — žádnou její motorku nejde zarezervovat.' }
  }
  if (closure) {
    const until = shortDay(closure.closed_to)
    return {
      label: `Otevřená · zavřeno do ${until}`, color: '#b45309', bg: '#fef3c7',
      sentence: `Teď běží zavírací období do ${until}${closure.reason ? ` (${closure.reason})` : ''} — v těchto dnech nejdou motorky rezervovat.`,
    }
  }
  return { label: 'Otevřená', color: '#1a8a18', bg: '#dcfce7', sentence: 'Pobočka je otevřená nonstop.' }
}
