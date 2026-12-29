import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import Button from '../../components/ui/Button'
import SearchInput from '../../components/ui/SearchInput'
import Pagination from '../../components/ui/Pagination'
import BulkActionsBar from '../../components/ui/BulkActionsBar'
import { exportToCsv, bulkDelete } from '../../lib/bulkActions'
import { ask } from '../../lib/ask'
import { plural } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { useMediaQuery } from '../../hooks/useIsMobile'
import { TAB2, TOUCH_BTNS, CB_ROW } from '../accounting/FinanceBStack'
import { StackSelectAll, StackRowCheck } from '../purchases/EshopStackChecks'
import SupplierModal, { categoryLabel } from './SupplierModal'
import SupplierStatsModal from './SupplierStatsModal'
import { Notice } from './ui'
import { supplierEmail } from './orders'

const PER_PAGE = 25
const FILTER_KEY = 'velin_suppliers_filters'
const dodavatele = (n) => plural(n, 'dodavatele', 'dodavatele', 'dodavatelů')
const AFTER_DELETE = '\nSmažou se i jejich pravidla objednávání. Objednávky, faktury a skladové položky zůstanou, jen bez dodavatele.'
const savedSearch = () => { try { return JSON.parse(localStorage.getItem(FILTER_KEY) || '{}').search || '' } catch { return '' } }

