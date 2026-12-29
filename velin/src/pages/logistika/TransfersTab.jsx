import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { staffErr } from '../../lib/staffError'
import { accSku, deductFromWarehouse, returnToWarehouse, loadAccessoryTypes } from '../BranchHelpers'
import { Choice, Field, Notice, Sel } from './ui'
import { physicalTypes, recomputeBranch } from './gear'

const DIRS = [['wh2branch', 'Sklad → pobočka'], ['branch2wh', 'Pobočka → sklad'], ['branch2branch', 'Pobočka → pobočka']]

// Přesuny výbavy: sklad ↔ pobočka a mezi pobočkami
export default function TransfersTab({ branches }) {
  const [accTypes, setAccTypes] = useState([])
  const [dir, setDir] = useState('wh2branch')
  const [type, setType] = useState(''); const [size, setSize] = useState('')
  const [fromBranch, setFromBranch] = useState(''); const [toBranch, setToBranch] = useState('')
  const [qty, setQty] = useState(1); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null)

  useEffect(() => { loadAccessoryTypes().then(setAccTypes) }, [])
  const sizes = accTypes.find(t => t.key === type)?.sizes || []
  const bname = (id) => branches.find(b => b.id === id)?.name || ''
  const fail = (t) => setMsg({ err: true, t })

  // Změna počtu na pobočce; vrací počet PŘED změnou. Chyba zápisu = výjimka (část kroků už mohla proběhnout).
  async function adjustBranch(branchId, delta) {
    const { data: row, error } = await supabase.from('branch_accessories').select('id, quantity')
      .eq('branch_id', branchId).eq('type', type).eq('size', size).maybeSingle()
    if (error) throw error
    let r = null
    if (row) r = await supabase.from('branch_accessories').update({ quantity: Math.max(0, (row.quantity || 0) + delta) }).eq('id', row.id)
    else if (delta > 0) r = await supabase.from('branch_accessories').insert({ branch_id: branchId, type, size, quantity: delta })
    if (r?.error) throw r.error
    return row?.quantity || 0
  }

  async function go() {
    setMsg(null)
    const n = Math.max(1, Number(qty) || 0)
    if (!type || !size) { fail('Vyberte druh a velikost.'); return }
    setBusy(true)
    let done = ''   // co už se zapsalo, kdyby další krok selhal
    try {
      if (dir === 'wh2branch') {
        if (!toBranch) { fail('Vyberte cílovou pobočku.'); return }
        const ok = await deductFromWarehouse(accSku(type, size), n, bname(toBranch))
        if (!ok) { fail('Na centrálním skladu není dost kusů.'); return }
        done = `Ze skladu se už odečetlo ${n} ks — zkontrolujte počet na pobočce. `
        await adjustBranch(toBranch, n); await recomputeBranch(toBranch)
        setMsg({ t: `Přesunuto ${n} ks ze skladu → ${bname(toBranch)}.` })
      } else if (dir === 'branch2wh') {
        if (!fromBranch) { fail('Vyberte zdrojovou pobočku.'); return }
        const cur = await adjustBranch(fromBranch, 0)
        if (cur < n) { fail(`Na pobočce je jen ${cur} ks.`); return }
        // Bez skladové položky by se kusy odečetly z pobočky a nikam nepřičetly
        const { data: inv } = await supabase.from('inventory').select('id').eq('sku', accSku(type, size)).maybeSingle()
        if (!inv) { fail(`Položka „${accSku(type, size)}“ není v centrálním skladu — nejdřív ji založte v záložce Sklad.`); return }
        await adjustBranch(fromBranch, -n)
        done = `Z pobočky se už odečetlo ${n} ks — zkontrolujte počet ve skladu. `
        await returnToWarehouse(accSku(type, size), n, bname(fromBranch))
        await recomputeBranch(fromBranch)
        setMsg({ t: `Vráceno ${n} ks z ${bname(fromBranch)} → sklad.` })
      } else {
        if (!fromBranch || !toBranch || fromBranch === toBranch) { fail('Vyberte dvě různé pobočky (odkud a kam).'); return }
        const { data, error } = await supabase.rpc('transfer_branch_gear', { p_from_branch: fromBranch, p_to_branch: toBranch, p_type: type, p_size: size, p_qty: n })
        if (error || !data?.success) { fail('Přesun selhal: ' + staffErr(error?.message || data)); return }
        setMsg({ t: `Přesunuto ${n} ks ${bname(fromBranch)} → ${bname(toBranch)}.` })
      }
    } catch (e) { fail(done + 'Přesun se nepodařilo dokončit: ' + staffErr(e)) } finally { setBusy(false) }
  }

  const branchOptions = <><option value="">—</option>{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</>
  return (
    <Card>
      <div className="text-sm mb-3" style={{ color: '#1a2e22', opacity: 0.8 }}>Přesun výbavy mezi centrálním skladem a pobočkami i mezi pobočkami navzájem.</div>
      <div className="flex gap-2 mb-4 flex-wrap"><Choice options={DIRS} value={dir} onChange={k => { setDir(k); setMsg(null) }} /></div>

      <div className="flex items-end gap-3 flex-wrap max-lg:grid max-lg:grid-cols-2 md:max-lg:grid-cols-4">
        {dir !== 'wh2branch' && <Field label="Z pobočky"><Sel value={fromBranch} onChange={setFromBranch} className="max-lg:w-full">{branchOptions}</Sel></Field>}
        {dir !== 'branch2wh' && <Field label="Na pobočku"><Sel value={toBranch} onChange={setToBranch} className="max-lg:w-full">{branchOptions}</Sel></Field>}
        <Field label="Druh"><Sel value={type} onChange={v => { setType(v); setSize('') }} className="max-lg:w-full"><option value="">—</option>{physicalTypes(accTypes).map(t => <option key={t.key} value={t.key}>{t.label}</option>)}</Sel></Field>
        <Field label="Velikost"><Sel value={size} onChange={setSize} className="max-lg:w-full"><option value="">—</option>{sizes.map(s => <option key={s} value={s}>{s}</option>)}</Sel></Field>
        <Field label="Počet">
          <input type="number" min={1} value={qty} onChange={e => setQty(e.target.value)} className="rounded-btn text-sm outline-none w-20 max-lg:w-full max-lg:min-h-[40px]"
            style={{ padding: '7px 8px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
        </Field>
        <Button green onClick={go} disabled={busy} className="max-lg:col-span-2 max-lg:justify-center">{busy ? 'Přesouvám…' : 'Přesunout'}</Button>
      </div>
      <div className="mt-3"><Notice msg={msg} /></div>
    </Card>
  )
}
