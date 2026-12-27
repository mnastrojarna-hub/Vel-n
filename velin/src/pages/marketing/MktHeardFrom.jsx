import { useState, useEffect } from 'react'
import { heardFromSummary } from './mktApi'
import { Muted, czk, num, daysAgo, isoDay } from './mktUi'
import { Fold } from './mktFold'

// „Odkud o nás víte?“ — odpovědi nových zákazníků po první zaplacené rezervaci (web: stránka potvrzení,
// appka: obrazovka po platbě; RPC heard_from_summary nad customer_heard_from). Zachytí i lidi, kteří reklamu
// viděli jinde a přišli jinudy — to přehled „Odkud přišly rezervace“ (kliky) nevidí. Karta se ukáže, až
// databázová část existuje.
const LABEL = { google: 'Google (hledání nebo mapy)', seznam: 'Seznam nebo Mapy.cz', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok',
  youtube: 'YouTube', ai: 'ChatGPT nebo jiná AI', doporuceni: 'Doporučení známého', doslech: 'Z doslechu', nazivo: 'Naživo (pobočka, motorka, akce)',
  poukaz: 'Dárkový poukaz nebo Slevomat', kudyznudy: 'Kudy z nudy', motoweb: 'Motorkářský web nebo fórum', jiny_web: 'Jiný web nebo článek',
  radio: 'Rádio', tisk: 'Noviny, časopis, leták, billboard', jinde: 'Jinde' }
const R = { textAlign: 'right' }

export default function MktHeardFrom({ ctx }) {
  const [days, setDays] = useState(90)
  const [data, setData] = useState(null)
  useEffect(() => {
    let live = true
    heardFromSummary(daysAgo(days), isoDay(new Date())).then(r => { if (live) setData(r.ok && r.data?.success ? r.data : null) })
    return () => { live = false }
  }, [ctx.tick, days])
  if (!data) return null
  const rows = data.rows || [], notes = data.notes || []
  const answers = rows.reduce((a, r) => a + Number(r.answers || 0), 0), revenue = rows.reduce((a, r) => a + Number(r.revenue || 0), 0)
  return (
    <Fold id="measure.heard" title="Odkud o nás zákazníci vědí" defaultOpen
      summary={answers ? `posledních ${days} dní · odpovědí ${num(answers)} z ${num(data.new_customers)} nových zákazníků` : `posledních ${days} dní · zatím žádná odpověď`}
      right={<select className="text-sm" value={days} onChange={e => setDays(Number(e.target.value))}>{[30, 90, 365].map(d => <option key={d} value={d}>posledních {d} dní</option>)}</select>}>
      <Muted>Ptáme se jen nových zákazníků po zaplacení první rezervace, jedním klepnutím. Odpověď zachytí i ty, kdo reklamu viděli jinde a přišli jinudy. Tržba = všechny zaplacené rezervace těchto zákazníků.</Muted>
      {rows.length === 0 ? <div className="mt-2"><Muted>V tomto období zatím nikdo neodpověděl.</Muted></div> : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm" style={{ color: '#1a2e22' }}>
            <thead><tr className="text-xs" style={{ color: '#6b7280', textAlign: 'left' }}><th className="py-1 pr-3">Odpověď</th><th className="py-1 pr-3" style={R}>Zákazníků</th><th className="py-1 pr-3" style={R}>Podíl</th><th className="py-1 pr-3" style={R}>Zaplacených rezervací</th><th className="py-1" style={R}>Tržba</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.source} style={{ borderTop: '1px solid #eef5f1' }}>
                  <td className="py-1 pr-3">{LABEL[r.source] || r.source}</td><td className="py-1 pr-3" style={R}>{num(r.answers)}</td>
                  <td className="py-1 pr-3" style={R}>{answers ? `${Math.round(Number(r.answers) / answers * 100)} %` : '—'}</td>
                  <td className="py-1 pr-3" style={R}>{num(r.bookings)}</td><td className="py-1 font-bold" style={R}>{czk(r.revenue)}</td>
                </tr>
              ))}
              <tr style={{ borderTop: '2px solid #1a2e22' }}><td className="py-1 font-extrabold">Celkem</td><td className="py-1 font-extrabold" style={R}>{num(answers)}</td><td /><td /><td className="py-1 font-extrabold" style={R}>{czk(revenue)}</td></tr>
            </tbody>
          </table>
        </div>
      )}
      {notes.length > 0 && <div className="mt-2 text-sm" style={{ color: '#1a2e22', overflowWrap: 'anywhere' }}><b>Co lidé napsali u „Jinde“:</b> {notes.join(' · ')}</div>}
    </Fold>
  )
}
