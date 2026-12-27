import { useState, useMemo, useRef, useEffect } from 'react'
import { num } from './mktUi'

// Kampaně za celou historii účtu: řazení klepnutím na sloupec (na úzké obrazovce výběrem), výběr druhu a stavu,
// hledání podle názvu. Sloupců se ukáže tolik, kolik se vejde na šířku (vždy ten, podle kterého se řadí);
// klepnutí na kampaň ukáže všechna její čísla.
const CHANNEL = { search: 'Vyhledávání', display: 'Obsahová síť', performance_max: 'Performance Max', video: 'Video', shopping: 'Nákupy', demand_gen: 'Demand Gen', discovery: 'Discovery', multi_channel: 'Aplikace' }
const STATUS = { enabled: { label: 'Běží', bg: '#dcfce7', color: '#166534' }, paused: { label: 'Pozastavená', bg: '#fef3c7', color: '#92400e' }, removed: { label: 'Odstraněná', bg: '#f3f4f6', color: '#4b5563' } }
const money = (v, cur) => `${Math.round(Number(v || 0)).toLocaleString('cs-CZ')} ${cur === 'CZK' || !cur ? 'Kč' : cur}`
const month = (d) => { const [y, m] = String(d || '').split('-'); return y && m ? `${Number(m)}/${y}` : '' }
const cpa = (c) => (c.conversions > 0 ? c.cost / c.conversions : null), roas = (c) => (c.value > 0 && c.cost > 0 ? c.value / c.cost : null), cpc = (c) => (c.clicks > 0 ? c.cost / c.clicks : null)
// [klíč, nadpis, hodnota pro řazení, text] — pořadí = přednost, když se nevejdou všechny
const COLS = [
  ['cost', 'Útrata', (c) => c.cost, (c, cur) => money(c.cost, cur)],
  ['conv', 'Konverze', (c) => c.conversions, (c) => num(c.conversions, 1)],
  ['cpa', 'Cena konverze', cpa, (c, cur) => (cpa(c) == null ? '—' : money(cpa(c), cur))],
  ['value', 'Hodnota konverzí', (c) => c.value, (c, cur) => (c.value > 0 ? money(c.value, cur) : '—')],
  ['roas', 'Návratnost', roas, (c) => (roas(c) == null ? '—' : `${num(roas(c) * 100)} %`)],
  ['clicks', 'Kliky', (c) => c.clicks, (c) => num(c.clicks)],
  ['cpc', 'Cena kliku', cpc, (c, cur) => (cpc(c) == null ? '—' : money(cpc(c), cur))],
]
const chip = (on) => ({ padding: '4px 11px', border: `1px solid ${on ? '#74FB71' : '#d4e8e0'}`, background: on ? '#74FB71' : '#fff', color: '#1a2e22' })
const pill = (s) => ({ padding: '1px 8px', borderRadius: 999, background: s.bg, color: s.color, whiteSpace: 'nowrap' })

