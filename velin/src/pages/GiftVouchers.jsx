import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/branchFleet'
import { debugAction } from '../lib/debugLog'
import { exportToCsv, logAdminAudit } from '../lib/bulkActions'
import { ask, tell } from '../lib/ask'
import { staffErr } from '../lib/staffError'
import { czk, dateTimeText, plural } from '../lib/format'
import { useDebugMode } from '../hooks/useDebugMode'
import { useIsMobile, useMediaQuery } from '../hooks/useIsMobile'
import Button from '../components/ui/Button'
import SearchInput from '../components/ui/SearchInput'
import Pagination from '../components/ui/Pagination'
import BulkActionsBar from '../components/ui/BulkActionsBar'
import { Loading, Empty, LoadError } from '../components/ui/States'
import { CheckboxFilterGroup, ResetFilters, SortControl } from './stock/FilterParts'
import { bulkWrite, pageOf, useRows, useSelection, useStoredFilters } from './stock/listState'
import { cleanSearch } from './stock/stockItems'
import { Summary, VOUCHER_SOURCES, VOUCHER_STATUS, categoryLabel, sourceLabel, voucherAmount, withSources } from './DiscountCodesParts'
import MobileFilters from './DiscountCodesMobileFilters'
import { VoucherCardsMobile } from './DiscountCodesCardsMobile'
import { VoucherModal, RedeemModal, VoucherDetailModal } from './GiftVouchersModals'
import GiftVouchersTable from './GiftVouchersTable'

const SORT_OPTIONS = [
  { value: 'created_at', label: 'Vytvořeno' }, { value: 'valid_until', label: 'Platnost' }, { value: 'amount', label: 'Hodnota poukazu' },
]
const NO_FILTERS = { statuses: [], sources: [], search: '', sortBy: 'created_at', sortDir: 'desc' }
const BACK_HINT = 'Zpět ho vrátíte označením v seznamu a volbou „Aktivovat“.'

function loadVouchers(filters, page) {
  const sortBy = SORT_OPTIONS.some(o => o.value === filters.sortBy) ? filters.sortBy : 'created_at'
  let q = supabase.from('vouchers').select('*', { count: 'exact' }).order(sortBy, { ascending: filters.sortDir === 'asc', nullsFirst: false })
  if (filters.statuses?.length > 0) q = q.in('status', filters.statuses)
  q = withSources(q, filters.sources)
  const s = cleanSearch(filters.search)
  if (s) q = q.or(`code.ilike.%${s}%,buyer_name.ilike.%${s}%,buyer_email.ilike.%${s}%`)
  return pageOf(q, page)
}

