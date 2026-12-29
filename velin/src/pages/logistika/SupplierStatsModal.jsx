import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/ui/Modal'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { fetchAllRows } from '../../lib/branchFleet'
import { czk, dateText } from '../../lib/format'

const DONE = ['approved', 'validated', 'exported', 'submitted']

// Analýza dodavatele — z finančních událostí spárovaných přes supplier_id, u starších podle názvu
export default function SupplierStatsModal({ supplier, onClose }) {
  const [ev, setEv] = useState(null)
  const [error, setError] = useState(null)
  const load = useCallback(async () => {
    setError(null); setEv(null)
    const by = (key, value) => fetchAllRows(() => supabase.from('financial_events').select('amount_czk, duzp, status, created_at, linked_entity_id')
      .filter(`metadata->>${key}`, 'eq', value).order('created_at').order('id'))
    try {
      const rows = await by('supplier_id', supplier.id)
      setEv(rows.length ? rows : await by('supplier_name', supplier.name))
    } catch (e) { setError(e) }
  }, [supplier])
  useEffect(() => { load() }, [load])

  return (
    <Modal open title={`Analýza — ${supplier.name}`} onClose={onClose}>
      <LoadError error={error} onRetry={load} what="doklady dodavatele" />
      {error ? null : ev === null ? <Loading compact /> : ev.length === 0 ? <Empty compact hint="Doklady se přiřazují podle IČO nebo názvu při čtení faktury.">Od dodavatele zatím není žádný doklad.</Empty> : <Stats ev={ev} />}
    </Modal>
  )
}

function Stats({ ev }) {
  const total = ev.reduce((s, e) => s + (e.amount_czk || 0), 0)
  const last = ev.map(e => e.duzp || (e.created_at || '').slice(0, 10)).filter(Boolean).sort().slice(-1)[0]
  const months = {}
  ev.forEach(e => { const m = (e.duzp || e.created_at || '').slice(0, 7); if (m) months[m] = (months[m] || 0) + (e.amount_czk || 0) })
  const list = Object.entries(months).sort().slice(-12)
  const max = Math.max(1, ...list.map(([, v]) => v))
  const tiles = [['Dokladů celkem', ev.length, '#1a2e22'], ['Zaúčtováno / zaplaceno', ev.filter(e => DONE.includes(e.status)).length, '#1a8a18'],
    ['Nákupy celkem', czk(total, { round: true }), '#1a2e22'], ['Průměr na doklad', czk(total / ev.length, { round: true }), '#2563eb'], ['Poslední nákup', dateText(last), '#b45309']]
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
        {tiles.map(([label, value, color]) => (
          <div key={label} className="p-3 rounded-card" style={{ background: '#fff', border: '1px solid #d4e8e0' }}>
            <div className="text-[11px] font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{label}</div>
            <div className="text-base font-extrabold" style={{ color }}>{value}</div>
          </div>
        ))}
      </div>
      <div className="text-xs font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>Nákupy po měsících (posledních 12)</div>
      <div className="flex flex-col gap-1">
        {list.map(([m, v]) => (
          <div key={m} className="flex items-center gap-2 text-xs" style={{ color: '#1a2e22' }}>
            <span className="font-mono" style={{ width: 64 }}>{m.split('-').reverse().join('/')}</span>
            <div style={{ flex: 1, background: '#eef5f1', borderRadius: 4, height: 16, overflow: 'hidden' }}>
              <div style={{ width: `${Math.max(0, Math.round((v / max) * 100))}%`, height: '100%', background: '#74FB71' }} />
            </div>
            <span className="font-mono shrink-0" style={{ width: 96, textAlign: 'right' }}>{czk(v, { round: true })}</span>
          </div>
        ))}
      </div>
      <div className="text-xs mt-3" style={{ color: '#4a6357' }}>Počítá se z finančních událostí přiřazených tomuto dodavateli.</div>
    </>
  )
}
