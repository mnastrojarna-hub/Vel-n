import { fmtDT, fmtKc } from './subscriptionFormat'

// Detail předplatného: slevový kód / dárkový poukaz uplatněný při koupi (sloupce subscriptions.discount_* — jen
// když je databáze má a předplatné kód nese). Sleva platí na první období; u měsíční platby je rozpis po splátkách.
const KIND = { voucher: 'dárkový poukaz', promo_code: 'slevový kód' }

/** Rozpis splátek se slevou: stejné částky po sobě na jeden zápis („3.–12. splátka 4 990 Kč“). */
export function scheduleText(sch) {
  const a = Array.isArray(sch) ? sch : []
  const out = []
  for (let i = 0; i < a.length;) {
    let j = i
    while (j + 1 < a.length && Number(a[j + 1].amount) === Number(a[i].amount)) j++
    out.push(`${i === j ? `${a[i].seq}.` : `${a[i].seq}.–${a[j].seq}.`} splátka ${fmtKc(a[i].amount)}`)
    i = j + 1
  }
  return out.join(' · ')
}

export default function SubDiscount({ s }) {
  const codes = Array.isArray(s?.discount_codes) ? s.discount_codes : []
  if (!codes.length) return null
  const sch = Array.isArray(s.discount_schedule) ? s.discount_schedule : []
  const year = Number(s.discount_period_no || 1)
  const over = s.status !== 'pending' && Number(s.period_no || 1) > year
  const ended = sch.some(e => e && e.ended)
  return (
    <div className="rounded-btn text-sm" style={{ padding: '10px 12px', background: '#f1faf7', color: '#1a2e22' }} data-sub-discount>
      <div className="text-xs font-extrabold uppercase tracking-wide mb-1">Sleva při koupi</div>
      {codes.map(c => (
        <div key={c.code}>
          <span className="font-mono font-bold">{c.code}</span> — {KIND[c.kind] || 'slevový kód'}
          {c.discount_type === 'percent' ? ` ${Number(c.value)} %` : ''}: <strong>−{fmtKc(c.amount)}</strong>
        </div>
      ))}
      <div>Sleva celkem <strong>{fmtKc(s.discount_total)}</strong> na {year}. rok
        {over ? ' — to už skončilo, teď se platí běžná cena.' : ended ? ' — zbývající sleva zanikla přechodem na vyšší tarif.' : '.'}</div>
      {s.billing === 'monthly' && sch.length > 0 && !over && <div>Splátky: {scheduleText(sch)}</div>}
      <div style={{ color: '#475569' }}>{s.discount_consumed_at ? `Použití kódu zapsáno ${fmtDT(s.discount_consumed_at)}.` : 'Použití kódu se zapíše při zaplacení.'}</div>
    </div>
  )
}
