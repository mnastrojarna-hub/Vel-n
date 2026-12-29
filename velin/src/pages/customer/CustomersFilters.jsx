import { useState } from 'react'
import Button from '../../components/ui/Button'
import SearchInput from '../../components/ui/SearchInput'
import { CheckboxFilterGroup, FilterSelect, FLabel, FSelWrap, FField } from '../booking/BookingsFilters'

const COUNTRY_OPTS = [
  { value: '', label: 'Všechny země' },
  { value: 'CZ', label: 'Česko' }, { value: 'SK', label: 'Slovensko' },
  { value: 'DE', label: 'Německo' }, { value: 'AT', label: 'Rakousko' },
  { value: 'PL', label: 'Polsko' },
]
const LICENSE_GROUPS = ['A', 'A1', 'A2', 'AM', 'B'].map(g => ({ value: g, label: g }))
export const SORT_OPTS = [
  { value: 'full_name', label: 'Dle jména' }, { value: 'created_at', label: 'Dle registrace' }, { value: 'city', label: 'Dle města' },
  { value: 'country', label: 'Dle země' }, { value: 'bookings_count', label: 'Dle počtu rezervací' }, { value: 'avg_price', label: 'Dle Ø částky' },
]

/** Lišta a rozšířené filtry seznamu zákazníků (vzhled jako Rezervace). */
export default function CustomersFilters({ filters, setF, onReset, selectedCount, onBulk, onAdd }) {
  const [open, setOpen] = useState(false)
  const active = Object.entries(filters).filter(([k, v]) => !['search', 'sortBy', 'sortDir'].includes(k) && (Array.isArray(v) ? v.length > 0 : !!v)).length
  const field = (label, key, type) => <FField label={label} value={filters[key] || ''} onChange={v => setF(key, v)} type={type} />
  const sel = (label, key, options) => <div><FLabel>{label}</FLabel><FSelWrap value={filters[key] || ''} onChange={v => setF(key, v)} options={options} /></div>
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <SearchInput value={filters.search} onChange={v => setF('search', v)} placeholder="Hledat jméno, e-mail, telefon…" />
        <CheckboxFilterGroup label="ŘP" values={filters.licenseGroups || []} onChange={v => setF('licenseGroups', v)} options={LICENSE_GROUPS} />
        <FilterSelect value={filters.sortBy} onChange={v => setF('sortBy', v)} options={SORT_OPTS} />
        <FilterSelect value={filters.sortDir} onChange={v => setF('sortDir', v)} options={[{ value: 'asc', label: '↑ Vzestupně' }, { value: 'desc', label: '↓ Sestupně' }]} />
        <button onClick={() => setOpen(!open)}
          className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
          style={{ padding: '8px 14px', background: open ? '#74FB71' : '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
          ☰ Filtry {active > 0 && <span className="ml-1 inline-block rounded-full text-sm" style={{ background: '#74FB71', color: '#1a2e22', padding: '1px 6px' }}>{active}</span>}
        </button>
        <div className="ml-auto flex items-center gap-2">
          <Button onClick={onBulk} disabled={selectedCount === 0}
            style={{ background: selectedCount > 0 ? '#fde68a' : '#f1faf7', color: '#92400e', opacity: selectedCount === 0 ? 0.5 : 1 }}>
            ☰ Hromadná správa{selectedCount > 0 ? ` (${selectedCount})` : ''}
          </Button>
          <Button green onClick={onAdd}>+ Nový zákazník</Button>
        </div>
      </div>

      {open && (
        <div className="mb-5 p-4 rounded-card" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Rozšířené filtry</span>
            <button onClick={onReset} className="text-sm font-bold cursor-pointer underline max-lg:py-2" style={{ color: '#1a2e22' }}>Zrušit filtry</button>
          </div>
          {/* Telefon: 2 sloupce, pole zarovnaná dolů (dvouřádkový popisek „Zdroj registrace" je nerozhodí) */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 max-sm:items-end">
            {field('Město', 'city')}
            {sel('Země', 'country', COUNTRY_OPTS)}
            {sel('Skupina ŘP', 'licenseGroup', [{ value: '', label: 'Všechny' }, ...LICENSE_GROUPS])}
            {sel('Zdroj registrace', 'registrationSource', [{ value: '', label: 'Všechny' }, { value: 'app', label: 'Aplikace' }, { value: 'web', label: 'Web' }])}
            {field('Registrace od', 'regFrom', 'date')}
            {field('Registrace do', 'regTo', 'date')}
            {field('Min. rezervací', 'minBookings', 'number')}
            {field('Max. rezervací', 'maxBookings', 'number')}
          </div>
        </div>
      )}
    </>
  )
}
