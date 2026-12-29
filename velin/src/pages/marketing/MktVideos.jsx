import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Tabs from '../../components/ui/Tabs'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { listEpisodes, listSeries, listPostStates, createEpisode, kickWorker, fileUrl } from './mktApi'
import { Pill, H, Muted, Msg, Dictate, LengthSelect, EP_STATUS, EP_FAILED_ALL, EP_FAILED_SOME, errText, czk, dt } from './mktUi'
import { byEpisode, episodeTodo, postTrouble } from './mktTodo'
import { queueJob, OffNote } from './mktActions'

// Díly: nový díl (námět napsaný nebo nadiktovaný, nebo ať námět vybere scenárista z dějové linky), návrh námětů
// a seznam dílů v pořadí výroby. Klepnutím se otevře stránka dílu.
const GROUPS = [
  ['wait', 'Čeká na vás', null], ['idea', 'Náměty', ['idea']], ['script', 'Scénář', ['script_draft', 'script_review']],
  ['images', 'Obrázky', ['drawing', 'images_review']], ['video', 'Video', ['producing', 'video_review']], ['publish', 'Zveřejnění', ['approved', 'scheduled']],
  ['done', 'Zveřejněné', ['published']], ['failed', 'Chyba výroby', ['failed']], ['rejected', 'Zahozené', ['rejected']],
]
let lastGroup = null   // po návratu ze stránky dílu zůstane vybraná stejná skupina

export default function MktVideos({ ctx }) {
  const [d, setD] = useState(null)
  const [group, setGroup] = useState(lastGroup)
  const load = useCallback(async () => {
    const [eps, posts, series] = await Promise.all([listEpisodes(), listPostStates(), listSeries()])
    setD({ eps, posts, series })
  }, [])
  useEffect(() => { load() }, [load, ctx.tick])
  if (!d) return <Loading />

  const rows = d.eps.data || [], posts = byEpisode(d.posts.data)
  const inGroup = (key) => { const st = GROUPS.find(g => g[0] === key)[2]; return rows.filter(e => (st ? st.includes(e.status) : episodeTodo(e, posts[e.id]))) }
  const counts = Object.fromEntries(GROUPS.map(([k]) => [k, inGroup(k).length]))
  const active = group || GROUPS.find(([k]) => counts[k] > 0)?.[0] || 'wait'
  const pick = (k) => { lastGroup = k; setGroup(k) }
  const list = inGroup(active)

  return (
    <div className="grid grid-cols-1 gap-4">
      <NewEpisode ctx={ctx} series={d.series} retry={load} />
      <Card>
        <LoadError error={d.eps.ok ? null : d.eps.code} onRetry={load} what="díly" />
        <LoadError error={d.posts.ok ? null : d.posts.code} onRetry={load} what="stav zveřejnění dílů" />
        {d.eps.ok && (
          <>
            <Tabs small active={active} onChange={pick} tabs={GROUPS.filter(([k]) => counts[k] > 0 || k === active || !['failed', 'rejected'].includes(k)).map(([key, label]) => ({ key, label: `${label} (${counts[key]})` }))} />
            {!list.length && <Empty compact>{active === 'wait' ? 'Žádný díl na vás nečeká.' : 'V této skupině není žádný díl.'}</Empty>}
            {list.map(e => <Row key={e.id} e={e} posts={posts[e.id]} onOpen={() => ctx.go('videa', { dil: e.id })} />)}
          </>
        )}
      </Card>
    </div>
  )
}

function Row({ e, posts, onOpen }) {
  const what = episodeTodo(e, posts), t = ['scheduled', 'published'].includes(e.status) ? postTrouble(posts) : { failed: [] }
  const pill = t.all ? EP_FAILED_ALL : t.failed.length ? EP_FAILED_SOME : EP_STATUS[e.status] || EP_STATUS.idea
  return (
    <button type="button" onClick={onOpen} className="w-full text-left flex items-center gap-3 py-2.5 cursor-pointer" style={{ background: 'none', border: 'none', borderBottom: '1px solid #eef5f1' }}>
      <div className="rounded-btn overflow-hidden flex-shrink-0" style={{ width: 44, height: 78, background: '#eef5f1' }}>
        {e.thumb_path && <img src={fileUrl(e.thumb_path)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-extrabold truncate" style={{ color: '#0f1a14' }}>{e.number ? `Díl ${e.number} — ` : ''}{e.title || e.seed || 'bez názvu'}</div>
        <div className="text-xs truncate" style={{ color: '#6b7280' }}>{e.logline || e.seed}</div>
        <div className="text-xs mt-0.5" style={{ color: '#6b7280' }}>{dt(e.updated_at)}{Number(e.cost_czk) > 0 && ` · ${czk(e.cost_czk)}`}{e.publish_at && e.status === 'scheduled' && ` · ${t.all ? 'mělo vyjít' : 'zveřejnění'} ${dt(e.publish_at)}`}</div>
        {what && <div className="text-xs font-bold truncate" style={{ color: t.failed.length || e.status === 'failed' ? '#b91c1c' : '#92400e' }}>{what}{e.status === 'failed' && e.error ? ` — ${e.error}` : ''}</div>}
        <div className="sm:hidden mt-1"><Pill s={pill} /></div>
      </div>
      <div className="max-sm:hidden"><Pill s={pill} /></div>
    </button>
  )
}

function NewEpisode({ ctx, series, retry }) {
  const [seed, setSeed] = useState('')
  const [seconds, setSeconds] = useState(Number(ctx.settings.studio?.target_seconds) || 30)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const serie = (series.data || []).find(s => s.active) || series.data?.[0]
  async function create() {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await createEpisode(serie.id, seed.trim(), seconds)
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    setSeed(''); kickWorker(); ctx.bump()
    setMsg({ t: 'Díl je založený — scenárista píše scénář. Až bude hotový, objeví se ve skupině „Čeká na vás“.' })
  }
  async function ideas() {
    if (busy) return
    setBusy(true); setMsg(null)
    const m = await queueJob('ideas', { count: 5, hint: seed.trim() }, 'Scenárista navrhuje náměty — objeví se ve skupině „Náměty“.')
    setBusy(false); setMsg(m)
  }
  return (
    <Card>
      <H>Nový díl</H>
      <LoadError error={series.ok ? null : series.code} onRetry={retry} what="seriál" />
      {series.ok && !serie && <Muted>Seriál ještě není založený — v pohledu „Předlohy seriálu“ načtěte výchozí předlohy.</Muted>}
      {serie && (
        <>
          <Dictate value={seed} onChange={setSeed} rows={3} placeholder="Námět dílu — napište nebo nadiktujte. Prázdné = scenárista vybere další díl z dějové linky." />
          <div className="flex gap-2 mt-3 flex-wrap items-center">
            <LengthSelect value={seconds} onChange={setSeconds} />
            <Button green onClick={create} disabled={busy || !ctx.masterOn}>Napsat scénář</Button>
            <Button onClick={ideas} disabled={busy || !ctx.masterOn}>Navrhnout 5 námětů</Button>
            <OffNote ctx={ctx} />
          </div>
          <div className="mt-2"><Muted>Postup: scénář → schválíte → obrázky scén → schválíte → video → schválíte → zveřejnění. Video se platí až po schválení obrázků.</Muted></div>
        </>
      )}
      {msg && <div className="mt-3"><Msg m={msg} /></div>}
    </Card>
  )
}
