import { useState, useEffect, useRef, useCallback } from 'react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { H, Muted, num, dayShort } from './mktUi'
import { Tiles, HBars, SortTable } from './mktStats'
import { loadAiPage, dailySeries, pairs, pageRows } from './mktAi'

// Které stránky roboti AI čtou — podklad pro to, kterou stránku přepsat srozumitelněji. Klepnutí na řádek = detail.
const axis = { fontSize: 11, fill: '#6b7280' }
export function AiLine({ data, height = 220 }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 5, right: 8, bottom: 0, left: -12 }}>
        <CartesianGrid vertical={false} stroke="#eef5f1" />
        <XAxis dataKey="day" tickFormatter={dayShort} tick={axis} tickLine={false} minTickGap={24} />
        <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip labelFormatter={dayShort} formatter={v => [num(v), 'Návštěvy']} />
        <Line type="linear" dataKey="count" stroke="#1a8a18" strokeWidth={2} dot={data.length < 3} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  )
}
const COLS = [
  { key: 'label', label: 'Stránka', str: true, full: true, cell: r => <><b>{r.label}</b><div className="text-xs" style={{ color: '#6b7280', overflowWrap: 'anywhere' }}>{r.path}</div></> },
  { key: 'count', label: 'Návštěvy AI', right: true, bold: true, cell: r => (r.count == null ? <span title="Není mezi 20 nejčtenějšími — přesné číslo ukáže detail">málo</span> : num(r.count)) },
  { key: 'open', label: '', right: true, noSort: true, cell: r => (r.path.startsWith('/') ? <a href={`https://www.motogo24.cz${r.path}`} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="underline" style={{ color: '#1a8a18' }}>otevřít web</a> : '') },
]

export default function MktAiPages({ topPaths, range }) {
  const every = pageRows(topPaths), read = every.filter(r => r.count > 0)
  const [all, setAll] = useState(false)
  const rows = all || !read.length ? every : read
  const [sel, setSel] = useState(null)
  const [d, setD] = useState(null)
  const box = useRef(null)
  const load = useCallback(() => (sel ? loadAiPage(sel.path, range) : Promise.resolve(null)), [sel, range])
  useEffect(() => {
    let alive = true
    setD(null)
    load().then(x => { if (alive) setD(x) })
    return () => { alive = false }
  }, [load])
  useEffect(() => { if (sel) requestAnimationFrame(() => box.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })) }, [sel])
  const bots = pairs(d?.data?.by_bot, 'bot').slice(0, 10)
  return (
    <div className="grid grid-cols-1 gap-3">
      <Muted>Klepněte na stránku — ukáže se, kteří roboti ji čtou a kdy.{rows.some(r => r.count == null) && ' „málo“ = stránka není mezi 20 nejčtenějšími, přesné číslo je v detailu.'}</Muted>
      <SortTable columns={COLS} rows={rows} rowKey={r => r.path} onRow={r => setSel(sel?.path === r.path ? null : r)} active={r => sel?.path === r.path} />
      {read.length > 0 && read.length < every.length && <div><button type="button" onClick={() => setAll(!all)} className="underline cursor-pointer text-sm font-bold" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18' }}>{all ? 'Ukázat jen čtené stránky' : `Ukázat i ostatní stránky (${every.length - read.length})`}</button></div>}
      {sel && (
        <div ref={box} style={{ scrollMarginTop: 12 }}>
          <Card style={{ border: '2px solid #74FB71' }}>
            <H right={<Button small outline onClick={() => setSel(null)}>Zavřít</Button>}>{sel.label}</H>
            <div className="text-xs mb-3" style={{ color: '#6b7280', overflowWrap: 'anywhere' }}>{sel.path}</div>
            {!d && <Loading compact />}
            <LoadError error={d?.error} onRetry={() => load().then(setD)} what="detail stránky" />
            {d?.data && <>
              <Tiles items={[{ label: 'Návštěvy AI', value: num(d.data.total) }, { label: 'Různých robotů', value: num(pairs(d.data.by_bot, 'bot').length) }, { label: 'Vedlo k rezervaci', value: num(d.data.led_to_bookings) }]} cols="lg:grid-cols-3" />
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 mt-4">
                <div><b className="text-sm">Den po dni</b><AiLine data={dailySeries(d.data.daily, range)} height={180} /></div>
                <div><b className="text-sm">Podle robota</b><div className="mt-2">{bots.length ? <HBars rows={bots.map(([label, value]) => ({ label: label === 'unknown' ? 'Neznámý' : label, value }))} /> : <Empty compact>V tomto období stránku žádný robot nečetl.</Empty>}</div></div>
              </div>
            </>}
          </Card>
        </div>
      )}
    </div>
  )
}
