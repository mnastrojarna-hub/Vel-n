import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { LoadError } from '../../components/ui/States'
import { dateText, plural } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { ask, tell } from '../../lib/ask'
import { useEmployees, EmpPicker } from './useEmployees'

const DOC_TYPES = {
  contract: { label: 'Smlouva', color: '#1a8a18', bg: '#dcfce7' },
  amendment: { label: 'Dodatek', color: '#2563eb', bg: '#dbeafe' },
  termination: { label: 'Výpověď', color: '#dc2626', bg: '#fee2e2' },
  agreement: { label: 'Dohoda', color: '#7c3aed', bg: '#ede9fe' },
  certificate: { label: 'Osvědčení', color: '#0891b2', bg: '#cffafe' },
  other: { label: 'Jiné', color: '#6b7280', bg: '#f3f4f6' },
}

export default function DocumentsTab() {
  const { employees, selEmp, setSelEmp, instead } = useEmployees()
  const [docs, setDocs] = useState([])
  const [error, setError] = useState(null)
  const [showAdd, setShowAdd] = useState(false)

  useEffect(() => { if (selEmp) loadDocs() }, [selEmp])

  async function loadDocs() {
    const { data, error: e } = await supabase.from('emp_documents').select('*')
      .eq('employee_id', selEmp).order('created_at', { ascending: false })
    setDocs(data || []); setError(e || null)
  }

  async function deleteDoc(id) {
    if (!(await ask('Opravdu smazat dokument?', { danger: true, confirmLabel: 'Smazat' }))) return
    const { error: e } = await supabase.from('emp_documents').delete().eq('id', id)
    if (e) await tell('Dokument se nepodařilo smazat: ' + staffErr(e), { danger: true })
    loadDocs()
  }

  if (instead) return instead

  const activeCount = docs.filter(d => !d.valid_until || new Date(d.valid_until) >= new Date()).length
  const expiredCount = docs.filter(d => d.valid_until && new Date(d.valid_until) < new Date()).length

  return (
    <div>
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <EmpPicker employees={employees} value={selEmp} onChange={setSelEmp} />
        <Button green onClick={() => setShowAdd(true)}>+ Nový dokument</Button>
        {!error && <span className="text-sm font-bold" style={{ color: '#1a8a18' }}>{plural(activeCount, 'platný', 'platné', 'platných')}</span>}
        {expiredCount > 0 && <span className="text-sm font-bold" style={{ color: '#dc2626' }}>{plural(expiredCount, 'prošlý', 'prošlé', 'prošlých')}</span>}
      </div>

      <LoadError error={error} onRetry={loadDocs} what="dokumenty" />
      <Table stack>
        <thead>
          <TRow header>
            <TH>Název</TH><TH>Typ</TH><TH>Popis</TH><TH>Platnost od</TH><TH>Platnost do</TH><TH>Stav</TH><TH>Akce</TH>
          </TRow>
        </thead>
        <tbody>
          {docs.map(d => {
            const expired = d.valid_until && new Date(d.valid_until) < new Date()
            return (
              <TRow key={d.id}>
                <TD bold>{d.name}</TD>
                <TD><Badge {...(DOC_TYPES[d.type] || DOC_TYPES.other)} /></TD>
                <TD>{d.description || '—'}</TD>
                <TD>{dateText(d.valid_from)}</TD>
                <TD>{d.valid_until ? dateText(d.valid_until) : 'Neurčitá'}</TD>
                <TD><span className="text-sm font-bold" style={{ color: expired ? '#dc2626' : '#1a8a18' }}>
                  {expired ? 'Prošlý' : 'Platný'}</span></TD>
                <TD>
                  <div className="flex gap-2 max-md:justify-end">
                    {d.file_url && <a href={d.file_url} target="_blank" rel="noopener noreferrer"
                      className="text-sm font-bold max-lg:inline-block max-lg:py-2 max-lg:px-2" style={{ color: '#2563eb' }}>Stáhnout</a>}
                    <button onClick={() => deleteDoc(d.id)} className="text-sm font-bold cursor-pointer max-lg:py-2 max-lg:px-2"
                      style={{ color: '#dc2626', background: 'none', border: 'none' }}>Smazat</button>
                  </div>
                </TD>
              </TRow>
            )
          })}
          {docs.length === 0 && !error && <TRow><TD colSpan={7} className="mg-stack-full">Zatím žádné dokumenty.</TD></TRow>}
        </tbody>
      </Table>

      {showAdd && <DocModal empId={selEmp} onClose={() => setShowAdd(false)}
        onSaved={() => { setShowAdd(false); loadDocs() }} />}
    </div>
  )
}

function DocModal({ empId, onClose, onSaved }) {
  const [form, setForm] = useState({ name: '', type: 'contract', description: '', file_url: '', valid_from: '', valid_until: '' })
  const [saving, setSaving] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const iStyle = { padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }

  async function save() {
    if (!form.name) return
    setSaving(true)
    try {
      const { error } = await supabase.from('emp_documents').insert({
        employee_id: empId, name: form.name, type: form.type,
        description: form.description || null, file_url: form.file_url || null,
        valid_from: form.valid_from || null, valid_until: form.valid_until || null,
      })
      if (error) throw error
      onSaved()
    } catch (e) { await tell('Dokument se neuložil: ' + staffErr(e), { danger: true }) } finally { setSaving(false) }
  }

  return (
    <Modal open title="Nový dokument" onClose={onClose}>
      <div className="space-y-3">
        <div><Lbl>Název</Lbl><input type="text" value={form.name} onChange={e => set('name', e.target.value)}
          placeholder="Pracovní smlouva" className="w-full rounded-btn text-sm outline-none" style={iStyle} /></div>
        <div><Lbl>Typ</Lbl><select value={form.type} onChange={e => set('type', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={iStyle}>
          {Object.entries(DOC_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select></div>
        <div><Lbl>Popis</Lbl><input type="text" value={form.description} onChange={e => set('description', e.target.value)}
          className="w-full rounded-btn text-sm outline-none" style={iStyle} /></div>
        <div><Lbl>Odkaz na soubor</Lbl><input type="url" value={form.file_url} onChange={e => set('file_url', e.target.value)}
          placeholder="https://..." className="w-full rounded-btn text-sm outline-none" style={iStyle} /></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Lbl>Platnost od</Lbl><input type="date" value={form.valid_from} onChange={e => set('valid_from', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={iStyle} /></div>
          <div><Lbl>Platnost do</Lbl><input type="date" value={form.valid_until} onChange={e => set('valid_until', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={iStyle} /></div>
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={save} disabled={saving}>{saving ? 'Ukládám…' : 'Uložit'}</Button>
      </div>
    </Modal>
  )
}

function Lbl({ children }) {
  return <div className="text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</div>
}
