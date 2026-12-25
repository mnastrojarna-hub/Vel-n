import { useState, useEffect } from 'react'
import Card from '../../components/ui/Card'
import { listEpisodes, listPosts, listProposals, listAdRuns, monthCost, listJobs } from './mktApi'
import { Spinner, Pill, H, Muted, EP_STATUS, POST_STATUS, JOB_STATUS, JOB_KIND, NETWORKS, czk, dt } from './mktUi'

// Přehled: co čeká na majitele, co se chystá ke zveřejnění, kolik to tento měsíc stálo a co se právě děje.
const linkBtn = { background: 'none', border: 'none', color: '#1a8a18', padding: 0 }

export default function MktOverview({ ctx }) {
  const [d, setD] = useState(null)
  useEffect(() => {
    let alive = true
    Promise.all([listEpisodes(), listPosts(), listProposals(), listAdRuns(), monthCost(), listJobs(12)]).then(([e, p, pr, runs, cost, jobs]) => {
      if (alive) setD({ eps: e.data || [], posts: p.data || [], props: pr.data || [], runs: runs.data || [], cost: cost.data || { video: 0, ads_ai: 0 }, jobs: jobs.data || [] })
    })
    return () => { alive = false }
  }, [ctx.tick])
  if (!d) return <Spinner />

  const by = (s) => d.eps.filter(e => e.status === s)
  const waiting = [
    ...by('script_review').map(e => ({ e, what: 'Scénář ke schválení' })),
    ...by('images_review').map(e => ({ e, what: 'Obrázky scén ke schválení' })),
    ...by('video_review').map(e => ({ e, what: 'Video ke schválení' })),
    ...by('approved').map(e => ({ e, what: 'Schváleno — naplánovat zveřejnění' })),
    ...by('failed').map(e => ({ e, what: 'Chyba — zkusit znovu' })),
  ]
  const proposals = d.props.filter(p => p.status === 'proposed')
  const upcoming = d.posts.filter(p => p.status === 'scheduled' || p.status === 'publishing').sort((a, b) => a.publish_at.localeCompare(b.publish_at)).slice(0, 8)
  const failedPosts = d.posts.filter(p => p.status === 'failed')
  const working = [...by('script_draft'), ...by('drawing'), ...by('producing')]
  const budget = Number(ctx.settings.studio?.monthly_budget_czk || 0)
  const run = d.runs[0]
  const activeJobs = d.jobs.filter(j => j.status === 'queued' || j.status === 'running')

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <H>Čeká na vás</H>
        {!waiting.length && !proposals.length && !failedPosts.length && <Muted>Nic nečeká. 👍</Muted>}
        {waiting.map(({ e, what }) => (
          <div key={e.id} className="flex items-center justify-between gap-3 py-2" style={{ borderBottom: '1px solid #eef5f1' }}>
            <div className="text-sm"><b>{e.number ? `Díl ${e.number}` : 'Nápad'}</b> — {e.title || 'bez názvu'}<div className="text-xs" style={{ color: '#6b7280' }}>{what}</div></div>
            <button onClick={() => ctx.go('Videa', { id: e.id })} className="text-sm font-extrabold cursor-pointer underline" style={linkBtn}>Otevřít</button>
          </div>
        ))}
        {!!proposals.length && (
          <div className="flex items-center justify-between gap-3 py-2">
            <div className="text-sm"><b>Návrhy změn kampaní:</b> {proposals.length}</div>
            <button onClick={() => ctx.go('Kampaně')} className="text-sm font-extrabold cursor-pointer underline" style={linkBtn}>Rozhodnout</button>
          </div>
        )}
        {!!failedPosts.length && (
          <div className="flex items-center justify-between gap-3 py-2">
            <div className="text-sm" style={{ color: '#b91c1c' }}><b>Nezveřejněné příspěvky (chyba):</b> {failedPosts.length}</div>
            <button onClick={() => ctx.go('Příspěvky')} className="text-sm font-extrabold cursor-pointer underline" style={linkBtn}>Zobrazit</button>
          </div>
        )}
      </Card>

      <Card>
        <H>Chystá se ke zveřejnění</H>
        {!upcoming.length && <Muted>Nic naplánovaného.</Muted>}
        {upcoming.map(p => (
          <div key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm" style={{ borderBottom: '1px solid #eef5f1' }}>
            <div><b>{dt(p.publish_at)}</b> · {NETWORKS[p.network]} · {p.mkt_episodes?.number ? `Díl ${p.mkt_episodes.number}` : ''} {p.title}</div>
            <Pill s={POST_STATUS[p.status] || POST_STATUS.scheduled} />
          </div>
        ))}
      </Card>

      <Card>
        <H>Náklady tento měsíc</H>
        <div className="text-sm mb-1"><b>Výroba videí:</b> {czk(d.cost.video)}{budget > 0 && <> z {czk(budget)}</>}</div>
        {budget > 0 && (
          <div className="rounded-btn overflow-hidden mb-3" style={{ height: 8, background: '#eef5f1' }}>
            <div style={{ width: `${Math.min(100, (d.cost.video / budget) * 100)}%`, height: '100%', background: d.cost.video > budget * 0.9 ? '#f59e0b' : '#74FB71' }} />
          </div>
        )}
        <div className="text-sm"><b>Vyhodnocení kampaní (Claude):</b> {czk(d.cost.ads_ai)}</div>
        <Muted>Útrata v reklamních systémech je v záložce Kampaně a Měření.</Muted>
      </Card>

      <Card>
        <H>Co se právě děje</H>
        {!working.length && !activeJobs.length && <Muted>Nic neběží.</Muted>}
        {working.map(e => (
          <div key={e.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
            <div><b>{e.number ? `Díl ${e.number}` : 'Díl'}</b> — {e.title || 'bez názvu'}</div><Pill s={EP_STATUS[e.status]} />
          </div>
        ))}
        {activeJobs.filter(j => !j.episode_id).map(j => (
          <div key={j.id} className="flex items-center justify-between gap-3 py-1.5 text-sm"><div>{JOB_KIND[j.kind] || j.kind}</div><Pill s={JOB_STATUS[j.status]} /></div>
        ))}
        {run && (
          <div className="mt-3 pt-3 text-sm" style={{ borderTop: '1px solid #eef5f1' }}>
            <b>Poslední vyhodnocení kampaní:</b> {dt(run.started_at)}{run.status === 'failed' && <span style={{ color: '#b91c1c' }}> — chyba</span>}{' '}
            <button onClick={() => ctx.go('Kampaně')} className="font-extrabold cursor-pointer underline" style={linkBtn}>Zpráva</button>
          </div>
        )}
      </Card>
    </div>
  )
}
