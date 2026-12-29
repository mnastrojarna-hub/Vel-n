import Card from '../../components/ui/Card'
import { fileUrl } from './mktApi'
import { H, Muted, czk, dt } from './mktUi'
import { SubFold } from './mktFold'

// Části stránky dílu, které jen ukazují: ukazatel kroku, údaje o dílu, host, kontrola scénáře, historie.
const STEP = { idea: 0, script_draft: 1, script_review: 1, drawing: 2, images_review: 2, producing: 3, video_review: 3, approved: 4, scheduled: 4, published: 5 }
/** U dílu s chybou se krok pozná z toho, co už bylo schválené. */
const stepOf = (e) => (e.status === 'failed' ? (e.images_approved_at ? 3 : e.script_approved_at ? 2 : 1) : STEP[e.status])

export function Steps({ e, bad }) {
  const at = stepOf(e)
  if (at === undefined) return null
  const red = bad || e.status === 'failed'
  return (
    <ol className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs font-extrabold" aria-label="Kde díl je" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {['Scénář', 'Obrázky', 'Video', 'Zveřejnění'].map((t, i) => {
        const n = i + 1, now = at === n, done = at > n
        return (
          <li key={t} aria-current={now ? 'step' : undefined} style={{ padding: '7px 12px', borderRadius: 10, background: now ? (red ? '#fee2e2' : '#1a2e22') : done ? '#dcfce7' : '#f1faf7', color: now ? (red ? '#b91c1c' : '#74FB71') : done ? '#166534' : '#6b7280' }}>
            {n}. {t}{done ? ' — hotovo' : now ? (red ? ' — chyba' : ' — teď') : ''}
          </li>
        )
      })}
    </ol>
  )
}

export function About({ e }) {
  return (
    <Card>
      <H>Údaje o dílu</H>
      <div className="grid gap-1 text-sm" style={{ color: '#4b5563' }}>
        {e.logline && <div className="font-bold" style={{ color: '#1a2e22' }}>{e.logline}</div>}
        {e.seed && <div><b>Zadání:</b> {e.seed}</div>}
        <div><b>Zatím stál:</b> {czk(e.cost_czk)}</div>
        <div><b>MotoGo24:</b> {e.brand_allowed ? 'smí zaznít' : 'v tomto dílu nezazní'}</div>
        <div><b>Verze scénáře:</b> {e.version} · změna {dt(e.updated_at)}</div>
        {e.script?.video_provider && ['producing', 'failed', 'video_review'].includes(e.status) && <Muted>Video tohoto dílu vyrábí {e.script.video_provider === 'google' ? 'Google' : 'Kling'} — zvoleno jen pro tento díl, ostatní díly se řídí Nastavením.</Muted>}
      </div>
    </Card>
  )
}

export function Guests({ e }) {
  const list = e.script?.guests || []
  if (!list.length) return null
  return (
    <Card>
      <H>Host dílu</H>
      <div className="flex flex-wrap gap-4">
        {list.map(g => {
          const card = e.script.art?.guests?.[g.key]
          return (
            <div key={g.key} className="flex items-center gap-2 text-sm" title={g.look}>
              {card && <a href={fileUrl(card)} target="_blank" rel="noreferrer"><img src={fileUrl(card)} alt="" loading="lazy" style={{ width: 64, borderRadius: 8, border: '1px solid #d4e8e0' }} /></a>}
              <div><div className="font-extrabold" style={{ color: '#0f1a14' }}>{g.name}</div>{!card && <div style={{ color: '#6b7280' }}>karta se nakreslí s obrázky</div>}</div>
            </div>
          )
        })}
      </div>
      <div className="mt-2"><Muted>Podle jeho karty se kreslí všechny záběry. Jinou podobu získáte vrácením scénáře k přepsání s komentářem.</Muted></div>
    </Card>
  )
}

export function CheckReport({ r }) {
  return (
    <div className="rounded-card p-3 text-sm" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
      <b>Kontrola návaznosti:</b> {r.ok ? 'v pořádku' : 'jsou výhrady'}{r.summary && ` — ${r.summary}`}
      {(r.issues || []).map((i, n) => (
        <div key={n} className="mt-1" style={{ color: i.severity === 'block' ? '#b91c1c' : '#92400e' }}>• {i.shot ? `Záběr ${i.shot}: ` : ''}{i.problem}{i.fix && ` (${i.fix})`}</div>
      ))}
    </div>
  )
}

const STAGE_NAME = { script: 'scénář', images: 'obrázky', video: 'video' }
const VERDICT = { approve: 'schváleno', redo: 'vráceno k předělání', reject: 'zahozeno' }
export function History({ d }) {
  if (!d.reviews.length) return null
  return (
    <SubFold id="ep.history" title="Historie rozhodnutí" count={`(${d.reviews.length})`}>
      {d.reviews.map(r => (
        <div key={r.id} className="text-xs py-1" style={{ color: '#4b5563' }}>
          {dt(r.created_at)} · {STAGE_NAME[r.stage] || r.stage}{r.shot_id && ` (záběr ${d.shots.find(s => s.id === r.shot_id)?.idx ?? '?'})`} — <b>{VERDICT[r.verdict]}</b>{r.comment && `: ${r.comment}`}
        </div>
      ))}
    </SubFold>
  )
}
