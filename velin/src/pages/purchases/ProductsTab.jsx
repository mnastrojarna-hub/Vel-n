import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import { ask, tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { czk, plural } from '../../lib/format'
import { exportToCsv } from '../../lib/bulkActions'
import { useIsMobile, useMediaQuery } from '../../hooks/useIsMobile'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Button from '../../components/ui/Button'
import Pagination from '../../components/ui/Pagination'
import SearchInput from '../../components/ui/SearchInput'
import BulkActionsBar, { SelectAllCheckbox, RowCheckbox } from '../../components/ui/BulkActionsBar'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { cleanSearch } from '../stock/stockItems'
import { bulkWrite, pageOf, useRows, useSelection } from '../stock/listState'
import ProductCardsMobile from './EshopProductCardsMobile'
import ProductFormModal from './ProductFormModal'
import { ActiveButton, ProductPhoto, SizesBreakdown, stockColor, totalStock } from './products'

function loadProducts(search, page) {
  let q = supabase.from('products').select('*', { count: 'exact' }).order('sort_order', { ascending: true })
  const s = cleanSearch(search)
  if (s) q = q.or(`name.ilike.%${s}%,sku.ilike.%${s}%,category.ilike.%${s}%`)
  return pageOf(q, page)
}

export default function ProductsTab() {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const { rows: products, totalPages, loading, error, reload } = useRows(() => loadProducts(search, page), [search, page], setPage)
  const [form, setForm] = useState(null)   // { product } = úprava, {} = nový
  const sel = useSelection(products)
  const isMobile = useIsMobile()
  const isPhone = useMediaQuery('(max-width: 767px)')

  // změna produktu odjinud (objednávka z webu, úprava) → tichá obnova právě zobrazené strany
  useEffect(() => {
    const channel = supabase.channel('products-changes').on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => reload(true)).subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [reload])

  async function write(action, fn, fallback) {
    const r = await debugAction(action, 'ProductsTab', fn)
    if (r?.error) await tell(staffErr(r.error, fallback), { danger: true })
    reload(true)
  }
  const toggleActive = (p) => write('product.toggleActive', () => supabase.from('products').update({ is_active: !p.is_active }).eq('id', p.id), 'Produkt se nepodařilo změnit.')
  async function remove(p) {
    if (await ask(`Trvale smazat produkt „${p.name}“?`, { title: 'Smazat produkt', danger: true, confirmLabel: 'Smazat' })) write('product.delete', () => supabase.from('products').delete().eq('id', p.id), 'Produkt se nepodařilo smazat.')
  }

  const bulk = async (patch, audit) => {
    const question = patch ? null : { text: `Trvale smazat ${plural(sel.ids.length, 'produkt', 'produkty', 'produktů')}?\nTato akce je nevratná.`, title: 'Smazat produkty', danger: true, confirmLabel: 'Smazat' }
    if (await bulkWrite('products', sel, patch, audit, question)) reload(true)
  }
  const bulkActions = [
    { label: 'Zapnout v e-shopu', icon: '✓', onClick: () => bulk({ is_active: true }, 'products_bulk_activated') },
    { label: 'Skrýt z e-shopu', icon: '⏸', onClick: () => bulk({ is_active: false }, 'products_bulk_deactivated') },
    { label: 'Export CSV', icon: '⬇', onClick: () => exportToCsv('produkty', [
      { key: 'name', label: 'Název' }, { key: 'sku', label: 'SKU' }, { key: 'price', label: 'Cena' },
      { key: 'stock_quantity', label: 'Sklad' }, { key: 'category', label: 'Kategorie' },
      { key: 'is_active', label: 'V e-shopu', format: v => v ? 'ANO' : 'NE' },
    ], sel.picked) },
    { label: 'Smazat', icon: '🗑', danger: true, onClick: () => bulk(null, 'products_bulk_deleted') },
  ]
  const edit = (product) => setForm({ product })
  const saved = () => { setForm(null); reload(true) }

  return (
    <div>
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <SearchInput value={search} onChange={v => { setPage(1); setSearch(v) }} placeholder="Hledat produkt…" fullWidth={isPhone} />
        <div className="ml-auto"><Button green onClick={() => setForm({})}>+ Přidat produkt</Button></div>
      </div>

      {error ? <LoadError error={error} what="produkty" onRetry={() => reload()} /> : loading ? <Loading /> : (
        <>
          <BulkActionsBar count={sel.ids.length} onClear={sel.clear} actions={bulkActions} />
          {products.length === 0 ? <Empty>{search ? 'Hledání neodpovídá žádný produkt.' : 'Zatím žádné produkty.'}</Empty> : isMobile ? (
            <ProductCardsMobile products={products} selectedIds={sel.selectedIds} setSelectedIds={sel.setSelectedIds} onEdit={edit} onToggle={toggleActive} onDelete={remove} />
          ) : (
            <Table>
              <thead><TRow header>
                <TH><SelectAllCheckbox items={products} selectedIds={sel.selectedIds} setSelectedIds={sel.setSelectedIds} /></TH>
                <TH>Foto</TH><TH>Název</TH><TH>SKU</TH><TH>Cena</TH><TH>Skladem</TH><TH>Velikosti</TH><TH>V e-shopu</TH><TH>Akce</TH>
              </TRow></thead>
              <tbody>
                {products.map(p => (
                  <tr key={p.id} onClick={() => edit(p)} className="cursor-pointer hover:bg-[#f1faf7] transition-colors"
                    style={{ borderBottom: '1px solid #d4e8e0', background: sel.selectedIds.has(p.id) ? '#fef9c3' : undefined }}>
                    <TD onClick={e => e.stopPropagation()}><RowCheckbox id={p.id} selectedIds={sel.selectedIds} setSelectedIds={sel.setSelectedIds} /></TD>
                    <TD><ProductPhoto product={p} size={48} /></TD>
                    <TD bold>{p.name}</TD>
                    <TD mono>{p.sku || '—'}</TD>
                    <TD bold className="whitespace-nowrap">{czk(p.price)}</TD>
                    <TD bold color={stockColor(totalStock(p))} className="whitespace-nowrap">{totalStock(p)} ks</TD>
                    <TD><SizesBreakdown product={p} /></TD>
                    <TD onClick={e => e.stopPropagation()}><ActiveButton product={p} onClick={() => toggleActive(p)} /></TD>
                    <TD onClick={e => e.stopPropagation()}>
                      <div className="flex gap-1">
                        <button type="button" onClick={() => edit(p)} aria-label={`Upravit ${p.name}`} title="Upravit" className="text-sm cursor-pointer bg-transparent border-none">✏️</button>
                        <button type="button" onClick={() => remove(p)} aria-label={`Smazat ${p.name}`} title="Smazat" className="text-sm cursor-pointer bg-transparent border-none">🗑️</button>
                      </div>
                    </TD>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {form && <ProductFormModal product={form.product} onClose={() => setForm(null)} onSaved={saved} />}
    </div>
  )
}
