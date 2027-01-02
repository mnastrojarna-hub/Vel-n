import { useState } from 'react'
import { czk } from '../../lib/format'
import { hasTiers, priceRowTotal } from '../../lib/gearPricing'
import { quote, itemsSum, daysText, INPUT } from './gearShared'

// Živý příklad výpočtu podle aktuálního ceníku: pro každý aktivní komplet
// „zákazník vybere všechny jeho kusy na N dní“ → kolik zaplatí (stejné pravidlo jako DB).
export default function GearExample({ prices }) {
  const [days, setDays] = useState(3)
  const n = Math.min(366, Math.max(1, parseInt(days, 10) || 1))
  const tiers = hasTiers(prices)
  const sets = prices.filter(p => p.kind === 'set' && p.is_active)
  const activeItems = prices.filter(p => p.kind === 'item' && p.is_active)
  // strop kompletem na příkladu: nejmenší komplet bez svého nejlevnějšího kusu
  const small = [...sets].sort((a, b) => (a.includes?.length || 0) - (b.includes?.length || 0))[0]
  const smallItems = activeItems.filter(i => (small?.includes || []).includes(i.key)).sort((a, b) => priceRowTotal(b, n) - priceRowTotal(a, n))
  const capKeys = tiers && smallItems.length > 2 ? smallItems.slice(0, -1).map(i => i.key) : []
  const cap = capKeys.length ? quote(prices, capKeys, n) : null

  return (
    <div className="rounded-lg text-sm" style={{ padding: '10px 12px', background: '#f1faf7', color: '#1a2e22' }}>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <strong>Příklad výpočtu</strong>
        <span>na</span>
        <input type="number" min="1" max="366" value={days} onChange={e => setDays(e.target.value)}
          style={{ ...INPUT, width: 70, padding: '3px 8px', background: '#fff' }} className="max-lg:min-h-[36px]" />
        <span>{daysText(n).split(' ').pop()}:</span>
      </div>
      {sets.length === 0 && activeItems.length === 0 && <div>Ceník je prázdný.</div>}
      <ul className="space-y-1" style={{ margin: 0, paddingLeft: 18 }}>
        {sets.map(s => {
          const keys = (s.includes || []).filter(k => activeItems.some(i => i.key === k))
          const complete = keys.length === (s.includes || []).length
          const q = quote(prices, keys, n)
          const sum = itemsSum(prices, s.includes, n)
          const applied = q.lines.some(l => l.key === s.key)
          return (
            <li key={s.key}>
              <strong>{s.label}</strong>
              {!complete
                ? <span style={{ color: '#b45309' }}> — obsahuje neaktivní nebo smazaný kus, na webu ho nejde složit</span>
                : <>
                    {' '}{daysText(n)} = <strong>{czk(q.total)}</strong>
                    {applied
                      ? <span style={{ color: '#1a8a18' }}> (kusy zvlášť by stály {czk(sum)})</span>
                      : <span style={{ color: '#b45309' }}> — tento komplet se neuplatní, není levnější než jeho kusy ({czk(sum)})</span>}
                  </>}
            </li>
          )
        })}
        {cap?.missing.length > 0 && (
          <li>
            {smallItems.slice(0, -1).map(i => i.label).join(' + ')} {daysText(n)} = <strong>{czk(cap.total)}</strong>
            <span style={{ color: '#1a8a18' }}> (strop — účtuje se {cap.lines[0].label}; {cap.missing.map(k => prices.find(p => p.key === k)?.label || k).join(', ')} jde přidat bez příplatku)</span>
          </li>
        )}
        {activeItems.slice(0, 1).map(i => (
          <li key={i.key}>Jen {String(i.label).toLowerCase()} {daysText(n)} = <strong>{czk(priceRowTotal(i, n))}</strong></li>
        ))}
      </ul>
      <p className="text-xs mt-2" style={{ color: '#6b7a72' }}>
        {tiers ? <>
          Cena za celou výpůjčku = <strong>1. den</strong> + částka za každý <strong>2.–7. den</strong> + částka za každý den <strong>od 8. dne</strong> (od–do včetně).
          Kusy, které komplet obsahuje, nikdy nestojí víc než <strong>komplet za stejný počet dní</strong> — když vyjde levněji, účtuje se komplet, i když zákazník
          jeden kus nemá (ten si může přidat bez příplatku). Při změně termínu nebo kusů se cena spočítá znovu celá a účtuje / vrací se jen rozdíl;
          dřívější objednávky si drží ceny, za které vznikly.
        </> : <>
          Ceny jsou <strong>za den</strong> (cena × počet dní, od–do včetně). Komplet se použije jen tehdy, když zákazník vybere
          <strong> všechny</strong> jeho kusy a komplet je <strong>levnější</strong> než součet těchto kusů; jinak se účtuje po kusech.
        </>}
      </p>
    </div>
  )
}
