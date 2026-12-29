import { useState, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import { autoTranslateRow } from '../../lib/autoTranslate'
import { staffErr } from '../../lib/staffError'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import ImageUploader from '../../components/ui/ImageUploader'
import { Label, Notice, inputStyle } from '../logistika/ui'
import { TextField } from './ShopOrderParts'
import { parseSizes } from './products'

const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

const initial = (p) => ({
  name: p?.name || '', description: p?.description || '', price: p?.price || '', sku: p?.sku || '',
  stock_quantity: p?.stock_quantity ?? 0, category: p?.category || 'merch', color: p?.color || '', material: p?.material || '',
  sizes: p?.sizes?.join(', ') || '', size_stock: (p?.size_stock && typeof p.size_stock === 'object') ? { ...p.size_stock } : {},
  images: Array.isArray(p?.images) ? p.images.filter(Boolean) : [], image_alts: Array.isArray(p?.image_alts) ? p.image_alts : [],
  is_active: p?.is_active ?? true, sort_order: p?.sort_order ?? 0,
})

// S velikostmi se kusy vedou po velikostech a celkový počet je jejich součet
function toPayload(form) {
  const sizes = parseSizes(form.sizes)
  const size_stock = Object.fromEntries(sizes.map(sz => [sz, Math.max(0, Number(form.size_stock?.[sz]) || 0)]))
  const images = (form.images || []).filter(Boolean)
  return {
    name: form.name.trim(), description: form.description.trim(), price: Number(form.price), sku: form.sku.trim() || null,
    stock_quantity: sizes.length > 0 ? sizes.reduce((s, sz) => s + size_stock[sz], 0) : Number(form.stock_quantity) || 0,
    size_stock, category: form.category.trim() || 'merch', color: form.color.trim() || null, material: form.material.trim() || null,
    sizes, images,
    // popisky dorovnané na stejnou délku jako obrázky — web bere popisek podle pořadí
    image_alts: images.map((_, i) => form.image_alts?.[i] || ''),
    is_active: form.is_active, sort_order: Number(form.sort_order) || 0,
  }
}

export default function ProductFormModal({ product, onClose, onSaved }) {
  const isEdit = !!product
  const [form, setForm] = useState(() => initial(product))
  const [busy, setBusy] = useState('')   // '' | 'saving' | 'translating'
  const [err, setErr] = useState(null)
  const folder = useMemo(() => `products/${product?.id || newId()}`, [product?.id])   // stálá složka obrázků
  const set = (k) => (v) => setForm(f => ({ ...f, [k]: v }))
  const sizes = parseSizes(form.sizes)
  const total = sizes.reduce((s, sz) => s + (Number(form.size_stock?.[sz]) || 0), 0)

  async function handleSave() {
    if (!form.name.trim()) { setErr('Název je povinný.'); return }
    if (!form.price || Number(form.price) <= 0) { setErr('Cena musí být větší než 0.'); return }
    setBusy('saving'); setErr(null)
    try {
      const payload = toPayload(form)
      const result = isEdit
        ? await debugAction('product.update', 'ProductFormModal', () => supabase.from('products').update(payload).eq('id', product.id), payload)
        : await debugAction('product.create', 'ProductFormModal', () => supabase.from('products').insert(payload).select().single(), payload)
      if (result?.error) throw result.error
      const id = product?.id || result?.data?.id
      if (id) { setBusy('translating'); await autoTranslateRow({ table: 'products', id, row: payload }) }   // překlad pro cizojazyčné weby
      onSaved()
    } catch (e) { setErr(staffErr(e, 'Produkt se nepodařilo uložit.')); setBusy('') }
  }

  return (
    <Modal open title={isEdit ? `Upravit: ${product.name}` : 'Nový produkt'} onClose={onClose} wide>
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextField label="Název produktu *" value={form.name} onChange={set('name')} placeholder="Snapback čepice" />
          <TextField label="SKU (kód)" value={form.sku} onChange={set('sku')} placeholder="zbozi-cepice-logo" />
        </div>
        <TextField area minHeight={70} label="Popis" value={form.description} onChange={set('description')} placeholder="Popis produktu…" />
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-end">
          <TextField label="Cena (Kč) *" value={form.price} onChange={set('price')} placeholder="490" type="number" />
          {sizes.length > 0
            ? <div><Label>Skladem celkem</Label><div className="rounded-btn text-sm font-bold flex items-center max-lg:min-h-[40px]" style={{ ...inputStyle, color: '#1a8a18' }}>{total} ks</div></div>
            : <TextField label="Skladem (ks)" value={form.stock_quantity} onChange={set('stock_quantity')} placeholder="50" type="number" />}
          <TextField label="Pořadí" value={form.sort_order} onChange={set('sort_order')} placeholder="1" type="number" />
          <TextField label="Kategorie" value={form.category} onChange={set('category')} placeholder="merch" />
          <TextField label="Barva" value={form.color} onChange={set('color')} placeholder="Černá" />
          <TextField label="Materiál" value={form.material} onChange={set('material')} placeholder="100% bavlna" />
        </div>
        <TextField label="Velikosti (oddělené čárkou)" value={form.sizes} onChange={set('sizes')} placeholder="XS, S, M, L, XL" />
        {sizes.length > 0 && (
          <div>
            <Label>Skladem podle velikosti (ks)</Label>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {sizes.map(sz => <TextField key={sz} label={sz} type="number" value={form.size_stock?.[sz] ?? 0} onChange={v => set('size_stock')({ ...form.size_stock, [sz]: v })} placeholder="0" />)}
            </div>
          </div>
        )}
        <div>
          <Label>Obrázky produktu</Label>
          <ImageUploader value={form.images} onChange={set('images')} alts={form.image_alts} onAltsChange={set('image_alts')} folder={folder}
            altPlaceholder="Popisek (např. „zepředu“)"
            helperText="Přetáhněte fotky z počítače, klikněte pro výběr nebo přidejte adresu obrázku. První obrázek je hlavní (náhled v e-shopu). Pod každou fotku napište krátký popisek (např. „zepředu“, „detail tkaniny“) — pomáhá vyhledávačům." />
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={form.is_active} onChange={e => set('is_active')(e.target.checked)} className="accent-[#1a8a18]" style={{ width: 18, height: 18 }} />
          <span className="text-sm font-bold" style={{ color: '#1a2e22' }}>Aktivní (viditelný v e-shopu)</span>
        </label>
      </div>
      {err && <div className="mt-3"><Notice msg={{ err: true, t: err }} /></div>}
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={handleSave} disabled={!!busy}>{busy === 'saving' ? 'Ukládám…' : busy ? '🌍 Překládám pro web…' : isEdit ? 'Uložit' : 'Vytvořit'}</Button>
      </div>
    </Modal>
  )
}
