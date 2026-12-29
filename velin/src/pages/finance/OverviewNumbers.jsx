import Card from '../../components/ui/Card'
import { MiniStat } from '../financeHelpers'
import { czk } from '../../lib/format'
import { INVOICE_TYPES } from './invoiceLabels'
import { REFUND_CATEGORY } from './financeData'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts'

const H = ({ children, note }) => (
  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
    <h3 className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>{children}</h3>
    {note && <span className="text-sm" style={{ color: '#6b7280' }}>{note}</span>}
  </div>
)
const Hint = ({ children }) => <p className="text-sm mt-3" style={{ color: '#6b7280' }}>{children}</p>
const kc = (v) => czk(v)

const PARTS = [
  ['moto', 'Pronájem motorek', '#059669'], ['gear', 'Výbava (samostatně)', '#0e7490'], ['eshop', 'E-shop', '#7c3aed'],
  ['vouchers', 'Dárkové poukazy', '#b45309'], ['subscriptions', 'Předplatné', '#2563eb'],
]
/** Z čeho se tržba skládá — řádky dají dohromady přesně částku na kartě Tržby. */
export function RevenueParts({ parts, range }) {
  if (!parts) return null
  const rows = [...PARTS, ...(Math.abs(parts.other) >= 0.005 ? [['other', 'Ostatní (doklad bez rezervace i objednávky)', '#6b7280']] : [])]
  const max = Math.max(1, ...rows.map(([k]) => Math.abs(parts[k])), Math.abs(parts.credit))
  const Row = ({ label, value, color }) => (
    <div className="flex items-center gap-3 py-1.5">
      <span className="text-sm font-bold w-[44%] sm:w-52 shrink-0" style={{ color: '#1a2e22' }}>{label}</span>
      <span className="flex-1 min-w-0 max-sm:hidden" aria-hidden="true"><span className="block rounded-full" style={{ height: 8, width: `${Math.max(value ? 1 : 0, Math.abs(value) / max * 100)}%`, background: color }} /></span>
      <span className="text-sm font-extrabold text-right whitespace-nowrap max-sm:flex-1" style={{ color: value < 0 ? '#dc2626' : '#0f1a14', minWidth: 110 }}>{kc(value)}</span>
    </div>
  )
  return (
    <Card className="mb-5">
      <H note={range.label}>Z čeho se tržba skládá</H>
      {rows.map(([k, label, color]) => <Row key={k} label={label} value={parts[k]} color={color} />)}
      <Row label={`Dobropisy (${parts.creditCount}×)`} value={parts.credit} color="#dc2626" />
      <div className="flex items-center gap-3 pt-2 mt-1" style={{ borderTop: '2px solid #d4e8e0' }}>
        <span className="text-sm font-extrabold flex-1" style={{ color: '#1a2e22' }}>Tržba celkem</span>
        <span className="text-base font-extrabold" style={{ color: '#1a8a18' }}>{kc(parts.total)}</span>
      </div>
    </Card>
  )
}

const TYPE_ORDER = ['advance', 'payment_receipt', 'final', 'issued', 'shop_proforma', 'shop_final', 'credit_note', 'received']
export function DocTypes({ docTypes, discounts, range }) {
  if (!docTypes) return null
  const always = ['advance', 'payment_receipt', 'final', 'shop_proforma', 'shop_final', 'credit_note']
  return (
    <Card className="mb-5">
      <H note={range.label}>Doklady podle druhu</H>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {TYPE_ORDER.filter(k => docTypes[k] || always.includes(k)).map(k => {
          const d = docTypes[k] || { sum: 0, count: 0 }
          return <MiniStat key={k} label={`${INVOICE_TYPES[k].label} · ${d.count}×`} value={kc(d.sum)} color={INVOICE_TYPES[k].color} />
        })}
        <MiniStat label="Slevy z kódů" value={kc(discounts)} color="#b45309" />
      </div>
      <Hint>Do tržby se počítají doklady k platbě, konečné faktury, e-shop a dobropisy. Zálohové faktury jsou jen výzvy k platbě a u e-shopu se doklad k platbě a konečná faktura téže objednávky počítají jednou — proto součet tohoto rámečku tržbu nedá. Slevy z kódů jsou v cenách už odečtené.</Hint>
    </Card>
  )
}

