import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/branchFleet'
import { findCustomerReturnCodes, resolveCodeOwners } from '../lib/promoOwners'
import { debugAction } from '../lib/debugLog'
import { exportToCsv, logAdminAudit } from '../lib/bulkActions'
import { ask, tell } from '../lib/ask'
import { staffErr } from '../lib/staffError'
import { dateTimeText, plural } from '../lib/format'
import { localIso } from '../lib/localDate'
import { useDebugMode } from '../hooks/useDebugMode'
import { useIsMobile, useMediaQuery } from '../hooks/useIsMobile'
import Button from '../components/ui/Button'
import SearchInput from '../components/ui/SearchInput'
import Pagination from '../components/ui/Pagination'
import BulkActionsBar from '../components/ui/BulkActionsBar'
import { Loading, Empty, LoadError } from '../components/ui/States'
import { CheckboxFilterGroup, ResetFilters, SortControl } from './stock/FilterParts'
import { bulkWrite, pageOf, useRows, useSelection, useStoredFilters } from './stock/listState'
import { PROMO_SOURCES, Summary, isExpired, sourceLabel, withSources } from './DiscountCodesParts'
import MobileFilters from './DiscountCodesMobileFilters'
import { PromoCardsMobile } from './DiscountCodesCardsMobile'
import { PromoModal, PromoDetailModal } from './PromoCodesModals'
import PromoCodesTable from './PromoCodesTable'

const SORT_OPTIONS = [
  { value: 'created_at', label: 'Vytvořeno' }, { value: 'valid_to', label: 'Platnost' },
  { value: 'value', label: 'Výše slevy / %' }, { value: 'used_count', label: 'Počet použití' },
]
const NO_FILTERS = { statuses: [], redeemed: [], types: [], sources: [], search: '', customer: '', sortBy: 'created_at', sortDir: 'desc' }
const TYPE_LABELS = { percent: 'Procenta', fixed: 'Pevná částka' }
const STATUS_WHERE = { active: () => 'active.eq.true', inactive: () => 'active.eq.false', expired: () => `valid_to.lt.${localIso()}` }

async function loadCodes(filters, page) {
  // zákazník → kódy z vrácení (VRACENI-…) jeho rezervací
  const ofCustomer = filters.customer?.trim() ? await findCustomerReturnCodes(filters.customer) : null
  if (ofCustomer && ofCustomer.length === 0) return { rows: [], total: 0, owners: {} }
  const sortBy = SORT_OPTIONS.some(o => o.value === filters.sortBy) ? filters.sortBy : 'created_at'
  let q = supabase.from('promo_codes').select('*', { count: 'exact' }).order(sortBy, { ascending: filters.sortDir === 'asc', nullsFirst: false })
  const st = (filters.statuses || []).filter(k => STATUS_WHERE[k])
  if (st.length && st.length < 3) q = q.or(st.map(k => STATUS_WHERE[k]()).join(','))
  if (filters.redeemed?.length === 1) q = filters.redeemed[0] === 'redeemed' ? q.gt('used_count', 0) : q.eq('used_count', 0)
  if (filters.types?.length > 0) q = q.in('type', filters.types)
  q = withSources(q, filters.sources)
  if (filters.search) q = q.ilike('code', `%${filters.search}%`)
  if (ofCustomer?.length) q = q.in('code', ofCustomer)
  const r = await pageOf(q, page)
  return { ...r, owners: await resolveCodeOwners(r.rows).catch(() => ({})) }
}

