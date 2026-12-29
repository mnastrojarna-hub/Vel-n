import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { LoadError } from '../../components/ui/States'
import { dateText, plural } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { tell } from '../../lib/ask'
import { useEmployees, EmpPicker } from './useEmployees'

const TYPE_MAP = {
  vacation: { label: 'Dovolená', color: '#2563eb', bg: '#dbeafe' },
  sick: { label: 'Nemoc', color: '#b45309', bg: '#fef3c7' },
  personal: { label: 'Osobní', color: '#7c3aed', bg: '#ede9fe' },
  unpaid: { label: 'Neplacené', color: '#dc2626', bg: '#fee2e2' },
  maternity: { label: 'Mateřství', color: '#0891b2', bg: '#cffafe' },
  other: { label: 'Jiné', color: '#6b7280', bg: '#f3f4f6' },
}
const STATUS_MAP = {
  pending: { label: 'Čeká', color: '#b45309', bg: '#fef3c7' },
  approved: { label: 'Schváleno', color: '#1a8a18', bg: '#dcfce7' },
  rejected: { label: 'Zamítnuto', color: '#dc2626', bg: '#fee2e2' },
  cancelled: { label: 'Zrušeno', color: '#6b7280', bg: '#f3f4f6' },
}

export default function VacationTab() {
  const { employees, selEmp, setSelEmp, emp: empData, instead } = useEmployees()
  const [vacations, setVacations] = useState([])
  const [error, setError] = useState(null)
  const [showAdd, setShowAdd] = useState(false)

  useEffect(() => {
    if (selEmp) loadVacations()
  }, [selEmp])

  async function loadVacations() {
    const { data, error: e } = await supabase.from('emp_vacations').select('*')
      .eq('employee_id', selEmp).order('start_date', { ascending: false }).limit(50)
    setVacations(data || []); setError(e || null)
  }

  const usedDays = vacations.filter(v => v.status === 'approved' && v.type === 'vacation').reduce((s, v) => s + (v.days || 0), 0)
  const totalDays = empData?.vacation_days_total || 20
  const days = (n) => plural(n, 'den', 'dny', 'dnů')
  const remaining = totalDays - (empData?.vacation_days_used || usedDays)

  async function setStatus(id, patch) {
    const { error: e } = await supabase.from('emp_vacations').update(patch).eq('id', id)
    if (e) await tell('Žádost se nepodařilo změnit: ' + staffErr(e), { danger: true })
    loadVacations()
  }
  async function approve(id) {
    await setStatus(id, { status: 'approved', approved_at: new Date().toISOString() })
  }
  async function reject(id) {
    await setStatus(id, { status: 'rejected' })
  }

  if (instead) return instead

  return (
    <div>
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <EmpPicker employees={employees} value={selEmp} onChange={setSelEmp} />
        <Button green onClick={() => setShowAdd(true)}>+ Nová žádost</Button>
      </div>

      {/* Telefon: 3 kompaktní dlaždice v jedné řadě (globální pravidlo by z grid-cols-3 udělalo 2 + 1) */}
      <div className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-2 sm:gap-3 mb-4">
        <Card className="max-sm:!p-3"><div className="text-sm font-extrabold uppercase" style={{ color: '#1a2e22' }}>Nárok</div>
          <div className="text-lg font-extrabold" style={{ color: '#2563eb' }}>{days(totalDays)}</div></Card>
        <Card className="max-sm:!p-3"><div className="text-sm font-extrabold uppercase" style={{ color: '#1a2e22' }}>Čerpáno</div>
          <div className="text-lg font-extrabold" style={{ color: '#b45309' }}>{error ? '—' : days(usedDays)}</div></Card>
        <Card className="max-sm:!p-3"><div className="text-sm font-extrabold uppercase" style={{ color: '#1a2e22' }}>Zbývá</div>
          <div className="text-lg font-extrabold" style={{ color: remaining > 0 ? '#1a8a18' : '#dc2626' }}>{error ? '—' : days(remaining)}</div></Card>
      </div>

      <LoadError error={error} onRetry={loadVacations} what="žádosti" />
      <Table stack>
        <thead>
          <TRow header>
            <TH>Od</TH><TH>Do</TH><TH>Dny</TH><TH>Typ</TH><TH>Stav</TH><TH>Poznámka</TH><TH>Akce</TH>
          </TRow>
        </thead>
        <tbody>
          {vacations.map(v => (
            <TRow key={v.id}>
              <TD bold>{dateText(v.start_date)}</TD>
              <TD>{dateText(v.end_date)}</TD>
              <TD bold>{v.days}</TD>
              <TD><Badge {...(TYPE_MAP[v.type] || TYPE_MAP.other)} /></TD>
              <TD><Badge {...(STATUS_MAP[v.status] || STATUS_MAP.pending)} /></TD>
              <TD>{v.note || '—'}</TD>
              <TD className={v.status === 'pending' ? undefined : 'mg-hide-phone'}>
                {v.status === 'pending' && <>
                  <button onClick={() => approve(v.id)} className="text-sm font-bold cursor-pointer mr-2 max-lg:py-2 max-lg:px-2"
                    style={{ color: '#1a8a18', background: 'none', border: 'none' }}>Schválit</button>
                  <button onClick={() => reject(v.id)} className="text-sm font-bold cursor-pointer max-lg:py-2 max-lg:px-2"
                    style={{ color: '#dc2626', background: 'none', border: 'none' }}>Zamítnout</button>
                </>}
              </TD>
            </TRow>
          ))}
          {vacations.length === 0 && !error && <TRow><TD colSpan={7} className="mg-stack-full">Zatím žádná žádost.</TD></TRow>}
        </tbody>
      </Table>

      {showAdd && <VacModal empId={selEmp} onClose={() => setShowAdd(false)}
        onSaved={() => { setShowAdd(false); loadVacations() }} />}
    </div>
  )
}

