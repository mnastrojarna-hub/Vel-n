// Rychlé filtry seznamu rezervací — na desktopu a tabletu v liště, na telefonu v panelu „☰ Filtry“.
import { CheckboxFilterGroup, FilterSelect } from './BookingsFilters'
import { PAYMENT_STATUS_FILTER_OPTIONS, STATUS_LABELS } from './bookingConstants'
import { STATUS_FILTER_KEYS } from './bookingDisplayStatus'

const STATUS_OPTIONS = STATUS_FILTER_KEYS.map(k => ({ value: k, label: STATUS_LABELS[k] }))
const SORTS = [{ value: 'start_date', label: 'Datum začátku' }, { value: 'end_date', label: 'Datum konce' }, { value: 'total_price', label: 'Cena' }, { value: 'created_at', label: 'Vytvořeno' }]

function Toggle({ on, onChange, title, children, colors = ['#74FB71', '#d4e8e0', '#1a2e22'], accent = 'accent-[#1a8a18]' }) {
  return (
    <label title={title} className="flex items-center gap-1.5 cursor-pointer rounded-btn text-sm font-extrabold uppercase tracking-wide"
      style={{ padding: '8px 14px', background: on ? colors[0] : '#f1faf7', border: `1px solid ${colors[1]}`, color: colors[2] }}>
      <input type="checkbox" checked={!!on} onChange={e => onChange(e.target.checked)} className={accent} />
      {children}
    </label>
  )
}

export default function BookingsQuickFilters({ filters, setF, kindOptions, openRefunds, refundCount }) {
  return (
    <>
      <CheckboxFilterGroup label="Stav" values={filters.statuses} onChange={v => setF('statuses', v)} options={STATUS_OPTIONS} />
      <CheckboxFilterGroup label="Platba" values={filters.paymentStatuses} onChange={v => setF('paymentStatuses', v)} options={PAYMENT_STATUS_FILTER_OPTIONS} />
      <FilterSelect value={filters.kind || ''} onChange={v => setF('kind', v)} options={kindOptions} />
      <FilterSelect value={filters.sortBy} onChange={v => setF('sortBy', v)} options={SORTS} />
      <FilterSelect value={filters.sortDir} onChange={v => setF('sortDir', v)}
        options={[{ value: 'desc', label: '↓ Sestupně' }, { value: 'asc', label: '↑ Vzestupně' }]} />
      <Toggle on={filters.futureOnly} onChange={v => setF('futureOnly', v)}>Jen budoucí</Toggle>
      <Toggle on={filters.hideTest} onChange={v => setF('hideTest', v)}
        title="Skrýt testovací rezervace (obsazenost kalendáře) — pro zákazníky na webu/v appce zůstávají viditelné">Skrýt testovací</Toggle>
      {openRefunds.available && (
        <Toggle on={filters.refundDue} onChange={v => setF('refundDue', v)} colors={['#fecaca', '#fca5a5', '#b91c1c']} accent="accent-[#dc2626]"
          title="Jen rezervace s nevyřízenou vratkou (převod, kryptoměna, karta, nerozhodnuté storno, přeplatek)">
          Čeká vratka{refundCount ? ` (${refundCount})` : ''}
        </Toggle>
      )}
    </>
  )
}
