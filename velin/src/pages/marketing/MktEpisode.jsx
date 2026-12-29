import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import { Loading, LoadError } from '../../components/ui/States'
import { getEpisode, kickWorker, fileUrl } from './mktApi'
import { Pill, Notice, Muted, Msg, EP_STATUS, EP_FAILED_ALL, EP_FAILED_SOME, errText, dt } from './mktUi'
import { SubFold } from './mktFold'
import { postTrouble } from './mktTodo'
import MktShots from './MktShots'
import MktSchedule from './MktSchedule'
import MktEpisodeDecision from './MktEpisodeDecision'
import { Steps, About, Guests, CheckReport, History } from './MktEpisodeParts'

// Stránka dílu (?tab=videa&dil=…): nahoře kde díl je, vlevo obsah (video, záběry, texty), vpravo rozhodnutí.
// Na telefonu je rozhodnutí až pod obsahem.
const STAGE = { script_review: 'script', images_review: 'images', video_review: 'video' }
const NOW = {
  idea: 'Námět čeká. Nechte k němu napsat scénář, nebo ho zahoďte.',
  script_draft: 'Scenárista pracuje na scénáři (obvykle pár minut).', script_review: 'Přečtěte si scénář a schvalte ho, nebo ho vraťte s komentářem.',
  drawing: 'Kreslí se obrázky scén a každý prochází kontrolou proti scénáři; co nesedí, kreslí se znovu (obvykle 10–20 minut).',
  images_review: 'Prohlédněte si obrázky scén. Video se vyrobí přesně podle nich.', producing: 'Z obrázků se vyrábí video (obvykle 10–30 minut).',
  video_review: 'Přehrajte si video a schvalte ho, nebo nechte některé záběry předělat.', approved: 'Video je schválené. Zkontrolujte texty a naplánujte zveřejnění.',
  published: 'Díl je zveřejněný.', rejected: 'Díl je zahozený.', failed: 'Výroba se zastavila. Zkuste to znovu, nebo díl zahoďte.',
}
const WORKING = ['script_draft', 'drawing', 'producing']

export default function MktEpisode({ id, ctx }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState(null)
  const [comment, setComment] = useState('')
  const [notes, setNotes] = useState({})       // komentáře k záběrům { shotId: text }
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const load = useCallback(async () => {
    const r = await getEpisode(id)
    if (!r.ok) setErr(r.lost ? 'network' : r.code); else if (!r.data.episode) setErr('not_found'); else { setD(r.data); setErr(null) }
  }, [id])
  useEffect(() => { load() }, [load, ctx.tick])

  async function act(fn, okText, kick = true) {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await fn()
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    setMsg({ t: okText }); setComment(''); setNotes({})
    if (kick) kickWorker()
    load()
  }

  const back = (
    <button type="button" onClick={() => ctx.go('videa')} className="text-sm font-extrabold cursor-pointer mb-3 max-lg:min-h-[40px]" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18' }}>← Zpět na díly</button>
  )
  if (err === 'not_found') return <div>{back}<Notice tone="bad">Díl nebyl nalezen — mohl být mezitím smazaný.</Notice></div>
  if (!d) return <div>{back}{err ? <LoadError error={err} onRetry={load} what="díl" /> : <Loading />}</div>

  const e = d.episode, stage = STAGE[e.status], trouble = ['scheduled', 'published'].includes(e.status) ? postTrouble(d.posts) : { failed: [] }
  const pill = trouble.all ? EP_FAILED_ALL : trouble.failed.length ? EP_FAILED_SOME : EP_STATUS[e.status] || EP_STATUS.idea
  const now = trouble.all ? 'Zveřejnění se nepovedlo na žádné síti. Důvod je níže u příspěvků — zkuste je znovu, nebo díl naplánujte na jiný čas.'
    : e.status === 'scheduled' ? `Díl je naplánovaný — zveřejní se sám ${dt(e.publish_at)}.` : NOW[e.status]
  const publishing = ['approved', 'scheduled', 'published'].includes(e.status)
  const shots = !!d.shots.length && <MktShots shots={d.shots} stage={stage} notes={notes} setNotes={setNotes} onSaved={load} />
  const idea = e.status === 'idea'   // námět ještě nemá co ukázat — rozhodnutí je v hlavním sloupci
  const decision = (!!stage || idea || e.status === 'failed') && <MktEpisodeDecision {...{ e, stage, ctx, act, busy, comment, setComment, notes, setMsg }} />

  return (
    <div>
      {back}
      <Card>
        <div className="flex items-center gap-2 flex-wrap mb-2">
          <h2 className="text-lg font-extrabold" style={{ color: '#0f1a14' }}>{e.number ? `Díl ${e.number} — ` : ''}{e.title || 'bez názvu'}</h2>
          <Pill s={pill} />
        </div>
        <Steps e={e} bad={trouble.all} />
        <div className="text-sm font-bold mt-3" style={{ color: trouble.all || e.status === 'failed' ? '#b91c1c' : '#1a2e22' }}>{now}{WORKING.includes(e.status) && ' Stránka se obnoví sama.'}</div>
        {WORKING.includes(e.status) && !ctx.masterOn && <div className="text-sm mt-1" style={{ color: '#92400e' }}>Marketing je vypnutý — práce se nepohne, dokud ho majitel nezapne.</div>}
        {WORKING.includes(e.status) && d.jobs[0]?.error && <div className="text-sm mt-1" style={{ color: '#b91c1c' }}>Poslední pokus: {d.jobs[0].error}</div>}
        {e.error && <div className="mt-2"><Notice tone="bad"><b>Chyba:</b> {e.error}</Notice></div>}
        {err && <div className="mt-2"><LoadError error={err} onRetry={load} what="čerstvý stav dílu" /></div>}
        {msg && <div className="mt-2"><Msg m={msg} /></div>}
      </Card>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_350px] items-start">
        <div className="grid grid-cols-1 gap-4 min-w-0">
          {stage === 'script' && e.check_report && <CheckReport r={e.check_report} />}
          {e.video_path && (
            <Card>
              <div className="flex justify-center">
                <video key={e.video_path} src={fileUrl(e.video_path)} poster={fileUrl(e.thumb_path) || undefined} controls playsInline preload="metadata"
                  style={{ maxHeight: '62vh', maxWidth: '100%', borderRadius: 12, background: '#000' }} />
              </div>
            </Card>
          )}
          {publishing && <Card><MktSchedule episode={e} posts={d.posts} ctx={ctx} onChanged={() => { load(); ctx.bump() }} failedAll={trouble.all} /></Card>}
          {shots && (publishing
            ? <SubFold id="ep.shots" title="Záběry a repliky" count={`(${d.shots.length})`}>{shots}</SubFold>
            : <Card>{shots}</Card>)}
          {e.status === 'video_review' && <SubFold id="ep.texts" title="Texty k příspěvkům" count="připravit předem (nepovinné)"><MktSchedule episode={e} posts={d.posts} ctx={ctx} onChanged={load} /></SubFold>}
          {idea && decision}
          {!e.video_path && !d.shots.length && !idea && <Card><Muted>Scénář zatím není.</Muted></Card>}
        </div>
        <div className="grid grid-cols-1 gap-4 min-w-0 lg:sticky lg:top-4">
          {!idea && decision}
          <About e={e} />
          <Guests e={e} />
          <History d={d} />
        </div>
      </div>
    </div>
  )
}
