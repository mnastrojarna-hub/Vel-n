import { useState } from 'react'

const SERVICE_PRESETS = [
  { key: 'oil', label: 'Výměna oleje', icon: '🛢️', defaultKm: 5000, task: 'oil_change' },
  { key: 'brakes', label: 'Kontrola brzd', icon: '🛑', defaultKm: 10000, task: 'brake_pads_check' },
  { key: 'full', label: 'Kompletní servis', icon: '🔧', defaultKm: 20000, task: 'full_service' },
  { key: 'chain', label: 'Řetěz / rozvodový řemen', icon: '⛓️', defaultKm: 20000, task: 'chain_kit' },
  { key: 'coolant', label: 'Chladicí kapalina', icon: '💧', defaultKm: 30000, task: 'coolant_change' },
  { key: 'air_filter', label: 'Vzduchový filtr', icon: '🌬️', defaultKm: 15000, task: 'air_filter' },
  { key: 'custom', label: 'Vlastní…', icon: '✏️', defaultKm: 10000, task: null },
]

export default function AddScheduleBtn({ onAdd, saving, unitLabel = 'km', existingTypes = [], existingTaskKeys = [] }) {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(1)
  const [selected, setSelected] = useState(null)
  const [form, setForm] = useState({ description: '', interval_km: '', first_service_km: '', first_service_desc: '', task_key: null })
  const [hasFirstService, setHasFirstService] = useState(false)

  function reset() { setOpen(false); setStep(1); setSelected(null); setHasFirstService(false); setForm({ description: '', interval_km: '', first_service_km: '', first_service_desc: '', task_key: null }) }

  function selectPreset(preset) {
    setSelected(preset.key)
    setForm({ description: preset.key === 'custom' ? '' : preset.label, interval_km: preset.defaultKm || '', first_service_km: '', first_service_desc: '', task_key: preset.task || null })
    setStep(2)
  }

  const ready = !!form.description && Number(form.interval_km) > 0
  function handleSubmit() { if (!ready) return; const submitForm = { ...form }; if (!hasFirstService) { submitForm.first_service_km = ''; submitForm.first_service_desc = '' }; onAdd(submitForm); reset() }

  if (!open) return <button onClick={() => setOpen(true)} className="rounded-btn text-sm font-extrabold uppercase cursor-pointer" style={{ padding: '6px 16px', background: '#74FB71', color: '#1a2e22', border: 'none' }}>+ Nový servisní plán</button>

  // Diakritika-necitlivé porovnání celého názvu — plánů může mít motorka neomezeně,
  // štítek „Už v plánu“ je jen informativní a nesmí označovat jiné typy servisu
  const norm = t => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
  const existingNorm = existingTypes.map(norm)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center max-lg:p-2" style={{ background: 'rgba(0,0,0,.4)' }} onClick={e => { if (e.target === e.currentTarget) reset() }}>
      <div className="rounded-card shadow-xl w-full max-w-lg" style={{ background: '#fff', maxHeight: '85vh', overflow: 'auto' }}>
        <div className="flex items-center justify-between p-4" style={{ borderBottom: '1px solid #d4e8e0' }}>
          <h3 className="font-extrabold text-base" style={{ color: '#0f1a14' }}>{step === 1 ? 'Vyberte typ servisu' : 'Nastavení plánu'}</h3>
          <button onClick={reset} className="text-lg font-bold cursor-pointer max-lg:w-9 max-lg:h-9" style={{ background: 'none', border: 'none', color: '#6b7280' }}>{'\u00d7'}</button>
        </div>
        {step === 1 && (
          <div className="p-4"><div className="grid grid-cols-2 gap-2">
            {SERVICE_PRESETS.map(p => {
              const alreadyExists = p.key !== 'custom' && ((p.task && existingTaskKeys.includes(p.task)) || existingNorm.includes(norm(p.label)))
              return (
                <button key={p.key} onClick={() => !alreadyExists && selectPreset(p)} disabled={alreadyExists} title={alreadyExists ? 'Plán už existuje — upravte interval v přehledu intervalů' : ''} className="flex items-center gap-3 p-3 rounded-lg text-left cursor-pointer transition-all"
                  style={{ background: alreadyExists ? '#f9fafb' : '#f1faf7', border: '2px solid transparent', opacity: alreadyExists ? 0.6 : 1 }}
                  onMouseEnter={e => e.currentTarget.style.borderColor = '#74FB71'} onMouseLeave={e => e.currentTarget.style.borderColor = 'transparent'}>
                  <span style={{ fontSize: 22 }}>{p.icon}</span>
                  <div>
                    <div className="text-sm font-bold" style={{ color: '#0f1a14' }}>{p.label}</div>
                    {p.defaultKm && <div className="text-xs" style={{ color: '#6b7280' }}>~{p.defaultKm.toLocaleString('cs-CZ')} {unitLabel}</div>}
                    {alreadyExists && <div className="text-xs font-bold" style={{ color: '#b45309' }}>Už v plánu</div>}
                  </div>
                </button>
              )
            })}
          </div></div>
        )}
        {step === 2 && (
          <div className="p-4 space-y-4">
            <button onClick={() => setStep(1)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px] max-lg:pr-3" style={{ color: '#2563eb', background: 'none', border: 'none' }}>{'\u2190'} Zpět na výběr typu</button>
            {selected && selected !== 'custom' && <div className="flex items-center gap-2 p-2 rounded-lg" style={{ background: '#dcfce7' }}><span style={{ fontSize: 18 }}>{SERVICE_PRESETS.find(p => p.key === selected)?.icon}</span><span className="font-bold text-sm" style={{ color: '#166534' }}>{form.description}</span></div>}
            {selected === 'custom' && <div><label className="block text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Název servisu</label><input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="např. Výměna svíček, Kontrola ventilů…" autoFocus className="w-full rounded-btn text-sm outline-none" style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }} /></div>}
            <div><label className="block text-xs font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>Po kolika {unitLabel}</label>
              <input type="number" min="1" value={form.interval_km} onChange={e => setForm(f => ({ ...f, interval_km: e.target.value }))} placeholder={`např. 10 000 ${unitLabel}`} className="w-full rounded-btn text-sm outline-none" style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
              <div className="text-xs mt-1" style={{ color: '#6b7280' }}>Počítá se od posledního servisu. Úkony bez {unitLabel} (brzdová kapalina, baterie…) se kontrolují při velkém servisu.</div>
            </div>
            <div className="rounded-lg p-3" style={{ background: '#eff6ff', border: '1px solid #bfdbfe' }}>
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={hasFirstService} onChange={e => setHasFirstService(e.target.checked)} style={{ width: 18, height: 18, accentColor: '#2563eb' }} />
                <div><div className="text-sm font-bold" style={{ color: '#1e40af' }}>Jiný interval pro 1. servis</div><div className="text-xs" style={{ color: '#6b7280' }}>Např. první výměna oleje po 1 000 {unitLabel} od nákupu, pak každých 5 000 {unitLabel}</div></div>
              </label>
              {hasFirstService && <div className="grid grid-cols-2 gap-3 mt-3">
                <div><label className="block text-xs mb-1" style={{ color: '#6b7280' }}>1. servis za ({unitLabel})</label><input type="number" value={form.first_service_km} onChange={e => setForm(f => ({ ...f, first_service_km: e.target.value }))} placeholder="např. 1 000" className="w-full rounded-btn text-sm outline-none" style={{ padding: '8px 12px', background: '#fff', border: '1px solid #bfdbfe' }} /></div>
                <div><label className="block text-xs mb-1" style={{ color: '#6b7280' }}>Poznámka k 1. servisu</label><input value={form.first_service_desc} onChange={e => setForm(f => ({ ...f, first_service_desc: e.target.value }))} placeholder="Záběhový servis" className="w-full rounded-btn text-sm outline-none" style={{ padding: '8px 12px', background: '#fff', border: '1px solid #bfdbfe' }} /></div>
              </div>}
            </div>
            <div className="flex gap-3 pt-2">
              <button onClick={handleSubmit} disabled={saving || !ready} className="flex-1 rounded-btn text-sm font-extrabold uppercase cursor-pointer" style={{ padding: '10px 20px', background: !ready ? '#d4e8e0' : '#74FB71', color: '#1a2e22', border: 'none', opacity: saving ? 0.6 : 1 }}>{saving ? 'Vytvářím…' : 'Vytvořit servisní plán'}</button>
              <button onClick={reset} className="rounded-btn text-sm font-extrabold uppercase cursor-pointer" style={{ padding: '10px 20px', background: '#f1faf7', color: '#1a2e22', border: '1px solid #d4e8e0' }}>Zrušit</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
