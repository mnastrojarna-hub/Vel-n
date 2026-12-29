import { useState } from 'react'
import Card from '../../components/ui/Card'

/**
 * Karta s nadpisem ve vzhledu Rezervací. `collapsible` = nadpis je tlačítko ▸/▾ a obsah je na začátku sbalený;
 * po prvním otevření zůstává vykreslený i sbalený, aby se neztratily rozepsané změny.
 * `summary` = čipy vedle nadpisu (vidět i zavřené), `action` = tlačítko vpravo.
 */
export default function Group({ title, hint, summary, action, collapsible = false, defaultOpen = false, children }) {
  const [open, setOpen] = useState(!collapsible || defaultOpen)
  const [used, setUsed] = useState(open)
  const heading = <span className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>{title}</span>
  return (
    <Card>
      <div className="flex items-center gap-2 flex-wrap">
        {collapsible ? (
          <button type="button" aria-expanded={open} onClick={() => { setUsed(true); setOpen(o => !o) }}
            className="flex items-center gap-2 flex-wrap text-left cursor-pointer border-none bg-transparent flex-1 max-lg:min-h-[36px]" style={{ padding: 0 }}>
            <span aria-hidden style={{ color: '#1a2e22', fontSize: 14 }}>{open ? '▾' : '▸'}</span>{heading}{summary}
          </button>
        ) : <h3 className="flex items-center gap-2 flex-wrap flex-1 m-0">{heading}{summary}</h3>}
        {open && action}
      </div>
      {used && (
        <div className="mt-2" style={{ display: open ? undefined : 'none' }}>
          {hint && <p className="text-[13px] mb-3" style={{ color: '#4a6357' }}>{hint}</p>}
          {children}
        </div>
      )}
    </Card>
  )
}
