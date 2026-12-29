// Žlutý pruh nahoře na každé obrazovce Plánování: co je z našich dat a co jen předpoklad.
export default function OdhadPruh({ real, guess, children = null }) {
  return (
    <div role="note" className="rounded-card mb-5 text-sm" style={{ background: '#fef9c3', border: '1px solid #fde047', color: '#713f12', padding: '12px 16px', lineHeight: 1.55 }}>
      <div className="font-extrabold">Odhad pro plánování, ne účetnictví</div>
      <div><b>Skutečné:</b> {real}</div>
      <div><b>Odhad:</b> {guess}</div>
      {children && <div className="mt-1">{children}</div>}
    </div>
  )
}

/** Uložené v prohlížeči (poznámky, parametry) — když prohlížeč ukládání zakáže, obrazovka jede dál. */
export function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
}
export function saveLocal(key, value) {
  try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); return true } catch { return false }
}
