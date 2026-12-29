import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import SearchInput from '../../components/ui/SearchInput'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import SkuTag, { SkuConventionInfo } from '../../components/ui/SkuTag'
import { ask, tell } from '../../lib/ask'
import { fetchAllRows } from '../../lib/branchFleet'
import { plural } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { loadAccessoryTypes } from '../BranchHelpers'
import CatalogAddModal, { CATALOG_CATS } from './CatalogAddModal'
import { Sel } from './ui'

const catLabel = (k) => CATALOG_CATS.find(([c]) => c === k)?.[1] || k

// Číselník: závazný seznam názvů a SKU — podle něj čtení dokladů zařazuje položky
export default function CatalogTab() {
  const [rows, setRows] = useState([])
  const [accTypes, setAccTypes] = useState([])
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [add, setAdd] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try { setRows(await fetchAllRows(() => supabase.from('sku_catalog').select('*').order('category').order('sku'))) }
    catch (e) { setError(e) } finally { setLoading(false) }
  }, [])
  useEffect(() => { load(); loadAccessoryTypes().then(setAccTypes) }, [load])

  const s = q.toLowerCase()
  const filtered = rows.filter(r => (!cat || r.category === cat) &&
    (!s || r.sku.includes(s) || (r.name || '').toLowerCase().includes(s) || (r.aliases || []).join(' ').toLowerCase().includes(s)))

  async function del(r) {
    if (!(await ask(`Smazat položku „${r.name || r.sku}“ z číselníku?`, { danger: true, confirmLabel: 'Smazat' }))) return
    const { error: e } = await supabase.from('sku_catalog').delete().eq('id', r.id)
    if (e) await tell('Položku se nepodařilo smazat: ' + staffErr(e), { danger: true })
    load()
  }

  return (
    <Card>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <SearchInput value={q} onChange={setQ} placeholder="Hledat SKU, název, jiný název…" />
        <Sel value={cat} onChange={setCat} aria-label="Kategorie">
          <option value="">Všechny kategorie</option>
          {CATALOG_CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Sel>
        {!loading && !error && <span className="text-sm" style={{ color: '#1a2e22', opacity: 0.7 }}>{plural(filtered.length, 'položka', 'položky', 'položek')}</span>}
        <span className="ml-auto flex items-center gap-2 max-lg:ml-0 max-lg:w-full max-lg:justify-between">
          <SkuConventionInfo />
          <Button small green onClick={() => setAdd(true)}>+ Položka</Button>
        </span>
      </div>
      <div className="text-xs mb-3" style={{ color: '#1a2e22', opacity: 0.75 }}>
        Závazný seznam SKU. Při čtení dokladu se položky hledají právě tady — čím víc jiných (i cizojazyčných) názvů položka má, tím spíš se pozná.
      </div>
      <LoadError error={error} onRetry={load} what="číselník" />
      {loading ? <Loading /> : error ? null
        : filtered.length === 0 ? <Empty hint={rows.length ? 'Zkuste jiné hledání nebo kategorii.' : 'Přidejte první položku tlačítkem „+ Položka“.'}>{rows.length ? 'Nic neodpovídá hledání.' : 'Číselník je prázdný.'}</Empty>
        : (
          <Table stack className="!shadow-none">
            <thead><TRow header><TH>SKU</TH><TH>Název</TH><TH>Kategorie</TH><TH>Jiné názvy</TH><TH /></TRow></thead>
            <tbody>
              {filtered.map(r => (
                <TRow key={r.id}>
                  <TD className="mg-stack-full"><SkuTag sku={r.sku} /></TD>
                  <TD bold>{r.name}</TD>
                  <TD>{catLabel(r.category)}</TD>
                  <TD color="#4a6357">{(r.aliases || []).join(', ') || '—'}</TD>
                  <TD label="" className="mg-stack-full">
                    <button type="button" onClick={() => del(r)} className="text-xs font-bold cursor-pointer rounded-btn max-lg:min-h-[36px] max-md:w-full"
                      style={{ padding: '5px 10px', background: '#fff', border: '1px solid #fca5a5', color: '#dc2626' }}>Smazat</button>
                  </TD>
                </TRow>
              ))}
            </tbody>
          </Table>
        )}
      {add && <CatalogAddModal accTypes={accTypes} onClose={() => setAdd(false)} onSaved={() => { setAdd(false); load() }} />}
    </Card>
  )
}
