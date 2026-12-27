import { useState, useEffect } from 'react'
import { sourcesAds } from './mktApi'
import { Muted, czk, num, daysAgo, isoDay } from './mktUi'
import { Fold } from './mktFold'

// Který banner přivedl rezervace — RPC mkt_sources_ads: rezervace podle označení reklamy v odkazu
// (utm_content = název reklamy, bez cookies) a útrata po reklamách z reklamního systému (mkt_ad_snapshots,
// level „ad“). Jen přehled pro majitele. Karta se ukáže, až databázová část existuje a je co ukázat.
const R = { textAlign: 'right' }
const signed = (v) => `${v >= 0 ? '+' : '−'}${czk(Math.abs(v))}`

export default function MktSourcesAds({ ctx }) {
  const [days, setDays] = useState(30)
  const [rows, setRows] = useState(null)
  useEffect(() => {
    let live = true
    sourcesAds(daysAgo(days), isoDay(new Date())).then(r => { if (live) setRows(r.ok ? r.data?.rows || [] : null) })
    return () => { live = false }
  }, [ctx.tick, days])
  if (!rows || (!rows.length && days === 30)) return null
  const sum = (k) => rows.reduce((a, r) => a + Number(r[k] || 0), 0)
  return (
    <Fold id="measure.sources_ads" title="Který banner přivedl rezervace"
      summary={`posledních ${days} dní · bannerů ${rows.length} · tržba ${czk(sum('revenue'))} · útrata ${czk(sum('spend'))}`}
      right={<select className="text-sm" value={days} onChange={e => setDays(Number(e.target.value))}>{[7, 30, 90, 365].map(x => <option key={x} value={x}>posledních {x} dní</option>)}</select>}>
      <Muted>Počítá se stejně jako „Odkud přišly rezervace“: podle odkazu, kterým člověk ten den na web přišel. Odkaz z reklamy nese název banneru.</Muted>
      {rows.length === 0 ? <div className="mt-2"><Muted>V tomto období žádná data.</Muted></div> : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm" style={{ color: '#1a2e22' }}>
            <thead><tr className="text-xs" style={{ color: '#6b7280', textAlign: 'left' }}><th className="py-1 pr-3">Banner</th><th className="py-1 pr-3">Kampaň</th><th className="py-1 pr-3" style={R}>Kliků</th>
              <th className="py-1 pr-3" style={R}>Rezervací</th><th className="py-1 pr-3" style={R}>Zaplacených</th><th className="py-1 pr-3" style={R}>Tržba</th><th className="py-1 pr-3" style={R}>Útrata</th><th className="py-1" style={R}>Výsledek</th></tr></thead>
            <tbody>
              {rows.map((r, i) => {
                const res = r.spend == null ? null : Number(r.revenue || 0) - Number(r.spend)
                return (
                  <tr key={i} style={{ borderTop: '1px solid #eef5f1' }}>
                    <td className="py-1 pr-3 font-bold">{r.ad}</td><td className="py-1 pr-3">{r.campaign_name || r.campaign || '—'}</td>
                    <td className="py-1 pr-3" style={R}>{r.clicks == null ? '—' : num(r.clicks)}</td><td className="py-1 pr-3" style={R}>{num(r.bookings)}</td><td className="py-1 pr-3" style={R}>{num(r.paid)}</td>
                    <td className="py-1 pr-3 font-bold" style={R}>{czk(r.revenue)}</td><td className="py-1 pr-3" style={R}>{r.spend == null ? '—' : czk(r.spend)}</td>
                    <td className="py-1 font-bold" style={res == null ? R : { ...R, color: res >= 0 ? '#15803d' : '#b91c1c' }}>{res == null ? '—' : signed(res)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="mt-2"><Muted>Kdo banner viděl a rezervoval až jiný den nebo jinou cestou, se mu nepřičte — skutečný výsledek je proto stejný nebo lepší.</Muted></div>
        </div>
      )}
    </Fold>
  )
}
