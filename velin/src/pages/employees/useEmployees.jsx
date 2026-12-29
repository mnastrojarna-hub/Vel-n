import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { Empty, LoadError, Loading } from '../../components/ui/States'

/** Aktivní zaměstnanci + vybraný — společné pro Docházku, Dovolenou, Směny, Dokumenty a Mzdy. */
export function useEmployees() {
  const [employees, setEmployees] = useState([])
  const [selEmp, setSelEmp] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const reload = useCallback(async () => {
    const { data, error: e } = await supabase.from('acc_employees').select('*').eq('active', true).order('name')
    setError(e || null); setEmployees(data || [])
    setSelEmp(cur => cur || data?.[0]?.id || null)
    setLoading(false)
  }, [])
  useEffect(() => { reload() }, [reload])
  // místo obsahu záložky: načítání / výpadek / žádný zaměstnanec
  const instead = loading ? <Loading /> : error ? <LoadError error={error} onRetry={reload} what="zaměstnance" />
    : !employees.length ? <Empty hint="Zaměstnance založíte v záložce Přehled.">Zatím žádný aktivní zaměstnanec.</Empty> : null
  return { employees, selEmp, setSelEmp, emp: employees.find(e => e.id === selEmp) || null, instead }
}

export function EmpPicker({ employees, value, onChange, className = '' }) {
  return (
    <select value={value || ''} onChange={e => onChange(e.target.value)} aria-label="Zaměstnanec" className={`rounded-btn text-sm outline-none font-bold ${className}`}
      style={{ padding: '8px 14px', background: '#f1faf7', border: '1px solid #d4e8e0' }}>
      {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
    </select>
  )
}
