import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { Empty } from '../../components/ui/States'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { DetailRow, CheckboxFilterGroup, TypeBadge } from '../financeHelpers'
import { ROWS_WHITE, STACK_CARD } from '../accounting/FinanceAStack'
import { czk, dateText, dateTimeText, num } from '../../lib/format'
import { financeLink } from '../../lib/financeLinks'
import { exportToCsv } from '../../lib/bulkActions'
import { localIso } from '../../lib/localDate'
import { invoiceType, invoiceStatus, invoiceCustomerName } from './invoiceLabels'
import { categoryLabel } from './OverviewNumbers'
import { sortRows, invoiceDay } from './financeData'
import { exportToXlsx } from './xlsx'
import { useMore, fieldStyle } from './financeUi'

const Head = ({ title, count, range, children }) => (
  <div className="flex flex-wrap items-center gap-3 mb-3">
    <h3 className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>{title}</h3>
    <span className="text-sm" style={{ color: '#6b7280' }}>{range.label} · {num(count, 0)}×</span>
    <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>
  </div>
)

export function InvoicesTable({ rows, sort, range }) {
  const sorted = useMemo(() => sortRows(rows, sort, invoiceDay, i => i.total), [rows, sort])
  const [shown, more] = useMore(sorted)
  return (
    <Card className={`mb-5 ${STACK_CARD}`}>
      <Head title="Doklady" count={rows.length} range={range}><Link to={financeLink('Faktury')} className="text-sm font-extrabold" style={{ color: '#2563eb' }}>Otevřít Faktury</Link></Head>
      {rows.length === 0 ? <Empty compact>V tomto období není žádný doklad.</Empty> : (
        <Table stack className={ROWS_WHITE}>
          <thead><TRow header><TH>Číslo</TH><TH>Druh</TH><TH>Zákazník</TH><TH>Částka</TH><TH>Stav</TH><TH>Datum</TH></TRow></thead>
          <tbody>
            {shown.map(inv => {
              const t = invoiceType(inv.type), st = invoiceStatus(inv.status), red = inv.type === 'credit_note' ? '#dc2626' : undefined
              return (
                <TRow key={inv.id}>
                  <TD mono bold color={red}>{inv.number || '—'}</TD>
                  <TD><Badge label={t.short} color={t.color} bg={t.bg} /></TD>
                  <TD>{invoiceCustomerName(inv)}</TD>
                  <TD bold color={red}>{czk(inv.type === 'credit_note' ? -Math.abs(inv.total) : inv.total)}</TD>
                  <TD><span className="text-sm font-bold" style={{ color: st.color }}>{st.label}</span></TD>
                  <TD>{dateText(inv.issue_date)}</TD>
                </TRow>
              )
            })}
          </tbody>
        </Table>
      )}
      {more}
    </Card>
  )
}

const PAY = { card: 'Kartou', cash: 'Hotově', bank_transfer: 'Převodem', bank: 'Převodem', qr: 'QR / převodem', crypto: 'Kryptoměnou', stripe: 'Kartou', none: 'Bez platby' }
export function ShopPaymentsTable({ rows, sort, range }) {
  const sorted = useMemo(() => sortRows(rows, sort, o => o.created_at, o => o.total), [rows, sort])
  const [shown, more] = useMore(sorted)
  if (rows.length === 0) return null
  return (
    <Card className={`mb-5 ${STACK_CARD}`}>
      <Head title="Zaplacené objednávky e-shopu" count={rows.length} range={range} />
      <Table stack className={ROWS_WHITE}>
        <thead><TRow header><TH>Objednávka</TH><TH>Zákazník</TH><TH>Částka</TH><TH>Způsob</TH><TH>Objednáno</TH></TRow></thead>
        <tbody>
          {shown.map(o => (
            <TRow key={o.id}>
              <TD mono bold>{o.order_number || o.id?.slice(-8).toUpperCase() || '—'}</TD>
              <TD>{o.customer_name || o.profiles?.full_name || '—'}</TD>
              <TD bold color="#1a8a18">{czk(o.total)}</TD>
              <TD>{PAY[o.payment_method] || o.payment_method || '—'}</TD>
              <TD>{dateText(o.created_at)}</TD>
            </TRow>
          ))}
        </tbody>
      </Table>
      {more}
    </Card>
  )
}

const EXPORT_COLS = [
  { key: 'date', label: 'Datum' }, { key: '_kind', label: 'Typ', format: v => (v === 'revenue' ? 'Příjem' : 'Výdaj') }, { key: 'description', label: 'Popis' },
  { key: 'amount', label: 'Částka', format: v => Number(v) || 0 }, { key: 'category', label: 'Kategorie', format: v => categoryLabel(v) }, { key: 'booking_id', label: 'Rezervace' },
]
const KINDS = [{ value: 'revenue', label: 'Příjmy' }, { value: 'expense', label: 'Výdaje' }]

