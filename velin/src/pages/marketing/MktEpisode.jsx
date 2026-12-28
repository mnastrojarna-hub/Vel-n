import { useState, useEffect, useCallback } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { getEpisode, reviewEpisode, retryEpisode, writeEpisode, kickWorker, fileUrl } from './mktApi'
import { Spinner, Pill, Notice, H, Muted, Dictate, LengthSelect, EP_STATUS, errText, czk, dt } from './mktUi'
import MktShots from './MktShots'
import MktSchedule from './MktSchedule'
import { ask } from '../../lib/ask'

// Detail dílu. Podle stavu: nápad → napsat scénář; scénář → schválit / vrátit s komentářem; obrázky scén →
// schválit / vrátit jen vybrané (každý s vlastním komentářem) / vrátit celý scénář; video → přehrát, schválit,
// přetočit vybrané záběry nebo je vzít znovu od obrázku; schválené → texty a naplánování.
const STAGE = { script_review: 'script', images_review: 'images', video_review: 'video' }
const STEP = { idea: 0, script_draft: 1, script_review: 1, drawing: 2, images_review: 2, producing: 3, video_review: 3, approved: 4, scheduled: 4, published: 4 }
const WORKING = {
  script_draft: 'Scenárista pracuje na scénáři (obvykle pár minut).', drawing: 'Kreslí se obrázky scén a každý prochází kontrolou proti scénáři; co nesedí, kreslí se znovu (obvykle 10–20 minut).',
  producing: 'Z obrázků se vyrábí video (obvykle 10–30 minut).',
}
const TEXT = {
  script: { h: 'Rozhodnutí o scénáři', ph: 'Co změnit ve scénáři — napište nebo nadiktujte', ok: 'Schválit a nakreslit obrázky', done: 'Schváleno — kreslí se obrázky scén.' },
  images: { h: 'Rozhodnutí o obrázcích', ph: 'Komentář ke všem obrázkům (k jednotlivým pište výš přímo u nich)', ok: 'Schválit a vyrobit video', done: 'Schváleno — vyrábí se video.' },
  video: { h: 'Rozhodnutí o videu', ph: 'Komentář k celému videu (k jednotlivým záběrům pište výš přímo u nich)', ok: 'Schválit video', done: 'Video je schválené — teď ho jde naplánovat.' },
}
const STAGE_NAME = { script: 'scénář', images: 'obrázky', video: 'video' }
const VERDICT = { approve: 'schváleno', redo: 'vráceno k předělání', reject: 'zahozeno' }

