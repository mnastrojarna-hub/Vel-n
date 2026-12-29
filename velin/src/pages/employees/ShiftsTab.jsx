import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import { useMediaQuery } from '../../hooks/useIsMobile'
import EmpShiftsDayMobile from './EmpShiftsDayMobile'
import { localIso } from '../../lib/localDate'
import { LoadError } from '../../components/ui/States'
import { dateText } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { tell } from '../../lib/ask'
import { useEmployees } from './useEmployees'

const SHIFT_MAP = {
  morning: { label: 'Ráno', color: '#b45309', bg: '#fef3c7' },
  afternoon: { label: 'Odpoledne', color: '#2563eb', bg: '#dbeafe' },
  night: { label: 'Noc', color: '#7c3aed', bg: '#ede9fe' },
  full_day: { label: 'Celý den', color: '#1a8a18', bg: '#dcfce7' },
  free: { label: 'Volno', color: '#6b7280', bg: '#f3f4f6' },
}
const DAYS_CS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne']
// Pod 1024 px přichycený první sloupec (jméno) při vodorovném posunu týdne
const STICKY = 'max-lg:sticky max-lg:left-0 max-lg:z-[1] max-lg:bg-white max-lg:shadow-[6px_0_6px_-6px_rgba(15,26,20,.18)]'

function getWeekDates(offset = 0) {
  const now = new Date()
  const monday = new Date(now)
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7) + offset * 7)
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    return localIso(d)
  })
}

