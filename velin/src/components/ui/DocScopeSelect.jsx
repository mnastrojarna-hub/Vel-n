import { DOC_SCOPES } from '../../lib/docScope'

/** Přepínač „Vystavitel“ (s.r.o. / archiv dřívějšího provozovatele / vše) — viz lib/docScope.js. */
export default function DocScopeSelect({ value, onChange, info }) {
  if (info === null) return null // nastavení provozovatele nejde načíst → filtr nemá smysl
  const archive = value === 'old'
  return (
    <select value={value} onChange={e => onChange(e.target.value)}
      title="Doklady dřívějšího provozovatele (živnost) jsou v archivu. Přehledy, analýzy a detail rezervace je ukazují dál."
      className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer outline-none"
      style={{ padding: '8px 14px', background: archive ? '#fef3c7' : '#f1faf7', border: `1px solid ${archive ? '#fcd34d' : '#d4e8e0'}`, color: '#1a2e22' }}>
      {DOC_SCOPES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
    </select>
  )
}
