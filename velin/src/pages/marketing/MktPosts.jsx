import { useState, useEffect } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { listPosts, publishNow, fileUrl } from './mktApi'
import { Spinner, Pill, Notice, H, Muted, NETWORKS, POST_STATUS, errText, num, dt } from './mktUi'
import { ask } from '../../lib/ask'

// Příspěvky na všech sítích: co je naplánované, co vyšlo (s posledními čísly) a co se nepovedlo.
const FILTERS = [['Vše', null], ['Naplánované', ['scheduled', 'publishing']], ['Zveřejněné', ['published']], ['Chyby', ['failed']]]
const latest = (p) => [...(p.mkt_post_metrics || [])].sort((a, b) => b.day.localeCompare(a.day))[0]

export default function MktPosts({ ctx }) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState(null)
  const [f, setF] = useState(0)
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)
  const [again, setAgain] = useState(0)
  useEffect(() => {
    let alive = true
    listPosts().then(r => { if (!alive) return; if (r.ok) { setRows(r.data || []); setErr(null) } else setErr(errText(r)) })
    return () => { alive = false }
  }, [ctx.tick, again])
  if (err) return <Notice tone="bad">Příspěvky se nepodařilo načíst — {err}</Notice>
  if (!rows) return <Spinner />
  const list = rows.filter(p => !FILTERS[f][1] || FILTERS[f][1].includes(p.status))

  async function now(p) {
    const question = p.status === 'failed'
      ? `Zkusit znovu na ${NETWORKS[p.network]}? Nejdřív se podívejte přímo na síť, jestli tam video přece jen není — jinak by tam bylo dvakrát.`
      : `Zveřejnit hned na ${NETWORKS[p.network]}?`
    if (!(await ask(question))) return
    setBusy(p.id); setMsg(null)
    const r = await publishNow(p.id)
    setBusy(null); setAgain(x => x + 1)
    const mine = r.data?.posts?.find(x => x.id === p.id)
    if (!r.ok) setMsg({ bad: true, t: errText(r) })
    else if (mine?.state === 'done') setMsg({ t: 'Zveřejněno.' })
    else if (mine?.state === 'failed') setMsg({ bad: true, t: mine.error || 'Zveřejnění se nepodařilo.' })
    else setMsg({ t: 'Zveřejňuje se — síť video zpracovává, dokončí se to do pár minut samo.' })
  }

  return (
    <Card>
      <H>Příspěvky</H>
      <div className="flex gap-1.5 mb-4 flex-wrap">
        {FILTERS.map(([l], i) => (
          <button key={l} onClick={() => setF(i)} className="rounded-btn text-xs font-extrabold uppercase tracking-wide cursor-pointer"
            style={{ padding: '6px 12px', border: 'none', background: f === i ? '#1a2e22' : '#f1faf7', color: f === i ? '#fff' : '#1a2e22' }}>{l}</button>
        ))}
      </div>
      {msg && <div className="mb-3"><Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice></div>}
      {!list.length && <Muted>Žádné příspěvky. Vznikají naplánováním schváleného videa.</Muted>}
      {list.map(p => {
        const m = latest(p)
        return (
          <div key={p.id} className="flex items-start gap-3 py-3 flex-wrap" style={{ borderBottom: '1px solid #eef5f1' }}>
            <div className="rounded-btn overflow-hidden flex-shrink-0" style={{ width: 40, height: 71, background: '#eef5f1' }}>
              {p.thumb_path && <img src={fileUrl(p.thumb_path)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
            </div>
            <div className="flex-1" style={{ minWidth: 180 }}>
              <div className="text-sm font-extrabold">{NETWORKS[p.network]} · {p.mkt_episodes?.number ? `Díl ${p.mkt_episodes.number} — ` : ''}{p.title}</div>
              <div className="text-xs" style={{ color: '#6b7280' }}>{p.status === 'published' ? `zveřejněno ${dt(p.published_at)}` : `má vyjít ${dt(p.publish_at)}`}</div>
              {m && <div className="text-xs mt-1" style={{ color: '#1a2e22' }}>{num(m.views)} zhlédnutí · {num(m.likes)} líbí se · {num(m.comments)} komentářů{m.shares != null && ` · ${num(m.shares)} sdílení`}</div>}
              {p.error && <div className="text-xs mt-1" style={{ color: '#b91c1c' }}>{p.error}</div>}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {p.permalink && <a href={p.permalink} target="_blank" rel="noreferrer" className="text-xs font-extrabold underline" style={{ color: '#1a8a18' }}>Otevřít</a>}
              {p.episode_id && <button onClick={() => ctx.go('Videa', { id: p.episode_id })} className="text-xs font-extrabold underline cursor-pointer" style={{ background: 'none', border: 'none', color: '#1a8a18', padding: 0 }}>Díl</button>}
              {(p.status === 'scheduled' || p.status === 'failed') && <Button small disabled={!!busy || !ctx.masterOn} onClick={() => now(p)}>{busy === p.id ? 'Pracuji…' : p.status === 'failed' ? 'Zkusit znovu' : 'Zveřejnit hned'}</Button>}
              <Pill s={POST_STATUS[p.status] || POST_STATUS.scheduled} />
            </div>
          </div>
        )
      })}
    </Card>
  )
}
