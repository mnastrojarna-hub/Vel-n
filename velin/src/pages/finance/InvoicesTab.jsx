import { useState } from 'react'
import Button from '../../components/ui/Button'
import SearchInput from '../../components/ui/SearchInput'
import DocScopeSelect from '../../components/ui/DocScopeSelect'
import Pagination from '../../components/ui/Pagination'
import BulkActionsBar from '../../components/ui/BulkActionsBar'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { SummaryCard, CheckboxFilterGroup } from '../financeHelpers'
import InvoiceCreateModal from '../accounting/InvoiceCreateModal'
import InvoicePreviewModal from '../documents/InvoicePreviewModal'
import { useDebugMode } from '../../hooks/useDebugMode'
import { ask } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { czk, num, dateText, plural } from '../../lib/format'
import { exportToCsv, bulkUpdate, bulkDelete } from '../../lib/bulkActions'
import { useInvoices } from './useInvoices'
import InvoicesTable from './InvoicesTable'
import { TYPE_OPTIONS, STATUS_OPTIONS, invoiceType, invoiceStatus, invoiceCustomerName } from './invoiceLabels'
import { printInvoice, downloadInvoice, sendInvoice, cancelInvoice, eachInvoice } from './invoiceActions'
import { Note, SortSelect, ResetButton, runBulk } from './financeUi'

const CSV = [
  { key: 'number', label: 'Číslo' }, { key: 'type', label: 'Druh', format: v => invoiceType(v).label },
  { key: 'profiles', label: 'Zákazník', format: (_, r) => invoiceCustomerName(r) },
  { key: 'total', label: 'Celkem' }, { key: 'tax_amount', label: 'DPH' }, { key: 'issue_date', label: 'Vystavení' }, { key: 'due_date', label: 'Splatnost' },
  { key: 'status', label: 'Stav', format: v => invoiceStatus(v).label },
]
const docs = (n) => plural(n, 'doklad', 'doklady', 'dokladů')

