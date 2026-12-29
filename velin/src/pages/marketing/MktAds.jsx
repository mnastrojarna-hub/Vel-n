import { useState, useEffect, useCallback } from 'react'
import { Loading, LoadError } from '../../components/ui/States'
import { listAdAccounts, listAdRuns, listProposals } from './mktApi'
import { Notice, Muted, dt } from './mktUi'
import { Fold } from './mktFold'
import { capText, usdText, writesOn } from './mktMoney'
import { CostLegend, OffNote } from './mktActions'
import MktProposals from './MktProposals'
import MktRules from './MktRules'
import MktAdsArchive from './MktAdsArchive'
import MktMetaMedia from './MktMetaMedia'
import MktBuilds from './MktBuilds'
import MktCampaigns from './MktCampaigns'

// Kampaně: nová kampaň ve čtyřech krocích, návrhy změn, jedna tabulka všech kampaní; zpráva, pravidla, zálohy
// a podklady jsou pod „Pokročilé“. Pojistky a stropy hlídá marketing-worker/src/ads/guard.js — tady se jen ukazují.
export const MODE = {
  shadow: 'Jen navrhuje — do reklamních systémů se nic nezapisuje.',
  approve: 'Změny se provádějí až po schválení.',
  auto: 'Drobnosti (vylučující slova) provádí sám, ostatní po schválení.',
}

/** Zpráva správce: odstavce, odrážky, nadpisy a **tučně** — vždy jako text, nikdy jako HTML. */
export function Report({ text }) {
  const bold = (l) => l.split(/(\*\*[^*]+\*\*)/).map((x, i) => (x.startsWith('**') && x.endsWith('**') ? <b key={i}>{x.slice(2, -2)}</b> : x))
  return (
    <div className="text-sm grid gap-1.5" style={{ color: '#1a2e22' }}>
      {String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
        if (/^#{1,4}\s/.test(l)) return <div key={i} className="font-extrabold mt-2">{bold(l.replace(/^#+\s*/, ''))}</div>
        if (/^[-*•]\s/.test(l)) return <div key={i} style={{ paddingLeft: 14, textIndent: -10 }}>• {bold(l.replace(/^[-*•]\s*/, ''))}</div>
        return <div key={i}>{bold(l)}</div>
      })}
    </div>
  )
}

