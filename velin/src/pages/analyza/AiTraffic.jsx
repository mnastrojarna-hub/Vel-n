import { useEffect, useState, useCallback } from 'react'
import Card from '../../components/ui/Card'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { H, Muted, Notice, num } from '../marketing/mktUi'
import { useOwnPeriod } from '../marketing/MktPeriod'
import { Tiles, HBars, pct1 } from '../marketing/mktStats'
import { Fold } from '../marketing/mktFold'
import { SOURCES, loadAi, dailySeries, pairs, pageRows } from '../marketing/mktAi'
import MktAiPages, { AiLine } from '../marketing/MktAiPages'
import MktAiPartners from '../marketing/MktAiPartners'
import MktAiCitations from '../marketing/MktAiCitations'

// Návštěvy z AI — jediné místo pro roboty, partnery, asistenty a chat na webu (dřív Analýza → AI traffic
// a Texty webu → AI návštěvnost). `range` = období z Marketingu; bez něj vlastní volič.
export default function AiTraffic({ range: given }) {
  const [range, picker] = useOwnPeriod(given)
  const [d, setD] = useState(null)
  const load = useCallback(() => loadAi(range), [range])
  useEffect(() => { let alive = true; load().then(x => { if (alive) setD(x) }); return () => { alive = false } }, [load])
  const reload = () => load().then(setD)
  // po vytvoření klíče jen seznam partnerů — okno s klíčem (ukáže se jednou) musí zůstat otevřené
  const reloadPartners = () => load().then(x => setD(prev => ({ ...prev, partners: x.partners })))
  if (!d) return <>{picker}<Loading /></>

  const s = d.stats.data || {}, total = Number(s.total_requests || 0), bookings = Number(s.bookings_from_ai || 0)
  const bySource = pairs(s.by_source, 'source'), bots = pairs(s.by_bot, 'bot'), of = (k) => bySource.find(x => x[0] === k)?.[1] || 0
  const read = pageRows(s.top_paths).filter(r => r.count > 0).length
  return (
    <div className="grid grid-cols-1 gap-4">
      {picker}
      <LoadError error={d.stats.error} onRetry={reload} what="návštěvy z AI" />
      {d.stats.missing && <Notice tone="warn">Databáze zatím neumí návštěvy z AI sečíst (chybí get_ai_traffic_stats). Jakmile bude tahle část nasazená, čísla se tu objeví sama.</Notice>}
      {!d.stats.error && !d.stats.missing && <>
        <Tiles cols="lg:grid-cols-4" items={[
          { label: 'Návštěvy z AI celkem', value: num(total), sub: `${num(bots.length)} různých robotů` },
          { label: 'Roboti čtou web', value: num(of('crawler')), sub: 'GPTBot, ClaudeBot…' },
          { label: 'Partneři a asistenti', value: num(of('rest_api') + of('mcp')), sub: 'dotazy na naše data' },
          { label: 'Chat na webu', value: num(of('widget')), sub: 'zprávy zákazníků' },
          { label: 'Rezervace z AI', value: num(bookings), sub: 'založené přes partnera, asistenta nebo chat' },
          { label: 'Kolik návštěv vedlo k rezervaci', value: bookings ? pct1(bookings, total) : '—', sub: 'orientačně' },
        ]} />
        <Muted>Tady jsou stroje, ne lidé — lidé a ostatní roboti jsou v pohledu Návštěvnost webu. Člověk, který přišel kliknutím z ChatGPT, se počítá mezi lidi.</Muted>
        {total === 0 && <Empty compact hint="Roboti AI objeví web za několik dní až týdnů od nasazení. Zkontrolujte, že je na webu mapa webu (sitemap.xml) a llms.txt a že je robots.txt neblokuje.">V tomto období žádná návštěva z AI.</Empty>}
        {total > 0 && <>
          <Card><H>Den po dni</H><AiLine data={dailySeries(s.daily_timeline, range)} /></Card>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card><H>Kdo se ptal</H><HBars max={total} text={r => `${num(r.value)} (${pct1(r.value, total)})`} rows={bySource.map(([k, v]) => ({ label: SOURCES[k] || k, value: v }))} /></Card>
            <Card><H>Nejčastější roboti</H>{bots.length ? <HBars rows={bots.slice(0, 12).map(([k, v]) => ({ label: k === 'unknown' ? 'Neznámý' : k, value: v }))} /> : <Muted>Žádný robot se nepředstavil.</Muted>}</Card>
          </div>
        </>}
        <Fold id="ai.pages" title="Které stránky AI čte" defaultOpen summary={read ? `${num(read)} čtených stránek` : 'v období žádná'}><MktAiPages topPaths={s.top_paths} range={range} /></Fold>
      </>}
      <MktAiPartners part={d.partners} topPartners={s.top_partners} onChanged={reload} onCreated={reloadPartners} />
      <MktAiCitations part={d.citations} onChanged={reload} />
    </div>
  )
}
