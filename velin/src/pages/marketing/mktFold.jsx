import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'

// Sbalitelné bloky sekce Marketing: hlavička s názvem a jednořádkovým shrnutím, obsah se rozbalí klepnutím.
// Stav (sbaleno / rozbaleno) si prohlížeč pamatuje pro každý blok zvlášť. `FoldAll` sbalí / rozbalí vše na stránce.
const KEY = 'mkt.fold.', EVT = 'mkt-fold-all'
const read = (id) => { try { const v = localStorage.getItem(KEY + id); return v === '1' ? true : v === '0' ? false : null } catch { return null } }
const write = (id, open) => { try { localStorage.setItem(KEY + id, open ? '1' : '0') } catch { /* soukromý režim */ } }

export function useFold(id, defaultOpen) {
  const [open, setOpen] = useState(() => read(id) ?? !!defaultOpen)
  const set = useCallback((v) => { setOpen(v); write(id, v) }, [id])
  useEffect(() => {
    const on = (e) => { if (typeof e.detail !== 'object') set(!!e.detail); else if (e.detail.id === id) set(true) }
    window.addEventListener(EVT, on)
    return () => window.removeEventListener(EVT, on)
  }, [set, id])
  return [open, set]
}
/** Rozbalí jeden blok (i když se teprve vykreslí) — použije ho odkaz, který do bloku míří. */
export function openFold(id) { write(id, true); window.dispatchEvent(new CustomEvent(EVT, { detail: { id } })) }

