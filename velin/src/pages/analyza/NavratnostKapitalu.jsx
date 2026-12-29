// Návratnost: kolik z pořizovací ceny motorka vydělala na tržbách (doklady) za období. Hrubé číslo — náklady se neodečítají.
// Roční tempo = tržba za dny, kdy motorka v období opravdu byla ve flotile, přepočtená na rok; pod měsíc dat se neukáže.
import { czk, num, pct } from '../../lib/format'
import { MIN_EXPOSURE_DAYS } from '../../lib/branchFleet'
import { DataTable, Bar100, Tiles } from './analyzaUi'

const kc = v => czk(v, { round: true })
const COLUMNS = [
  { label: 'Motorka', key: 'model', str: true },
  { label: 'Značka', key: 'brand', str: true, cell: m => m.brand || '—' },
  { label: 'Pobočka', key: 'branchName', str: true },
  { label: 'Pořizovací cena', key: 'price', cell: m => kc(m.price) },
  { label: 'Tržba za období', key: 'revenue', cell: m => kc(m.revenue) },
  { label: 'Návratnost', key: 'back', cell: m => <Bar100 ratio={m.back} text={pct(m.back, 1)} />, title: 'Tržba za období ÷ pořizovací cena' },
  { label: 'Roční tempo (odhad)', key: 'yearly', cell: m => (m.yearly == null ? '—' : `${pct(m.yearly, 1)} za rok`) },
  { label: 'Doplacení (odhad)', key: 'months', cell: m => (m.back >= 1 ? <b style={{ color: '#16a34a' }}>Splaceno</b> : m.months == null ? '—' : `asi ${num(Math.ceil(m.months), 0)} měs.`) },
]

export default function NavratnostKapitalu({ rows: motos }) {
  const rows = motos.filter(m => Number(m.purchase_price) > 0).map(m => {
    const price = Number(m.purchase_price), days = m.u?.motoDays || 0
    const perYear = days >= MIN_EXPOSURE_DAYS ? m.revenue / days * 365 : null
    const left = Math.max(0, price - m.revenue)
    return { ...m, price, back: m.revenue / price, yearly: perYear == null ? null : perYear / price, months: left === 0 ? 0 : perYear > 0 ? left / (perYear / 12) : null }
  })
  const missing = motos.length - rows.length, capital = rows.reduce((s, m) => s + m.price, 0), revenue = rows.reduce((s, m) => s + m.revenue, 0)
  return (
    <DataTable title="Návratnost pořizovací ceny" columns={COLUMNS} rows={rows} sort={{ key: 'back', dir: 'desc' }}
      empty="Žádná motorka nemá vyplněnou pořizovací cenu — doplňte ji v detailu motorky (Flotila)."
      hint={<>Hrubá návratnost: tržba motorky za zvolené období ÷ pořizovací cena, bez odečtení nákladů. Roční tempo a doplacení jsou odhad z dosavadního tempa (nejméně {MIN_EXPOSURE_DAYS} dní ve flotile, jinak „—“).
        {missing > 0 && ` Bez pořizovací ceny (nejsou v tabulce): ${missing}.`}</>}>
      {rows.length > 0 && (
        <Tiles className="mt-3" items={[
          { label: 'Pořizovací cena celkem', value: kc(capital), sub: `${rows.length} motorek s cenou` },
          { label: 'Jejich tržba za období', value: kc(revenue) },
          { label: 'Návratnost celkem', value: pct(capital ? revenue / capital : null, 1) },
          { label: 'Už splacené', value: `${rows.filter(m => m.back >= 1).length} z ${rows.length}`, sub: 'tržba za období ≥ cena' },
        ]} />
      )}
    </DataTable>
  )
}
