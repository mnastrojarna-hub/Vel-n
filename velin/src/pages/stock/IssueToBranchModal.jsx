import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { staffErr } from '../../lib/staffError'
import { parseSku } from '../../lib/sku'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { Label, Notice, inputStyle } from '../logistika/ui'
import { tlabel } from '../logistika/gear'

// Výdej ze skladu na pobočku: druh a velikost se berou ze SKU (prislusenstvi-druh-velikost),
// kusy se odečtou ze skladu a přičtou k výbavě pobočky.
export default function IssueToBranchModal({ item, onClose, onSaved }) {
  const [branches, setBranches] = useState([])
  const [branchId, setBranchId] = useState('')
  const [qty, setQty] = useState(1)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const sku = parseSku(item.sku)
  const parsed = sku?.isAccessory ? sku : null

  useEffect(() => {
    supabase.from('branches').select('id, name, branch_code, is_open').order('name').then(({ data, error }) => {
      if (error) { setErr(`Nepodařilo se načíst pobočky. ${staffErr(error)}`); return }
      setBranches(data || [])
      if (data?.length === 1) setBranchId(data[0].id)
    })
  }, [])

  async function handleIssue() {
    setErr(null)
    const n = parseInt(qty, 10) || 0
    if (n <= 0) { setErr('Zadejte počet kusů.'); return }
    if (n > (item.stock || 0)) { setErr(`Na skladě je jen ${item.stock || 0} ks.`); return }
    setSaving(true)
    try {
      const branchName = branches.find(b => b.id === branchId)?.name || ''
      const { data: { user } } = await supabase.auth.getUser()
      // 1) odečíst ze skladu + zápis pohybu
      const { error: invErr } = await supabase.from('inventory').update({ stock: (item.stock || 0) - n }).eq('id', item.id)
      if (invErr) throw invErr
      await supabase.rpc('log_stock_movement', { p_item: item.id, p_type: 'issue', p_qty: n, p_note: `Výdej na pobočku ${branchName} (${parsed.type} ${parsed.size})` })
      // 2) přičíst výbavě pobočky (řádek už může existovat)
      const { data: existing, error: exErr } = await supabase.from('branch_accessories').select('id, quantity')
        .eq('branch_id', branchId).eq('type', parsed.type).eq('size', parsed.size).maybeSingle()
      const { error: brErr } = exErr ? { error: exErr } : existing
        ? await supabase.from('branch_accessories').update({ quantity: (existing.quantity || 0) + n }).eq('id', existing.id)
        : await supabase.from('branch_accessories').insert({ branch_id: branchId, type: parsed.type, size: parsed.size, quantity: n })
      if (brErr) throw new Error(`Ze skladu se ${n} ks odečetlo, ale pobočce se nepřičetly — doplňte je v Pobočky → pobočka → Nastavení → Výbava. (${staffErr(brErr)})`)
      await supabase.from('admin_audit_log').insert({
        admin_id: user?.id, action: 'inventory_issued_to_branch',
        new_data: { sku: item.sku, branch_id: branchId, branch_name: branchName, qty: n },
      })
      onSaved()
    } catch (e) { setErr(staffErr(e, 'Výdej se nepodařil.')) }
    setSaving(false)
  }

  return (
    <Modal open title={`Vydat na pobočku — ${item.name}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="text-sm" style={{ color: '#1a2e22' }}>
          <div>SKU: <span className="font-mono font-bold">{item.sku || '—'}</span></div>
          {parsed && <div>Druh: <strong>{tlabel(parsed.type)}</strong> · Velikost: <strong>{parsed.size}</strong></div>}
          <div>Na skladě: <strong>{item.stock ?? 0} ks</strong></div>
        </div>
        {!parsed ? <Notice msg={{ err: true, t: 'Ze SKU nejde poznat druh a velikost (má být prislusenstvi-druh-velikost). Opravte SKU v detailu položky.' }} /> : (
          <>
            <label className="block"><Label>Pobočka</Label>
              <select value={branchId} onChange={e => setBranchId(e.target.value)} className="w-full rounded-btn text-sm outline-none cursor-pointer max-lg:min-h-[40px]" style={inputStyle}>
                <option value="">— vyberte pobočku —</option>
                {branches.map(b => <option key={b.id} value={b.id}>{b.name}{b.branch_code ? ` (${b.branch_code})` : ''}{!b.is_open ? ' — zavřená' : ''}</option>)}
              </select>
            </label>
            <label className="block"><Label>Počet kusů</Label>
              <input type="number" min={1} max={item.stock || 1} value={qty} onChange={e => setQty(e.target.value)} className="w-full rounded-btn text-sm outline-none max-lg:min-h-[40px]" style={inputStyle} />
            </label>
          </>
        )}
        {err && <Notice msg={{ err: true, t: err }} />}
        <div className="flex justify-end gap-3 pt-2">
          <Button onClick={onClose}>Zrušit</Button>
          <Button green onClick={handleIssue} disabled={saving || !parsed || !branchId}>{saving ? 'Vydávám…' : 'Vydat na pobočku'}</Button>
        </div>
      </div>
    </Modal>
  )
}
