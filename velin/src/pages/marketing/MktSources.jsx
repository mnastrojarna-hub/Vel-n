import { useState, useEffect } from 'react'
import { sourcesSummary, campaignSpend, listAdAccounts } from './mktApi'
import { spendByCampaign, withSpend, adTotals } from './mktSourcesCalc'
import { Muted, czk, num, daysAgo, isoDay } from './mktUi'
import { Fold } from './mktFold'

// Odkud přišly rezervace — bez cookies (RPC mkt_sources_summary nad mkt_booking_sources). Web k rezervaci
// zapíše návštěvu téhož dne, která ji přivedla (označení kampaně z adresy odkazu). U placených kampaní se
// k tržbě přidá útrata z reklamního systému (mkt_ad_snapshots) a výsledek = tržba − útrata. Jen přehled pro
// majitele, reklamním systémům se z toho nic neposílá. Karta se ukáže, až databázová část existuje.
const SOURCE = { google: 'Google', seznam: 'Seznam', facebook: 'Facebook', instagram: 'Instagram', meta: 'Facebook a Instagram', search: 'vyhledávač (neplacené)', social: 'sociální sítě',
  direct: 'přímo (napsaná adresa)', internal: 'přímo (napsaná adresa)', referral: 'odkaz z jiného webu', ai: 'umělá inteligence', app: 'rezervace v aplikaci', unknown: 'nezjištěno' }
const MEDIUM = { cpc: 'placená reklama', paid: 'placená reklama', email: 'e-mail' }
const R = { textAlign: 'right' }
const signed = (v) => `${v >= 0 ? '+' : '−'}${czk(Math.abs(v))}`
const tone = (v) => ({ ...R, color: v >= 0 ? '#15803d' : '#b91c1c' })

export default function MktSources({ ctx }) {
  const [days, setDays] = useState(30)
  const [d, setD] = useState(null)
  useEffect(() => {
    let live = true
    const from = daysAgo(days), to = isoDay(new Date())
    Promise.all([sourcesSummary(from, to), campaignSpend(from, to), listAdAccounts()]).then(([r, s, a]) => {
      if (live) setD(r.ok ? { rows: r.data?.rows || [], by: spendByCampaign(s.ok ? s.data : [], a.ok ? a.data : []) } : null)
    })
    return () => { live = false }
  }, [ctx.tick, days])
  if (!d) return null
  const rows = withSpend(d.rows, d.by), spent = d.by.size > 0, ads = adTotals(rows)
  const total = rows.reduce((a, r) => a + Number(r.revenue || 0), 0)
  const label = (r) => `${SOURCE[r.source] || r.source}${r.medium ? ` — ${MEDIUM[r.medium] || r.medium}` : ''}`
  return (
    <Fold id="measure.sources" title="Odkud přišly rezervace" defaultOpen
      summary={rows.length ? `posledních ${days} dní · tržba ${czk(total)}${spent ? ` · reklama: útrata ${czk(ads.spend)}, výsledek ${signed(ads.result)}` : ` · zdrojů ${rows.length}`}` : `posledních ${days} dní · žádná rezervace`}
      right={<select className="text-sm" value={days} onChange={e => setDays(Number(e.target.value))}>{[7, 30, 90, 365].map(x => <option key={x} value={x}>posledních {x} dní</option>)}</select>}>
      <Muted>Počítá se bez cookies, u všech návštěvníků: podle odkazu, kterým člověk ten den na web přišel. Klik z dřívějšího dne se nepřiřadí — takové rezervace jsou v řádku „přímo“ nebo „nezjištěno“.</Muted>
      {rows.length === 0 ? <div className="mt-2"><Muted>V tomto období žádná rezervace.</Muted></div> : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm" style={{ color: '#1a2e22' }}>
            <thead><tr className="text-xs" style={{ color: '#6b7280', textAlign: 'left' }}><th className="py-1 pr-3">Zdroj</th><th className="py-1 pr-3">Kampaň</th><th className="py-1 pr-3" style={R}>Rezervací</th><th className="py-1 pr-3" style={R}>Zaplacených</th>
              <th className={spent ? 'py-1 pr-3' : 'py-1'} style={R}>Tržba</th>{spent && <><th className="py-1 pr-3" style={R}>Útrata</th><th className="py-1" style={R}>Výsledek</th></>}</tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} style={{ borderTop: '1px solid #eef5f1' }}>
                  <td className="py-1 pr-3">{label(r)}</td><td className="py-1 pr-3">{r.campaign_name || r.campaign || '—'}</td>
                  <td className="py-1 pr-3" style={R}>{num(r.bookings)}</td><td className="py-1 pr-3" style={R}>{num(r.paid)}</td>
                  <td className={spent ? 'py-1 pr-3 font-bold' : 'py-1 font-bold'} style={R}>{czk(r.revenue)}</td>
                  {spent && <><td className="py-1 pr-3" style={R}>{r.spend == null ? '—' : czk(r.spend)}</td>
                    <td className="py-1 font-bold" style={r.spend == null ? R : tone(r.revenue - r.spend)}>{r.spend == null ? '—' : signed(r.revenue - r.spend)}</td></>}
                </tr>
              ))}
              <tr style={{ borderTop: '2px solid #1a2e22' }}><td className="py-1 font-extrabold" colSpan={4}>Celkem</td><td className={spent ? 'py-1 pr-3 font-extrabold' : 'py-1 font-extrabold'} style={R}>{czk(total)}</td>
                {spent && <><td className="py-1 pr-3 font-extrabold" style={R}>{czk(ads.spend)}</td><td /></>}</tr>
              {spent && <tr><td className="py-1 font-extrabold" colSpan={4}>Placená reklama celkem</td><td className="py-1 pr-3 font-extrabold" style={R}>{czk(ads.revenue)}</td>
                <td className="py-1 pr-3 font-extrabold" style={R}>{czk(ads.spend)}</td><td className="py-1 font-extrabold" style={tone(ads.result)}>{signed(ads.result)}</td></tr>}
            </tbody>
          </table>
          {spent && <div className="mt-2"><Muted>Útrata = co reklamní systém za období naúčtoval. Výsledek = tržba ze zaplacených rezervací mínus útrata. Kdo reklamu viděl a rezervoval až jiný den nebo jinou cestou, se kampani nepřičte — skutečný výsledek kampaně je proto stejný nebo lepší.</Muted></div>}
        </div>
      )}
    </Fold>
  )
}