export default function MktAdsHistory({ camps, cur }) {
  const [sort, setSort] = useState({ key: 'cost', dir: -1 })
  const [channel, setChannel] = useState('')
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const [openRow, setOpenRow] = useState(null)
  const channels = useMemo(() => [...new Set(camps.map(c => c.channel).filter(Boolean))], [camps])
  const statuses = useMemo(() => Object.keys(STATUS).filter(s => camps.some(c => c.status === s)), [camps])
  const rows = useMemo(() => {
    const col = COLS.find(c => c[0] === sort.key), val = sort.key === 'name' ? (c) => String(c.name || '').toLowerCase() : col[2]
    const needle = q.trim().toLowerCase()
    return camps.filter(c => (!channel || c.channel === channel) && (!status || c.status === status) && (!needle || String(c.name || '').toLowerCase().includes(needle)))
      .sort((a, b) => { const x = val(a), y = val(b); if (x == null) return 1; if (y == null) return -1; return x < y ? -sort.dir : x > y ? sort.dir : 0 })
  }, [camps, sort, channel, status, q])
  const shown = all ? rows : rows.slice(0, 12)
  const by = (key) => setSort(s => (s.key === key ? { key, dir: -s.dir } : { key, dir: key === 'name' ? 1 : -1 }))
  const arrow = (key) => (sort.key === key ? (sort.dir < 0 ? ' ▼' : ' ▲') : '')
  const th = { padding: '6px 8px', whiteSpace: 'nowrap', cursor: 'pointer', userSelect: 'none' }
  // kolik sloupců s čísly se vejde vedle názvu
  const box = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') { setWidth(1200); return undefined }
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const nameW = width < 480 ? 150 : width < 800 ? 220 : 290
  const fit = Math.max(1, Math.min(COLS.length, Math.floor((width - nameW) / 112)))
  const first = [sort.key, ...COLS.map(c => c[0])].filter((k, i, a) => k !== 'name' && a.indexOf(k) === i).slice(0, fit)
  const cols = COLS.filter(c => first.includes(c[0]))
  const Chips = ({ value, set, items, label }) => items.length > 1 && (
    <div className="flex gap-1.5 flex-wrap items-center">
      <button type="button" className="rounded-btn text-xs font-extrabold cursor-pointer" style={chip(!value)} onClick={() => set('')}>{label}</button>
      {items.map(([k, l]) => <button key={k} type="button" className="rounded-btn text-xs font-extrabold cursor-pointer" style={chip(value === k)} onClick={() => set(value === k ? '' : k)}>{l}</button>)}
    </div>
  )
  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="flex gap-x-4 gap-y-2 flex-wrap items-center">
        <Chips value={channel} set={setChannel} label="Všechny druhy" items={channels.map(c => [c, CHANNEL[c] || c])} />
        <Chips value={status} set={setStatus} label="Všechny stavy" items={statuses.map(s => [s, STATUS[s].label])} />
        {camps.length > 8 && <input value={q} onChange={e => setQ(e.target.value)} placeholder="Hledat podle názvu" aria-label="Hledat kampaň podle názvu" className="rounded-btn text-sm outline-none"
          style={{ padding: '5px 12px', border: '1px solid #d4e8e0', background: '#fff', minWidth: 180, flex: '1 1 180px', maxWidth: 280 }} />}
        {fit < COLS.length && <label className="flex items-center gap-2 text-xs font-extrabold" style={{ color: '#4b5563' }}>Řadit podle
          <select value={sort.key} onChange={e => setSort({ key: e.target.value, dir: e.target.value === 'name' ? 1 : -1 })} className="rounded-btn text-sm" style={{ padding: '5px 8px', border: '1px solid #d4e8e0', background: '#fff', fontWeight: 400 }}>
            {COLS.map(c => <option key={c[0]} value={c[0]}>{c[1]}</option>)}<option value="name">Název</option>
          </select></label>}
      </div>
      <div ref={box} className="overflow-x-auto">
        <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
          <thead><tr className="text-xs" style={{ color: '#6b7280' }}>
            <th style={{ ...th, textAlign: 'left' }} onClick={() => by('name')}>Kampaň{arrow('name')}</th>
            {cols.map(c => <th key={c[0]} style={{ ...th, textAlign: 'right', color: sort.key === c[0] ? '#1a2e22' : undefined }} onClick={() => by(c[0])}>{c[1]}{arrow(c[0])}</th>)}
          </tr></thead>
          <tbody>{shown.map((c, i) => {
            const id = `${c.name}|${c.from}|${i}`, on = openRow === id
            return [
              <tr key={id} onClick={() => setOpenRow(on ? null : id)} title="Zobrazit všechna čísla" style={{ borderTop: '1px solid #eef5f1', fontVariantNumeric: 'tabular-nums', cursor: 'pointer', background: on ? '#f8fcfa' : undefined }}>
                <td style={{ padding: '8px', minWidth: nameW }}>
                  <div className="font-extrabold" style={{ color: '#1a2e22' }}>{c.name}</div>
                  <div className="flex gap-1.5 flex-wrap items-center text-xs mt-1" style={{ color: '#6b7280' }}>
                    {c.channel && <span style={pill({ bg: '#e2f5ec', color: '#1a2e22' })}>{CHANNEL[c.channel] || c.channel}</span>}
                    {STATUS[c.status] && <span style={pill(STATUS[c.status])}>{STATUS[c.status].label}</span>}
                    <span style={{ whiteSpace: 'nowrap' }}>{month(c.from)} – {month(c.to)}</span>
                  </div>
                </td>
                {cols.map(col => <td key={col[0]} style={{ padding: '8px', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: sort.key === col[0] ? 800 : 400 }}>{col[3](c, cur)}</td>)}
              </tr>,
              on && <tr key={`${id}-d`} style={{ background: '#f8fcfa' }}><td colSpan={cols.length + 1} style={{ padding: '0 8px 10px' }}>
                <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(118px, 1fr))' }}>
                  {COLS.map(col => <div key={col[0]} style={{ padding: '6px 9px', borderRadius: 10, background: '#fff', border: '1px solid #e2efe9' }}>
                    <div className="text-xs" style={{ color: '#6b7280' }}>{col[1]}</div><div className="font-extrabold" style={{ fontVariantNumeric: 'tabular-nums' }}>{col[3](c, cur)}</div></div>)}
                </div></td></tr>,
            ]
          })}</tbody>
        </table>
      </div>
      {!rows.length && <div className="text-sm" style={{ color: '#6b7280' }}>Výběru neodpovídá žádná kampaň.</div>}
      {rows.length > 12 && <div><button type="button" className="text-sm font-extrabold underline cursor-pointer" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18' }} onClick={() => setAll(v => !v)}>{all ? 'Zobrazit jen prvních 12' : `Zobrazit všech ${rows.length}`}</button></div>}
    </div>
  )
}
