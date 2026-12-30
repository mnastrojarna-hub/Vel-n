import { useEffect, useMemo, useState, useCallback } from 'react'
import Card from '../../components/ui/Card'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { plural, dateText } from '../../lib/format'
import { localIso } from '../../lib/localDate'
import { H, Muted, czk, num } from '../marketing/mktUi'
import { loadVisits, loadPaid, PAID_HINT } from '../marketing/mktPaid'
import { Tiles, HBars, SortTable, pct1 } from '../marketing/mktStats'
import { VisitBars, VisitHeatmap, VisitHoursDays } from '../marketing/MktVisitCharts'
import { VisitPeriodPicker, rangeOf } from './visitPeriod'
import { List, Pill, share, sorted } from './visitParts'
import RobotStats from './RobotStats'
import { contextOf, rowsOf, prevOf, dayCounts, byMonth } from './visitCalc'

// Návštěvnost webu za jeden konkrétní den / týden / měsíc / rok (Analýza i Marketing → Výsledky = stejná obrazovka).
// Sčítá databáze (RPC get_visitor_stats). Od SQL 20270108a počítá jen ověřené lidi (web_engagement: aspoň 5 sekund
// na stránce a skutečný pohyb) a roboty zvlášť (get_robot_stats); bez něj (chybí klíč people_since) jsou v číslech
// i roboti a obrazovka to napíše.
const PREV = { den: 'předchozí den', tyden: 'předchozí týden', mesic: 'předchozí měsíc', rok: 'předchozí rok' }
const REF = { direct: 'Přímo (napsaná adresa)', search: 'Vyhledávače', social: 'Sociální sítě', referral: 'Odkazy z jiných webů', ai: 'Umělá inteligence', email: 'E-mail', paid: 'Reklama', other: 'Ostatní' }
const DEVICE = { desktop: 'Počítač', mobile: 'Mobil', tablet: 'Tablet', unknown: 'Neznámé' }
export default function Navstevnost() {
  const [period, setPeriod] = useState(() => ({ unit: 'den', at: localIso() }))
  const [host, setHost] = useState(null)   // null = všechny domény
  const [who, setWho] = useState('lide')   // lide | roboti
  const [d, setD] = useState(null)         // { period, who, all, one, robots, line, paid }
  const [loading, setLoading] = useState(true)
  const range = useMemo(() => rangeOf(period), [period])
  const load = useCallback(async () => {
    const ctx = contextOf(period)
    const [all, one, robots, line, paid] = await Promise.all([loadVisits(range), host ? loadVisits(range, { host }) : null, loadVisits(range, { host, robots: true }),
      loadVisits(ctx, { host, gran: ctx.gran, robots: who === 'roboti' }), loadPaid(range)])
    return { period, who, all, one: one || all, robots, line, paid }
  }, [period, range, host, who])
  const run = useCallback(() => { let alive = true; setLoading(true); load().then(x => { if (alive) { setD(x); setLoading(false) } }); return () => { alive = false } }, [load])
  useEffect(() => run(), [run])
  const picker = <VisitPeriodPicker value={period} onChange={setPeriod} />

  if (!d) return <>{picker}<Loading /></>
  if (d.all.missing) return <>{picker}<Empty hint="V databázi chybí část, která návštěvy sčítá (visitor_log, get_visitor_stats). Jakmile bude nasazená, čísla se tu objeví sama.">Návštěvnost webu se zatím neměří.</Empty></>
  const err = d.all.error || d.one.error || (!d.line.missing && d.line.error) || (!d.robots.missing && d.robots.error)
  if (err) return <>{picker}<LoadError error={err.message || err} onRetry={run} what="návštěvnost webu" /></>

  const s = d.one.data || {}, checked = 'people_since' in s && d.robots.ok, bots = d.robots.data || {}, isBots = checked && d.who === 'roboti', p0 = d.period, one = p0.unit === 'den'
  const hosts = d.all.data?.hosts?.map(h => [h.host, Number(h.visitors)]) || sorted(d.all.data?.by_host), visitors = Number(s.unique_visitors || 0), everyone = Number(d.all.data?.unique_visitors || 0)
  const refs = sorted(s.by_referrer_type).filter(([k]) => k !== 'internal'), refTotal = refs.reduce((a, [, v]) => a + v, 0)
  const devices = sorted(s.by_device), devTotal = devices.reduce((a, [, v]) => a + v, 0)
  const rows = rowsOf(p0, d.line.data?.timeline), prev = prevOf(p0, d.line.data?.timeline, s.people_since), per = dayCounts(rangeOf(p0), s.people_since)
  const hours = Array.from({ length: 24 }, (_, h) => { const x = ((isBots ? bots : s).by_hour || []).find(r => Number(r.hour) === h); return { label: String(h).padStart(2, '0'), name: `${h}:00–${h + 1}:00`, views: Number(x?.views || 0), visitors: Number(x?.visitors || 0) } })
  const openDay = at => { setPeriod({ unit: byMonth(p0) ? 'mesic' : 'den', at }); window.scrollTo({ top: 0 }) }
  const NAME = isBots ? 'Roboti' : 'Návštěvníci', unit = isBots ? 'robotů' : 'návštěvníků'
  const part = (k) => refs.find(r => r[0] === k)?.[1] || 0
  const p = d.paid.data, extra = (g) => `z toho ${plural(g.paid, 'zaplacená', 'zaplacené', 'zaplacených')}${g.sub ? ` + ${num(g.sub)} z předplatného` : ''}`
  const lists = (a, k) => (a || []).map(r => ({ label: r[k], count: Number(r.count) }))
  return (
    <div className="grid grid-cols-1 gap-4" style={{ opacity: loading ? 0.6 : 1 }}>
      {picker}
      <Card style={{ padding: '12px 16px' }}>
        {checked && <div className="flex items-center gap-2 flex-wrap mb-3" role="group" aria-label="Koho ukázat">
          <span className="text-xs font-bold" style={{ color: '#6b7280' }}>Ukázat:</span>
          <Pill on={who === 'lide'} onClick={() => setWho('lide')}>Lidé <span style={{ fontWeight: 500 }}>({num(visitors)})</span></Pill>
          <Pill on={who === 'roboti'} onClick={() => setWho('roboti')}>Roboti <span style={{ fontWeight: 500 }}>({num(bots.unique_visitors)})</span></Pill>
        </div>}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold" style={{ color: '#6b7280' }}>Doména:</span>
          <Pill on={host === null} onClick={() => setHost(null)}>Všechny</Pill>
          {(!host || hosts.some(x => x[0] === host) ? hosts : [...hosts, [host, 0]]).map(([h, c]) => <Pill key={h} on={host === h} onClick={() => setHost(h)}>{h} {!isBots && <span style={{ fontWeight: 500 }}>({num(c)})</span>}</Pill>)}
          {!hosts.length && !host && <span className="text-xs" style={{ color: '#6b7280' }}>zatím žádná data</span>}
        </div>
      </Card>
      {isBots ? <RobotStats part="cisla" s={bots} people={s} days={one ? 0 : per.days} prev={prev} prevLabel={PREV[p0.unit]} /> : <Tiles cols={one ? 'lg:grid-cols-5' : 'lg:grid-cols-6'} items={[
        { label: 'Návštěvníci', value: num(visitors), sub: prev ? `${PREV[p0.unit]} ${num(prev.visitors)}` : host || 'všechny domény', hint: 'Kdo přišel ve dvou různých dnech, je v týdnu, měsíci i roce započítaný dvakrát.' },
        { label: 'Zobrazené stránky', value: num(s.total_views), sub: visitors > 0 ? `${num(Number(s.total_views || 0) / visitors, 1)} na návštěvníka` : undefined },
        !one && { label: 'Průměrně za den', value: num(per.days ? visitors / per.days : 0, 0), sub: 'návštěvníků' },
        { label: 'Přímo', value: pct1(part('direct'), refTotal), sub: `${num(part('direct'))} zobrazení` },
        { label: 'Z vyhledávačů', value: pct1(part('search'), refTotal), sub: 'Google, Seznam…' },
        { label: 'Ze sociálních sítí', value: pct1(part('social'), refTotal), sub: 'Facebook, Instagram…' },
      ]} />}
      {checked
        ? <Muted>{isBots
            ? 'Robot = zařízení, které načetlo stránku, ale do 5 sekund se na ní nic nestalo, nebo se samo představilo jako umělá inteligence. Patří sem i člověk, který hned odešel — od robota se rozeznat nedá. Roboti vyhledávačů (Google, Seznam), kteří se představí, se nezapisují.'
            : 'Počítají se jen skuteční lidé: kdo byl na webu aspoň 5 sekund a pohnul myší, dotkl se obrazovky nebo psal. Roboti jsou zvlášť — přepínač nahoře.'}
          {s.people_since && s.people_since > rangeOf(p0).from && ` Lidé a roboti se rozlišují od ${dateText(s.people_since)}, starší dny se proto neukazují.`}</Muted>
        : <div className="rounded-card text-sm" style={{ padding: '10px 14px', background: '#fef3c7', color: '#92400e' }}>Čísla zatím zahrnují i roboty, proto jsou vyšší než v TOPlistu. Opraví se, jakmile se nasadí úprava databáze.</div>}

      {one && <VisitBars title={`${NAME} po hodinách`} rows={hours} unit={unit} />}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 min-w-0"><VisitBars title={one ? 'Posledních 7 dní' : byMonth(p0) ? `${NAME} po měsících` : `${NAME} po dnech`} rows={rows} onPick={openDay} unit={unit} /></div>
        <div className="min-w-0" style={{ maxHeight: 352, overflowY: 'auto' }}>
          <SortTable stack={false} rows={[...rows].reverse()} rowKey={r => r.at} onRow={r => openDay(r.at)} active={r => one && r.at === p0.at} columns={[
            { key: 'at', label: 'Datum', str: true, bold: true, cell: r => r.name },
            { key: 'visitors', label: NAME, right: true, bold: true, cell: r => num(r.visitors) },
            { key: 'views', label: 'Stránky', right: true, cell: r => num(r.views) },
          ]} />
        </div>
      </div>

      {isBots ? <RobotStats s={bots} /> : <>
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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card><H>Odkud návštěvníci přišli</H>
          {refTotal ? <HBars max={refTotal} text={share(refTotal)} rows={refs.map(([k, v]) => ({ label: REF[k] || k, value: v }))} /> : <Empty compact>V tomto období žádná data.</Empty>}
          <div className="mt-3"><Muted>Počítají se zobrazené stránky; přechody mezi našimi stránkami se nepočítají.</Muted></div></Card>
        <Card><H>Návštěvníci podle domény</H>{hosts.length ? <HBars rows={hosts.map(([h, v]) => ({ label: h, value: v }))} /> : <Empty compact>V tomto období žádná data.</Empty>}</Card>
      </div>
      {per.days > 7 && <VisitHeatmap rows={s.by_dow_hour} per={per} />}
      {per.days > 7 && <VisitHoursDays hours={s.by_hour} days={s.by_dow} per={per} />}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <List title="Z jakých webů přišli" col="Web" rows={lists(s.by_referrer_domain, 'name')} />
        <List title="Nejnavštěvovanější stránky" col="Stránka" rows={lists(s.top_paths, 'path')} mono />
        <List title="Konkrétní odkazy" col="Odkaz" note="Přesné stránky, ze kterých lidé přišli" rows={lists(s.top_referrers, 'referrer')} mono link />
        <div className="grid grid-cols-1 gap-4 content-start">
          <Card><H>Zařízení</H>{devTotal ? <HBars max={devTotal} text={share(devTotal)} rows={devices.map(([k, v]) => ({ label: DEVICE[k] || k, value: v }))} /> : <Empty compact>V tomto období žádná data.</Empty>}</Card>
          {s.by_country?.length > 0 && <Card><H>Země</H><div className="flex flex-wrap gap-2">{s.by_country.slice(0, 12).map(c => <span key={c.name} className="text-xs rounded-lg px-2 py-1" style={{ background: '#f1faf7' }}>{c.name} <b>{num(c.count)}</b></span>)}</div></Card>}
        </div>
      </div>
      </>}
    </div>
  )
}
