import { useState, useEffect, useMemo, useCallback } from 'react'
import Card from '../../components/ui/Card'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import TimePeriodSelector, { getTimePeriodLabel } from '../analyza/TimePeriodSelector'
import WebFunnelVisits from '../analyza/WebFunnelVisits'
import { H, Muted, num } from './mktUi'
import { rangeText } from './MktPeriod'
import { Tiles, HBars, SortTable, pct1 } from './mktStats'
import { FUNNEL, loadFunnel, computeFunnel, inPeriod } from './mktFunnelData'

// Společný základ obou cest k rezervaci (web, appka): období, kroky, stavy, zařízení a doklady.
// `range` = období z Marketingu (Výsledky); bez něj si obrazovka drží vlastní volič období.
const ALL = () => true
const Dot = ({ color }) => <span style={{ width: 10, height: 10, borderRadius: 3, background: color, display: 'inline-block', marginRight: 6 }} />

export default function MktFunnel({ source, range, T, inPhase = ALL, phaseBar = null, phaseNote = '' }) {
  const [raw, setRaw] = useState(null)
  const [error, setError] = useState(null)
  const [period, setPeriod] = useState({ type: 'all' })
  const load = useCallback(() => { setError(null); return loadFunnel(source).then(setRaw).catch(e => setError(e?.message || 'chyba')) }, [source])
  useEffect(() => { load() }, [load])
  const m = useMemo(() => raw && computeFunnel(source, raw, inPeriod(raw.bookings, range, period).filter(b => inPhase(b.created_at ? new Date(b.created_at) : null))), [raw, source, range, period, inPhase])
  const { stages, groups } = FUNNEL[source]
  const columns = useMemo(() => [
    { key: 'label', label: 'Stav', str: true, bold: true, full: true, cell: r => <><Dot color={r.color} />{r.label}</> },
    ...Object.entries(groups).map(([k, label]) => ({ key: k, label, right: true, value: r => r.by[k], cell: r => num(r.by[k]) })),
    { key: 'sum', label: 'Celkem', right: true, bold: true, cell: r => num(r.sum) },
  ], [groups])
  const when = range ? rangeText(range) : getTimePeriodLabel(period)
  const bars = <>{!range && <TimePeriodSelector value={period} onChange={setPeriod} />}{phaseBar}</>

  if (error) return <>{bars}<LoadError error={error} onRetry={load} what="cestu k rezervaci" /></>
  if (!m) return <>{bars}<Loading /></>
  const of = (n) => `${pct1(n, m.total)} ze zahájených`
  const steps = T.steps(m), list = Object.entries(stages).map(([k, s]) => ({ key: k, ...s, sum: m.byStage[k], by: m.stageBy[k] }))
  return (
    <div>
      {bars}
      {phaseNote && <div className="mb-3"><Muted>{phaseNote}</Muted></div>}
      <div className="grid grid-cols-1 gap-4">
        {raw.partial && <LoadError error="Část údajů (doklady, motorky nebo instalace appky) se nenačetla — čísla o dokladech a zařízeních nemusí sedět." onRetry={load} what="všechny údaje" />}
        {m.total === 0 ? <Card><Empty compact>{T.empty} v období {when}.</Empty></Card> : (
          <Tiles items={[
            { label: T.started, value: num(m.total), sub: when },
            { label: 'Nedokončeno', value: num(m.unfinished), sub: of(m.unfinished) },
            { label: 'Zaplaceno', value: num(m.paid), sub: `${of(m.paid)}${m.paidCancelled ? ` · z toho ${num(m.paidCancelled)} později zrušeno` : ''}`, hint: 'Kdo dorazil až k zaplacení, i když rezervaci později zrušil. Tržby a počty v pohledu Reklama a rezervace zrušené nepočítají.' },
            T.tile(m),
          ]} />
        )}
        <WebFunnelVisits source={source} range={range} period={period} inPhase={inPhase} bookings={m.rows} />
        {m.total > 0 && <>
          <Card>
            <H>Kde zákazníci odpadají</H>
            <HBars max={m.total} text={r => `${num(r.value)} · ${pct1(r.value, m.total)}`} rows={steps.map((s, i) => ({ ...s, note: i > 0 && steps[i - 1].value > s.value ? `(${s.missing || 'odpadlo'} ${num(steps[i - 1].value - s.value)})` : null }))} />
          </Card>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <H>Jak rezervace skončily</H>
              <HBars max={m.total} text={r => `${num(r.value)} · ${pct1(r.value, m.total)}`} rows={list.map(s => ({ label: s.label, value: s.sum, color: s.color }))} />
            </Card>
            <Card>
              <H>{T.whereTitle}</H>
              {m.unfinished === 0 ? <Muted>Žádné nedokončené rezervace.</Muted> : <>
                <HBars max={m.unfinished} text={r => `${num(r.value)} · ${pct1(r.value, m.unfinished)}`} rows={Object.entries(groups).filter(([k]) => m.unfinishedBy[k] > 0).map(([k, label]) => ({ label, value: m.unfinishedBy[k] }))} />
                {T.ratio(m.unfinishedBy) && <div className="mt-3"><Muted>{T.ratio(m.unfinishedBy)}</Muted></div>}
              </>}
            </Card>
          </div>
          <div><div className="mb-2 text-sm font-extrabold">{T.byTitle}</div><SortTable columns={columns} rows={list} rowKey={r => r.key} /></div>
          <Tiles items={[
            { label: 'Doklady vyplněné', value: num(m.docsDone), sub: of(m.docsDone) },
            { label: 'Doklady nevyplněné', value: num(m.total - m.docsDone), sub: of(m.total - m.docsDone) },
            T.docsTile(m),
            { label: 'Zaplaceno, doklady chybí', value: num(m.paidNoDocs), sub: T.docsSub },
          ]} />
        </>}
        <Muted>{T.about} „Doklady vyplněné“ = nahraná fotka dokladu nebo ověření na profilu zákazníka (u dětské motorky bez řidičského průkazu). Stav dokladů patří zákazníkovi, ne rezervaci — kdo má doklady ověřené z dřívějška, má je vyplněné i u nedokončené rezervace. Testovací rezervace se nepočítají.</Muted>
      </div>
    </div>
  )
}
