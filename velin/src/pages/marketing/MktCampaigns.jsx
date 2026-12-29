import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { listCampaignDays } from './mktApi'
import { H, Muted, Msg, Pill, PLATFORMS, czk, num, dt } from './mktUi'
import { channelText, campState, campPill, lastDays } from './mktCamp'
import { PeriodPicker, rangeOf } from './MktPeriod'
import { queueJob } from './mktActions'

// Jedna tabulka všech kampaní za zvolené období (čísla hlásí reklamní systémy).
function sumUp(days, accounts) {
  const map = new Map(), last = lastDays(days), platform = Object.fromEntries(accounts.map(a => [a.id, a.platform]))
  for (const r of days) {   // řádky jdou od nejnovějšího dne → první výskyt nese aktuální stav
    const k = `${r.account_id}:${r.external_id}`
    if (!map.has(k)) map.set(k, { ...r, key: k, platform: platform[r.account_id], state: campState(r, last[r.account_id], platform[r.account_id]), cost: 0, clicks: 0, conv: 0 })
    const c = map.get(k)
    c.cost += Number(r.cost_czk); c.clicks += Number(r.clicks); c.conv += Number(r.conversions)
  }
  return [...map.values()].sort((a, b) => b.cost - a.cost)
}
const GONE = ['removed', 'inactive']

export default function MktCampaigns({ ctx, accounts }) {
  const [d, setD] = useState(null)      // { key, rows }
  const [err, setErr] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [all, setAll] = useState(false)
  const r = rangeOf(ctx.period), key = `${r.from}|${r.to}`
  const load = useCallback(async () => {
    const x = await listCampaignDays(r.from, r.to)
    if (x.ok) { setD({ key, days: x.data }); setErr(null) } else setErr(x.lost ? 'network' : x.code)
  }, [key])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [load, ctx.tick])
  const ads = ctx.settings.ads || {}
  const canSync = ['google_ads', 'sklik', 'meta_ads'].some(p => ads[p]?.enabled) || ads.meta_ads?.sync === true

  async function sync() {
    if (busy) return
    setBusy(true); setMsg(null)
    const m = await queueJob('ads_sync', { trigger: 'manual' }, 'Zařazeno — čerstvá čísla se tu objeví sama, obvykle do 5 minut.')
    setBusy(false); setMsg(m)
  }
  const rows = d?.key === key ? sumUp(d.days, accounts) : null
  const hidden = (rows || []).filter(c => GONE.includes(c.state) && !(c.cost > 0)).length
  const shown = (rows || []).filter(c => all || !GONE.includes(c.state) || c.cost > 0)
  const sum = (k) => (rows || []).reduce((a, c) => a + c[k], 0)

  return (
    <Card>
      <H right={<Button small onClick={sync} disabled={busy || !ctx.masterOn || !canSync}>Stáhnout čerstvá čísla</Button>}>Všechny kampaně</H>
      <PeriodPicker value={ctx.period} onChange={ctx.setPeriod} className="mb-3" />
      {msg && <div className="mb-3"><Msg m={msg} /></div>}
      {accounts.map(a => (
        <div key={a.id} className="text-xs mb-1" style={{ color: a.last_error ? '#b91c1c' : '#6b7280' }}>
          {PLATFORMS[a.platform]} {a.name || a.external_id}: {a.last_error ? `stažení se nepovedlo — ${a.last_error}` : `staženo ${dt(a.last_sync_at)}`}
        </div>
      ))}
      <LoadError error={err} onRetry={load} what="čísla kampaní" />
      {!rows && !err && <Loading compact />}
      {rows && !rows.length && <Empty compact hint="Čísla se stahují z reklamních systémů zapnutých v Nastavení → Pokročilé.">Za toto období nejsou stažená žádná čísla.</Empty>}
      {!!shown.length && (
        <>
          <Table stack className="mt-2">
            <thead><TRow header><TH>Kampaň</TH><TH>Stav</TH><TH>Denní rozpočet</TH><TH>Útrata</TH><TH>Kliky</TH><TH>Konverze</TH><TH>Cena za konverzi</TH></TRow></thead>
            <tbody>
              {shown.map(c => (
                <TRow key={c.key}>
                  <TD className="mg-stack-full"><b>{c.name || 'bez názvu'}</b><div className="text-xs" style={{ color: '#6b7280' }}>{PLATFORMS[c.platform] || ''}{c.channel && ` · ${channelText(c.channel)}`}{c.meta?.shared_budget && ' · sdílený rozpočet'}</div></TD>
                  <TD><Pill s={campPill(c.state)} /></TD>
                  <TD>{c.budget_czk != null ? czk(c.budget_czk) : '—'}</TD><TD bold>{czk(c.cost)}</TD><TD>{num(c.clicks)}</TD><TD>{num(c.conv, 1)}</TD><TD>{c.conv > 0 ? czk(c.cost / c.conv) : '—'}</TD>
                </TRow>
              ))}
              <TRow><TD bold className="mg-stack-full">Celkem</TD><TD className="mg-hide-phone" /><TD className="mg-hide-phone" /><TD bold label="Útrata">{czk(sum('cost'))}</TD><TD bold label="Kliky">{num(sum('clicks'))}</TD><TD bold label="Konverze">{num(sum('conv'), 1)}</TD><TD bold label="Cena za konverzi">{sum('conv') > 0 ? czk(sum('cost') / sum('conv')) : '—'}</TD></TRow>
            </tbody>
          </Table>
          <div className="mt-2 grid gap-1">
            {(hidden > 0 || all) && <div><button type="button" onClick={() => setAll(v => !v)} className="text-sm font-extrabold underline cursor-pointer max-lg:min-h-[40px]" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18' }}>{all ? 'Skrýt odstraněné bez útraty' : `Ukázat i odstraněné bez útraty (${hidden})`}</button></div>}
            <Muted>Konverze hlásí reklamní systémy; část zákazníků bez souhlasu s cookies v nich chybí. Skutečné zaplacené rezervace jsou ve Výsledcích.</Muted>
          </div>
        </>
      )}
    </Card>
  )
}
