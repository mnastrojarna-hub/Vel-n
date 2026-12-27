import { useState, useEffect } from 'react'
import { ResponsiveContainer, ComposedChart, BarChart, Bar, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { listFacts, listWeather, enqueue, kickWorker } from './mktApi'
import { Spinner, Notice, H, Muted, errText, czk, num, dayShort, daysAgo } from './mktUi'
import { Fold, Group } from './mktFold'
import MktConversions from './MktConversions'
import MktMetaConversions from './MktMetaConversions'
import MktSources from './MktSources'
import MktSourcesAds from './MktSourcesAds'
import MktSourcesExport from './MktSourcesExport'
import MktHeardFrom from './MktHeardFrom'

// Měření: skutečné zaplacené rezervace proti očekávání (stejné dny v týdnu + loňská sezóna), návštěvnost podle
// zdroje, útrata za reklamu a počasí. Data počítá pracovník jednou denně (mkt_daily_facts).
const RANGES = [[30, '30 dní'], [90, '3 měsíce'], [365, 'Rok']]
const SRC = { paid: 'reklama', search: 'vyhledávače', social: 'sociální sítě', direct: 'přímo', referral: 'odkazy', email: 'e-mail', ai: 'AI asistenti', other: 'ostatní' }
const GREEN = '#1a8a18', BAND = '#e5e7eb', MID = '#6b7280'
const axis = { fontSize: 11, fill: '#6b7280' }

function Tip({ active, payload, weather }) {
  if (!active || !payload?.length) return null
  const r = payload[0].payload, w = weather.get(r.day)
  return (
    <div className="rounded-card text-xs" style={{ background: '#fff', border: '1px solid #d4e8e0', padding: 10, color: '#1a2e22' }}>
      <b>{dayShort(r.day)}</b>
      <div>Zaplacené rezervace: <b>{r.bookings_paid}</b>{r.expected != null && ` (očekáváno ${num(r.expected, 1)}, běžně ${num(r.expected_low, 1)}–${num(r.expected_high, 1)})`}</div>
      <div>Tržba: {czk(r.revenue_czk)} · noví zákazníci: {r.new_customers}</div>
      <div>Návštěvníci webu: {num(r.visits)} · reklama: {czk(r.ad_cost_czk)}</div>
      {w && <div>Počasí: {num(w.tmax)} °C, srážky {num(w.precip_mm, 1)} mm</div>}
    </div>
  )
}
const Tile = ({ label, value, sub }) => (
  <div className="rounded-card p-3" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
    <div className="text-xs" style={{ color: '#6b7280' }}>{label}</div><div className="text-lg font-extrabold" style={{ color: '#0f1a14' }}>{value}</div>
    {sub && <div className="text-xs" style={{ color: '#6b7280' }}>{sub}</div>}
  </div>
)

export default function MktMeasure({ ctx }) {
  const [days, setDays] = useState(30)
  const [rows, setRows] = useState(null)
  const [weather, setWeather] = useState(new Map())
  const [msg, setMsg] = useState(null)
  useEffect(() => {
    let alive = true
    Promise.all([listFacts(daysAgo(days)), listWeather(daysAgo(days))]).then(([f, w]) => {
      if (!alive) return
      if (!f.ok) setMsg({ bad: true, t: errText(f) })
      setRows((f.data || []).map(r => ({ ...r, bookings_paid: Number(r.bookings_paid), ad_cost_czk: Number(r.ad_cost_czk),
        band: r.expected_low == null ? null : [Number(r.expected_low), Number(r.expected_high)], expected: r.expected == null ? null : Number(r.expected) })))
      setWeather(new Map((w.data || []).map(x => [x.day, x])))
    })
    return () => { alive = false }
  }, [days, ctx.tick])
  if (!rows) return <Spinner />

  const sum = (k) => rows.reduce((a, r) => a + Number(r[k] || 0), 0)
  const withExp = rows.filter(r => r.expected != null)
  const got = withExp.reduce((a, r) => a + r.bookings_paid, 0), exp = withExp.reduce((a, r) => a + r.expected, 0)
  const cost = sum('ad_cost_czk'), revenue = sum('revenue_czk')
  const src = {}
  rows.forEach(r => Object.entries(r.visits_by || {}).forEach(([k, v]) => { src[k] = (src[k] || 0) + Number(v) }))
  const srcTotal = Object.values(src).reduce((a, b) => a + b, 0)
  const topSrc = Object.entries(src).sort((a, b) => b[1] - a[1])[0]?.[0]

  async function compute() {
    setMsg(null)
    const r = await enqueue('measure')
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    kickWorker(); setMsg({ t: 'Přepočet je zařazený — proběhne, jakmile se spustí pracovník (GitHub ho spouští sám, někdy se zpožděním).' })
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex gap-1.5 flex-wrap items-center">
        {RANGES.map(([n, l]) => <button key={n} onClick={() => setDays(n)} className="rounded-btn text-xs font-extrabold uppercase tracking-wide cursor-pointer" style={{ padding: '6px 12px', border: 'none', background: days === n ? '#1a2e22' : '#f1faf7', color: days === n ? '#fff' : '#1a2e22' }}>{l}</button>)}
        <Button small onClick={compute} disabled={!ctx.masterOn}>Přepočítat</Button>
      </div>
      {msg && <Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice>}
      {!rows.length ? <Card><Muted>Zatím nejsou spočítaná žádná data. Po zapnutí Marketingu se počítají každý den sama.</Muted></Card> : (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Tile label="Zaplacené rezervace" value={num(sum('bookings_paid'))} sub={exp > 0 ? `očekáváno ${num(exp, 0)} (${got >= exp ? '+' : ''}${num((got / exp - 1) * 100)} %)` : undefined} />
            <Tile label="Tržba z rezervací" value={czk(revenue)} sub={`${num(sum('new_customers'))} nových zákazníků`} />
            <Tile label="Útrata za reklamu" value={czk(cost)} sub={cost > 0 && revenue > 0 ? `${num((cost / revenue) * 100, 1)} % z tržby` : undefined} />
            <Tile label="Návštěvníci webu" value={num(sum('visits'))} sub="součet denních návštěvníků" />
          </div>
          <Card>
            <H right={<div className="flex gap-3 text-xs flex-wrap" style={{ color: '#4b5563' }}>
              <span><span style={{ display: 'inline-block', width: 14, height: 3, background: GREEN, verticalAlign: 'middle' }} /> skutečnost</span>
              <span><span style={{ display: 'inline-block', width: 14, borderTop: `2px dashed ${MID}`, verticalAlign: 'middle' }} /> očekávání</span>
              <span><span style={{ display: 'inline-block', width: 14, height: 10, background: BAND, verticalAlign: 'middle' }} /> běžné rozmezí</span>
            </div>}>Zaplacené rezervace za den</H>
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={rows} margin={{ top: 5, right: 8, bottom: 0, left: -18 }}>
                <CartesianGrid vertical={false} stroke="#eef5f1" />
                <XAxis dataKey="day" tickFormatter={dayShort} tick={axis} tickLine={false} axisLine={{ stroke: '#d4e8e0' }} minTickGap={28} />
                <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
                <Tooltip content={<Tip weather={weather} />} />
                <Area dataKey="band" stroke="none" fill={BAND} fillOpacity={0.8} isAnimationActive={false} activeDot={false} />
                <Line dataKey="expected" stroke={MID} strokeWidth={2} strokeDasharray="4 4" dot={false} activeDot={false} isAnimationActive={false} />
                <Line dataKey="bookings_paid" stroke={GREEN} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
            <Muted>Očekávání vychází ze stejných dnů v týdnu za posledních 8 týdnů a z loňské sezóny. Když skutečnost dlouhodobě leží nad rozmezím, něco funguje — i když to reklamní systém nezměřil.</Muted>
          </Card>
          <Group all>Podrobnosti</Group>
          <MktSources ctx={ctx} />
          <MktSourcesAds ctx={ctx} />
          <MktHeardFrom ctx={ctx} />
          <MktSourcesExport ctx={ctx} />
          {cost > 0 && (
            <Fold id="measure.cost" title="Útrata za reklamu za den" summary={`celkem ${czk(cost)} za zvolené období`}>
              <ResponsiveContainer width="100%" height={160}>
                <BarChart data={rows} margin={{ top: 5, right: 8, bottom: 0, left: -8 }}>
                  <CartesianGrid vertical={false} stroke="#eef5f1" />
                  <XAxis dataKey="day" tickFormatter={dayShort} tick={axis} tickLine={false} axisLine={{ stroke: '#d4e8e0' }} minTickGap={28} />
                  <YAxis tick={axis} tickLine={false} axisLine={false} />
                  <Tooltip content={<Tip weather={weather} />} cursor={{ fill: '#f1faf7' }} />
                  <Bar dataKey="ad_cost_czk" fill={GREEN} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </Fold>
          )}
          {srcTotal > 0 && (
            <Fold id="measure.visits" title="Odkud přišli návštěvníci webu" summary={`${num(srcTotal)} návštěv · nejvíc ${SRC[topSrc] || topSrc}`}>
              {Object.entries(src).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                <div key={k} className="flex items-center gap-3 py-1 text-sm">
                  <div style={{ width: 120 }}>{SRC[k] || k}</div>
                  <div className="flex-1" style={{ height: 10 }}><div style={{ width: `${Math.max(1, (v / srcTotal) * 100)}%`, height: '100%', background: GREEN, borderRadius: '0 4px 4px 0' }} /></div>
                  <div style={{ width: 110, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{num(v)} ({num((v / srcTotal) * 100)} %)</div>
                </div>
              ))}
            </Fold>
          )}
          <Fold id="measure.days" title="Jednotlivé dny" summary={`${rows.length} dní · tabulka den po dni`}>
            <div className="overflow-x-auto"><table className="w-full text-xs" style={{ borderCollapse: 'collapse', minWidth: 560, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                <thead><tr style={{ color: '#6b7280' }}><th style={{ textAlign: 'left', padding: 5 }}>Den</th><th>Zaplacené</th><th>Očekáváno</th><th>Tržba</th><th>Noví</th><th>Návštěvníci</th><th>Reklama</th><th>Max. teplota</th></tr></thead>
                <tbody>{[...rows].reverse().map(r => <tr key={r.day} style={{ borderTop: '1px solid #eef5f1' }}><td style={{ textAlign: 'left', padding: 5 }}>{dayShort(r.day)}</td><td>{r.bookings_paid}</td><td>{r.expected == null ? '—' : num(r.expected, 1)}</td><td>{czk(r.revenue_czk)}</td><td>{r.new_customers}</td><td>{num(r.visits)}</td><td>{czk(r.ad_cost_czk)}</td><td>{weather.get(r.day)?.tmax != null ? `${num(weather.get(r.day).tmax)} °C` : '—'}</td></tr>)}</tbody>
            </table></div>
          </Fold>
        </>
      )}
      {!rows.length && <><MktSources ctx={ctx} /><MktSourcesAds ctx={ctx} /><MktHeardFrom ctx={ctx} /><MktSourcesExport ctx={ctx} /></>}
      <Group all={!rows.length}>Nastavení měření</Group>
      <MktConversions ctx={ctx} />
      <MktMetaConversions ctx={ctx} />
    </div>
  )
}
