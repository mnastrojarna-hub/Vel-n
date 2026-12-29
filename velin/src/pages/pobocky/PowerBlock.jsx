import { Empty } from '../../components/ui/States'
import { dateTimeText } from '../../lib/format'
import { Chip } from '../BranchRpiUi'
import Field from './Field'

// ─── Ostrovní solární elektrárna pobočky: stav (Provoz) a adresa měniče (Technik) ───
const STALE_MS = 5 * 60 * 1000
const fmt = (v, unit) => (v == null ? '—' : `${Number(v).toLocaleString('cs-CZ')} ${unit}`)

export function PowerState({ power, cfg, now }) {
  if (!power) return <Empty compact>{cfg?.power_status_url ? 'Jednotka zatím žádný stav elektrárny neposlala.' : 'Elektrárna se nesleduje — chybí adresa měniče.'}</Empty>
  const stale = !power.updated_at || now - new Date(power.updated_at).getTime() > STALE_MS
  const soc = power.battery_soc
  const socColor = soc == null ? '#6b8c7a' : soc >= 50 ? '#1a8a18' : soc >= 20 ? '#b45309' : '#dc2626'
  return (
    <div className="p-3 rounded-card" style={{ background: stale ? '#fef3c7' : '#f1faf7', border: `1px solid ${stale ? '#fde68a' : '#d4e8e0'}` }}>
      <div className="flex flex-wrap gap-4 items-center">
        <Metric label="Baterie" value={soc == null ? '—' : `${soc} %`} color={socColor} size={30} note={fmt(power.battery_voltage, 'V')} />
        <Metric label="Výroba" value={fmt(power.pv_power_w, 'W')} color="#1a8a18" />
        <Metric label="Spotřeba" value={fmt(power.load_power_w, 'W')} color="#2563eb" />
        <Metric label="Do / z baterie" value={fmt(power.battery_power_w, 'W')} color="#1a2e22" />
        <div className="flex flex-col gap-1">
          {power.grid_present != null && <Chip tone={power.grid_present ? 'green' : 'gray'}>{power.grid_present ? 'Síť nebo generátor připojeny' : 'Ostrovní provoz'}</Chip>}
          {power.generator_on != null && <Chip tone={power.generator_on ? 'green' : 'gray'}>{power.generator_on ? 'Generátor běží' : 'Generátor vypnutý'}</Chip>}
        </div>
      </div>
      <div className="text-[12px] mt-2" style={{ color: stale ? '#b45309' : '#6b8c7a' }}>
        {stale ? 'Údaje nejsou aktuální — ' : ''}naposledy {power.updated_at ? dateTimeText(power.updated_at) : '—'}
      </div>
    </div>
  )
}

function Metric({ label, value, color, size = 20, note }) {
  return (
    <div className="flex flex-col items-center" style={{ minWidth: 100 }}>
      <span className="text-[11px] font-bold uppercase" style={{ color: '#6b8c7a' }}>{label}</span>
      <span style={{ fontSize: size, fontWeight: 800, color }}>{value}</span>
      {note && <span className="text-[12px]" style={{ color: '#1a2e22' }}>{note}</span>}
    </div>
  )
}

export function PowerSettings({ cfg, onSave }) {
  return (
    <div className="flex gap-3 flex-wrap">
      <Field label="Adresa měniče (URL stavu, JSON na síti pobočky)" value={cfg.power_status_url} onCommit={v => onSave({ power_status_url: v })} placeholder="http://192.168.1.60/status" width={340}
        title="Adresa měniče solární elektrárny na síti pobočky, která vrací stav jako JSON (nabití baterie, výroba, spotřeba). Jednotka ji pravidelně čte a posílá do Velína. Prázdné = stav elektrárny se nesleduje." />
      <Field label="Jak často číst (s)" type="number" value={cfg.power_poll_seconds} onCommit={v => onSave({ power_poll_seconds: v })} width={140}
        title="Jak často se stav měniče čte, v sekundách. Typicky 60–300 s; kratší interval zbytečně zatěžuje měnič i mobilní internet." />
    </div>
  )
}
