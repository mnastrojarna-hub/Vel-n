import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { debugAction } from '../lib/debugLog'
import { logAdminAudit } from '../lib/bulkActions'
import { ask, tell } from '../lib/ask'
import { staffErr } from '../lib/staffError'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import SkuTag from '../components/ui/SkuTag'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { Loading, Empty, LoadError } from '../components/ui/States'
import { Label, Notice, inputStyle } from './logistika/ui'
import { CATEGORIES, isLow } from './stock/stockItems'
import StockMovements, { CorrectionModal } from './stock/StockMovements'

const TABS = [{ key: 'udaje', label: 'Údaje' }, { key: 'pohyby', label: 'Pohyby' }]
const BACK = '/logistika?tab=stock'
const NUMBERS = ['min_stock', 'unit_price']

// Detail skladové položky (/sklady/:id). Údaje se ukládají samy, stav kusů jen přes „Opravit stav“.
export default function InventoryDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), { page: 'InventoryDetail' })
  const [item, setItem] = useState(null)
  const [suppliers, setSuppliers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [saveState, setSaveState] = useState('')   // '' | 'saving' | 'saved'
  const [error, setError] = useState(null)
  const [fixing, setFixing] = useState(false)
  const [version, setVersion] = useState(0)

  const load = useCallback(async () => {
    setLoading(true); setLoadError(null)
    const [it, sup] = await Promise.all([
      supabase.from('inventory').select('*, suppliers(name)').eq('id', id).maybeSingle(),
      supabase.from('suppliers').select('id, name').order('name'),
    ])
    if (it.error) setLoadError(it.error); else setItem(it.data)
    setSuppliers(sup.data || [])
    setLoading(false)
  }, [id])
  useEffect(() => { load() }, [load])

  const saveTimer = useRef(null)
  const autoSave = useCallback((updated) => {
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      setSaveState('saving'); setError(null)
      const { name, sku, category } = updated
      const patch = { name, sku, category }
      for (const k of NUMBERS) patch[k] = updated[k] === '' ? 0 : updated[k]   // vymazané číslo = 0, prázdný text databáze odmítne
      await debugAction('autoSave', 'InventoryDetail', async () => {
        const { error: err } = await supabase.from('inventory').update(patch).eq('id', id)
        if (err) { setError(staffErr(err, 'Změny se nepodařilo uložit.')); setSaveState('') }
        else { await logAdminAudit('inventory_updated', { item_id: id }); setSaveState('saved') }
      }, patch)
    }, 800)
  }, [id])
  const set = (k, v) => setItem(i => { const updated = { ...i, [k]: v }; autoSave(updated); return updated })

  async function setSupplier(supplierId) {
    setSaveState('saving'); setError(null)
    const { error: err } = await supabase.from('inventory').update({ supplier_id: supplierId || null }).eq('id', id)
    if (err) { setError(staffErr(err, 'Dodavatele se nepodařilo uložit.')); setSaveState(''); return }
    setItem(i => ({ ...i, supplier_id: supplierId || null }))
    await logAdminAudit('inventory_updated', { item_id: id, supplier_id: supplierId || null })
    setSaveState('saved')
  }

  async function handleDelete() {
    if (!(await ask(`Trvale smazat „${item.name}“ (na skladě ${item.stock ?? 0} ks)? Tato akce je nevratná.`, { title: 'Smazat položku', danger: true, confirmLabel: 'Smazat' }))) return
    await debugAction('handleDelete', 'InventoryDetail', async () => {
      const { error: err } = await supabase.from('inventory').delete().eq('id', id)
      if (err) { await tell(staffErr(err, 'Položku se nepodařilo smazat.'), { danger: true }); return }
      await logAdminAudit('inventory_deleted', { item_id: id })
      navigate(BACK)
    }, { item_id: id })
  }

  // Oprava stavu: zápis pohybu → nový stav → záznam změny. Vrací text chyby, nebo null.
  const saveCorrection = (quantity, note) => debugAction('handleMovement', 'InventoryDetail', async () => {
    await supabase.rpc('log_stock_movement', { p_item: id, p_type: 'correction', p_qty: quantity, p_note: note })
    const { error: err } = await supabase.from('inventory').update({ stock: quantity }).eq('id', id)
    if (err) return staffErr(err, 'Stav se nepodařilo uložit.')
    setItem(i => ({ ...i, stock: quantity }))
    await logAdminAudit('inventory_correction', { item_id: id, quantity })
    setFixing(false); setVersion(v => v + 1)
    return null
  }, { type: 'correction', quantity, note })

  const back = <button type="button" onClick={() => navigate(BACK)} aria-label="Zpět na sklad" title="Zpět na sklad" className="cursor-pointer max-lg:min-w-[40px] max-lg:min-h-[40px] max-lg:-ml-2" style={{ background: 'none', border: 'none', fontSize: 18, color: '#1a2e22' }}>←</button>
  if (loading && !item) return <Loading />
  if (!item) return <div>{back}{loadError ? <LoadError error={loadError} what="položku" onRetry={load} /> : <Empty hint="Mezitím ji nejspíš někdo smazal.">Položka se nenašla.</Empty>}</div>

  const low = isLow(item)
  return (
    <div>
      <div className="flex items-center gap-3 mb-5 max-lg:flex-wrap max-lg:gap-x-2 max-lg:gap-y-1">
        {back}
        <h2 className="font-extrabold text-lg max-lg:flex-1 max-lg:min-w-0 max-sm:basis-[calc(100%_-_52px)] max-lg:[overflow-wrap:anywhere]" style={{ color: '#0f1a14' }}>{item.name}</h2>
        <SkuTag sku={item.sku} />
        <span className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase"
          style={{ padding: '4px 10px', background: low ? '#fee2e2' : '#dcfce7', color: low ? '#dc2626' : '#1a8a18' }}>
          Na skladě: {item.stock ?? 0} ks{low ? ' — pod minimem' : ''}
        </span>
      </div>
      <Tabs tabs={TABS} active={tab} onChange={setTab} />

      {tab === 'udaje' && (
        <Card>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Název" value={item.name} onChange={v => set('name', v)} />
            <Field label="SKU" value={item.sku} onChange={v => set('sku', v)} />
            <Pick label="Kategorie" value={item.category} onChange={v => set('category', v)}>
              {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Pick>
            <Field label="Cena/ks (Kč)" value={item.unit_price} onChange={v => set('unit_price', v)} type="number" />
            <Field label="Minimum (ks) — 0 = nehlídat" value={item.min_stock} onChange={v => set('min_stock', v)} type="number" />
            <Pick label="Dodavatel" value={item.supplier_id} onChange={setSupplier}>
              <option value="">— bez dodavatele —</option>
              {item.supplier_id && !suppliers.some(s => s.id === item.supplier_id) && <option value={item.supplier_id}>{item.suppliers?.name || 'Neznámý dodavatel'}</option>}
              {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Pick>
          </div>
          {error && <div className="mt-3"><Notice msg={{ err: true, t: error }} /></div>}
          <div className="flex items-center gap-3 mt-6 flex-wrap">
            <span className="text-sm" style={{ color: '#1a8a18' }}>{saveState === 'saving' ? 'Ukládám…' : saveState === 'saved' ? 'Uloženo' : ''}</span>
            <div className="flex-1" />
            <Button onClick={() => setFixing(true)}>Opravit stav</Button>
            <Button onClick={handleDelete} style={{ color: '#dc2626' }}>Smazat</Button>
          </div>
        </Card>
      )}
      {tab === 'pohyby' && <StockMovements itemId={id} version={version} />}
      {fixing && <CorrectionModal item={item} onSave={saveCorrection} onClose={() => setFixing(false)} />}
    </div>
  )
}

function Field({ label, value, onChange, type = 'text' }) {
  return <label className="block"><Label>{label}</Label><input type={type} value={value ?? ''} onChange={e => onChange(e.target.value)} className="w-full rounded-btn text-sm outline-none max-lg:min-h-[40px]" style={inputStyle} /></label>
}

function Pick({ label, value, onChange, children }) {
  return <label className="block"><Label>{label}</Label><select value={value || ''} onChange={e => onChange(e.target.value)} className="w-full rounded-btn text-sm outline-none cursor-pointer max-lg:min-h-[40px]" style={inputStyle}>{children}</select></label>
}
