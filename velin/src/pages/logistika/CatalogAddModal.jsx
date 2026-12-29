import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { buildSku } from '../../lib/sku'
import { staffErr } from '../../lib/staffError'
import { accSku } from '../BranchHelpers'
import { Label, inputStyle } from './ui'
import { physicalTypes } from './gear'

export const CATALOG_CATS = [['prislusenstvi', 'Výbava'], ['zbozi', 'Zboží – e-shop'], ['spotrebni', 'Spotřební'], ['material', 'Materiál'], ['dily', 'Náhradní díly']]
const cls = 'w-full rounded-btn text-sm outline-none'

export default function CatalogAddModal({ accTypes, onClose, onSaved }) {
  const [cat, setCat] = useState('zbozi')
  const [type, setType] = useState(''); const [size, setSize] = useState('')
  const [slug, setSlug] = useState(''); const [name, setName] = useState('')
  const [aliases, setAliases] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null)

  const isAcc = cat === 'prislusenstvi'
  const accType = accTypes.find(t => t.key === type)
  const sku = isAcc ? (type && size ? accSku(type, size) : '') : (slug ? buildSku(cat, slug) : '')

  async function save() {
    setErr(null)
    if (!sku) { setErr('Vyplňte druh a velikost, nebo název pro SKU.'); return }
    setBusy(true)
    const { error } = await supabase.from('sku_catalog').insert({
      sku, category: cat,
      name: name || (isAcc ? `${accType?.label || type} ${size}` : slug),
      type: isAcc ? type : null, size: isAcc ? size : null,
      aliases: aliases.split(',').map(s => s.trim()).filter(Boolean),
      is_consumable: cat === 'spotrebni' || !!accType?.is_consumable,
    })
    setBusy(false)
    if (error) { setErr(error.code === '23505' ? 'Položka s tímto SKU už v číselníku je.' : 'Položku se nepodařilo uložit: ' + staffErr(error)); return }
    onSaved()
  }

  return (
    <Modal open title="Nová položka číselníku" onClose={onClose} noBackdropClose={false}>
      <div className="flex flex-col gap-3">
        <label><Label>Kategorie</Label>
          <select value={cat} onChange={e => setCat(e.target.value)} className={cls} style={inputStyle}>
            {CATALOG_CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        {isAcc ? (
          <div className="grid grid-cols-2 gap-3">
            <label><Label>Druh</Label><select value={type} onChange={e => { setType(e.target.value); setSize('') }} className={cls} style={inputStyle}><option value="">—</option>{physicalTypes(accTypes).map(t => <option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
            <label><Label>Velikost</Label><select value={size} onChange={e => setSize(e.target.value)} className={cls} style={inputStyle}><option value="">—</option>{(accType?.sizes || []).map(s => <option key={s} value={s}>{s}</option>)}</select></label>
          </div>
        ) : (
          <label><Label>Název pro SKU</Label><input value={slug} onChange={e => setSlug(e.target.value)} placeholder="kufr-givi-46l" className={cls} style={inputStyle} /></label>
        )}
        <label><Label>Název položky</Label><input value={name} onChange={e => setName(e.target.value)} placeholder="nepovinné — doplní se sám" className={cls} style={inputStyle} /></label>
        <label><Label>Jiné názvy (oddělené čárkou)</Label><input value={aliases} onChange={e => setAliases(e.target.value)} placeholder="pantalon, hose, trousers" className={cls} style={inputStyle} /></label>
        <div className="text-sm font-mono" style={{ color: sku ? '#16a34a' : '#dc2626' }}>{sku || 'chybí SKU'}</div>
        {err && <div className="text-sm" style={{ color: '#dc2626' }}>{err}</div>}
      </div>
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={save} disabled={busy || !sku}>{busy ? 'Ukládám…' : 'Přidat'}</Button>
      </div>
    </Modal>
  )
}