/** Finance → Faktury: jediný seznam vystavených dokladů (dřív byl i v Dokumentech). */
export default function InvoicesTab() {
  const debugMode = useDebugMode()
  const list = useInvoices()
  const { rows, filters, setFilter, summary } = list
  const [create, setCreate] = useState(false)
  const [detail, setDetail] = useState(null)
  const [saved, setSaved] = useState(null)       // právě vytvořený doklad — se zpětným datem se zařadí hlouběji do seznamu
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(null)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const picked = rows.filter(r => selectedIds.has(r.id)), ids = picked.map(r => r.id)
  const clear = () => setSelectedIds(new Set())
  const done = () => { clear(); return list.reload() }

  async function act(inv, fn, ok, fail) {
    setBusy(inv.id); setNote(null)
    try { await fn(inv); if (ok) setNote({ kind: 'ok', text: ok }) } catch (e) { setNote({ kind: 'error', text: `${fail} ${staffErr(e, 'Zkuste to znovu.')}` }) }
    setBusy(null)
  }
  const actions = {
    open: setDetail,
    print: (inv) => act(inv, printInvoice, null, 'Doklad se nepodařilo připravit k tisku.'),
    download: (inv) => act(inv, downloadInvoice, null, 'Doklad se nepodařilo stáhnout.'),
    send: (inv) => act(inv, sendInvoice, `Doklad ${inv.number || ''} odeslán zákazníkovi.`, 'E-mail se nepodařilo odeslat.'),
    cancel: async (inv) => {
      if (!(await ask(`Opravdu stornovat doklad ${inv.number || ''}?`, { danger: true, confirmLabel: 'Stornovat' }))) return
      await act(inv, async (i) => { await cancelInvoice(i); await list.reload() }, `Doklad ${inv.number || ''} je stornovaný.`, 'Doklad se nepodařilo stornovat.')
    },
  }
  const each = async (fn, okText) => {
    setNote(null)
    const failed = await eachInvoice(picked, fn), n = picked.length - failed.length
    if (failed.length) setNote({ kind: 'error', text: `${okText}: ${n} z ${picked.length}. Nepovedlo se — ${failed.join('; ')}` })
    else setNote({ kind: 'ok', text: `${okText}: ${docs(n)}.` })
  }
  const status = (s, action, question, danger) => () => runBulk({ question, danger, run: () => bulkUpdate('invoices', ids, { status: s }, action), done })
  const bulk = [
    { label: 'Označit zaplaceno', icon: '💰', onClick: status('paid', 'invoices_bulk_paid') },
    { label: 'Označit vystavené', icon: '📤', onClick: status('issued', 'invoices_bulk_issued') },
    { label: 'Stornovat', icon: '✗', onClick: status('cancelled', 'invoices_bulk_cancelled', `Stornovat ${docs(ids.length)}?`, true) },
    { label: 'Hromadný tisk (PDF)', icon: '🖨', onClick: () => each(printInvoice, 'Připraveno k tisku') },
    { label: 'Poslat e-mailem', icon: '✉', onClick: async () => { if (await ask(`Poslat ${docs(ids.length)} zákazníkům e-mailem?`, { confirmLabel: 'Poslat' })) await each(sendInvoice, 'Odesláno e-mailem') } },
    { label: 'Export CSV', icon: '⬇', onClick: () => exportToCsv('faktury', CSV, picked) },
    { label: 'Smazat', icon: '🗑', danger: true, onClick: () => runBulk({ question: `Trvale smazat ${docs(ids.length)}?\nTato akce je nevratná.`, danger: true, confirmLabel: 'Smazat', run: () => bulkDelete('invoices', ids, 'invoices_bulk_deleted'), done }) },
  ]
  const filtered = filters.search || filters.types.length || filters.statuses.length

  return (
    <div>
      {list.summaryError && !list.error && <LoadError error={list.summaryError} what="souhrn dokladů" onRetry={list.reload} />}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-2">
        <SummaryCard label="Celkem dokladů" value={num(summary?.total, 0)} color="#0f1a14" />
        <SummaryCard label="Zaplaceno" value={czk(summary?.paid)} color="#1a8a18" />
        <SummaryCard label="Nezaplaceno" value={czk(summary?.unpaid)} color="#b45309" />
        <SummaryCard label="Stornováno" value={num(summary?.cancelled, 0)} color="#dc2626" />
      </div>
      <p className="text-sm mb-4" style={{ color: '#6b7280' }}>Souhrn za celou historii zvoleného vystavitele, bez testovacích dokladů. Zaplaceno = přijaté platby minus dobropisy; nezaplaceno = zálohové faktury, ke kterým ještě nepřišla platba. Filtry níže ho nemění.</p>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <SearchInput value={filters.search} onChange={v => setFilter('search', v)} placeholder="Číslo, VS, zákazník…" />
        <CheckboxFilterGroup label="Druh" values={filters.types} onChange={v => setFilter('types', v)} options={TYPE_OPTIONS} />
        <CheckboxFilterGroup label="Stav" values={filters.statuses} onChange={v => setFilter('statuses', v)} options={STATUS_OPTIONS} />
        <DocScopeSelect value={list.scope} info={list.scopeInfo} onChange={list.setScope} />
        <SortSelect value={filters.sort} onChange={v => setFilter('sort', v)} />
        <ResetButton onClick={list.reset} />
        <div className="ml-auto"><Button green onClick={() => setCreate(true)}>+ Nová faktura</Button></div>
      </div>

      {debugMode && (
        <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA Faktury</strong>
          <div>invoices: {rows.length} zobrazeno / {list.total} celkem (strana {list.page}/{list.pages || 1})</div>
          <div>filtry: {JSON.stringify(filters)}</div>
        </div>
      )}
      {note && <Note kind={note.kind} onClose={() => setNote(null)}>{note.text}</Note>}
      {saved && (
        <Note kind="ok" onClose={() => setSaved(null)}>
          Doklad <b>{saved.inv.number}</b> vytvořen — vystavení {dateText(saved.inv.issue_date)}, {czk(saved.inv.total)}. Seznam je řazený podle data vystavení, doklad se zpětným datem je proto níž.
          {saved.mailFailed && <b> E-mail zákazníkovi se nepodařilo odeslat — pošlete ho znovu tlačítkem „E-mail“.</b>}
          {saved.stockFailed && <b> Kusy se nepodařilo odečíst ze skladu — upravte stav ručně ve Skladu.</b>}{' '}
          <button type="button" className="font-extrabold underline cursor-pointer bg-transparent border-none" style={{ color: 'inherit' }} onClick={() => setDetail(saved.inv)}>Otevřít</button>
        </Note>
      )}

      {list.error ? <LoadError error={list.error} what="doklady" onRetry={list.reload} /> : list.loading ? <Loading label="Načítám doklady…" /> : <>
        <BulkActionsBar count={picked.length} onClear={clear} actions={bulk} />
        {rows.length === 0
          ? <Empty hint={filtered ? 'Zkuste zrušit filtry.' : null}>{filtered ? 'Filtru neodpovídá žádný doklad.' : 'Zatím tu není žádný doklad.'}</Empty>
          : <InvoicesTable rows={rows} selectedIds={selectedIds} setSelectedIds={setSelectedIds} actions={actions} busy={busy} />}
        <Pagination page={list.page} totalPages={list.pages} onPageChange={list.setPage} />
      </>}

      {create && <InvoiceCreateModal onClose={() => setCreate(false)} onSaved={(inv, info) => { setCreate(false); if (inv) setSaved({ inv, ...info }); list.reload() }} />}
      {detail && <InvoicePreviewModal invoice={detail} onClose={() => setDetail(null)} onUpdated={list.reload} />}
    </div>
  )
}
