import { useEffect, useState, useCallback } from 'react'
import Card from '../../components/ui/Card'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { safeHttpUrl } from '../../lib/htmlEscape'
import { plural } from '../../lib/format'
import { H, Muted, czk, num } from '../marketing/mktUi'
import { loadVisits, loadPaid, PAID_HINT } from '../marketing/mktPaid'
import { useOwnPeriod } from '../marketing/MktPeriod'
import { Tiles, HBars, SortTable, pct1 } from '../marketing/mktStats'
import { VisitTimeline, VisitHeatmap, VisitHoursDays } from '../marketing/MktVisitCharts'

// Návštěvnost webu — skuteční lidé (roboti AI jsou zvlášť). Data zapisuje web do `visitor_log` bez cookies
// a s hashovanou adresou, sčítá je databáze (RPC get_visitor_stats) — načítá se jen hotový součet.
// `range` = období z Marketingu; bez něj si obrazovka drží vlastní volič.
const GRAN = [['day', 'dny'], ['week', 'týdny'], ['month', 'měsíce'], ['year', 'roky']]
const REF = { direct: 'Přímo (napsaná adresa)', search: 'Vyhledávače', social: 'Sociální sítě', referral: 'Odkazy z jiných webů', ai: 'Umělá inteligence', email: 'E-mail', paid: 'Reklama', other: 'Ostatní' }
const DEVICE = { desktop: 'Počítač', mobile: 'Mobil', tablet: 'Tablet', unknown: 'Neznámé' }
const code = { background: '#f1faf7', padding: '2px 6px', borderRadius: 4, overflowWrap: 'anywhere' }
const sorted = (o) => Object.entries(o || {}).map(([k, v]) => [k, Number(v)]).sort((a, b) => b[1] - a[1])
const share = (total) => (r) => `${num(r.value)} (${pct1(r.value, total)})`

const Pill = ({ on, onClick, children }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className="rounded-btn text-xs font-extrabold cursor-pointer px-3 py-1.5 max-lg:min-h-[40px]" style={{ border: 'none', background: on ? '#74FB71' : '#f1faf7', color: '#1a2e22' }}>{children}</button>
)
function List({ title, col, note, rows, mono, link }) {
  const cell = (r) => {
    const url = link && /^https?:\/\//i.test(r.label) ? safeHttpUrl(r.label) : null, text = mono ? <code style={code}>{r.label || '—'}</code> : r.label || '—'
    return url ? <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: '#1a8a18' }}>{text}</a> : text
  }
  return (
    <div>
      <div className="mb-2"><b className="text-sm">{title}</b>{note && <div className="text-xs" style={{ color: '#6b7280' }}>{note}</div>}</div>
      {rows.length ? <SortTable rows={rows} columns={[{ key: 'label', label: col, str: true, full: true, cell }, { key: 'count', label: 'Zobrazení', right: true, bold: true, cell: r => num(r.count) }]} /> : <Card><Empty compact>V tomto období žádná data.</Empty></Card>}
    </div>
  )
}

