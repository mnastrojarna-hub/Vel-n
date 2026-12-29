import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { listEpisodes, listPosts, listAdRuns, monthCost, listJobs } from './mktApi'
import { Pill, H, Muted, EP_STATUS, POST_STATUS, JOB_STATUS, JOB_KIND, NETWORKS, czk, dt } from './mktUi'
import { plural } from './mktFold'

// Přehled: co čeká na majitele (mktTodo.js — stejná čísla jako u záložek), co se chystá ke zveřejnění,
// kolik to tento měsíc stálo a co se právě děje.
const linkBtn = { background: 'none', border: 'none', color: '#1a8a18', padding: 0 }
const line = { borderBottom: '1px solid #eef5f1' }
export const Go = ({ onClick, children }) => <button type="button" onClick={onClick} className="text-sm font-extrabold cursor-pointer underline whitespace-nowrap max-lg:min-h-[40px]" style={linkBtn}>{children}</button>

function Todo({ ctx }) {
  const t = ctx.todo
  if (!t) return <Loading compact />
  return (
    <>
      <LoadError error={t.error} onRetry={ctx.bump} what="všechno, co čeká" />
      {!t.items.length && !t.error && <Empty compact>Nic na vás nečeká.</Empty>}
      {t.items.map(x => (
        <div key={x.key} className="flex items-center justify-between gap-3 py-2" style={line}>
          <div className="text-sm min-w-0"><b>{x.title}</b>{x.n > 1 && <b> ({x.n})</b>}<div className="text-xs" style={{ color: x.bad ? '#b91c1c' : '#6b7280' }}>{x.what}</div></div>
          <Go onClick={() => ctx.go(x.tab, { pohled: x.pohled, dil: x.dil, kotva: x.kotva })}>Otevřít</Go>
        </div>
      ))}
    </>
  )
}

export default function MktOverview({ ctx }) {
  const [d, setD] = useState(null)
  const load = useCallback(async () => {
    const [eps, posts, runs, cost, jobs] = await Promise.all([listEpisodes(), listPosts(), listAdRuns(), monthCost(), listJobs(12)])
    setD({ eps, posts, runs, cost, jobs })
  }, [])
  useEffect(() => { load() }, [load, ctx.tick])

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card><H>Čeká na vás{ctx.todo?.total > 0 && ` (${ctx.todo.total})`}</H><Todo ctx={ctx} /></Card>
      {!d ? <Card><Loading compact /></Card> : <Rest d={d} ctx={ctx} load={load} />}
    </div>
  )
}

function Rest({ d, ctx, load }) {
  const err = (r) => (r.ok ? null : r.lost ? 'network' : r.code)
  const upcoming = (d.posts.data || []).filter(p => p.status === 'scheduled' || p.status === 'publishing').sort((a, b) => a.publish_at.localeCompare(b.publish_at)).slice(0, 8)
  const working = (d.eps.data || []).filter(e => ['script_draft', 'drawing', 'producing'].includes(e.status))
  const activeJobs = (d.jobs.data || []).filter(j => (j.status === 'queued' || j.status === 'running') && !j.episode_id)
  const budget = Number(ctx.settings.studio?.monthly_budget_czk || 0), cost = d.cost.data, run = d.runs.data?.[0]
  return (
    <>
      <Card>
        <H>Chystá se ke zveřejnění</H>
        <LoadError error={err(d.posts)} onRetry={load} what="naplánované příspěvky" />
        {d.posts.ok && !upcoming.length && <Muted>Nic naplánovaného.</Muted>}
        {upcoming.map(p => (
          <div key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm" style={line}>
            <div className="min-w-0"><b>{dt(p.publish_at)}</b> · {NETWORKS[p.network]} · {p.mkt_episodes?.number ? `Díl ${p.mkt_episodes.number}` : ''} {p.title}</div>
            <Pill s={POST_STATUS[p.status] || POST_STATUS.scheduled} />
          </div>
        ))}
      </Card>

      <Card>
        <H>Co tento měsíc stála výroba a vyhodnocení</H>
        <LoadError error={err(d.cost)} onRetry={load} what="náklady" />
        {cost && (
          <>
            <div className="text-sm mb-1"><b>{czk(cost.total)}</b>{budget > 0 ? <> z měsíčního rozpočtu <b>{czk(budget)}</b></> : ' · měsíční rozpočet: bez stropu'}</div>
            {budget > 0 && (
              <div className="rounded-btn overflow-hidden mb-2" role="img" aria-label={`Vyčerpáno ${Math.round((cost.total / budget) * 100)} % rozpočtu`} style={{ height: 8, background: '#eef5f1' }}>
                <div style={{ width: `${Math.min(100, (cost.total / budget) * 100)}%`, height: '100%', background: cost.total > budget * 0.9 ? '#f59e0b' : '#74FB71' }} />
              </div>
            )}
            <div className="text-sm">Videa a obrázky {czk(cost.video)} · vyhodnocení kampaní {czk(cost.ads_ai)}</div>
            <div className="mt-1"><Muted>Pojistka sčítá obojí: když se rozpočet vyčerpá, další video se nevyrobí. Útrata za reklamu sem nepatří, ta je ve Výsledcích.</Muted></div>
          </>
        )}
      </Card>

      <Card>
        <H>Co se právě děje</H>
        <LoadError error={err(d.jobs) || err(d.eps)} onRetry={load} what="rozpracované věci" />
        {d.jobs.ok && d.eps.ok && !working.length && !activeJobs.length && <Muted>Nic neběží.</Muted>}
        {working.map(e => (
          <div key={e.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
            <Go onClick={() => ctx.go('videa', { dil: e.id })}>{e.number ? `Díl ${e.number}` : 'Díl'} — {e.title || 'bez názvu'}</Go><Pill s={EP_STATUS[e.status]} />
          </div>
        ))}
        {activeJobs.map(j => (
          <div key={j.id} className="flex items-center justify-between gap-3 py-1.5 text-sm"><div>{JOB_KIND[j.kind] || j.kind}</div><Pill s={JOB_STATUS[j.status]} /></div>
        ))}
        {!ctx.masterOn && activeJobs.length > 0 && <Muted>{plural(activeJobs.length, ['úloha čeká', 'úlohy čekají', 'úloh čeká'])}, protože je Marketing vypnutý.</Muted>}
        {run && (
          <div className="mt-3 pt-3 text-sm" style={{ borderTop: '1px solid #eef5f1' }}>
            <b>Poslední vyhodnocení kampaní:</b> {dt(run.started_at)}{run.status === 'failed' && <span style={{ color: '#b91c1c' }}> — chyba</span>}{' '}
            <Go onClick={() => ctx.go('kampane', { kotva: 'zprava' })}>Zpráva</Go>
          </div>
        )}
      </Card>
    </>
  )
}
