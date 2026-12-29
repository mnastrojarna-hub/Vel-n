import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import Tabs from '../../components/ui/Tabs'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { listPosts, fileUrl } from './mktApi'
import { Pill, H, Msg, NETWORKS, POST_STATUS, num, dt } from './mktUi'
import { OffNote } from './mktActions'
import { Go } from './MktOverview'
import PostAction from './MktPostAction'

// Příspěvky na všech sítích: co je naplánované, co vyšlo (s posledními čísly) a co se nepovedlo.
const FILTERS = [['vse', 'Vše', null], ['plan', 'Naplánované', ['scheduled', 'publishing']], ['venku', 'Zveřejněné', ['published']], ['chyby', 'S chybou', ['failed']], ['zrusene', 'Zrušené', ['canceled']]]
const latest = (p) => [...(p.mkt_post_metrics || [])].sort((a, b) => b.day.localeCompare(a.day))[0]

export default function MktPosts({ ctx }) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState(null)
  const [f, setF] = useState('vse')
  const [msg, setMsg] = useState(null)
  const load = useCallback(async () => {
    const r = await listPosts()
    if (r.ok) { setRows(r.data || []); setErr(null) } else setErr(r.lost ? 'network' : r.code)
  }, [])
  useEffect(() => { load() }, [load, ctx.tick])
  if (!rows) return err ? <LoadError error={err} onRetry={load} what="příspěvky" /> : <Loading />
  const inFilter = (st) => rows.filter(p => !st || st.includes(p.status))
  const list = inFilter(FILTERS.find(x => x[0] === f)[2])

  return (
    <Card>
      <H>Příspěvky na sítích</H>
      <LoadError error={err} onRetry={load} what="čerstvý seznam příspěvků" />
      <Tabs small active={f} onChange={setF} tabs={FILTERS.filter(([k, , st]) => k !== 'zrusene' || inFilter(st).length).map(([key, label, st]) => ({ key, label: `${label} (${inFilter(st).length})` }))} />
      <Msg m={msg} />
      {rows.some(p => ['scheduled', 'failed'].includes(p.status)) && <OffNote ctx={ctx} />}
      {!list.length && <Empty compact hint="Vznikají naplánováním schváleného videa.">Žádné příspěvky.</Empty>}
      {list.map(p => {
        const m = latest(p)
        return (
          <div key={p.id} className="flex items-start gap-3 py-3 flex-wrap" style={{ borderBottom: '1px solid #eef5f1' }}>
            <div className="rounded-btn overflow-hidden flex-shrink-0" style={{ width: 40, height: 71, background: '#eef5f1' }}>
              {p.thumb_path && <img src={fileUrl(p.thumb_path)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
            </div>
            <div className="flex-1" style={{ minWidth: 180 }}>
              <div className="text-sm font-extrabold">{NETWORKS[p.network]} · {p.mkt_episodes?.number ? `Díl ${p.mkt_episodes.number} — ` : ''}{p.title}</div>
              <div className="text-xs" style={{ color: '#6b7280' }}>{p.status === 'published' ? `zveřejněno ${dt(p.published_at)}` : `${p.status === 'failed' ? 'mělo vyjít' : 'má vyjít'} ${dt(p.publish_at)}`}</div>
              {m && <div className="text-xs mt-1" style={{ color: '#1a2e22' }}>{num(m.views)} zhlédnutí · {num(m.likes)} líbí se · {num(m.comments)} komentářů{m.shares != null && ` · ${num(m.shares)} sdílení`}</div>}
              {p.error && <div className="text-xs mt-1" style={{ color: '#b91c1c' }}>{p.error}</div>}
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              {p.permalink && <a href={p.permalink} target="_blank" rel="noreferrer" className="text-sm font-extrabold underline" style={{ color: '#1a8a18' }}>Otevřít</a>}
              {p.episode_id && <Go onClick={() => ctx.go('videa', { dil: p.episode_id })}>Díl</Go>}
              <PostAction p={p} ctx={ctx} onDone={m2 => { setMsg(m2); load(); ctx.bump() }} />
              <Pill s={POST_STATUS[p.status] || POST_STATUS.scheduled} />
            </div>
          </div>
        )
      })}
    </Card>
  )
}