const CATEGORY = {
  [REFUND_CATEGORY]: 'Vrácené platby (dobropisy)', odpisy: 'Odpisy majetku', dlouhodoby_majetek: 'Nákup dlouhodobého majetku', kratkodoby_majetek: 'Nákup krátkodobého majetku',
  phm: 'PHM', servis_opravy: 'Servis a opravy', servis: 'Servis', energie: 'Energie', telekomunikace: 'Telekomunikace', marketing: 'Marketing', kancelar: 'Kancelář', mzdy: 'Mzdy',
  dane_odvody: 'Daně a odvody', ostatni_naklady: 'Ostatní náklady', material: 'Materiál', zbozi: 'Zboží', zbozi_eshop: 'Zboží (e-shop)', drobna_rezie: 'Drobná režie', sluzba: 'Služby', provoz: 'Provoz',
}
export const categoryLabel = (c) => CATEGORY[c] || (c ? c.charAt(0).toUpperCase() + c.slice(1).replace(/_/g, ' ') : 'Bez kategorie')

/** Co je ve výdajích a jak vznikl zisk (počítá se stejně jako dřív — jen je vidět z čeho). */
export function ExpenseParts({ expenses, range }) {
  if (!expenses) return null
  return (
    <Card className="mb-5">
      <H note={range.label}>Co je ve výdajích</H>
      {expenses.categories.length === 0 && <div className="text-sm" style={{ color: '#6b7280' }}>V tomto období není zapsaný žádný výdaj.</div>}
      {expenses.categories.map(([c, v]) => (
        <div key={c} className="flex justify-between gap-3 py-1 text-sm" style={{ borderBottom: '1px solid #eef5f1' }}>
          <span className="font-bold" style={{ color: '#1a2e22' }}>{categoryLabel(c)}</span><span className="font-extrabold whitespace-nowrap">{kc(v)}</span>
        </div>
      ))}
      <Hint>Výdaje = účetní záznamy typu „výdaj“: schválené přijaté doklady, zaplacené závazky, nákup a odpisy majetku, vrácené platby a ručně zapsané výdaje. Doklad, který ještě není zapsaný v účetnictví, tu chybí. Zisk = tržby − výdaje; není to účetní ani daňový výsledek.</Hint>
      {expenses.refunds > 0 && <Hint>Pozor: vrácené platby ({kc(expenses.refunds)}) snižují tržby (dobropisem) a zároveň jsou i ve výdajích, takže zisk vychází o tuto částku nižší, než doopravdy je.</Hint>}
    </Card>
  )
}

const axis = { fontSize: 10, fontWeight: 700, fill: '#1a2e22' }
export function MonthChart({ chart }) {
  if (!chart.length) return null
  return (
    <Card className="mb-5">
      <H note="posledních 12 měsíců, nezávisle na zvoleném období">Tržby a výdaje po měsících</H>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={chart} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e0ede7" vertical={false} />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} interval={0} />
          <YAxis tickFormatter={v => (v >= 1e6 ? `${(v / 1e6).toLocaleString('cs-CZ')} mil.` : v >= 1000 ? `${Math.round(v / 1000)} tis.` : v)} tick={axis} axisLine={false} tickLine={false} width={52} />
          <Tooltip cursor={{ fill: '#f1faf7' }} formatter={v => kc(v)} contentStyle={{ borderRadius: 12, border: '1px solid #d4e8e0', fontSize: 12, fontWeight: 700 }} />
          <Legend wrapperStyle={{ fontSize: 11, fontWeight: 700 }} />
          <Bar dataKey="revenue" name="Tržby" fill="#3dba3a" radius={[5, 5, 0, 0]} maxBarSize={22} />
          <Bar dataKey="expense" name="Výdaje" fill="#f87171" radius={[5, 5, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </Card>
  )
}