export default function ShiftsTab() {
  const { employees, instead } = useEmployees()
  const [branches, setBranches] = useState([])
  const [shifts, setShifts] = useState([])
  const [weekOffset, setWeekOffset] = useState(0)
  const [error, setError] = useState(null)
  const [showAdd, setShowAdd] = useState(null)
  const isPhone = useMediaQuery('(max-width: 639px)')

  const weekDates = getWeekDates(weekOffset)

  useEffect(() => {
    supabase.from('branches').select('id, name').then(({ data }) => setBranches(data || []))
  }, [])

  useEffect(() => { loadShifts() }, [weekOffset, employees])

  async function loadShifts() {
    if (!employees.length) return
    const { data, error: e } = await supabase.from('emp_shifts').select('*')
      .gte('date', weekDates[0]).lte('date', weekDates[6])
    setShifts(data || []); setError(e || null)
  }

  const shiftMap = {}
  shifts.forEach(s => { shiftMap[`${s.employee_id}_${s.date}`] = s })

  const weekLabel = `${dateText(weekDates[0])} – ${dateText(weekDates[6])}`

  if (instead) return instead

  return (
    <div>
      <div className="flex items-center gap-2 sm:gap-3 mb-4 flex-wrap">
        <button onClick={() => setWeekOffset(w => w - 1)} className="rounded-btn cursor-pointer max-lg:min-w-[40px] max-lg:min-h-[40px]"
          style={{ padding: '6px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }}>◀</button>
        <span className="text-sm font-extrabold" style={{ color: '#1a2e22' }}>{weekLabel}</span>
        <button onClick={() => setWeekOffset(w => w + 1)} className="rounded-btn cursor-pointer max-lg:min-w-[40px] max-lg:min-h-[40px]"
          style={{ padding: '6px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }}>▶</button>
        <button onClick={() => setWeekOffset(0)} className="rounded-btn cursor-pointer text-sm font-bold max-lg:min-h-[40px]"
          style={{ padding: '6px 12px', background: '#74FB71', border: 'none', color: '#1a2e22' }}>Dnes</button>
      </div>

      <LoadError error={error} onRetry={loadShifts} what="směny" />
      {/* Telefon (< 640 px): výběr dne + seznam (EmpShiftsDayMobile). Tablet: užší sloupce = celý
          týden bez posunu; když se nevejde, posouvá se uvnitř karty a jméno zůstává přichycené vlevo. */}
      {isPhone ? (
        <EmpShiftsDayMobile weekDates={weekDates} employees={employees} shiftMap={shiftMap}
          shiftTypes={SHIFT_MAP} dayNames={DAYS_CS} onOpen={setShowAdd} />
      ) : (
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th className={`text-left text-sm font-extrabold uppercase p-2 min-w-[104px] md:min-w-[112px] lg:min-w-[140px] ${STICKY}`} style={{ color: '#1a2e22' }}>Zaměstnanec</th>
                {weekDates.map((d, i) => (
                  <th key={d} className="text-center text-sm font-extrabold uppercase p-2 min-w-[72px] md:min-w-[76px] lg:min-w-[100px]" style={{ color: '#1a2e22' }}>
                    {DAYS_CS[i]}<br /><span className="text-[10px] max-lg:text-xs font-bold" style={{ color: '#6b7280' }}>{new Date(d).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' })}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {employees.map(emp => (
                <tr key={emp.id} style={{ borderTop: '1px solid #d4e8e0' }}>
                  <td className={`text-sm font-bold p-2 ${STICKY}`} style={{ color: '#1a2e22' }}>{emp.name}</td>
                  {weekDates.map(date => {
                    const shift = shiftMap[`${emp.id}_${date}`]
                    const st = shift ? SHIFT_MAP[shift.shift_type] : null
                    return (
                      <td key={date} className="text-center p-1">
                        <div onClick={() => setShowAdd({ empId: emp.id, date, shift })}
                          className="rounded-lg cursor-pointer transition-all hover:ring-2 hover:ring-green-300"
                          style={{ padding: '8px 4px', background: st ? st.bg : '#f9fafb', border: `1px solid ${st ? st.color + '30' : '#e5e7eb'}`, minHeight: 40 }}>
                          {shift ? <>
                            <div className="text-[10px] max-lg:text-[11px] font-bold" style={{ color: st?.color }}>{st?.label}</div>
                            {shift.start_time && <div className="text-[9px] max-lg:text-[10px]" style={{ color: '#6b7280' }}>{shift.start_time?.slice(0, 5)}-{shift.end_time?.slice(0, 5)}</div>}
                          </> : <div className="text-[10px] max-lg:text-sm" style={{ color: '#d1d5db' }}>+</div>}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      )}

      {showAdd && <ShiftModal {...showAdd} branches={branches}
        onClose={() => setShowAdd(null)} onSaved={() => { setShowAdd(null); loadShifts() }} />}
    </div>
  )
}

function ShiftModal({ empId, date, shift, branches, onClose, onSaved }) {
  const [form, setForm] = useState({
    shift_type: shift?.shift_type || 'morning',
    start_time: shift?.start_time?.slice(0, 5) || '06:00',
    end_time: shift?.end_time?.slice(0, 5) || '14:00',
    branch_id: shift?.branch_id || '',
    note: shift?.note || '',
  })
  const [saving, setSaving] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const iStyle = { padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }

  const defaultTimes = { morning: ['06:00', '14:00'], afternoon: ['14:00', '22:00'], night: ['22:00', '06:00'], full_day: ['08:00', '20:00'], free: ['', ''] }
  function onTypeChange(t) {
    const [s, e] = defaultTimes[t] || ['', '']
    setForm(f => ({ ...f, shift_type: t, start_time: s, end_time: e }))
  }

  async function save() {
    setSaving(true)
    const payload = {
      employee_id: empId, date, shift_type: form.shift_type,
      start_time: form.start_time || null, end_time: form.end_time || null,
      branch_id: form.branch_id || null, note: form.note || null,
    }
    try {
      const { error } = shift
        ? await supabase.from('emp_shifts').update(payload).eq('id', shift.id)
        : await supabase.from('emp_shifts').insert(payload)
      if (error) throw error
      onSaved()
    } catch (e) { await tell('Směna se neuložila: ' + staffErr(e), { danger: true }) } finally { setSaving(false) }
  }

  async function remove() {
    if (!shift) return
    const { error } = await supabase.from('emp_shifts').delete().eq('id', shift.id)
    if (error) { await tell('Směnu se nepodařilo smazat: ' + staffErr(error), { danger: true }); return }
    onSaved()
  }

  return (
    <Modal open title={`Směna ${dateText(date)}`} onClose={onClose}>
      <div className="space-y-3">
        <div><Lbl>Typ směny</Lbl><select value={form.shift_type} onChange={e => onTypeChange(e.target.value)} className="w-full rounded-btn text-sm outline-none" style={iStyle}>
          {Object.entries(SHIFT_MAP).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select></div>
        {form.shift_type !== 'free' && <div className="grid grid-cols-2 gap-3">
          <div><Lbl>Od</Lbl><input type="time" value={form.start_time} onChange={e => set('start_time', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={iStyle} /></div>
          <div><Lbl>Do</Lbl><input type="time" value={form.end_time} onChange={e => set('end_time', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={iStyle} /></div>
        </div>}
        {branches.length > 0 && <div><Lbl>Pobočka</Lbl><select value={form.branch_id} onChange={e => set('branch_id', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={iStyle}>
          <option value="">—</option>
          {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select></div>}
        <div><Lbl>Poznámka</Lbl><input type="text" value={form.note} onChange={e => set('note', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={iStyle} /></div>
      </div>
      <div className="flex justify-between mt-4">
        {shift ? <button onClick={remove} className="text-sm font-bold cursor-pointer max-lg:py-2.5 max-lg:pr-3" style={{ color: '#dc2626', background: 'none', border: 'none' }}>Smazat</button> : <div />}
        <div className="flex gap-2"><Button onClick={onClose}>Zrušit</Button>
          <Button green onClick={save} disabled={saving}>{saving ? 'Ukládám…' : 'Uložit'}</Button></div>
      </div>
    </Modal>
  )
}

function Lbl({ children }) {
  return <div className="text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</div>
}