function VacModal({ empId, onClose, onSaved }) {
  const [form, setForm] = useState({ start_date: '', end_date: '', type: 'vacation', note: '' })
  const [saving, setSaving] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const iStyle = { padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }

  function calcDays() {
    if (!form.start_date || !form.end_date) return 0
    const s = new Date(form.start_date), e = new Date(form.end_date)
    let days = 0
    for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
      const dow = d.getDay()
      if (dow !== 0 && dow !== 6) days++
    }
    return days
  }

  async function save() {
    if (!form.start_date || !form.end_date) return
    setSaving(true)
    try {
      const { error } = await supabase.from('emp_vacations').insert({
        employee_id: empId, start_date: form.start_date, end_date: form.end_date,
        days: calcDays(), type: form.type, status: 'pending', note: form.note || null,
      })
      if (error) throw error
      onSaved()
    } catch (e) { await tell('Žádost se neuložila: ' + staffErr(e), { danger: true }) } finally { setSaving(false) }
  }

  return (
    <Modal open title="Nová žádost o dovolenou" onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Lbl>Od</Lbl><input type="date" value={form.start_date} onChange={e => set('start_date', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={iStyle} /></div>
          <div><Lbl>Do</Lbl><input type="date" value={form.end_date} onChange={e => set('end_date', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={iStyle} /></div>
        </div>
        {form.start_date && form.end_date && <div className="text-sm font-bold" style={{ color: '#2563eb' }}>Pracovních dnů: {calcDays()}</div>}
        <div><Lbl>Typ</Lbl><select value={form.type} onChange={e => set('type', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={iStyle}>
          {Object.entries(TYPE_MAP).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select></div>
        <div><Lbl>Poznámka</Lbl><input type="text" value={form.note} onChange={e => set('note', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={iStyle} /></div>
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={save} disabled={saving}>{saving ? 'Ukládám…' : 'Podat žádost'}</Button>
      </div>
    </Modal>
  )
}

function Lbl({ children }) {
  return <div className="text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</div>
}