const Chevron = ({ open }) => (
  <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" style={{ flex: 'none', transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>
    <path d="M7 4l6 6-6 6" fill="none" stroke="#1a8a18" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/** Blok: `title`, `summary` (krátké shrnutí, vidět i ve sbaleném stavu), `badge` (štítek, např. „2 čekají“), `right` (tlačítka). */
export function Fold({ id, title, summary, badge, right, defaultOpen = false, children }) {
  const [open, setOpen] = useFold(id, defaultOpen)
  return (
    <Card style={{ padding: 0, minWidth: 0 }}>
      <div className="flex items-center gap-2 flex-wrap" style={{ padding: '14px 18px' }}>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-2 cursor-pointer text-left flex-1"
          style={{ background: 'none', border: 'none', padding: 0, minWidth: 200, color: '#1a2e22' }}>
          <Chevron open={open} />
          <span className="min-w-0">
            <span className="flex items-center gap-2 flex-wrap">
              <span className="font-extrabold text-sm uppercase tracking-wide">{title}</span>
              {badge && <span className="text-xs font-extrabold rounded-btn" style={{ padding: '2px 9px', background: badge.bg || '#fef3c7', color: badge.color || '#92400e' }}>{badge.label}</span>}
            </span>
            {summary && <span className="block text-xs mt-0.5" style={{ color: '#6b7280' }}>{summary}</span>}
          </span>
        </button>
        {/* tlačítko v hlavičce blok rozbalí — jeho formulář nebo hláška je uvnitř */}
        {right && <div className="flex items-center gap-2 flex-wrap" onClick={() => { if (!open) setOpen(true) }}>{right}</div>}
      </div>
      {open && <div style={{ padding: '14px 18px 18px', borderTop: '1px solid #eef5f1', minWidth: 0 }}>{children}</div>}
    </Card>
  )
}

/** Menší sbalitelná část uvnitř bloku (např. tabulka historie). */
export function SubFold({ id, title, count, defaultOpen = false, children }) {
  const [open, setOpen] = useFold(id, defaultOpen)
  return (
    <div style={{ border: '1px solid #e2efe9', borderRadius: 14, background: open ? '#fff' : '#f8fcfa', minWidth: 0 }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-2 w-full cursor-pointer text-left"
        style={{ background: 'none', border: 'none', padding: '10px 12px', color: '#1a2e22' }}>
        <Chevron open={open} />
        <span className="text-sm font-extrabold">{title}</span>
        {count != null && <span className="text-xs" style={{ color: '#6b7280' }}>{count}</span>}
      </button>
      {open && <div style={{ padding: '0 12px 12px' }}>{children}</div>}
    </div>
  )
}

/** Méně časté akce schované pod jedno klepnutí. `force` = rozbalit samo (např. když už je napsaný komentář). */
export function More({ children, force = false, label = 'Další možnosti' }) {
  const [open, setOpen] = useState(false)
  const on = open || force
  return (
    <div className="mt-3">
      <button type="button" aria-expanded={on} onClick={() => setOpen(!on)} className="inline-flex items-center gap-1.5 text-sm font-extrabold cursor-pointer max-lg:min-h-[40px]" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18' }}>
        <Chevron open={on} />{label}
      </button>
      {on && <div className="mt-2 grid grid-cols-1 gap-3">{children}</div>}
    </div>
  )
}

/** Nadpis skupiny bloků + „Sbalit vše / Rozbalit vše“ (jen u prvního nadpisu stránky). */
export function Group({ children, all = false }) {
  const fire = (open) => window.dispatchEvent(new CustomEvent(EVT, { detail: open }))
  const link = { background: 'none', border: 'none', padding: 0, color: '#1a8a18' }
  return (
    <div className="flex items-end justify-between gap-3 flex-wrap" style={{ marginTop: 6, padding: '0 4px' }}>
      <div className="text-xs font-extrabold uppercase tracking-widest" style={{ color: '#4b5563' }}>{children}</div>
      {all && <div className="flex gap-4 text-xs font-extrabold">
        <button type="button" className="cursor-pointer" style={link} onClick={() => fire(true)}>Rozbalit vše</button>
        <button type="button" className="cursor-pointer" style={link} onClick={() => fire(false)}>Sbalit vše</button>
      </div>}
    </div>
  )
}

/** Český tvar podle počtu: plural(2, ['balík', 'balíky', 'balíků']) → „2 balíky“. */
export const plural = (n, [one, few, many]) => `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`
const mb = (b) => `${(Number(b || 0) / 1e6).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} MB`
/** Soubory ke stažení: jeden řádek na druh; druh rozdělený do více balíků má jeden řádek s očíslovanými tlačítky.
 *  items = [{ label, note?, files: [{ url, bytes, path }] }] */
export function Downloads({ items }) {
  const rows = items.map(it => ({ ...it, files: (it.files || []).filter(f => f?.url) })).filter(it => it.files.length)
  if (!rows.length) return null
  const btn = { padding: '6px 14px', background: '#e2f5ec', color: '#0f1a14', textDecoration: 'none' }
  return (
    <div style={{ border: '1px solid #e2efe9', borderRadius: 14, overflow: 'hidden' }}>
      {rows.map((it, i) => {
        const total = it.files.reduce((a, f) => a + Number(f.bytes || 0), 0), many = it.files.length > 1
        return (
          <div key={it.label} className="flex items-center justify-between gap-3 flex-wrap" style={{ padding: '10px 12px', borderTop: i ? '1px solid #eef5f1' : 'none', background: '#fff' }}>
            <div className="min-w-0" style={{ flex: '1 1 220px' }}>
              <div className="text-sm font-extrabold" style={{ color: '#1a2e22' }}>{it.label}</div>
              <div className="text-xs" style={{ color: '#6b7280' }}>{[it.note, many ? `${plural(it.files.length, ['balík', 'balíky', 'balíků'])}, celkem ${mb(total)}` : mb(total)].filter(Boolean).join(' · ')}</div>
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {it.files.map((f, j) => (
                <a key={f.path || j} href={f.url} target="_blank" rel="noreferrer" title={many ? `Balík ${j + 1} z ${it.files.length} (${mb(f.bytes)})` : undefined}
                  className="rounded-btn text-sm font-extrabold" style={many ? { ...btn, padding: '6px 12px' } : btn}>{many ? j + 1 : 'Stáhnout'}</a>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Řada čísel se štítky (např. počty stažených položek). items = [[štítek, hodnota], …] */
export function Stats({ items }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
      {items.filter(([, v]) => v != null).map(([l, v]) => (
        <div key={l} style={{ padding: '8px 10px', borderRadius: 12, background: '#f8fcfa', border: '1px solid #e2efe9' }}>
          <div className="text-xs" style={{ color: '#6b7280' }}>{l}</div>
          <div className="text-base font-extrabold" style={{ color: '#1a2e22', fontVariantNumeric: 'tabular-nums' }}>{v}</div>
        </div>
      ))}
    </div>
  )
}