// Dodavatelé — jediná obrazovka ve Velínu (sloučené E-shop → Dodavatelé a Finance → Dodavatelé)
export default function SuppliersTab() {
  const [suppliers, setSuppliers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [search, setSearch] = useState(savedSearch)
  const [edit, setEdit] = useState(null)      // {} = nový
  const [stats, setStats] = useState(null)
  const [sel, setSel] = useState(new Set())
  const [msg, setMsg] = useState(null)
  const isPhone = useMediaQuery('(max-width: 767px)')

  function changeSearch(v) {
    setPage(1); setSearch(v)
    try { if (v) localStorage.setItem(FILTER_KEY, JSON.stringify({ search: v })); else localStorage.removeItem(FILTER_KEY) } catch { /* plné úložiště nesmí shodit stránku */ }
  }

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    let q = supabase.from('suppliers').select('*', { count: 'exact' })
    const s = search.replace(/[,()%*\\"]/g, ' ').trim()   // znaky, které by rozbily složený filtr
    if (s) q = q.or(['name', 'ico', 'email', 'contact_email', 'contact_person'].map(c => `${c}.ilike.%${s}%`).join(','))
    const { data, count, error: e } = await q.order('name').order('id').range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
    if (e) setError(e); else { setSuppliers(data || []); setTotal(count || 0) }
    setLoading(false)
  }, [page, search])
  useEffect(() => { load() }, [load])

  const chosen = async () => {
    const { data, error: e } = await supabase.from('suppliers').select('*').in('id', [...sel]).order('name')
    if (e) { setMsg({ err: true, t: 'Dodavatele se nepodařilo načíst: ' + staffErr(e) }); return null }
    return data || []
  }
  async function copyEmails() {
    const rows = await chosen(); if (!rows) return
    const emails = rows.map(supplierEmail).filter(Boolean)
    if (!emails.length) { setMsg({ err: true, t: 'Vybraní dodavatelé nemají vyplněný e-mail.' }); return }
    try { await navigator.clipboard.writeText(emails.join(', ')); setMsg({ t: `Zkopírováno: ${plural(emails.length, 'e-mail', 'e-maily', 'e-mailů')}.` }) }
    catch { setMsg({ err: true, t: 'Prohlížeč kopírování nepovolil. E-maily: ' + emails.join(', ') }) }
  }
  async function exportCsv() {
    const rows = await chosen(); if (!rows) return
    exportToCsv('dodavatele', [
      { key: 'name', label: 'Název' }, { key: 'ico', label: 'IČO' }, { key: 'dic', label: 'DIČ' }, { key: 'contact_person', label: 'Kontaktní osoba' },
      { key: 'email', label: 'E-mail', format: (_, r) => supplierEmail(r) }, { key: 'phone', label: 'Telefon' }, { key: 'address', label: 'Adresa' },
      { key: 'bank_account', label: 'Bankovní účet' }, { key: 'default_category', label: 'Kategorie', format: v => v ? categoryLabel(v) : '' },
    ], rows)
  }
  async function remove(ids, name) {
    if (!(await ask((name ? `Opravdu smazat dodavatele „${name}“?` : `Trvale smazat ${dodavatele(ids.length)}?`) + AFTER_DELETE, { danger: true, confirmLabel: 'Smazat' }))) return
    const r = name ? await supabase.from('suppliers').delete().eq('id', ids[0]) : await bulkDelete('suppliers', ids, 'suppliers_bulk_deleted')
    setMsg(r.error ? { err: true, t: 'Smazání se nepodařilo: ' + staffErr(r.error) } : { t: 'Smazáno.' })
    if (!r.error) setSel(new Set())
    load()
  }
  // Klik na řádek otevře úpravu — kromě zaškrtávátka (první buňka) a tlačítek (poslední)
  function openRow(e, s) {
    const td = e.target.closest('td'), tr = e.currentTarget
    if (td && (td === tr.firstElementChild || td === tr.lastElementChild)) return
    setEdit(s)
  }
  const act = (label, onClick, color) => <button type="button" onClick={onClick} className="text-sm font-bold cursor-pointer" style={{ color, background: 'none', border: 'none', padding: '4px 6px' }}>{label}</button>

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <SearchInput value={search} onChange={changeSearch} placeholder="Hledat název, IČO, e-mail…" fullWidth={isPhone} />
        {search && <Button small onClick={() => changeSearch('')} style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626' }}>Zrušit filtr</Button>}
        <div className="ml-auto max-md:w-full"><Button green onClick={() => setEdit({})} className="max-md:w-full max-md:justify-center">+ Nový dodavatel</Button></div>
      </div>
      <Notice msg={msg} onClose={() => setMsg(null)} />
      <LoadError error={error} onRetry={load} what="dodavatele" />
      {loading ? <Loading /> : error ? null : (
        <>
          <BulkActionsBar count={sel.size} onClear={() => setSel(new Set())} actions={[
            { label: 'Kopírovat e-maily', icon: '📧', onClick: copyEmails },
            { label: 'Export CSV', icon: '⬇', onClick: exportCsv },
            { label: 'Smazat', icon: '🗑', danger: true, onClick: () => remove([...sel]) },
          ]} />
          {suppliers.length === 0 ? <Empty hint={search ? 'Zkuste jiné hledání.' : 'Přidejte prvního tlačítkem „+ Nový dodavatel“.'}>{search ? 'Hledání nic neodpovídá.' : 'Žádní dodavatelé.'}</Empty> : (
            <Table stack="tablet" className={`${TAB2} ${CB_ROW} ${TOUCH_BTNS}`}>
              <thead><TRow header>
                <TH><StackSelectAll items={suppliers} selectedIds={sel} setSelectedIds={setSel} /></TH>
                <TH>Název</TH><TH>IČO / DIČ</TH><TH>Kontakt</TH><TH>E-mail</TH><TH>Bankovní účet</TH><TH>Kategorie</TH><TH>Akce</TH>
              </TRow></thead>
              <tbody>
                {suppliers.map(s => (
                  <tr key={s.id} onClick={e => openRow(e, s)} className="cursor-pointer hover:bg-[#f1faf7] transition-colors" style={{ borderBottom: '1px solid #d4e8e0', background: sel.has(s.id) ? '#fef9c3' : undefined }}>
                    <TD label=""><StackRowCheck id={s.id} selectedIds={sel} setSelectedIds={setSel} /></TD>
                    <TD bold>{s.name || '—'}</TD>
                    <TD mono>{s.ico || '—'}{s.dic && <span className="block text-xs" style={{ color: '#4a6357' }}>{s.dic}</span>}</TD>
                    <TD>{s.contact_person || (s.phone ? '' : '—')}{s.phone && <span className="block" style={{ color: '#4a6357' }}>{s.phone}</span>}</TD>
                    <TD>{supplierEmail(s) || '—'}</TD>
                    <TD mono>{s.bank_account || '—'}</TD>
                    <TD>{s.default_category ? categoryLabel(s.default_category) : '—'}</TD>
                    <TD label="" className="mg-stack-full"><div className="flex gap-1 max-lg:flex-wrap">
                      {act('Analýza', () => setStats(s), '#7c3aed')}{act('Upravit', () => setEdit(s), '#2563eb')}{act('Smazat', () => remove([s.id], s.name), '#dc2626')}
                    </div></TD>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <Pagination page={page} totalPages={Math.ceil(total / PER_PAGE)} onPageChange={setPage} />
        </>
      )}
      {stats && <SupplierStatsModal supplier={stats} onClose={() => setStats(null)} />}
      {edit && <SupplierModal supplier={edit.id ? edit : null} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load() }} />}
    </div>
  )
}
