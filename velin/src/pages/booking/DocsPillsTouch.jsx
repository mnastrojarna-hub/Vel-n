// Stav dokladů zákazníka pro dotykové karty (mobil/tablet < 1024 px). Stejné údaje jako components/DocsStatusPills.jsx
// (`info` = docsPillInfo), ale písmo 11 px a VŠECHNO, co chybí, přímo ve štítku — title na dotyku nejde přečíst.
const pill = (label, title, color, bg) => (
  <span title={title} className="inline-flex items-center text-[11px] font-extrabold rounded-btn"
    style={{ padding: '3px 7px', background: bg, color, lineHeight: 1.25 }}>{label}</span>
)

export default function DocsPillsTouch({ info }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1 min-w-0">
      {pill(info.ok ? `✓ ${info.okLabel}` : `✗ ${info.text}`, info.title, ...info.tone)}
      {info.noNumber && pill(`Č ✗ ${info.noNumber}`, 'Číslo dokladu není vypsané — doplní se při odbavení', '#475569', '#e2e8f0')}
    </span>
  )
}
