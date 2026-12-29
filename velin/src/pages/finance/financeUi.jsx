// Drobnosti společné obrazovkám Financí a Dokumentů: hláška nad seznamem, hromadné akce, výběr řazení, „zobrazit další“.
import { useState } from 'react'
import Button from '../../components/ui/Button'
import { ask, tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'

const NOTE = {
  error: { background: '#fee2e2', color: '#991b1b', border: '1px solid #fca5a5' },
  warn: { background: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d' },
  ok: { background: '#dcfce7', color: '#166534', border: '1px solid #86efac' },
}
/** Hláška po akci (nepovedlo se / hotovo). Na chybu NAČTENÍ je LoadError. */
export function Note({ kind = 'error', children, onClose = null }) {
  if (!children) return null
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className="mb-4 p-3 rounded-card flex items-start gap-3 text-sm" style={NOTE[kind]}>
      <div className="flex-1 min-w-0">{children}</div>
      {onClose && <button type="button" onClick={onClose} aria-label="Zavřít" className="cursor-pointer font-extrabold bg-transparent border-none" style={{ color: 'inherit', padding: '0 4px' }}>✕</button>}
    </div>
  )
}

/** Text hlášky podle znění: „Chyba…“ / „…selhal…“ = červená, jinak zelená (obrazovky s jedním polem na výsledek). */
export const noteKind = (text) => (/^(chyba|nepodařilo|nepovedlo)|selhal/i.test(String(text || '')) ? 'error' : 'ok')

/**
 * Hromadná akce: volitelné potvrzení v okně Velínu, spuštění, kontrola chyby ({ error } z lib/bulkActions) a teprve
 * po úspěchu `done`. Dřív se chyba zahodila a seznam vypadal, že je hotovo.
 */
export async function runBulk({ question, danger = false, confirmLabel, run, done }) {
  if (question && !(await ask(question, { danger, confirmLabel }))) return
  let error = null
  try { error = (await run())?.error || null } catch (e) { error = e }
  if (error) await tell(staffErr(error, 'Změna se neuložila. Zkuste to znovu.'), { danger: true })
  else await done?.()
}

/** Vyhodí chybu odpovědi supabase-js (zápis bez kontroly by jinak selhal potichu); vrací data. */
export async function must(promise) {
  const { data, error } = await promise
  if (error) throw error
  return data
}

export const fieldStyle = { padding: '8px 14px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }
const SORTS = [['date_desc', 'Datum ↓ nejnovější'], ['date_asc', 'Datum ↑ nejstarší'], ['amount_desc', 'Částka ↓ nejvyšší'], ['amount_asc', 'Částka ↑ nejnižší']]
export function SortSelect({ value, onChange }) {
  return (
    <select aria-label="Řazení" value={value} onChange={e => onChange(e.target.value)} className="rounded-btn text-sm font-extrabold cursor-pointer outline-none max-lg:min-h-[40px]" style={fieldStyle}>
      {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  )
}
export function ResetButton({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="rounded-btn text-sm font-extrabold cursor-pointer max-lg:min-h-[40px]"
      style={{ padding: '8px 14px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626' }}>Zrušit filtry</button>
  )
}

/** Delší seznam po částech: [viditelné řádky, prvek „Zobrazeno X z Y · Zobrazit další“]. */
export function useMore(rows, step = 20) {
  const [n, setN] = useState(step)
  const more = rows.length > step ? (
    <div className="flex flex-wrap items-center justify-center gap-3 mt-3 text-sm" style={{ color: '#6b7280' }}>
      Zobrazeno {Math.min(n, rows.length)} z {rows.length}
      {n < rows.length && <Button small onClick={() => setN(v => v + step * 2)}>Zobrazit další</Button>}
    </div>
  ) : null
  return [rows.slice(0, n), more]
}
