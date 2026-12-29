import { useState, useEffect, useCallback } from 'react'
import Button from '../../components/ui/Button'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { REVENUE_HINT, loadInvoices, revenueIn, sumAmount } from '../../lib/metrics'
import { listFacts, listWeather, campaignSpend, listAdAccounts, lastFactDay } from './mktApi'
import { loadPaid, loadVisits, PAID_HINT } from './mktPaid'
import { Msg, Muted, czk, num } from './mktUi'
import { queueJob, canRun, OffNote } from './mktActions'
import { Group } from './mktFold'
import { Tiles, pct1 } from './mktStats'
import { dateText } from '../../lib/format'
import { PaidChart, CostChart, VisitSources, DaysTable } from './MktDaily'
import MktSources from './MktSources'
import MktSourcesAds from './MktSourcesAds'
import MktHeardFrom from './MktHeardFrom'
import MktSourcesExport from './MktSourcesExport'
import MktWeatherForm from './MktWeatherForm'
import MktConversions from './MktConversions'
import MktMetaConversions from './MktMetaConversions'

// Výsledky → Reklama a rezervace: kolik reklama stála, co přinesla a odkud lidé přišli.
export default function MktAdResults({ ctx, range }) {
  const [d, setD] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [revenue, setRevenue] = useState(null)
  const { from, to } = range
  const load = useCallback(async () => {
    const [facts, weather, paid, spend, accounts, visits, last] = await Promise.all([
      listFacts(from, to), listWeather(from, to), loadPaid({ from, to }), campaignSpend(from, to), listAdAccounts(), loadVisits({ from, to }), lastFactDay()])
    return { facts, weather, paid, spend, accounts, visits, last }
  }, [from, to])
  const reload = useCallback(() => load().then(setD), [load])
  useEffect(() => {
    let alive = true
    load().then(x => { if (alive) setD(x) })
    return () => { alive = false }
  }, [load, ctx.tick])
  // doklady se načtou jednou, období se z nich jen vybírá
  useEffect(() => { let alive = true; loadInvoices().then(r => { if (alive) setRevenue(r) }).catch(() => { if (alive) setRevenue(false) }); return () => { alive = false } }, [])
  if (!d) return <Loading />

  const err = (r) => (r.ok ? null : r.lost ? 'network' : r.error || r.code)
  const rows = (d.facts.data || []).map(r => ({ ...r, bookings_paid: Number(r.bookings_paid), ad_cost_czk: Number(r.ad_cost_czk),
    band: r.expected_low == null ? null : [Number(r.expected_low), Number(r.expected_high)], expected: r.expected == null ? null : Number(r.expected) }))
  const weather = new Map((d.weather.data || []).map(x => [x.day, x]))
  const sum = (k) => rows.reduce((a, r) => a + Number(r[k] || 0), 0)
  const paid = d.paid.data?.total, cost = d.spend.ok ? d.spend.data.reduce((a, r) => a + Number(r.cost_czk || 0), 0) : null
  const income = revenue ? sumAmount(revenueIn(revenue, from, to)) : null
  const last = d.last.data?.[0]?.day

  async function compute() {
    if (busy) return
    setBusy(true); setMsg(null)
    const m = await queueJob('measure', {}, 'Přepočet je zařazený — čísla se tu za chvíli sama obnoví.')
    setBusy(false); setMsg(m)
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <LoadError error={err(d.paid)} onRetry={reload} what="zaplacené rezervace" />
      <LoadError error={err(d.spend)} onRetry={reload} what="útratu za reklamu" />
      <Tiles items={[
        { label: 'Zaplacené rezervace', value: paid ? num(paid.paid) : '—', hint: PAID_HINT,
          sub: paid && `web ${num(d.paid.data.web.paid)} · appka ${num(d.paid.data.app.paid)}${d.paid.data.other.paid ? ` · jinde ${num(d.paid.data.other.paid)}` : ''}${paid.sub ? ` · navíc z předplatného ${num(paid.sub)}` : ''}` },
        { label: 'Tržba podle dokladů', value: income != null ? czk(income) : revenue === false ? 'nenačteno' : '…', hint: REVENUE_HINT, sub: 'celá firma, stejné číslo jako ve Finance' },
        { label: 'Útrata za reklamu', value: cost == null ? '—' : czk(cost), hint: 'Skutečná útrata, jak ji naúčtovaly reklamní systémy (Google Ads, Sklik, Facebook a Instagram).',
          sub: cost > 0 && income > 0 ? `${pct1(cost, income)} z tržby podle dokladů` : cost === 0 ? 'v období žádná útrata' : undefined },
        { label: 'Návštěvníci webu', value: d.visits.ok ? num(d.visits.data?.unique_visitors) : rows.length ? num(sum('visits')) : '—', hint: 'Skuteční lidé bez botů; kdo přišel dva dny, počítá se dvakrát. Stejné číslo jako v pohledu Návštěvnost webu.', sub: 'součet denních návštěvníků' },
      ]} />
      <Muted>{PAID_HINT} Tržba podle dokladů = přijaté platby minus dobropisy podle data dokladu, proto nesedí na korunu s cenou rezervací v tabulkách níže.</Muted>

      <LoadError error={err(d.facts)} onRetry={reload} what="denní čísla" />
      {d.facts.ok && !rows.length && <Empty compact hint={last ? `Poslední spočítaný den: ${dateText(last)}.` : 'Po zapnutí Marketingu se počítají každý den sama.'}>Za tohle období nejsou denní čísla spočítaná.</Empty>}
      {rows.length > 0 && <PaidChart rows={rows} weather={weather} paid={paid?.paid} />}
      <div className="flex items-center gap-3 flex-wrap">
        <Button small onClick={compute} disabled={busy || !canRun(ctx, 'measure')}>{busy ? 'Zařazuji…' : 'Přepočítat denní čísla'}</Button>
        <span className="text-xs" style={{ color: '#6b7280' }}>Počítají se samy každý den{last ? `, naposledy do ${dateText(last)}` : ''}.</span>
        <OffNote ctx={ctx} />
      </div>
      {msg && <Msg m={msg} />}

      <Group all>Odkud rezervace přišly</Group>
      <MktSources ctx={ctx} range={range} spend={d.spend} accounts={d.accounts} paid={paid?.paid} cancelled={d.paid.data?.cancelledPaid} />
      <MktSourcesAds ctx={ctx} range={range} />
      <MktHeardFrom ctx={ctx} range={range} />

      {rows.length > 0 && <Group>Den po dni</Group>}
      {sum('ad_cost_czk') > 0 && <CostChart rows={rows} weather={weather} />}
      {rows.length > 0 && <VisitSources rows={rows} />}
      {rows.length > 0 && <DaysTable rows={rows} weather={weather} />}

      <Group>Nastavení měření a podklady</Group>
      <MktConversions ctx={ctx} />
      <MktMetaConversions ctx={ctx} />
      <MktSourcesExport ctx={ctx} />
      <MktWeatherForm ctx={ctx} />
    </div>
  )
}
