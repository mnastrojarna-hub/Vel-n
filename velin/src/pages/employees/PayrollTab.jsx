import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import Badge from '../../components/ui/Badge'
import { LoadError } from '../../components/ui/States'
import { czk } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { tell } from '../../lib/ask'
import { useEmployees, EmpPicker } from './useEmployees'

// Řádek acc_payrolls → názvy, se kterými počítá tabulka
const fromRow = (r) => ({ id: r.id, status: r.status, period: `${r.year}-${String(r.month).padStart(2, '0')}`, gross: r.gross_salary, net: r.net_salary,
  social_insurance: r.social_employee, health_insurance: r.health_employee, employer_social: r.social_employer, employer_health: r.health_employer,
  income_tax: r.tax_advance, total_cost: r.total_employer_cost })

export default function PayrollTab() {
  const { employees, selEmp, setSelEmp, emp, instead } = useEmployees()
  const [payrolls, setPayrolls] = useState([])
  const [error, setError] = useState(null)
  const [showCalc, setShowCalc] = useState(false)

  useEffect(() => { if (selEmp) loadPayrolls() }, [selEmp])

  async function loadPayrolls() {
    const { data, error: e } = await supabase.from('acc_payrolls').select('*')
      .eq('employee_id', selEmp).order('year', { ascending: false }).order('month', { ascending: false }).limit(24)
    setPayrolls((data || []).map(fromRow)); setError(e || null)
  }

  const fmt = n => czk(n || 0)

  // Souhrn za aktuální rok
  const thisYear = new Date().getFullYear()
  const yearPayrolls = payrolls.filter(p => p.period?.startsWith(String(thisYear)))
  const totalGross = yearPayrolls.reduce((s, p) => s + (p.gross || 0), 0)
  const totalNet = yearPayrolls.reduce((s, p) => s + (p.net || 0), 0)
  const totalSoc = yearPayrolls.reduce((s, p) => s + (p.social_insurance || 0), 0)
  const totalHealth = yearPayrolls.reduce((s, p) => s + (p.health_insurance || 0), 0)

  if (instead) return instead

  return (
    <div>
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <EmpPicker employees={employees} value={selEmp} onChange={setSelEmp} />
        <Button green onClick={() => setShowCalc(true)}>+ Vypočítat mzdu</Button>
      </div>

      {emp && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          <Card><div className="text-sm font-extrabold uppercase" style={{ color: '#1a2e22' }}>Hrubá mzda</div>
            <div className="text-lg font-extrabold" style={{ color: '#1a2e22' }}>{fmt(emp.gross_salary)}</div></Card>
          <Card><div className="text-sm font-extrabold uppercase" style={{ color: '#1a2e22' }}>Roční hrubé</div>
            <div className="text-lg font-extrabold" style={{ color: '#2563eb' }}>{error ? '—' : fmt(totalGross)}</div></Card>
          <Card><div className="text-sm font-extrabold uppercase" style={{ color: '#1a2e22' }}>Roční čisté</div>
            <div className="text-lg font-extrabold" style={{ color: '#1a8a18' }}>{error ? '—' : fmt(totalNet)}</div></Card>
          <Card><div className="text-sm font-extrabold uppercase" style={{ color: '#1a2e22' }}>Odvody celkem</div>
            <div className="text-lg font-extrabold" style={{ color: '#dc2626' }}>{error ? '—' : fmt(totalSoc + totalHealth)}</div></Card>
        </div>
      )}

      <LoadError error={error} onRetry={loadPayrolls} what="mzdy" />
      {/* 10 sloupců → na telefonu i tabletu karty (desktop beze změny) */}
      <Table stack="tablet" className="mg-stack-2col">
        <thead>
          <TRow header>
            <TH>Období</TH><TH>Hrubá</TH><TH>SP z mzdy</TH><TH>ZP z mzdy</TH>
            <TH>SP firma</TH><TH>ZP firma</TH>
            <TH>Záloha daně</TH><TH>Čistá</TH><TH>Celkový náklad</TH><TH>Stav</TH>
          </TRow>
        </thead>
        <tbody>
          {payrolls.map(p => (
            <TRow key={p.id}>
              <TD bold>{p.period}</TD>
              <TD>{fmt(p.gross)}</TD>
              <TD>{fmt(p.social_insurance)}</TD>
              <TD>{fmt(p.health_insurance)}</TD>
              <TD>{fmt(p.employer_social)}</TD>
              <TD>{fmt(p.employer_health)}</TD>
              <TD>{fmt(p.income_tax)}</TD>
              <TD bold color="#1a8a18">{fmt(p.net)}</TD>
              <TD bold color="#dc2626">{fmt(p.total_cost)}</TD>
              <TD>
                <Badge label={p.status === 'paid' ? 'Vyplaceno' : p.status === 'prepared' ? 'Vypočteno' : p.status ? 'Jiný stav' : '—'}
                  color={p.status === 'paid' ? '#1a8a18' : '#b45309'}
                  bg={p.status === 'paid' ? '#dcfce7' : '#fef3c7'} />
              </TD>
            </TRow>
          ))}
          {payrolls.length === 0 && !error && <TRow><TD colSpan={10} className="mg-stack-full">Zatím žádná vypočtená mzda.</TD></TRow>}
        </tbody>
      </Table>

      <div className="text-xs mt-2" style={{ color: '#6b7280' }}>SP = sociální pojištění, ZP = zdravotní pojištění; „z mzdy“ platí zaměstnanec, „firma“ zaměstnavatel</div>

      {showCalc && emp && <CalcModal emp={emp} onClose={() => setShowCalc(false)}
        onSaved={() => { setShowCalc(false); loadPayrolls() }} />}
    </div>
  )
}