/** Účetní záznamy za období; filtry a export se týkají jen téhle tabulky. */
export function EntriesTable({ rows, filters, setFilters, range }) {
  const [detail, setDetail] = useState(null)
  const set = (k, v) => setFilters(f => ({ ...f, [k]: v }))
  const categories = useMemo(() => [...new Set(rows.map(r => r.category).filter(Boolean))].sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b), 'cs')), [rows])
  const sorted = useMemo(() => {
    const s = (filters.search || '').trim().toLowerCase(), types = filters.types || []
    return sortRows(rows.filter(r => (!types.length || types.includes(r._kind)) && (!filters.category || r.category === filters.category)
      && (!s || [r.description, r.category, categoryLabel(r.category)].some(x => String(x || '').toLowerCase().includes(s)))),
    filters.sort, r => r.date, r => Math.abs(r.amount))
  }, [rows, filters])
  const [shown, more] = useMore(sorted, 50)
  const file = `ucetni-zaznamy-${localIso()}`
  return (
    <Card className={`mb-5 ${STACK_CARD}`}>
      <Head title="Účetní záznamy" count={sorted.length} range={range}>
        <Button small disabled={!sorted.length} onClick={() => exportToCsv('ucetni-zaznamy', EXPORT_COLS, sorted)}>CSV</Button>
        <Button small disabled={!sorted.length} onClick={() => exportToXlsx(file, EXPORT_COLS, sorted)}>XLSX</Button>
      </Head>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <CheckboxFilterGroup label="Typ" values={filters.types || []} onChange={v => set('types', v)} options={KINDS} />
        {(categories.length > 0 || filters.category) && (
          <select aria-label="Kategorie" value={filters.category} onChange={e => set('category', e.target.value)} className="rounded-btn text-sm font-extrabold cursor-pointer outline-none max-lg:min-h-[40px]" style={fieldStyle}>
            <option value="">Všechny kategorie</option>
            {[...new Set([...categories, filters.category].filter(Boolean))].map(c => <option key={c} value={c}>{categoryLabel(c)}</option>)}
          </select>
        )}
        <input type="search" value={filters.search} onChange={e => set('search', e.target.value)} placeholder="Hledat popis…" className="rounded-btn text-sm outline-none max-sm:w-full" style={{ ...fieldStyle, minWidth: 150 }} />
      </div>
      {sorted.length === 0 ? <Empty compact>{rows.length ? 'Filtru neodpovídá žádný záznam.' : 'V tomto období není žádný účetní záznam.'}</Empty> : (
        <Table stack className={ROWS_WHITE}>
          <thead><TRow header><TH>Datum</TH><TH>Typ</TH><TH>Popis</TH><TH>Částka</TH><TH>Kategorie</TH><TH>Rezervace</TH></TRow></thead>
          <tbody>
            {shown.map(t => (
              <tr key={t.id} onClick={() => setDetail(t)} className="cursor-pointer hover:bg-[#f1faf7] transition-colors" style={{ borderBottom: '1px solid #d4e8e0' }}>
                <TD>{dateText(t.date)}</TD>
                <TD><TypeBadge type={t._kind} /></TD>
                <TD>{t.description || '—'}</TD>
                <TD bold color={t._kind === 'revenue' ? '#1a8a18' : '#dc2626'}>{czk(Math.abs(t.amount))}</TD>
                <TD>{categoryLabel(t.category)}</TD>
                <TD mono>{t.booking_id ? t.booking_id.slice(-8).toUpperCase() : '—'}</TD>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {more}
      <p className="text-sm mt-3" style={{ color: '#6b7280' }}>Příjmy se do účetních záznamů nezapisují spolehlivě — tržby proto čtěte nahoře z dokladů, odsud se berou jen výdaje.</p>
      {detail && (
        <Modal open title="Účetní záznam" onClose={() => setDetail(null)}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <DetailRow label="Datum" value={dateText(detail.date)} />
            <DetailRow label="Typ" value={detail._kind === 'revenue' ? 'Příjem' : 'Výdaj'} />
            <DetailRow label="Částka" value={czk(detail.amount)} />
            <DetailRow label="Kategorie" value={categoryLabel(detail.category)} />
            <div className="sm:col-span-2"><DetailRow label="Popis" value={detail.description || '—'} /></div>
            {detail.booking_id && <DetailRow label="Rezervace" value={<Link to={`/rezervace/${detail.booking_id}`} style={{ color: '#2563eb' }}>{detail.booking_id}</Link>} mono />}
            <DetailRow label="Zapsáno" value={dateTimeText(detail.created_at)} />
          </div>
          <div className="flex justify-end mt-5"><Button onClick={() => setDetail(null)}>Zavřít</Button></div>
        </Modal>
      )}
    </Card>
  )
}