export default function MktAds({ ctx }) {
  const ads = ctx.settings.ads || {}
  const [d, setD] = useState(null)
  const load = useCallback(async () => {
    const [accounts, runs, props] = await Promise.all([listAdAccounts(), listAdRuns(), listProposals()])
    setD({ accounts, runs, props })
  }, [])
  useEffect(() => { load() }, [load, ctx.tick])
  if (!d) return <Loading />
  const err = (r) => (r.ok ? null : r.lost ? 'network' : r.code)
  const on = ['google_ads', 'sklik', 'meta_ads'].filter(p => ads[p]?.enabled)
  const accounts = d.accounts.data || []

  return (
    <div className="grid grid-cols-1 gap-4">
      <Notice>
        <div className="text-sm"><b>Kampaně schvaluje a spouští jen majitel.</b> Nová kampaň vznikne vždy pozastavená a nic neutrácí, dokud ji majitel nespustí.</div>
        <div className="text-sm mt-1"><b>Správce kampaní:</b> {MODE[ads.mode] || MODE.shadow}{(ads.mode || 'shadow') !== 'shadow' && ads.write_enabled !== true && <b style={{ color: '#92400e' }}> Zápis je ale vypnutý, takže se nezmění nic.</b>}</div>
        <div className="text-sm mt-1"><b>Stropy útraty:</b> denně {capText(ads.daily_cap_czk)} · měsíčně {capText(ads.monthly_cap_czk)}{ads.meta_ads?.enabled && <> · z toho Facebook a Instagram měsíčně {capText(ads.meta_ads?.monthly_cap_czk)}</>} · rozpočet kampaně jde najednou změnit nejvýš o {Number(ads.max_change_pct) || 0} %.</div>
        {writesOn(ads) && !(Number(ads.daily_cap_czk) > 0) && !(Number(ads.monthly_cap_czk) > 0) && <div className="text-sm mt-1 font-bold" style={{ color: '#92400e' }}>Žádný strop není nastavený — pojistka útratu neomezuje. Nastavíte ho v Nastavení → Pokročilé.</div>}
        {!on.length && <div className="text-sm mt-1" style={{ color: '#92400e' }}>Žádný reklamní systém není zapnutý (Nastavení → Pokročilé → Správce kampaní).</div>}
        <div className="mt-2 grid gap-1"><OffNote ctx={ctx} /><CostLegend /></div>
      </Notice>

      <section id="mkt-nove"><MktBuilds ctx={ctx} /></section>
      <section id="mkt-navrhy">
        <LoadError error={err(d.props)} onRetry={load} what="návrhy změn" />
        {d.props.ok && <MktProposals ctx={ctx} rows={d.props.data || []} lastRun={d.runs.data?.[0]} canRun={on.length > 0} onChanged={() => { load(); ctx.bump() }} />}
      </section>
      <LoadError error={err(d.accounts)} onRetry={load} what="reklamní účty" />
      <MktCampaigns ctx={ctx} accounts={accounts} />

      <Fold id="ads.advanced" title="Pokročilé" summary="zpráva správce · trvalá pravidla · záloha Google Ads · podklady z Facebooku a Instagramu"
        badge={d.runs.data?.[0]?.error ? { label: 'Poslední vyhodnocení skončilo chybou', bg: '#fee2e2', color: '#b91c1c' } : null}>
        <div className="grid grid-cols-1 gap-3">
          <LoadError error={err(d.runs)} onRetry={load} what="zprávy správce" />
          {d.runs.ok && <section id="mkt-zprava"><RunReport runs={d.runs.data || []} settings={ctx.settings} /></section>}
          <MktRules />
          <MktAdsArchive ctx={ctx} />
          <MktMetaMedia ctx={ctx} />
        </div>
      </Fold>
    </div>
  )
}

function RunReport({ runs, settings }) {
  const [openRun, setOpenRun] = useState(null)
  const run = runs.find(r => r.id === openRun) || runs[0]
  return (
    <Fold id="ads.report" title="Zpráva správce" defaultOpen
      summary={run ? `${dt(run.started_at)} · ${run.trigger === 'cron' ? 'automaticky' : 'ručně'}${run.status === 'running' ? ' · právě se vyhodnocuje' : ''}` : 'Zatím neproběhlo žádné vyhodnocení'}
      badge={run?.error ? { label: 'Chyba', bg: '#fee2e2', color: '#b91c1c' } : null}
      right={runs.length > 1 && (
        <select value={run?.id || ''} onChange={e => setOpenRun(e.target.value)} aria-label="Vybrat starší zprávu" className="text-xs rounded-btn" style={{ padding: '5px 8px', border: '1px solid #d4e8e0', background: '#f1faf7' }}>
          {runs.map(r => <option key={r.id} value={r.id}>{dt(r.started_at)}{r.status === 'failed' ? ' — chyba' : ''}</option>)}
        </select>
      )}>
      {!run && <Muted>Zatím neproběhlo žádné vyhodnocení.</Muted>}
      {run && (
        <>
          {run.cost_usd != null && <div className="text-xs mb-2" style={{ color: '#6b7280' }}>Vyhodnocení stálo {usdText(run.cost_usd, settings)}.</div>}
          {run.status === 'running' && <Muted>Právě se vyhodnocuje…</Muted>}
          {run.error && <Notice tone="bad">{run.error}</Notice>}
          {run.report_md && <Report text={run.report_md} />}
        </>
      )}
    </Fold>
  )
}
