import { useEffect } from 'react'

/** Vnitřek sbalené skupiny Technik: vysvětlivka vlevo, tlačítka vpravo, pod nimi editor (nadpis nese Group). */
export default function EditorFrame({ hint, action, children }) {
  return (
    <div>
      <div className="flex items-start justify-between gap-3 mb-3 flex-wrap">
        <p className="text-[13px] m-0 flex-1" style={{ color: '#4a6357', minWidth: 240 }}>{hint}</p>
        {action && <div className="flex gap-2 flex-wrap">{action}</div>}
      </div>
      {children}
    </div>
  )
}

/** Hlásí skupině, že editor má neuložené změny (čip „neuloženo“ je vidět i po sbalení). */
export function useDirtyReport(dirty, onDirty) {
  useEffect(() => { onDirty?.(dirty) }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps
}
