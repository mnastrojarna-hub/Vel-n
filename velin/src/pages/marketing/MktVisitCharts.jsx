import { ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'
import Card from '../../components/ui/Card'
import { Empty } from '../../components/ui/States'
import { H, Muted, num } from './mktUi'

// Grafy návštěvnosti webu (RPC get_visitor_stats): po hodinách / dnech / měsících, den × hodina a průměr podle hodiny a dne v týdnu.
// `per` = kolik kterých dnů období mělo ({ days, dow: { 1: 4, … } }) — ukazuje se průměr na jeden den, ne součet.
const DOW = { 1: ['Po', 'pondělí'], 2: ['Út', 'úterý'], 3: ['St', 'středa'], 4: ['Čt', 'čtvrtek'], 5: ['Pá', 'pátek'], 6: ['So', 'sobota'], 7: ['Ne', 'neděle'] }
const DAYS = [1, 2, 3, 4, 5, 6, 7], HOURS = Array.from({ length: 24 }, (_, h) => h)
const axis = { fontSize: 11, fill: '#6b7280' }, hh = (h) => `${String(h).padStart(2, '0')}:00`
const avg = (v, n) => { const x = Number(v || 0) / Math.max(1, n || 1); return x >= 10 ? Math.round(x) : Math.round(x * 10) / 10 }
const None = () => <Empty compact>V tomto období žádná data.</Empty>

/** Návštěvníci po hodinách / dnech / měsících — každý sloupec je jen ten jeden den. rows = [{ label, name, views, visitors, at? }]; onPick = klepnutí na sloupec. */
export function VisitBars({ title, rows, onPick, unit = 'návštěvníků' }) {
  return (
    <Card>
      <H>{title}</H>
      {!rows.some(r => r.visitors || r.views) ? <None /> : (
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={rows} margin={{ top: 18, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid vertical={false} stroke="#eef5f1" />
            <XAxis dataKey="label" tick={axis} tickLine={false} minTickGap={6} />
            <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip cursor={{ fill: '#f1faf7' }} labelFormatter={(l, p) => p?.[0]?.payload?.name || l} formatter={(v, n, p) => [`${num(v)} ${unit}, ${num(p?.payload?.views)} stránek`, '']} separator="" />
            <Bar dataKey="visitors" fill="#1a8a18" radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false} cursor={onPick ? 'pointer' : undefined}
              onClick={onPick ? b => { const at = b?.at || b?.payload?.at; if (at) onPick(at) } : undefined}
              label={rows.length <= 31 ? { position: 'top', fontSize: 11, fill: '#1a2e22', formatter: v => (v > 0 ? num(v) : '') } : undefined} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </Card>
  )
}

// barva buňky podle vytížení 0–1: světlá → plná zelená
function heat(t) {
  if (!t || t <= 0) return '#f4f8f6'
  const from = [234, 251, 233], to = [26, 140, 26]
  return `rgb(${from.map((f, i) => Math.round(f + (to[i] - f) * Math.min(1, t))).join(',')})`
}

export function VisitHeatmap({ rows, per }) {
  const grid = {}; let best = { dow: 1, hour: 0, views: 0 }
  for (const r of rows || []) { const c = { dow: Number(r.dow), hour: Number(r.hour), views: avg(r.views, per?.dow?.[r.dow]) }; grid[`${c.dow}_${c.hour}`] = c.views; if (c.views > best.views) best = c }
  return (
    <Card>
      <H right={best.views > 0 && <span className="text-xs font-bold" style={{ color: '#1a8a18' }}>Špička: {DOW[best.dow][1]} {hh(best.hour)} ({num(best.views)} zobrazení)</span>}>Kdy chodí na web nejvíc lidí</H>
      <Muted>Kolik stránek si lidé v průměru zobrazí — každé políčko je průměr na jeden takový den. V českém čase.</Muted>
      {best.views === 0 ? <None /> : (
        <div className="mt-3" style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'separate', borderSpacing: 2, margin: '0 auto' }}>
            <thead><tr><th style={{ width: 34 }} />{HOURS.map(h => <th key={h} style={{ fontSize: 11, color: '#6b7280', fontWeight: 600, padding: 0, width: 22 }}>{h % 3 === 0 ? String(h).padStart(2, '0') : ''}</th>)}</tr></thead>
            <tbody>
              {DAYS.map(d => (
                <tr key={d}>
                  <td className="max-lg:sticky max-lg:left-0 max-lg:bg-white text-xs font-bold text-right" style={{ color: '#1a2e22', paddingRight: 6 }}>{DOW[d][0]}</td>
                  {HOURS.map(h => {
                    const v = grid[`${d}_${h}`] || 0, t = v / best.views
                    return <td key={h} title={`${DOW[d][1]} ${hh(h)} — ${num(v)} zobrazení`} style={{ width: 22, height: 22, minWidth: 18, borderRadius: 4, background: heat(t), textAlign: 'center', fontSize: 11, color: t > 0.55 ? '#fff' : '#4b5563' }}>{v > 0 && v === best.views ? '★' : ''}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center gap-2 mt-2 justify-end text-xs" style={{ color: '#6b7280' }}>méně {[0, 0.25, 0.5, 0.75, 1].map(t => <span key={t} style={{ width: 16, height: 12, borderRadius: 3, background: heat(t), display: 'inline-block' }} />)} více</div>
        </div>
      )}
    </Card>
  )
}

function Bars({ title, data, best, name }) {
  return (
    <Card>
      <H right={best && <span className="text-xs font-bold" style={{ color: '#1a8a18' }}>Nejvíc: {name(best)}</span>}>{title}</H>
      {!best ? <None /> : (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 5, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid vertical={false} stroke="#eef5f1" />
            <XAxis dataKey="label" tick={axis} tickLine={false} interval="preserveStartEnd" />
            <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip cursor={{ fill: '#f1faf7' }} labelFormatter={l => name(data.find(x => x.label === l) || {})} formatter={(v, n, p) => [`průměrně ${num(v)} návštěvníků, ${num(p?.payload?.views)} zobrazených stránek`, '']} separator="" />
            <Bar dataKey="visitors" radius={[4, 4, 0, 0]} isAnimationActive={false}>{data.map(d => <Cell key={d.label} fill={d.key === best.key ? '#1a8a18' : '#74FB71'} />)}</Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </Card>
  )
}
const fill = (keys, rows, field, label, count) => {
  const m = new Map((rows || []).map(r => [Number(r[field]), r]))
  const data = keys.map(k => ({ key: k, label: label(k), views: avg(m.get(k)?.views, count(k)), visitors: avg(m.get(k)?.visitors, count(k)) }))
  const top = data.reduce((a, b) => (b.visitors > a.visitors ? b : a), data[0])
  return { data, best: top.visitors > 0 ? top : null }
}
export function VisitHoursDays({ hours, days, per }) {
  const h = fill(HOURS, hours, 'hour', k => String(k).padStart(2, '0'), () => per?.days), d = fill(DAYS, days, 'dow', k => DOW[k][0], k => per?.dow?.[k])
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Bars title="Průměrný den po hodinách" {...h} name={x => (x.key == null ? '' : hh(x.key))} />
      <Bars title="Průměr podle dne v týdnu" {...d} name={x => DOW[x.key]?.[1] || ''} />
    </div>
  )
}
