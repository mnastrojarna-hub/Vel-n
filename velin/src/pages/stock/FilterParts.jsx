// Filtry nad seznamy (sklad, objednávky e-shopu, slevy a poukazy) — jeden vzhled pro všechny.

/** Zaškrtávací filtr: víc hodnot najednou. */
export function CheckboxFilterGroup({ label, values, onChange, options }) {
  const toggle = val => onChange(values.includes(val) ? values.filter(v => v !== val) : [...values, val])
  return (
    <div className="flex items-center gap-1 flex-wrap rounded-btn max-sm:w-full max-lg:rounded-[14px]"
      style={{ padding: '4px 10px', background: values.length > 0 ? '#e8fde8' : '#f1faf7', border: '1px solid #d4e8e0' }}>
      <span className="text-sm font-extrabold uppercase tracking-wide mr-1" style={{ color: '#1a2e22' }}>{label}:</span>
      {options.map(o => (
        <label key={o.value} className="flex items-center gap-1 cursor-pointer max-lg:min-h-[36px]"
          style={{ padding: '3px 6px', borderRadius: 6, background: values.includes(o.value) ? '#74FB71' : 'transparent' }}>
          <input type="checkbox" checked={values.includes(o.value)} onChange={() => toggle(o.value)}
            className="accent-[#1a8a18]" style={{ width: 14, height: 14 }} />
          <span className="text-sm font-bold" style={{ color: '#1a2e22', whiteSpace: 'nowrap' }}>{o.label}</span>
        </label>
      ))}
    </div>
  )
}

/** Tlačítko, které vrátí filtry na výchozí. */
export function ResetFilters({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[40px]"
      style={{ padding: '8px 14px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626' }}>
      Zrušit filtry
    </button>
  )
}

/** Řazení: podle čeho a kterým směrem. */
export function SortControl({ options, sortBy, sortDir, onChange }) {
  const by = options.some(o => o.value === sortBy) ? sortBy : options[0].value
  const dir = sortDir === 'asc' ? 'asc' : 'desc'
  return (
    <div className="flex items-center gap-1 rounded-btn max-lg:flex-wrap" style={{ padding: '4px 10px', background: '#f1faf7', border: '1px solid #d4e8e0' }}>
      <span className="text-sm font-extrabold uppercase tracking-wide mr-1" style={{ color: '#1a2e22' }}>Řadit:</span>
      <select value={by} onChange={e => onChange(e.target.value, dir)} aria-label="Řadit podle"
        className="rounded-btn text-sm font-bold cursor-pointer outline-none max-lg:min-h-[36px]" style={{ padding: '4px 8px', background: '#fff', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <button type="button" onClick={() => onChange(by, dir === 'asc' ? 'desc' : 'asc')} title="Otočit pořadí"
        className="rounded-btn text-sm font-extrabold cursor-pointer max-lg:min-h-[36px]" style={{ padding: '4px 10px', background: '#74FB71', border: 'none', color: '#1a2e22' }}>
        {dir === 'asc' ? '↑ Vzestupně' : '↓ Sestupně'}
      </button>
    </div>
  )
}
