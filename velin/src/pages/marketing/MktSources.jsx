import { useState, useEffect } from 'react'
import { sourcesSummary } from './mktApi'
import { Muted, czk, num, daysAgo, isoDay } from './mktUi'
import { Fold } from './mktFold'

// Odkud přišly rezervace — bez cookies (RPC mkt_sources_summary nad mkt_booking_sources). Web k rezervaci
// zapíše návštěvu téhož dne, která ji přivedla (označení kampaně z adresy odkazu). Jen přehled pro majitele,
// Googlu se z toho nic neposílá. Karta se ukáže, až databázová část existuje.
const SOURCE = { google: 'Google', seznam: 'Seznam', facebook: 'Facebook', instagram: 'Instagram', search: 'vyhledávač (neplacené)', social: 'sociální sítě',
  direct: 'přímo (napsaná adresa)', internal: 'přímo (napsaná adresa)', referral: 'odkaz z jiného webu', ai: 'umělá inteligence', app: 'rezervace v aplikaci', unknown: 'nezjištěno' }
const MEDIUM = { cpc: 'placená reklama', paid: 'placená reklama', email: 'e-mail' }

export default function MktSources({ ctx }) {
  const [days, setDays] = useState(30)
  const [rows, setRows] = useState(null)
  useEffect(() => {
    let live = true
    sourcesSummary(daysAgo(days), isoDay(new Date())).then(r => { if (live) setRows(r.ok ? r.data?.rows || [] : null) })
    return () => { live = false }
  }, [ctx.tick, days])
  if (!rows) return null
  const total = rows.reduce((a, r) => a + Number(r.revenue || 0), 0)
  const label = (r) => `${SOURCE[r.source] || r.source}${r.medium ? ` — ${MEDIUM[r.medium] || r.medium}` : ''}`
  return (
    <Fold id="measure.sources" title="Odkud přišly rezervace" defaultOpen summary={rows.length ? `posledních ${days} dní · tržba ${czk(total)} · zdrojů ${rows.length}` : `posledních ${days} dní · žádná rezervace`}
      right={<select className="text-sm" value={days} onChange={e => setDays(Number(e.target.value))}>{[7, 30, 90, 365].map(d => <option key={d} value={d}>posledních {d} dní</option>)}</select>}>
      <Muted>Počítá se bez cookies, u všech návštěvníků: podle odkazu, kterým člověk ten den na web přišel. Klik z dřívějšího dne se nepřiřadí — takové rezervace jsou v řádku „přímo“ nebo „nezjištěno“.</Muted>
      {rows.length === 0 ? <div className="mt-2"><Muted>V tomto období žádná rezervace.</Muted></div> : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm" style={{ color: '#1a2e22' }}>
            <thead><tr className="text-xs" style={{ color: '#6b7280', textAlign: 'left' }}><th className="py-1 pr-3">Zdroj</th><th className="py-1 pr-3">Kampaň</th><th className="py-1 pr-3" style={{ textAlign: 'right' }}>Rezervací</th><th className="py-1 pr-3" style={{ textAlign: 'right' }}>Zaplacených</th><th className="py-1" style={{ textAlign: 'right' }}>Tržba</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} style={{ borderTop: '1px solid #eef5f1' }}>
                  <td className="py-1 pr-3">{label(r)}</td><td className="py-1 pr-3">{r.campaign_name || r.campaign || '—'}</td>
                  <td className="py-1 pr-3" style={{ textAlign: 'right' }}>{num(r.bookings)}</td><td className="py-1 pr-3" style={{ textAlign: 'right' }}>{num(r.paid)}</td>
                  <td className="py-1 font-bold" style={{ textAlign: 'right' }}>{czk(r.revenue)}</td>
                </tr>
              ))}
              <tr style={{ borderTop: '2px solid #1a2e22' }}><td className="py-1 font-extrabold" colSpan={4}>Celkem</td><td className="py-1 font-extrabold" style={{ textAlign: 'right' }}>{czk(total)}</td></tr>
            </tbody>
          </table>
        </div>
      )}
    </Fold>
  )
}