// Vyčerpaný kód vypíná databáze sama, prošlý vypíná server — obrazovka při otevření nic nezapisuje.
export default function PromoCodes() {
  const debugMode = useDebugMode()
  const navigate = useNavigate()
  const isMobile = useIsMobile()
  const isPhone = useMediaQuery('(max-width: 767px)')
  const { filters, change, reset, page, setPage } = useStoredFilters('velin_promo_filters', NO_FILTERS)
  const { rows: codes, owners = {}, total, totalPages, loading, error, reload } = useRows(() => loadCodes(filters, page), [filters, page], setPage)
  const sel = useSelection(codes)
  const [all, setAll] = useState(null)   // všechny kódy pro přehled nahoře; null = nenačteno
  const [form, setForm] = useState(null) // { code } = úprava, {} = nový
  const [detail, setDetail] = useState(null)

  useEffect(() => {
    let live = true
    fetchAllRows(() => supabase.from('promo_codes').select('id, active, used_count, valid_to').order('id'))
      .then(d => { if (live) setAll(d) }, () => { if (live) setAll(null) })
    return () => { live = false }
  }, [codes])
  const count = (fn) => all?.filter(fn).length

  async function toggle(c) {
    const active = !c.active
    const { error: err } = await debugAction('toggleStatus', 'PromoCodes', () => supabase.from('promo_codes').update({ active }).eq('id', c.id), { id: c.id, active })
    if (err) { await tell(staffErr(err, 'Kód se nepodařilo změnit.'), { danger: true }); return }
    await logAdminAudit(active ? 'promo_code_activated' : 'promo_code_deactivated', { code: c.code })
    reload(true)
  }

  async function remove(c) {
    if (!(await ask(`Trvale smazat slevový kód „${c.code}“? Tuto akci nejde vrátit.`, { title: 'Smazat slevový kód', danger: true, confirmLabel: 'Smazat' }))) return
    const { error: err } = await debugAction('handleDelete', 'PromoCodes', () => supabase.from('promo_codes').delete().eq('id', c.id), { id: c.id, code: c.code })
    if (err) { await tell(staffErr(err, 'Kód se nepodařilo smazat.'), { danger: true }); return }
    await logAdminAudit('promo_code_deleted', { code: c.code })
    reload(true)
  }

  const bulk = async (patch, audit, question) => { if (await bulkWrite('promo_codes', sel, patch, audit, question)) reload(true) }
  const bulkActions = [
    { label: 'Aktivovat', icon: '✓', onClick: () => bulk({ active: true }, 'promo_codes_bulk_activated') },
    { label: 'Deaktivovat', icon: '⏸', onClick: () => bulk({ active: false }, 'promo_codes_bulk_deactivated') },
    { label: 'Export CSV', icon: '⬇', onClick: () => exportToCsv('slevove-kody', [
      { key: 'code', label: 'Kód' }, { key: 'type', label: 'Typ', format: v => TYPE_LABELS[v] || v || '' }, { key: 'value', label: 'Sleva' },
      { key: 'active', label: 'Aktivní', format: v => v ? 'ANO' : 'NE' }, { key: 'valid_from', label: 'Platnost od' }, { key: 'valid_to', label: 'Platnost do' },
      { key: 'used_count', label: 'Použití' }, { key: 'max_uses', label: 'Limit' }, { key: 'source', label: 'Zdroj', format: (_, r) => r.source ? sourceLabel(r) : '' },
      { key: 'created_at', label: 'Vytvořeno', format: v => v ? dateTimeText(v) : '' },
    ], sel.picked) },
    { label: 'Smazat', icon: '🗑', danger: true, onClick: () => bulk(null, 'promo_codes_bulk_deleted', { text: `Trvale smazat ${plural(sel.ids.length, 'slevový kód', 'slevové kódy', 'slevových kódů')}?\nTuto akci nejde vrátit.`, title: 'Smazat slevové kódy', danger: true, confirmLabel: 'Smazat' }) },
  ]
  const edit = (code) => { setDetail(null); setForm({ code }) }
  const list = { codes, owners, selectedIds: sel.selectedIds, setSelectedIds: sel.setSelectedIds, onDetail: setDetail, onOwner: o => navigate(`/zakaznici/${o.userId}`), onToggle: toggle, onEdit: edit, onDelete: remove }
  const active = ['statuses', 'redeemed', 'types', 'sources'].reduce((s, k) => s + (filters[k]?.length || 0), 0) + (filters.customer?.trim() ? 1 : 0)

  return (
    <div>
      {debugMode && (
        <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA Slevové kódy</strong>
          <div>zobrazeno {codes.length} z {total} (strana {page}/{totalPages || 1}), filtry: {JSON.stringify(filters)}</div>
        </div>
      )}
      <Summary items={[
        ['Celkem kódů', all?.length, '#0f1a14'], ['Aktivní', count(c => c.active && !isExpired(c)), '#1a8a18'], ['Neaktivní', count(c => !c.active), '#4b5563'],
        ['Prošlé', count(isExpired), '#dc2626'], ['Celkem použití', all?.reduce((s, c) => s + (c.used_count || 0), 0), '#2563eb'],
      ]} />

      <div className="flex flex-wrap items-center gap-3 mb-5">
        <SearchInput value={filters.search} onChange={v => change({ search: v })} placeholder="Hledat kód…" fullWidth={isPhone} />
        <MobileFilters active={active}>
          <SearchInput value={filters.customer} onChange={v => change({ customer: v })} placeholder="Zákazník (kódy z vrácení)…" fullWidth={isPhone} />
          <CheckboxFilterGroup label="Stav" values={filters.statuses || []} onChange={v => change({ statuses: v })}
            options={[{ value: 'active', label: 'Aktivní' }, { value: 'inactive', label: 'Neaktivní' }, { value: 'expired', label: 'Prošlé' }]} />
          <CheckboxFilterGroup label="Uplatnění" values={filters.redeemed || []} onChange={v => change({ redeemed: v })}
            options={[{ value: 'redeemed', label: 'Uplatněné' }, { value: 'unredeemed', label: 'Neuplatněné' }]} />
          <CheckboxFilterGroup label="Typ slevy" values={filters.types || []} onChange={v => change({ types: v })}
            options={[{ value: 'percent', label: 'Procenta' }, { value: 'fixed', label: 'Pevná částka' }]} />
          <CheckboxFilterGroup label="Zdroj" values={filters.sources || []} onChange={v => change({ sources: v })} options={PROMO_SOURCES} />
          <SortControl options={SORT_OPTIONS} sortBy={filters.sortBy} sortDir={filters.sortDir} onChange={(sortBy, sortDir) => change({ sortBy, sortDir })} />
          {(active > 0 || filters.search) && <ResetFilters onClick={reset} />}
        </MobileFilters>
        <div className="ml-auto"><Button green onClick={() => setForm({})}>+ Nový slevový kód</Button></div>
      </div>

      {error ? <LoadError error={error} what="slevové kódy" onRetry={() => reload()} /> : loading ? <Loading /> : (
        <>
          <BulkActionsBar count={sel.ids.length} onClear={sel.clear} actions={bulkActions} />
          {codes.length === 0 ? <Empty>{active || filters.search ? 'Filtru neodpovídá žádný slevový kód.' : 'Zatím žádné slevové kódy.'}</Empty>
            : isMobile ? <PromoCardsMobile {...list} /> : <PromoCodesTable {...list} />}
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {detail && <PromoDetailModal code={detail} owner={owners[detail.code]} onClose={() => setDetail(null)} onEdit={() => edit(detail)} />}
      {form && <PromoModal existing={form.code} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(true) }} />}
    </div>
  )
}
