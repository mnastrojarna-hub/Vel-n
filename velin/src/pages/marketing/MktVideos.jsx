import { useState, useEffect } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { listEpisodes, listSeries, createEpisode, enqueue, kickWorker, fileUrl } from './mktApi'
import { Spinner, Pill, Notice, H, Muted, Dictate, LengthSelect, EP_STATUS, errText, czk, dt } from './mktUi'
import MktEpisode from './MktEpisode'

// Videa: nový díl (námět napsaný nebo nadiktovaný, nebo ať námět vybere scenárista z dějové linky),
// návrh námětů a seznam dílů podle stavu. Klepnutím se otevře detail dílu (scénář / video / zveřejnění).
const GROUPS = [
  ['Ke schválení', ['script_review', 'images_review', 'video_review']],
  ['Rozpracované', ['script_draft', 'drawing', 'producing', 'failed']],
  ['Nápady', ['idea']],
  ['Hotové', ['approved', 'scheduled', 'published']],
  ['Zahozené', ['rejected']],
]

export default function MktVideos({ ctx, openId }) {
  const [eps, setEps] = useState(null)
  const [series, setSeries] = useState([])
  const [seed, setSeed] = useState('')
  const [seconds, setSeconds] = useState(Number(ctx.settings.studio?.target_seconds) || 30)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [group, setGroup] = useState(null)
  useEffect(() => { listSeries().then(r => setSeries(r.data || [])) }, [])
  useEffect(() => { let alive = true; listEpisodes().then(r => { if (alive) setEps(r.data || []) }); return () => { alive = false } }, [ctx.tick])
  if (!eps) return <Spinner />
  const serie = series.find(s => s.active) || series[0]
  const counts = Object.fromEntries(GROUPS.map(([g, st]) => [g, eps.filter(e => st.includes(e.status)).length]))
  const active = group || (GROUPS.find(([g]) => counts[g] > 0)?.[0] ?? 'Ke schválení')
  const rows = eps.filter(e => GROUPS.find(([g]) => g === active)[1].includes(e.status))

  async function run(fn, okText) {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await fn()
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    setMsg({ t: okText }); kickWorker()
  }
  const create = () => run(async () => { const r = await createEpisode(serie.id, seed.trim(), seconds); if (r.ok) setSeed(''); return r },
    'Díl je založený — scenárista píše scénář. Až bude hotový, objeví se mezi díly ke schválení.')
  const ideas = () => run(() => enqueue('ideas', { count: 5, hint: seed.trim() }), 'Scenárista navrhuje náměty — objeví se v seznamu Nápady.')

  return (
    <div className="grid grid-cols-1 gap-4">
      <Card>
        <H>Nový díl</H>
        {!serie ? <Muted>Seriál ještě není založený — v záložce Předlohy načtěte výchozí předlohy.</Muted> : (
          <>
            <Dictate value={seed} onChange={setSeed} rows={3} placeholder="Námět dílu — napište nebo nadiktujte. Prázdné = scenárista vybere další díl z dějové linky." />
            <div className="flex gap-2 mt-3 flex-wrap items-center">
              <LengthSelect value={seconds} onChange={setSeconds} />
              <Button green onClick={create} disabled={busy || !ctx.masterOn}>Napsat scénář</Button>
              <Button onClick={ideas} disabled={busy || !ctx.masterOn}>Navrhnout 5 námětů</Button>
              {!ctx.masterOn && <Muted>Marketing je vypnutý (Nastavení).</Muted>}
            </div>
            <div className="mt-2"><Muted>Postup: scénář → schválíte → obrázky scén → schválíte → video. Video se platí až po schválení obrázků.</Muted></div>
          </>
        )}
        {msg && <div className="mt-3"><Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice></div>}
      </Card>

      <Card>
        <div className="flex gap-1.5 mb-4 flex-wrap">
          {GROUPS.map(([g]) => (
            <button key={g} onClick={() => setGroup(g)} className="rounded-btn text-xs font-extrabold uppercase tracking-wide cursor-pointer"
              style={{ padding: '6px 12px', border: 'none', background: active === g ? '#1a2e22' : '#f1faf7', color: active === g ? '#fff' : '#1a2e22' }}>{g} ({counts[g]})</button>
          ))}
        </div>
        {!rows.length && <Muted>Žádné díly.</Muted>}
        {rows.map(e => (
          <button key={e.id} onClick={() => ctx.go('Videa', { id: e.id })} className="w-full text-left flex items-center gap-3 py-2.5 cursor-pointer"
            style={{ background: 'none', border: 'none', borderBottom: '1px solid #eef5f1' }}>
            <div className="rounded-btn overflow-hidden flex-shrink-0" style={{ width: 44, height: 78, background: '#eef5f1' }}>
              {e.thumb_path && <img src={fileUrl(e.thumb_path)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-extrabold truncate" style={{ color: '#0f1a14' }}>{e.number ? `Díl ${e.number} — ` : ''}{e.title || e.seed || 'bez názvu'}</div>
              <div className="text-xs truncate" style={{ color: '#6b7280' }}>{e.logline || e.seed}</div>
              <div className="text-xs mt-0.5" style={{ color: '#6b7280' }}>{dt(e.updated_at)}{Number(e.cost_czk) > 0 && ` · ${czk(e.cost_czk)}`}{e.publish_at && e.status === 'scheduled' && ` · zveřejnění ${dt(e.publish_at)}`}</div>
              {e.status === 'failed' && e.error && <div className="text-xs truncate" style={{ color: '#b91c1c' }}>{e.error}</div>}
            </div>
            <Pill s={EP_STATUS[e.status] || EP_STATUS.idea} />
          </button>
        ))}
      </Card>
      {openId && <MktEpisode id={openId} ctx={ctx} onClose={() => ctx.go('Videa')} />}
    </div>
  )
}