function CalcModal({ emp, onClose, onSaved }) {
  const now = new Date()
  const [period, setPeriod] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
  const [saving, setSaving] = useState(false)
  const gross = emp.gross_salary || 0
  const taxDiscount = emp.tax_discount || 2570

  // Výpočet HPP (zjednodušený dle CZ 2024/2025)
  const socEmp = Math.round(gross * 0.065)
  const healthEmp = Math.round(gross * 0.045)
  const socEmpr = Math.round(gross * 0.248)
  const healthEmpr = Math.round(gross * 0.09)
  const superGross = gross
  const taxBase = Math.ceil(superGross / 100) * 100
  const taxBefore = Math.round(taxBase * 0.15)
  const tax = Math.max(0, taxBefore - taxDiscount)
  const net = gross - socEmp - healthEmp - tax
  const totalCost = gross + socEmpr + healthEmpr

  async function save() {
    setSaving(true)
    try {
      const [year, month] = period.split('-').map(Number)
      const { error } = await supabase.from('acc_payrolls').insert({
        employee_id: emp.id, year, month, contract_type: emp.contract_type || null, gross_salary: gross,
        social_employee: socEmp, health_employee: healthEmp, social_employer: socEmpr, health_employer: healthEmpr,
        tax_advance: tax, net_salary: net, total_employer_cost: totalCost, status: 'prepared',
      })
      if (error?.code === '23505') throw new Error('Mzda za tento měsíc už je uložená.')
      if (error) throw error
      onSaved()
    } catch (e) { await tell('Mzda se neuložila: ' + staffErr(e), { danger: true }) } finally { setSaving(false) }
  }

  const fmt = n => czk(n || 0)

  return (
    <Modal open title={`Výpočet mzdy — ${emp.name}`} onClose={onClose}>
      <div className="mb-3">
        <div className="text-sm font-extrabold uppercase mb-1" style={{ color: '#1a2e22' }}>Období</div>
        <input type="month" value={period} onChange={e => setPeriod(e.target.value)}
          className="rounded-btn text-sm outline-none" style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
      </div>
      <Card style={{ background: '#f1faf7' }}>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="font-bold">Hrubá mzda:</div><div className="font-extrabold">{fmt(gross)}</div>
          <div className="font-bold">Sociální pojištění zaměstnanec (6,5 %):</div><div>{fmt(socEmp)}</div>
          <div className="font-bold">Zdravotní pojištění zaměstnanec (4,5 %):</div><div>{fmt(healthEmp)}</div>
          <div className="font-bold">Základ daně:</div><div>{fmt(taxBase)}</div>
          <div className="font-bold">Daň 15 %:</div><div>{fmt(taxBefore)}</div>
          <div className="font-bold">Sleva na dani:</div><div>{fmt(taxDiscount)}</div>
          <div className="font-bold">Záloha daně:</div><div>{fmt(tax)}</div>
          <div className="font-extrabold text-base" style={{ color: '#1a8a18' }}>Čistá mzda:</div>
          <div className="font-extrabold text-base" style={{ color: '#1a8a18' }}>{fmt(net)}</div>
          <div className="font-bold border-t pt-2 mt-2" style={{ borderColor: '#d4e8e0' }}>Sociální pojištění zaměstnavatel (24,8 %):</div><div className="border-t pt-2 mt-2" style={{ borderColor: '#d4e8e0' }}>{fmt(socEmpr)}</div>
          <div className="font-bold">Zdravotní pojištění zaměstnavatel (9 %):</div><div>{fmt(healthEmpr)}</div>
          <div className="font-extrabold" style={{ color: '#dc2626' }}>Celkový náklad:</div>
          <div className="font-extrabold" style={{ color: '#dc2626' }}>{fmt(totalCost)}</div>
        </div>
      </Card>
      <div className="flex justify-end gap-2 mt-4">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={save} disabled={saving}>{saving ? 'Ukládám…' : 'Uložit výpočet'}</Button>
      </div>
    </Modal>
  )
}