// Prošlé poukazy zneplatňuje server (denní úloha) — obrazovka při otevření nic nezapisuje.
export default function GiftVouchers() {
  const debugMode = useDebugMode()
  const isMobile = useIsMobile()
  const isPhone = useMediaQuery('(max-width: 767px)')
  const { filters, change, reset, page, setPage } = useStoredFilters('velin_vouchers_filters', NO_FILTERS)
  const { rows: vouchers, total, totalPages, loading, error, reload } = useRows(() => loadVouchers(filters, page), [filters, page], setPage)
  const sel = useSelection(vouchers)
  const [all, setAll] = useState(null)     // všechny poukazy pro přehled nahoře; null = nenačteno
  const [form, setForm] = useState(null)   // { voucher } = úprava, {} = nový
  const [detail, setDetail] = useState(null)
  const [redeem, setRedeem] = useState(null)

  useEffect(() => {
    let live = true
    fetchAllRows(() => supabase.from('vouchers').select('id, status, amount, currency').order('id'))
      .then(d => { if (live) setAll(d) }, () => { if (live) setAll(null) })
    return () => { live = false }
  }, [vouchers])
  const count = (status) => all?.filter(v => v.status === status).length

  async function cancel(v) {
    if (!(await ask(`Zrušit poukaz „${v.code}“ (${voucherAmount(v)})? Zákazník ho už neuplatní.\n${BACK_HINT}`, { title: 'Zrušit poukaz', danger: true, confirmLabel: 'Ano, zrušit' }))) return
    const { error: err } = await debugAction('cancelVoucher', 'GiftVouchers', () =>
      supabase.from('vouchers').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', v.id), { voucherId: v.id, code: v.code })
    if (err) { await tell(staffErr(err, 'Poukaz se nepodařilo zrušit.'), { danger: true }); return }
    await logAdminAudit('voucher_cancelled', { code: v.code })
    reload(true)
  }

  /** Ruční uplatnění → text chyby, nebo null. */
  async function saveRedeem(v, data) {
    const { error: err } = await debugAction('redeemVoucher', 'GiftVouchers', () =>
      supabase.from('vouchers').update({
        status: 'redeemed', redeemed_at: new Date().toISOString(), redeemed_by: null,
        redeemed_for: data.redeemed_for || null, booking_id: data.booking_id || null, updated_at: new Date().toISOString(),
      }).eq('id', v.id), { voucherId: v.id, code: v.code, redeemData: data })
    if (err) return staffErr(err, 'Poukaz se nepodařilo uplatnit.')
    await logAdminAudit('voucher_redeemed', { code: v.code, redeemed_for: data.redeemed_for })
    setRedeem(null); reload(true)
    return null
  }

  const n = plural(sel.ids.length, 'poukaz', 'poukazy', 'poukazů')
  const used = sel.picked.filter(v => v.status === 'redeemed').length
  const bulk = async (status, audit, question) => {
    if (await bulkWrite('vouchers', sel, status && { status, updated_at: new Date().toISOString() }, audit, question)) reload(true)
  }
  const bulkActions = [
    { label: 'Aktivovat', icon: '✓', onClick: () => bulk('active', 'vouchers_bulk_activated', used > 0 && { text: `Aktivovat ${n}? ${used === 1 ? 'Jeden z nich už zákazník uplatnil — půjde použít znovu.' : `${used} z nich už zákazníci uplatnili — půjdou použít znovu.`}`, title: 'Aktivovat poukazy', danger: true, confirmLabel: 'Ano, aktivovat' }) },
    { label: 'Označit prošlé', icon: '⏱', onClick: () => bulk('expired', 'vouchers_bulk_expired') },
    { label: 'Zrušit poukazy', icon: '✕', onClick: () => bulk('cancelled', 'vouchers_bulk_cancelled', { text: `Zrušit ${n}?\nZpět je vrátíte volbou „Aktivovat“.`, title: 'Zrušit poukazy', danger: true, confirmLabel: 'Ano, zrušit' }) },
    { label: 'Export CSV', icon: '⬇', onClick: () => exportToCsv('poukazy', [
      { key: 'code', label: 'Kód' }, { key: 'amount', label: 'Hodnota' }, { key: 'currency', label: 'Měna' },
      { key: 'status', label: 'Stav', format: v => VOUCHER_STATUS[v]?.label || v || '' }, { key: 'category', label: 'Kategorie', format: (_, r) => r.category ? categoryLabel(r) : '' },
      { key: 'source', label: 'Zdroj', format: (_, r) => r.source ? sourceLabel(r) : '' }, { key: 'buyer_name', label: 'Kupující' }, { key: 'buyer_email', label: 'E-mail' },
      { key: 'valid_from', label: 'Platnost od' }, { key: 'valid_until', label: 'Platnost do' },
      { key: 'redeemed_at', label: 'Uplatněn', format: v => v ? dateTimeText(v) : '' }, { key: 'created_at', label: 'Vytvořeno', format: v => v ? dateTimeText(v) : '' },
    ], sel.picked) },
    { label: 'Smazat', icon: '🗑', danger: true, onClick: () => bulk(null, 'vouchers_bulk_deleted', { text: `Trvale smazat ${n}?\nTuto akci nejde vrátit.`, title: 'Smazat poukazy', danger: true, confirmLabel: 'Smazat' }) },
  ]
  const edit = (voucher) => { setDetail(null); setForm({ voucher }) }
  const list = { vouchers, selectedIds: sel.selectedIds, setSelectedIds: sel.setSelectedIds, onDetail: setDetail, onRedeem: setRedeem, onEdit: edit, onCancel: cancel }
  const active = (filters.statuses?.length || 0) + (filters.sources?.length || 0)

  return (
    <div>
      {debugMode && (
        <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA Dárkové poukazy</strong>
          <div>zobrazeno {vouchers.length} z {total} (strana {page}/{totalPages || 1}), filtry: {JSON.stringify(filters)}</div>
        </div>
      )}
      <Summary items={[
        ['Celkem poukazů', all?.length, '#0f1a14'], ['Aktivní', count('active'), '#1a8a18'], ['Uplatněné', count('redeemed'), '#2563eb'], ['Prošlé', count('expired'), '#dc2626'],
        ['Hodnota aktivních', all && czk(all.filter(v => v.status === 'active' && (v.currency || 'CZK') === 'CZK').reduce((s, v) => s + Number(v.amount || 0), 0)), '#b45309'],
      ]} />

      <div className="flex flex-wrap items-center gap-3 mb-5">
        <SearchInput value={filters.search} onChange={v => change({ search: v })} placeholder="Hledat kód, jméno, e-mail…" fullWidth={isPhone} />
        <MobileFilters active={active}>
          <CheckboxFilterGroup label="Stav" values={filters.statuses || []} onChange={v => change({ statuses: v })}
            options={Object.entries(VOUCHER_STATUS).map(([value, s]) => ({ value, label: s.many }))} />
          <CheckboxFilterGroup label="Zdroj" values={filters.sources || []} onChange={v => change({ sources: v })} options={VOUCHER_SOURCES} />
          <SortControl options={SORT_OPTIONS} sortBy={filters.sortBy} sortDir={filters.sortDir} onChange={(sortBy, sortDir) => change({ sortBy, sortDir })} />
          {(active > 0 || filters.search) && <ResetFilters onClick={reset} />}
        </MobileFilters>
        <div className="ml-auto"><Button green onClick={() => setForm({})}>+ Nový poukaz</Button></div>
      </div>

      {error ? <LoadError error={error} what="poukazy" onRetry={() => reload()} /> : loading ? <Loading /> : (
        <>
          <BulkActionsBar count={sel.ids.length} onClear={sel.clear} actions={bulkActions} />
          {vouchers.length === 0 ? <Empty>{active || filters.search ? 'Filtru neodpovídá žádný poukaz.' : 'Zatím žádné poukazy.'}</Empty>
            : isMobile ? <VoucherCardsMobile {...list} /> : <GiftVouchersTable {...list} />}
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {detail && <VoucherDetailModal voucher={detail} onClose={() => setDetail(null)} onEdit={() => edit(detail)} onRedeem={() => { setRedeem(detail); setDetail(null) }} />}
      {form && <VoucherModal existing={form.voucher} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(true) }} />}
      {redeem && <RedeemModal voucher={redeem} onClose={() => setRedeem(null)} onRedeem={data => saveRedeem(redeem, data)} />}
    </div>
  )
}
