import { useState, useEffect, useMemo, useRef } from 'react'
import Button from '../../components/ui/Button'
import { ask } from '../../lib/ask'

// Formuláře Marketingu: jeden způsob uložení (tlačítko Uložit) a upozornění na neuložené změny.
const open = new Set()
/** Smí se odejít? Když je něco neuložené, zeptá se. */
export async function leaveOk() {
  if (!open.size) return true
  const ok = await ask('Máte neuložené změny. Odejít bez uložení?', { title: 'Neuložené změny', danger: true, confirmLabel: 'Odejít bez uložení' })
  if (ok) open.clear()
  return ok
}

/**
 * Hodnoty formuláře postavené z uložených dat. Nově načtená data formulář přepíšou, jen když v něm nic
 * rozepsaného není (nebo když se právě uložil). → { f, set, setF, dirty, reset, saved }
 */
export function useForm(id, build, deps) {
  const initial = useMemo(build, deps)   // eslint-disable-line react-hooks/exhaustive-deps
  const [f, setF] = useState(initial)
  const [base, setBase] = useState(initial)
  const justSaved = useRef(false)
  const dirty = JSON.stringify(f) !== JSON.stringify(base)
  useEffect(() => {
    if (initial === base) return
    if (!dirty || justSaved.current) setF(initial)
    justSaved.current = false
    setBase(initial)
  }, [initial])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty) return undefined
    open.add(id)
    const stop = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', stop)
    return () => { open.delete(id); window.removeEventListener('beforeunload', stop) }
  }, [dirty, id])
  return { f, setF, dirty, set: (k, v) => setF(x => ({ ...x, [k]: v })), reset: () => setF(base), saved: () => { justSaved.current = true } }
}

/** Řádek s Uložit. S neuloženými změnami se přilepí ke spodku okna, ať je vidět z každého místa formuláře. */
export function SaveBar({ dirty, busy, onSave, onReset, label = 'Uložit', disabled = false }) {
  return (
    <div className={`mt-4 flex items-center gap-3 flex-wrap ${dirty ? 'sticky bottom-0 z-10' : ''}`} style={dirty ? { background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 14, padding: '10px 14px' } : undefined}>
      <Button green onClick={onSave} disabled={busy || disabled || !dirty}>{busy ? 'Ukládám…' : label}</Button>
      {dirty
        ? <><span className="text-sm font-bold" style={{ color: '#92400e' }}>Máte neuložené změny.</span><Button small onClick={onReset} disabled={busy}>Zahodit změny</Button></>
        : <span className="text-xs" style={{ color: '#6b7280' }}>Vše je uložené.</span>}
    </div>
  )
}

/** Pojmenovaná skupina polí. */
export function Fields({ title, note, children, cols = 2 }) {
  return (
    <section className="rounded-card p-4" style={{ border: '1px solid #e2efe9', background: '#fcfefd', minWidth: 0 }}>
      <h4 className="font-extrabold text-sm" style={{ color: '#1a2e22' }}>{title}</h4>
      {note && <div className="text-sm mt-0.5" style={{ color: '#6b7280' }}>{note}</div>}
      <div className={`grid grid-cols-1 gap-3 mt-3 ${cols === 2 ? 'sm:grid-cols-2' : ''}`}>{children}</div>
    </section>
  )
}
