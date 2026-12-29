import { useState, useEffect } from 'react'
import { useTouchHint } from '../BranchRpiTouchHint'

/** Pole, které se uloží při opuštění (jen když se hodnota změnila). `title` = vysvětlivka (na dotyku pod „i“). */
export default function Field({ label, value, onCommit, placeholder, type = 'text', width, title }) {
  const [v, setV] = useState(value ?? '')
  const hint = useTouchHint(title)
  useEffect(() => { setV(value ?? '') }, [value])
  const labelEl = <span className="text-[11px] font-bold" style={{ color: '#6b8c7a' }}>{label}</span>
  return (
    <label className={`flex flex-col gap-0.5 max-lg:max-w-full${hint.body ? ' basis-full' : ''}`} style={{ width }} title={title}>
      {hint.toggle ? <span className="flex items-center gap-1.5">{labelEl}{hint.toggle}</span> : labelEl}
      <input type={type} value={v} placeholder={placeholder}
        onChange={e => setV(e.target.value)}
        onBlur={() => { if ((v ?? '') !== (value ?? '')) onCommit(type === 'number' ? (parseInt(v) || 0) : v) }}
        className="rounded-btn text-sm outline-none"
        style={{ padding: '6px 8px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
      {hint.body}
    </label>
  )
}
