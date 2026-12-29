import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { ask, tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { plural } from '../../lib/format'
import { debugAction } from '../../lib/debugLog'
import { effBranchId } from '../../lib/bookingBranch'
import { runningClosure } from './branchState'

// ─── Seznam poboček: načtení (motorky, rezervace, běžící uzavírky) a akce v řádku ───
async function logAudit(action, details) {
  try {
    const { data: { user } } = await supabase.auth.getUser()
    await supabase.from('admin_audit_log').insert({ admin_id: user?.id, action, new_data: details })
  } catch { /* záznam změn nesmí shodit akci */ }
}

function motoStats(motos) {
  const s = {}
  for (const m of motos || []) {
    if (!m.branch_id) continue
    const b = (s[m.branch_id] ||= { total: 0, active: 0, maintenance: 0, unavailable: 0 })
    b.total++
    if (m.status === 'active') b.active++
    if (m.status === 'maintenance') b.maintenance++
    if (m.status === 'unavailable' || m.status === 'retired') b.unavailable++
  }
  return s
}

export function useBranchesList() {
  const [loading, setLoading] = useState(true)
  const [branches, setBranches] = useState([])
  const [stats, setStats] = useState({})
  const [bookingStats, setBookingStats] = useState({})
  const [closureOf, setClosureOf] = useState({})
  const [errors, setErrors] = useState({})   // { branches, motos, bookings, closures }

  const load = useCallback(async () => {
    const [br, mo, bo, cl] = await Promise.all([
      supabase.from('branches').select('*').order('name'),
      supabase.from('motorcycles').select('branch_id, status'),
      // Pobočka rezervace = kde zákazník převzal (bookings.branch_id), jinak pobočka motorky (lib/bookingBranch.js)
      supabase.from('bookings').select('id, branch_id, motorcycles!moto_id(branch_id)').in('status', ['active', 'reserved', 'pending']),
      supabase.from('branch_closures').select('*'),
    ])
    if (!br.error) setBranches(br.data || [])
    if (!mo.error) setStats(motoStats(mo.data))
    if (!bo.error) {
      const bs = {}
      for (const b of bo.data || []) { const id = effBranchId(b); if (id) bs[id] = (bs[id] || 0) + 1 }
      setBookingStats(bs)
    }
    if (!cl.error) setClosureOf(Object.fromEntries((br.data || []).map(b => [b.id, runningClosure(cl.data, b.id)])))
    setErrors({ branches: br.error, motos: mo.error, bookings: bo.error, closures: cl.error })
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  const fail = (e, text) => tell(staffErr(e, text), { danger: true })
  async function update(branch, patch, action) {
    const { error } = await supabase.from('branches').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', branch.id)
    if (error) { fail(error, 'Změna se neuložila.'); return }
    await logAudit(action, { name: branch.name })
    load()
  }

  async function toggleOpen(branch) {
    const open = !branch.is_open
    const n = stats[branch.id]?.total || 0
    // Zavření pobočky znemožní rezervaci VŠECH jejích motorek (DB branch_is_closed)
    if (!open && !(await ask(`Zavřít pobočku „${branch.name}“?\nŽádnou z jejích motorek${n ? ` (${n} ks)` : ''} nepůjde zarezervovat — v žádném termínu.\nPro sezónní zavření (např. zima) nechte pobočku otevřenou a zadejte období v části Nastavení → Zavírací období.`,
      { title: 'Zavřít pobočku', danger: true, confirmLabel: 'Zavřít pobočku' }))) return
    await update(branch, { is_open: open }, open ? 'branch_opened' : 'branch_closed')
  }

  async function toggleActive(branch) {
    const active = branch.active === false
    if (!active && !(await ask(`Deaktivovat pobočku „${branch.name}“?\nZmizí ze seznamu poboček v aplikaci a nepůjde z ní půjčit samotná výbava. Motorky půjdou rezervovat dál — ty zastaví až přepínač Provoz (Zavřená).`,
      { title: 'Deaktivovat pobočku', danger: true, confirmLabel: 'Deaktivovat pobočku' }))) return
    await update(branch, { active }, active ? 'branch_activated' : 'branch_deactivated')
  }

  async function remove(branch) {
    const n = stats[branch.id]?.total || 0
    if (!(await ask(`Smazat pobočku „${branch.name}“?${n ? `\nMá ${plural(n, 'přiřazenou motorku', 'přiřazené motorky', 'přiřazených motorek')} — o přiřazení přijdou.` : ''}\nNejde vrátit.`,
      { title: 'Smazat pobočku', danger: true, confirmLabel: 'Smazat pobočku' }))) return
    const { count, error } = await supabase.from('motorcycles').select('id', { count: 'exact', head: true }).eq('branch_id', branch.id)
    if (error) { fail(error, 'Nepodařilo se ověřit motorky pobočky — nic jsme nesmazali.'); return }
    if (count > 0) {
      if (!(await ask(`Pobočka „${branch.name}“ má ${plural(count, 'přiřazenou motorku', 'přiřazené motorky', 'přiřazených motorek')}.\nPokračováním jim odeberete pobočku a nepůjdou zarezervovat, dokud je nepřiřadíte jinam.`,
        { title: 'Smazat i s přiřazením motorek?', danger: true, confirmLabel: 'Odebrat motorky a smazat' }))) return
      const { error: e } = await supabase.from('motorcycles').update({ branch_id: null }).eq('branch_id', branch.id)
      if (e) { fail(e, 'Motorkám se nepodařilo odebrat pobočku — pobočka zůstala.'); return }
    }
    const res = await debugAction('branches.delete', 'Branches', () => supabase.from('branches').delete().eq('id', branch.id), { branch_id: branch.id, name: branch.name })
    if (res?.error) { fail(res.error, 'Pobočku se nepodařilo smazat.'); load(); return }
    await logAudit('branch_deleted', { name: branch.name })
    load()
  }

  return { loading, branches, stats, bookingStats, closureOf, errors, load, toggleOpen, toggleActive, remove }
}
