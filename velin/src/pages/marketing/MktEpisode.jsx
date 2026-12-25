import { useState, useEffect, useCallback } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { getEpisode, reviewEpisode, retryEpisode, writeEpisode, kickWorker, fileUrl } from './mktApi'
import { Spinner, Pill, Notice, H, Muted, Dictate, EP_STATUS, errText, czk, dt } from './mktUi'
import MktShots from './MktShots'
import MktSchedule from './MktSchedule'

// Detail dílu. Podle stavu: nápad → napsat scénář; scénář → schválit / vrátit s komentářem; video → přehrát,
// schválit / vrátit celé nebo jen vybrané záběry (každý s vlastním komentářem); schválené → texty a naplánování.
const STAGE = { script_review: 'script', video_review: 'video' }
const VERDICT = { approve: 'schváleno', redo: 'vráceno k předělání', reject: 'zahozeno' }

export default function MktEpisode({ id, ctx, onClose }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState(null)
  const [comment, setComment] = useState('')
  const [notes, setNotes] = useState({})       // komentáře k záběrům { shotId: text }
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const load = useCallback(async () => {
    const r = await getEpisode(id)
    if (!r.ok) setErr(errText(r)); else if (!r.data.episode) setErr('Díl nebyl nalezen.'); else { setD(r.data); setErr(null) }
  }, [id])
  useEffect(() => { load() }, [load, ctx.tick])

  const e = d?.episode
  const stage = e && STAGE[e.status]
  const shotNotes = Object.entries(notes).filter(([, t]) => t.trim()).map(([sid, t]) => ({ id: sid, comment: t.trim() }))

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
  const approve = () => act(() => reviewEpisode(id, stage, 'approve', comment.trim()),
    stage === 'script' ? 'Scénář je schválený — vyrábí se video. Potrvá to zhruba 10–30 minut.' : 'Video je schválené. Teď ho naplánujte ke zveřejnění.', stage === 'script')
  const redo = () => {
    if (!comment.trim() && !(stage === 'video' && shotNotes.length)) { setMsg({ bad: true, t: 'Napište (nebo nadiktujte), co se má změnit.' }); return }
    if (stage === 'video' && !shotNotes.length && !window.confirm('Přetočit CELÉ video? Každý záběr se zaplatí znovu. Když vadí jen některé záběry, napište komentář přímo k nim.')) return
    act(() => reviewEpisode(id, stage, 'redo', comment.trim(), stage === 'video' ? shotNotes : null),
      stage === 'script' ? 'Vráceno — scenárista scénář přepisuje.' : shotNotes.length ? `Přetáčí se vybrané záběry (${shotNotes.length}).` : 'Přetáčí se celé video.')
  }
  const reject = () => { if (window.confirm('Opravdu díl zahodit?')) act(() => reviewEpisode(id, stage || 'script', 'reject', comment.trim()), 'Díl je zahozený.', false) }

  return (
    <Modal open onClose={onClose} wide title={e ? `${e.number ? `Díl ${e.number} — ` : ''}${e.title || 'bez názvu'}` : 'Díl'}>
      {err && <Notice tone="bad">{err}</Notice>}
      {!d && !err && <Spinner />}
      {e && (
        <div className="grid grid-cols-1 gap-4">
          <div className="flex items-center gap-2 flex-wrap text-xs" style={{ color: '#6b7280' }}>
            <Pill s={EP_STATUS[e.status] || EP_STATUS.idea} /> verze {e.version} · náklady {czk(e.cost_czk)} · {e.brand_allowed ? 'MotoGo24 smí zaznít' : 'bez zmínky o MotoGo24'} · {dt(e.updated_at)}
          </div>
          {e.logline && <div className="text-sm font-bold" style={{ color: '#1a2e22' }}>{e.logline}</div>}
          {e.seed && <div className="text-sm" style={{ color: '#4b5563' }}><b>Zadání:</b> {e.seed}</div>}
          {e.error && <Notice tone="bad"><b>Chyba:</b> {e.error}</Notice>}
          {msg && <Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice>}
          {(e.status === 'script_draft' || e.status === 'producing') && (
            <Notice>{e.status === 'script_draft' ? 'Scenárista pracuje na scénáři (obvykle pár minut).' : 'Vyrábí se video (obvykle 10–30 minut).'} Stránka se obnoví sama.{d.jobs[0]?.error && <div className="mt-1" style={{ color: '#b91c1c' }}>Poslední pokus: {d.jobs[0].error}</div>}</Notice>
          )}

          {e.video_path && (
            <div className="flex justify-center">
              <video key={e.video_path} src={fileUrl(e.video_path)} poster={fileUrl(e.thumb_path) || undefined} controls playsInline preload="metadata"
                style={{ maxHeight: '62vh', maxWidth: '100%', borderRadius: 12, background: '#000' }} />
            </div>
          )}

          {e.check_report && stage === 'script' && (
            <div className="rounded-card p-3 text-sm" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
              <b>Kontrola návaznosti:</b> {e.check_report.ok ? 'v pořádku' : 'jsou výhrady'}{e.check_report.summary && ` — ${e.check_report.summary}`}
              {(e.check_report.issues || []).map((i, n) => (
                <div key={n} className="mt-1" style={{ color: i.severity === 'block' ? '#b91c1c' : '#92400e' }}>• {i.shot ? `Záběr ${i.shot}: ` : ''}{i.problem}{i.fix && ` (${i.fix})`}</div>
              ))}
            </div>
          )}

          {!!d.shots.length && <MktShots shots={d.shots} stage={stage} notes={notes} setNotes={setNotes} onSaved={load} />}

          {stage && (
            <div>
              <H>{stage === 'script' ? 'Rozhodnutí o scénáři' : 'Rozhodnutí o videu'}</H>
              <Dictate value={comment} onChange={setComment} placeholder={stage === 'script' ? 'Co změnit ve scénáři — napište nebo nadiktujte' : 'Komentář k celému videu (k jednotlivým záběrům pište výš přímo u nich)'} />
              <div className="flex gap-2 mt-3 flex-wrap">
                <Button green onClick={approve} disabled={busy}>{stage === 'script' ? 'Schválit a vyrobit video' : 'Schválit video'}</Button>
                <Button onClick={redo} disabled={busy}>{stage === 'video' && shotNotes.length ? `Přetočit záběry (${shotNotes.length})` : 'Předělat s komentářem'}</Button>
                <Button onClick={reject} disabled={busy} style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#b91c1c' }}>Zahodit</Button>
              </div>
            </div>
          )}
          {e.status === 'idea' && (
            <div>
              <Dictate value={comment} onChange={setComment} rows={2} placeholder="Upřesnění námětu (nepovinné)" />
              <div className="flex gap-2 mt-3 flex-wrap">
                <Button green disabled={busy || !ctx.masterOn} onClick={() => act(() => writeEpisode(id, comment.trim() ? `${e.seed}\n\nUpřesnění: ${comment.trim()}` : null), 'Scenárista píše scénář.')}>Napsat scénář</Button>
                <Button onClick={reject} disabled={busy} style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#b91c1c' }}>Zahodit</Button>
              </div>
            </div>
          )}
          {e.status === 'failed' && (
            <div className="flex gap-2 flex-wrap">
              <Button green disabled={busy || !ctx.masterOn} onClick={() => act(() => retryEpisode(id), 'Zkouší se to znovu — hotové záběry se neplatí podruhé.')}>Zkusit znovu</Button>
              <Button onClick={reject} disabled={busy} style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#b91c1c' }}>Zahodit</Button>
            </div>
          )}
          {['video_review', 'approved', 'scheduled', 'published'].includes(e.status) && <MktSchedule episode={e} posts={d.posts} ctx={ctx} onChanged={load} />}

          {!!d.reviews.length && (
            <div>
              <H>Historie rozhodnutí</H>
              {d.reviews.map(r => (
                <div key={r.id} className="text-xs py-1" style={{ color: '#4b5563' }}>
                  {dt(r.created_at)} · {r.stage === 'script' ? 'scénář' : 'video'}{r.shot_id && ` (záběr ${d.shots.find(s => s.id === r.shot_id)?.idx ?? '?'})`} — <b>{VERDICT[r.verdict]}</b>{r.comment && `: ${r.comment}`}
                </div>
              ))}
            </div>
          )}
          {!e.video_path && !d.shots.length && e.status !== 'idea' && <Muted>Scénář zatím není.</Muted>}
        </div>
      )}
    </Modal>
  )
}
