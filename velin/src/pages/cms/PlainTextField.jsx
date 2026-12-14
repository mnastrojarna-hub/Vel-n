// Pole pro texty webu, které web vypisuje jako PROSTÝ text (bez HTML) — víceřádkové pole, které roste s obsahem.
// Konce řádků se neukládají (text je jedna věta / odstavec; web by je stejně nezobrazil).
export default function PlainTextField({ value, onChange }) {
  const v = String(value ?? '')
  const rows = Math.min(8, Math.max(1, Math.ceil(v.length / 90)))
  return (
    <textarea value={v} rows={rows} onChange={e => onChange(e.target.value.replace(/[\r\n]+/g, ' '))}
      className="w-full rounded-btn text-sm outline-none"
      style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#0f1a14', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.45 }} />
  )
}

const vars = (s) => [...new Set(String(s || '').match(/\{[a-zA-Z0-9_]+\}/g) || [])]
/** Zástupné texty ({price}…), které jsou ve výchozím textu, ale v upraveném chybí. */
export function missingPlaceholders(original, edited) {
  const now = new Set(vars(edited))
  return vars(original).filter(x => !now.has(x))
}
