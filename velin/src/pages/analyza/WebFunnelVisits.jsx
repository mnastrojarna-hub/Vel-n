import { useEffect, useMemo, useState, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import Card from '../../components/ui/Card'
import { LoadError } from '../../components/ui/States'
import { localIso } from '../../lib/localDate'
import { dateText } from '../../lib/format'
import { H, Muted, num } from '../marketing/mktUi'
import { Tiles, HBars, pct1 } from '../marketing/mktStats'
import { inPeriod } from '../marketing/mktFunnelData'

// Návštěvy proti zahájeným rezervacím + kdo si spočítal cenu. Zdroj: RPC `get_web_engagement_daily`
// (tabulka `web_engagement`): web — /api/engage z js/engage.js (člověk aspoň 5 s na stránce a reagoval, bez botů;
// „calc“ = kalkulačka ceny v katalogu), appka — core/engagement_service.dart (aspoň 5 s v popředí a dotyk;
// „calc“ = formulář spočítal cenu). Zahájené rezervace se srovnávají jen za dny, kdy už se návštěvy měřily.
const ALL = () => true
const TEXT = {
  web: { calc: 'Použili kalkulačku ceny', started: 'Zahájili rezervaci', since: 'webu', sub: 'lidé za den, bez botů',
    visit: 'Návštěva = člověk byl na libovolné stránce aspoň 5 sekund a reagoval (myš, dotyk, klávesa); jeden člověk = jedna návštěva za den. Číslo je proto nižší než v pohledu Návštěvnost webu, kde se počítá každý příchozí.' },
  app: { calc: 'Spočítali cenu ve formuláři', started: 'Došli k platbě', since: 'nové verze appky', sub: 'lidé za den (Android i iPhone)',
    visit: 'Návštěva = appka byla aspoň 5 sekund otevřená a člověk se dotkl displeje; „Spočítali cenu“ = formulář ukázal cenu za vybraný termín; jeden člověk = jedna návštěva za den.' },
}

export default function WebFunnelVisits({ source = 'web', range, period = { type: 'all' }, inPhase = ALL, bookings }) {
  const L = TEXT[source] || TEXT.web
  const [days, setDays] = useState(null)
  const [error, setError] = useState(null)
  const load = useCallback(() => supabase.rpc('get_web_engagement_daily', { p_source: source }).then(({ data, error: e }) => (
    e ? { error: e.message || 'chyba' } : { days: (data || []).map(r => ({ ...r, at: `${r.day}T12:00:00` })) })), [source])
  const put = (r) => { setError(r.error || null); if (r.days) setDays(r.days) }
  useEffect(() => { let alive = true; load().then(r => { if (alive) put(r) }); return () => { alive = false } }, [load])

  const m = useMemo(() => {
    if (!days) return null
    const rows = inPeriod(days, range, period, 'at').filter(r => inPhase(new Date(r.at)))
    const firstDay = days.reduce((a, r) => (!a || r.day < a ? r.day : a), null), sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0)
    return { visits: sum('visits'), calc: sum('calc'), started: firstDay ? bookings.filter(b => b.created_at && localIso(new Date(b.created_at)) >= firstDay).length : 0, firstDay }
  }, [days, range, period, inPhase, bookings])

  if (error) return <LoadError error={error} onRetry={() => load().then(put)} what="návštěvy" />
  if (!m) return null
  return (
    <Card>
      <H>Návštěvy a zahájené rezervace</H>
      <Tiles items={[
        { label: 'Návštěvy', value: num(m.visits), sub: L.sub },
        { label: L.calc, value: num(m.calc), sub: `${pct1(m.calc, m.visits)} z návštěv` },
        { label: L.started, value: num(m.started), sub: 'za stejné dny jako návštěvy' },
        { label: 'Z návštěv zahájilo', value: pct1(m.started, m.visits), sub: `${num(m.started)} z ${num(m.visits)} návštěv` },
      ]} />
      <div className="mt-4"><HBars max={Math.max(1, m.visits, m.calc, m.started)} text={r => `${num(r.value)} · ${pct1(r.value, m.visits)}`}
        rows={[{ label: 'Návštěvy (aspoň 5 sekund, jen lidé)', value: m.visits }, { label: L.calc, value: m.calc }, { label: L.started, value: m.started, color: '#1a2e22' }]} /></div>
      <div className="mt-3"><Muted>{m.firstDay ? `Měří se od ${dateText(m.firstDay)}.` : `Zatím žádná data — měření běží od nasazení ${L.since}.`} {L.visit}</Muted></div>
    </Card>
  )
}
