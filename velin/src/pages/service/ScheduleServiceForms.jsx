import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import Button from '../../components/ui/Button'
import { tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { todayIso } from '../../lib/serviceBook'
import { INSPECTION_ITEMS } from './scheduleConstants'

/* ═══ Pravidelný servis podle km pro více motorek najednou ═══ */
export function RecurringForm({ motos, branches = [], onBack, onDone }) {
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [km, setKm] = useState('')
  const [desc, setDesc] = useState('')
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')
  const [branchFilter, setBranchFilter] = useState('')

  const filtered = motos.filter(m => {
    if (branchFilter && m.branch_id !== branchFilter) return false
    if (search && !m.model?.toLowerCase().includes(search.toLowerCase()) && !m.spz?.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })
  const toggle = id => setSelectedIds(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })
  function selectBranch(bId) {
    setBranchFilter(bId)
    if (bId) { const branchMotoIds = motos.filter(m => m.branch_id === bId).map(m => m.id); setSelectedIds(new Set(branchMotoIds)) }
  }
  const ready = selectedIds.size > 0 && Number(km) > 0 && !!desc.trim()

  async function submit() {
    if (!ready) return
    setBusy(true)
    const errors = []
    for (const motoId of selectedIds) {
      // počítá se od dnešního stavu tachometru → první servis = dnešní stav + interval
      const moto = motos.find(m => m.id === motoId)
      const { error } = await supabase.from('maintenance_schedules').insert({
        moto_id: motoId, active: true, description: desc.trim(), schedule_type: 'mileage', interval_km: Number(km), source: 'manual',
        baseline_source: 'manual', last_service_date: todayIso(), last_performed: todayIso(), last_service_km: moto?.mileage ?? null,
      })
      if (error) { console.error('[RecurringForm] schedule insert failed:', error); errors.push(error) }
    }
    setBusy(false)
    if (errors.length > 0) { await tell(`Nepodařilo se vytvořit ${errors.length} z ${selectedIds.size} servisních plánů: ${staffErr(errors[0])}`, { danger: true }); return }
    onDone?.()
  }

  return (
    <div>
      <h3 className="text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Pravidelný servis podle km</h3>
      <div className="text-xs mb-3" style={{ color: '#6b7280' }}>Velín upozorní, když do servisu zbývá 1 000 km. Počítá se od dnešního stavu tachometru.</div>
      <div className="mb-2">
        <label className="block text-xs font-bold mb-1" style={{ color: '#1a2e22' }}>Pobočka (vybrat = označí všechny motorky na pobočce)</label>
        <select value={branchFilter} onChange={e => selectBranch(e.target.value)} className="w-full rounded-btn text-sm outline-none" style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }}>
          <option value="">— Všechny pobočky —</option>
          {branches.map(b => <option key={b.id} value={b.id}>{b.name} ({b.type}){!b.active ? ' — neaktivní' : ''}</option>)}
        </select>
      </div>
      <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Hledat model / SPZ…" className="w-full rounded-btn text-sm outline-none mb-2" style={{ padding: '6px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
      <div style={{ maxHeight: 150, overflowY: 'auto' }} className="space-y-1 mb-3">
        {filtered.map(m => (
          <label key={m.id} className="flex items-center gap-2 p-2 rounded cursor-pointer max-md:flex-wrap" style={{ background: selectedIds.has(m.id) ? '#dcfce7' : '#f9fafb', border: `1px solid ${selectedIds.has(m.id) ? '#1a8a18' : '#e5e7eb'}` }}>
            <input type="checkbox" checked={selectedIds.has(m.id)} onChange={() => toggle(m.id)} className="accent-[#1a8a18]" style={{ width: 16, height: 16 }} />
            <span className="font-bold text-sm">{m.model}</span><span className="font-mono text-xs" style={{ color: '#6b7280' }}>{m.spz}</span>
            <span className="text-xs ml-auto" style={{ color: '#6b7280' }}>{m.branches?.name || '—'}</span>
          </label>
        ))}
      </div>
      <div className="text-xs font-bold mb-3" style={{ color: '#1a2e22' }}>Vybráno: {selectedIds.size} motorek</div>
      <div className="grid grid-cols-2 gap-3 mb-4 max-sm:grid-cols-1">
        <div><label className="block text-xs font-bold mb-1" style={{ color: '#1a2e22' }}>Co se má dělat</label><input value={desc} onChange={e => setDesc(e.target.value)} placeholder="např. Kontrola ventilů" className="w-full rounded-btn text-sm outline-none" style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }} /></div>
        <div><label className="block text-xs font-bold mb-1" style={{ color: '#1a2e22' }}>Po kolika km (dětské motorky: motohodin)</label><input type="number" min="1" value={km} onChange={e => setKm(e.target.value)} placeholder="např. 10 000" className="w-full rounded-btn text-sm outline-none" style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }} /></div>
      </div>
      <div className="flex gap-2 justify-end">
        <Button onClick={onBack}>Zpět</Button>
        <Button green onClick={submit} disabled={busy || !ready}>{busy ? 'Ukládám…' : `Vytvořit plán (${selectedIds.size} motorek)`}</Button>
      </div>
    </div>
  )
}

/* ═══ Inspection checklist (shared) ═══ */
export function InspectionChecklist({ checks, setChecks }) {
  return (
    <div>
      <div className="text-xs font-bold mb-1" style={{ color: '#1a2e22' }}>Co zkontrolovat</div>
      <div className="grid grid-cols-2 gap-1" style={{ maxHeight: 160, overflowY: 'auto' }}>
        {INSPECTION_ITEMS.map(item => (
          <label key={item.id} className="flex items-center gap-2 p-1.5 rounded cursor-pointer" style={{ background: checks[item.id] ? '#dcfce7' : '#f9fafb', border: `1px solid ${checks[item.id] ? '#1a8a18' : '#e5e7eb'}` }}>
            <input type="checkbox" checked={!!checks[item.id]} onChange={e => setChecks(c => ({ ...c, [item.id]: e.target.checked }))} className="accent-[#1a8a18]" style={{ width: 14, height: 14 }} />
            <span className="text-xs" style={{ fontWeight: checks[item.id] ? 700 : 400 }}>{item.label}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

/* ═══ Moto picker (shared) ═══ */
export function MotoPicker({ motos, search, setSearch, onSelect }) {
  const statusColor = { active: '#1a8a18', maintenance: '#b45309', unavailable: '#7c3aed', retired: '#6b7280' }
  const statusLabel = { active: 'Aktivní', maintenance: 'V servisu', unavailable: 'Dočasně vyřazena', retired: 'Trvale vyřazena' }
  return (
    <div>
      <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Hledat model / SPZ…" className="w-full rounded-btn text-sm outline-none mb-2" style={{ padding: '6px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
      <div style={{ maxHeight: 280, overflowY: 'auto' }} className="space-y-1">
        {motos.map(m => (
          <div key={m.id} onClick={() => onSelect(m.id)} className="flex items-center gap-2 p-2 rounded cursor-pointer max-md:flex-wrap" style={{ background: '#f9fafb', border: '1px solid #e5e7eb' }}>
            <span className="font-bold text-sm">{m.model}</span><span className="font-mono text-xs" style={{ color: '#6b7280' }}>{m.spz}</span>
            <span className="text-xs font-bold" style={{ color: statusColor[m.status] || '#6b7280' }}>{statusLabel[m.status] || m.status}</span>
            <span className="text-xs ml-auto" style={{ color: '#6b7280' }}>{m.branches?.name || '—'}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