export default function Navstevnost({ range: given }) {
  const [range, picker] = useOwnPeriod(given)
  const [gran, setGran] = useState('day')
  const [host, setHost] = useState(null)   // null = všechny domény
  const [d, setD] = useState(null)         // { all, one, paid }
  const [loading, setLoading] = useState(true)
  const load = useCallback(async () => {
    const [all, one, paid] = await Promise.all([loadVisits(range, { gran }), host ? loadVisits(range, { host, gran }) : null, loadPaid(range)])
    return { all, one: one || all, paid }
  }, [range, gran, host])
  const run = useCallback(() => { let alive = true; setLoading(true); load().then(x => { if (alive) { setD(x); setLoading(false) } }); return () => { alive = false } }, [load])
  useEffect(() => run(), [run])

  if (!d) return <>{picker}<Loading /></>
  if (d.all.missing) return <>{picker}<Empty hint="V databázi chybí část, která návštěvy sčítá (visitor_log, get_visitor_stats). Jakmile bude nasazená, čísla se tu objeví sama.">Návštěvnost webu se zatím neměří.</Empty></>
  const err = d.all.error || d.one.error
  if (err) return <>{picker}<LoadError error={err.message || err} onRetry={run} what="návštěvnost webu" /></>

  const s = d.one.data || {}, hosts = sorted(d.all.data?.by_host), visitors = Number(s.unique_visitors || 0), everyone = Number(d.all.data?.unique_visitors || 0)
  const refs = sorted(s.by_referrer_type).filter(([k]) => k !== 'internal'), refTotal = refs.reduce((a, [, v]) => a + v, 0)
  const devices = sorted(s.by_device), devTotal = devices.reduce((a, [, v]) => a + v, 0)
  const part = (k) => refs.find(r => r[0] === k)?.[1] || 0
  const p = d.paid.data, extra = (g) => `z toho ${plural(g.paid, 'zaplacená', 'zaplacené', 'zaplacených')}${g.sub ? ` + ${num(g.sub)} z předplatného` : ''}`
  const lists = (a, k) => (a || []).map(r => ({ label: r[k], count: Number(r.count) }))
  return (
    <div className="grid grid-cols-1 gap-4" style={{ opacity: loading ? 0.6 : 1 }}>
      {picker}
      <Card style={{ padding: '12px 16px' }}>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold" style={{ color: '#6b7280' }}>Doména:</span>
          <Pill on={host === null} onClick={() => setHost(null)}>Všechny</Pill>
          {hosts.map(([h, c]) => <Pill key={h} on={host === h} onClick={() => setHost(h)}>{h} <span style={{ fontWeight: 500 }}>({num(c)})</span></Pill>)}
          {!hosts.length && <span className="text-xs" style={{ color: '#6b7280' }}>zatím žádná data</span>}
        </div>
      </Card>
      <Tiles cols="lg:grid-cols-5" items={[
        { label: 'Návštěvníci', value: num(visitors), sub: host || 'všechny domény', hint: 'Skuteční lidé bez robotů. Kdo přišel ve dvou dnech, počítá se dvakrát.' },
        { label: 'Zobrazené stránky', value: num(s.total_views), sub: visitors > 0 ? `${num(Number(s.total_views || 0) / visitors, 1)} na návštěvníka` : undefined },
        { label: 'Přímo', value: pct1(part('direct'), refTotal), sub: `${num(part('direct'))} zobrazení` },
        { label: 'Z vyhledávačů', value: pct1(part('search'), refTotal), sub: 'Google, Seznam…' },
        { label: 'Ze sociálních sítí', value: pct1(part('social'), refTotal), sub: 'Facebook, Instagram…' },
      ]} />

      <LoadError error={d.paid.ok ? null : d.paid.error?.message || 'chyba'} onRetry={run} what="rezervace" />
      {p && (
        <Card>
          <H>Kolik z toho bylo rezervací</H>
          <Tiles cols="lg:grid-cols-5" items={[
            { label: 'Rezervace na webu', value: num(p.web.count), sub: extra(p.web) },
            { label: 'Cena zaplacených na webu', value: czk(p.web.revenue) },
            { label: 'Kolik návštěvníků zaplatilo', value: everyone > 0 ? `${num((p.web.paid / everyone) * 100, 2)} %` : '—', sub: 'zaplacené na webu ÷ návštěvníci všech domén' },
            { label: 'Rezervace v appce', value: num(p.app.count), sub: extra(p.app) },
            { label: 'Cena zaplacených v appce', value: czk(p.app.revenue) },
            p.other.count > 0 && { label: 'Bez známého původu', value: num(p.other.count), sub: `${extra(p.other)} · ${czk(p.other.revenue)}` },
          ]} />
          <div className="mt-3"><Muted>{PAID_HINT} Podíl je orientační: web návštěvníka s rezervací nespojuje a rezervace si nepamatuje doménu, proto se vždy dělí návštěvníky všech domén{host ? ` (ne jen ${host})` : ''}. Rezervace založené obsluhou jsou mezi rezervacemi z appky, protože se tak ukládají.</Muted></div>
        </Card>
      )}

      <VisitTimeline rows={s.timeline} gran={gran} right={<div className="flex gap-1.5 flex-wrap items-center"><span className="text-xs" style={{ color: '#6b7280' }}>po</span>{GRAN.map(([k, l]) => <Pill key={k} on={gran === k} onClick={() => setGran(k)}>{{ dny: 'dnech', týdny: 'týdnech', měsíce: 'měsících', roky: 'letech' }[l]}</Pill>)}</div>} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card><H>Odkud návštěvníci přišli</H>
          {refTotal ? <HBars max={refTotal} text={share(refTotal)} rows={refs.map(([k, v]) => ({ label: REF[k] || k, value: v }))} /> : <Empty compact>V tomto období žádná data.</Empty>}
          <div className="mt-3"><Muted>Počítají se zobrazené stránky; přechody mezi našimi stránkami se nepočítají.</Muted></div></Card>
        <Card><H>Podle domény</H>{hosts.length ? <HBars rows={hosts.map(([h, v]) => ({ label: h, value: v }))} /> : <Empty compact>V tomto období žádná data.</Empty>}</Card>
      </div>
      <VisitHeatmap rows={s.by_dow_hour} />
      <VisitHoursDays hours={s.by_hour} days={s.by_dow} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <List title="Z jakých webů přišli" col="Web" rows={lists(s.by_referrer_domain, 'name')} />
        <List title="Nejnavštěvovanější stránky" col="Stránka" rows={lists(s.top_paths, 'path')} mono />
        <List title="Konkrétní odkazy" col="Odkaz" note="Přesné stránky, ze kterých lidé přišli" rows={lists(s.top_referrers, 'referrer')} mono link />
        <div className="grid grid-cols-1 gap-4 content-start">
          <Card><H>Zařízení</H>{devTotal ? <HBars max={devTotal} text={share(devTotal)} rows={devices.map(([k, v]) => ({ label: DEVICE[k] || k, value: v }))} /> : <Empty compact>V tomto období žádná data.</Empty>}</Card>
          {s.by_country?.length > 0 && <Card><H>Země</H><div className="flex flex-wrap gap-2">{s.by_country.slice(0, 12).map(c => <span key={c.name} className="text-xs rounded-lg px-2 py-1" style={{ background: '#f1faf7' }}>{c.name} <b>{num(c.count)}</b></span>)}</div></Card>}
        </div>
      </div>
    </div>
  )
}
