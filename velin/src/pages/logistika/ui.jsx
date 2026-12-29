// Sklad a výbava — drobné prvky formulářů. MIMO komponenty záložek: definice uvnitř renderu by při každém
// stisku klávesy vytvořila nový typ komponenty a pole by ztratilo fokus.
export const inputStyle = { padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#0f1a14' }

/** Popisek pole ve formuláři okna. */
export function Label({ children }) {
  return <span className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</span>
}

/** Pole s popiskem v řadě vedle sebe (Přesuny, Číselník). */
export function Field({ label, children }) {
  return (
    <label className="flex flex-col gap-1 max-lg:min-w-0">
      <span className="text-xs font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>{label}</span>{children}
    </label>
  )
}

export function Sel({ value, onChange, children, className = '', ...rest }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} className={`rounded-btn text-sm outline-none max-lg:min-h-[40px] ${className}`}
      style={{ padding: '7px 10px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#0f1a14' }} {...rest}>{children}</select>
  )
}

export function ActBtn({ children, color, onClick, disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="text-xs font-bold cursor-pointer rounded-btn max-lg:min-h-[36px]"
      style={{ padding: '5px 10px', border: `1px solid ${color}`, background: '#fff', color, opacity: disabled ? 0.5 : 1 }}>{children}</button>
  )
}

/** Volba jedné z možností (směr přesunu, zdroj dokladu) — ne záložka, do adresy nepatří. */
export function Choice({ options, value, onChange }) {
  return options.map(([k, l]) => (
    <button key={k} type="button" onClick={() => onChange(k)} aria-pressed={value === k}
      className="text-sm font-bold cursor-pointer rounded-btn max-lg:min-h-[40px]"
      style={{ padding: '6px 12px', border: 'none', background: value === k ? '#1a2e22' : '#e8f3ee', color: value === k ? '#74FB71' : '#1a2e22' }}>{l}</button>
  ))
}

/** Výsledek akce přímo na obrazovce; `err` = chyba. */
export function Notice({ msg, onClose }) {
  if (!msg) return null
  return (
    <div role="status" className="mb-3 rounded-card flex items-start gap-3 text-sm font-semibold"
      style={{ padding: '10px 14px', background: msg.err ? '#fee2e2' : '#dcfce7', color: msg.err ? '#991b1b' : '#166534' }}>
      <span className="flex-1" style={{ whiteSpace: 'pre-line' }}>{msg.t}</span>
      {onClose && <button type="button" onClick={onClose} aria-label="Zavřít hlášku" className="cursor-pointer font-bold" style={{ background: 'none', border: 'none', color: 'inherit', padding: '0 4px' }}>✕</button>}
    </div>
  )
}