export default function MktEpisode({ id, ctx, onClose }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState(null)
  const [comment, setComment] = useState('')
  const [notes, setNotes] = useState({})       // komentáře k záběrům { shotId: text }
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [seconds, setSeconds] = useState(Number(ctx.settings.studio?.target_seconds) || 30)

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
  const approve = async () => {
    if (shotNotes.length && !(await ask('U některých záběrů máte napsaný komentář. Schválit i tak? Komentáře se neuplatní.'))) return
    act(() => reviewEpisode(id, stage, 'approve', comment.trim()), TEXT[stage].done, stage !== 'video')
  }
  // what = co se má předělat: 'script' | 'images' | 'video' (od obrázků jde vrátit scénář, od videa obrázky)
  async function redo(what) {
    const picked = what === 'script' ? [] : shotNotes
    if (!comment.trim() && !picked.length) { setMsg({ bad: true, t: what === 'script' ? 'Napište dole (nebo nadiktujte), co se má změnit.' : 'Napište komentář k záběru, který se má změnit, nebo dole ke všem.' }); return }
    if (what === 'video' && !picked.length && !(await ask('Přetočit CELÉ video? Každý záběr se zaplatí znovu. Když vadí jen některé záběry, napište komentář přímo k nim.'))) return
    if (what === 'images' && !picked.length && !(await ask('Překreslit VŠECHNY obrázky? Když vadí jen některé, napište komentář přímo k nim.'))) return
    if (what === 'script' && stage === 'images' && !(await ask('Přepsat celý scénář? Obrázky se pak nakreslí znovu.'))) return
    act(() => reviewEpisode(id, what, 'redo', comment.trim(), picked),
      what === 'script' ? 'Vráceno — scenárista scénář přepisuje.'
        : what === 'images' ? 'Překreslují se obrázky — až budou, čekají na schválení.'
          : picked.length ? `Přetáčí se vybrané záběry (${picked.length}).` : 'Přetáčí se celé video.')
  }
  const reject = async () => { if (await ask('Opravdu díl zahodit?', { danger: true })) act(() => reviewEpisode(id, stage || 'script', 'reject', comment.trim()), 'Díl je zahozený.', false) }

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
          {STEP[e.status] !== undefined && (
            <div className="flex gap-1.5 flex-wrap text-xs font-extrabold">
              {['Scénář', 'Obrázky', 'Video', 'Zveřejnění'].map((t, n) => (
                <span key={t} style={{ padding: '4px 10px', borderRadius: 8, background: STEP[e.status] === n + 1 ? '#1a2e22' : STEP[e.status] > n + 1 ? '#dcfce7' : '#f1faf7', color: STEP[e.status] === n + 1 ? '#fff' : '#1a2e22' }}>{n + 1}. {t}</span>
              ))}
            </div>
          )}
          {WORKING[e.status] && (
            <Notice>{WORKING[e.status]} Stránka se obnoví sama.{d.jobs[0]?.error && <div className="mt-1" style={{ color: '#b91c1c' }}>Poslední pokus: {d.jobs[0].error}</div>}</Notice>
          )}

          {e.video_path && (
            <div className="flex justify-center">
              <video key={e.video_path} src={fileUrl(e.video_path)} poster={fileUrl(e.thumb_path) || undefined} controls playsInline preload="metadata"
                style={{ maxHeight: '62vh', maxWidth: '100%', borderRadius: 12, background: '#000' }} />
            </div>
          )}

          {(e.script?.guests || []).length > 0 && (
            <div className="rounded-card p-3 text-sm" style={{ background: '#f8fafc', border: '1px solid #d4e8e0' }}>
              <b>Host dílu</b> <span style={{ color: '#6b7280' }}>— podle jeho karty se kreslí všechny záběry; jinou podobu získáte vrácením scénáře k přepsání s komentářem</span>
              <div className="flex flex-wrap gap-4 mt-2">
                {e.script.guests.map(g => {
                  const card = e.script.art?.guests?.[g.key]
                  return (
                    <div key={g.key} className="flex items-center gap-2" title={g.look}>
                      {card && <a href={fileUrl(card)} target="_blank" rel="noreferrer"><img src={fileUrl(card)} alt="" loading="lazy" style={{ width: 64, borderRadius: 8, border: '1px solid #d4e8e0' }} /></a>}
                      <div><div className="font-extrabold" style={{ color: '#0f1a14' }}>{g.name}</div>{!card && <div style={{ color: '#6b7280' }}>karta se nakreslí s obrázky</div>}</div>
                    </div>
                  )
                })}
              </div>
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
              <H>{TEXT[stage].h}</H>
              <Dictate value={comment} onChange={setComment} placeholder={TEXT[stage].ph} />
              <div className="flex gap-2 mt-3 flex-wrap">
                <Button green onClick={approve} disabled={busy}>{TEXT[stage].ok}</Button>
                {stage === 'script' && <Button onClick={() => redo('script')} disabled={busy}>Předělat s komentářem</Button>}
                {stage === 'video' && <Button onClick={() => redo('video')} disabled={busy}>{shotNotes.length ? `Přetočit záběry (${shotNotes.length})` : 'Přetočit celé'}</Button>}
                {stage !== 'script' && <Button onClick={() => redo('images')} disabled={busy}>{shotNotes.length ? `Překreslit obrázky (${shotNotes.length})` : 'Překreslit všechny obrázky'}</Button>}
                {stage === 'images' && <Button onClick={() => redo('script')} disabled={busy}>Vrátit scénář k přepsání</Button>}
                <Button onClick={reject} disabled={busy} style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#b91c1c' }}>Zahodit</Button>
              </div>
            </div>
          )}
          {e.status === 'idea' && (
            <div>
              <Dictate value={comment} onChange={setComment} rows={2} placeholder="Upřesnění námětu (nepovinné)" />
              <div className="flex gap-2 mt-3 flex-wrap items-center">
                <LengthSelect value={seconds} onChange={setSeconds} />
                <Button green disabled={busy || !ctx.masterOn} onClick={() => act(() => writeEpisode(id, comment.trim() ? `${e.seed}\n\nUpřesnění: ${comment.trim()}` : null, seconds), 'Scenárista píše scénář.')}>Napsat scénář</Button>
                <Button onClick={reject} disabled={busy} style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#b91c1c' }}>Zahodit</Button>
              </div>
            </div>
          )}
          {e.script?.video_provider && ['producing', 'failed', 'video_review'].includes(e.status) && <div className="mb-2"><Muted>Video tohoto dílu vyrábí {e.script.video_provider === 'google' ? 'Google' : 'Kling'} — zvoleno jen pro tento díl, ostatní díly se řídí Nastavením.</Muted></div>}
          {e.status === 'failed' && (
            <div className="flex gap-2 flex-wrap">
              <Button green disabled={busy || !ctx.masterOn} onClick={() => act(() => retryEpisode(id), 'Zkouší se to znovu — hotové obrázky a záběry se neplatí podruhé.')}>Zkusit znovu</Button>
              <Button onClick={reject} disabled={busy} style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#b91c1c' }}>Zahodit</Button>
            </div>
          )}
          {['video_review', 'approved', 'scheduled', 'published'].includes(e.status) && <MktSchedule episode={e} posts={d.posts} ctx={ctx} onChanged={load} />}

          {!!d.reviews.length && (
            <div>
              <H>Historie rozhodnutí</H>
              {d.reviews.map(r => (
                <div key={r.id} className="text-xs py-1" style={{ color: '#4b5563' }}>
                  {dt(r.created_at)} · {STAGE_NAME[r.stage] || r.stage}{r.shot_id && ` (záběr ${d.shots.find(s => s.id === r.shot_id)?.idx ?? '?'})`} — <b>{VERDICT[r.verdict]}</b>{r.comment && `: ${r.comment}`}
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
