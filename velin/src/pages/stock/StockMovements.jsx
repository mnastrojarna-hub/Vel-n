import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/branchFleet'
import { staffErr } from '../../lib/staffError'
import { dateTimeText } from '../../lib/format'
import Card from '../../components/ui/Card'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { Label, Notice, inputStyle } from '../logistika/ui'

// Databáze zná in / out / adjustment / transfer, zápis z obrazovek posílá receipt / issue / correction
const KIND = {
  in: ['Příjem', '#dcfce7', '#1a8a18', '+'], out: ['Výdej', '#fee2e2', '#dc2626', '−'],
  adjustment: ['Oprava stavu', '#f3f4f6', '#1a2e22', '='], transfer: ['Přesun', '#dbeafe', '#1d4ed8', '→'],
}
const SAME = { receipt: 'in', issue: 'out', correction: 'adjustment' }
const kindOf = (t) => KIND[SAME[t] || t] || KIND.adjustment

/** Historie pohybů položky; `version` = znovu načíst po zápisu. */
export default function StockMovements({ itemId, version }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let live = true
    setError(null)
    fetchAllRows(() => supabase.from('inventory_movements').select('*').eq('inventory_id', itemId).order('created_at', { ascending: false }).order('id'))
      .then(d => { if (live) setRows(d) }, e => { if (live) setError(e) })
    return () => { live = false }
  }, [itemId, version, retry])

  if (error) return <LoadError error={error} what="pohyby položky" onRetry={() => setRetry(n => n + 1)} />
  if (!rows) return <Loading compact />
  return (
    <Card>
      {rows.length === 0 ? <Empty compact>Žádné zapsané pohyby.</Empty> : (
        <div className="space-y-3">
          {rows.map(m => {
            const [label, bg, color, sign] = kindOf(m.type)
            return (
              <div key={m.id} className="flex items-center gap-4 p-3 rounded-lg max-lg:gap-3" style={{ background: '#f1faf7' }}>
                <span className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase" style={{ padding: '4px 10px', background: bg, color }}>{label}</span>
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-bold" style={{ overflowWrap: 'anywhere' }}>{m.reason || m.note || '—'}</span>
                  <span className="text-sm ml-3 max-lg:block max-lg:ml-0 max-lg:mt-0.5" style={{ color: '#1a2e22' }}>{dateTimeText(m.created_at)}</span>
                </div>
                <span className="text-sm font-bold whitespace-nowrap" style={{ color }}>{sign} {m.quantity} ks</span>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}

/** Oprava stavu po přepočítání kusů: zadává se nový stav, ne rozdíl. `onSave` vrací text chyby nebo null. */
export function CorrectionModal({ item, onSave, onClose }) {
  const [quantity, setQuantity] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const n = Number(quantity)
  const ok = quantity !== '' && Number.isInteger(n) && n >= 0

  async function submit() {
    setSaving(true); setErr(null)
    try { const e = await onSave(n, note); if (e) setErr(e) } catch (e) { setErr(staffErr(e, 'Stav se nepodařilo uložit.')) }
    setSaving(false)
  }

  return (
    <Modal open title="Oprava stavu" onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm" style={{ color: '#1a2e22' }}>Teď je ve skladu zapsáno <b>{item.stock ?? 0} ks</b>. Zadejte skutečný počet po přepočítání.</p>
        <label className="block"><Label>Nový stav (ks)</Label>
          <input type="number" min={0} step={1} value={quantity} onChange={e => setQuantity(e.target.value)} className="w-full rounded-btn text-sm outline-none max-lg:min-h-[40px]" style={inputStyle} />
        </label>
        <label className="block"><Label>Poznámka</Label>
          <input type="text" value={note} onChange={e => setNote(e.target.value)} className="w-full rounded-btn text-sm outline-none max-lg:min-h-[40px]" style={inputStyle} />
        </label>
        {err && <Notice msg={{ err: true, t: err }} />}
      </div>
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={submit} disabled={saving || !ok}>{saving ? 'Ukládám…' : 'Uložit nový stav'}</Button>
      </div>
    </Modal>
  )
}
