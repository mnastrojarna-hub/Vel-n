import { useState } from 'react'
import Button from '../../components/ui/Button'
import { saveEpisodeText, scheduleEpisode, unscheduleEpisode, publishNow } from './mktApi'
import { H, L, Pill, Notice, Muted, Toggle, inputCls, inputStyle, NETWORKS, POST_STATUS, errText, dt, localInput } from './mktUi'
import { ask } from '../../lib/ask'

// Texty k příspěvkům a naplánování zveřejnění na jednotlivé sítě. Čas se zadává v místním čase.
const tomorrow18 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(18, 0, 0, 0); return localInput(d) }

export default function MktSchedule({ episode: e, posts, ctx, onChanged }) {
  const pub = ctx.settings.publish || {}
  const enabled = Object.keys(NETWORKS).filter(n => pub[n]?.enabled)
  const [cap, setCap] = useState(() => ({
    instagram: e.captions?.instagram || '', facebook: e.captions?.facebook || '',
    yt_title: e.captions?.youtube?.title || '', yt_desc: e.captions?.youtube?.description || '',
  }))
  const [at, setAt] = useState(() => (e.publish_at && new Date(e.publish_at) > new Date() ? localInput(new Date(e.publish_at)) : tomorrow18()))
  const [nets, setNets] = useState(() => (posts.length ? posts.filter(p => p.status !== 'canceled').map(p => p.network) : enabled))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const locked = posts.some(p => p.status === 'publishing' || p.status === 'published')
  const canSchedule = (e.status === 'approved' || e.status === 'scheduled') && !locked

  const captions = () => ({ instagram: cap.instagram.trim(), facebook: cap.facebook.trim(), youtube: { title: cap.yt_title.trim(), description: cap.yt_desc.trim() } })
  async function run(fn, ok) {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await fn(); setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    setMsg({ t: ok }); onChanged()
  }
  const saveTexts = () => run(() => saveEpisodeText(e.id, { captions: captions() }), 'Texty jsou uložené.')
  const schedule = () => run(async () => {
    const s = await saveEpisodeText(e.id, { captions: captions() })
    if (!s.ok) return s
    return scheduleEpisode(e.id, new Date(at).toISOString(), nets)
  }, 'Naplánováno — zveřejní se samo.')

  return (
    <div>
      <H>Texty a zveřejnění</H>
      <div className="grid grid-cols-1 gap-3">
        <div><L>Instagram</L><textarea className={inputCls} style={inputStyle} rows={3} disabled={locked} value={cap.instagram} onChange={x => setCap({ ...cap, instagram: x.target.value })} /></div>
        <div><L>Facebook</L><textarea className={inputCls} style={inputStyle} rows={3} disabled={locked} value={cap.facebook} onChange={x => setCap({ ...cap, facebook: x.target.value })} /></div>
        <div><L>YouTube — název</L><input className={inputCls} style={inputStyle} maxLength={100} disabled={locked} value={cap.yt_title} onChange={x => setCap({ ...cap, yt_title: x.target.value })} /></div>
        <div><L>YouTube — popis</L><textarea className={inputCls} style={inputStyle} rows={2} disabled={locked} value={cap.yt_desc} onChange={x => setCap({ ...cap, yt_desc: x.target.value })} /></div>
      </div>

      {canSchedule && (
        <div className="grid grid-cols-1 gap-3 mt-3 sm:grid-cols-2">
          <div><L>Kdy zveřejnit</L><input type="datetime-local" className={inputCls} style={inputStyle} value={at} onChange={x => setAt(x.target.value)} /></div>
          <div><L>Kam</L>
            <div className="flex gap-4 flex-wrap pt-1.5">
              {Object.entries(NETWORKS).map(([n, label]) => (
                <Toggle key={n} label={label} disabled={!enabled.includes(n)} checked={nets.includes(n)} onChange={v => setNets(v ? [...nets, n] : nets.filter(x => x !== n))} />
              ))}
            </div>
            {!enabled.length && <Muted>Žádná síť není zapnutá (záložka Sítě).</Muted>}
          </div>
        </div>
      )}
      {msg && <div className="mt-3"><Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice></div>}
      <div className="flex gap-2 mt-3 flex-wrap">
        {canSchedule && <Button green onClick={schedule} disabled={busy || !at || !nets.length}>{e.status === 'scheduled' ? 'Změnit naplánování' : 'Naplánovat'}</Button>}
        {!locked && <Button onClick={saveTexts} disabled={busy}>Uložit texty</Button>}
        {e.status === 'scheduled' && !locked && <Button onClick={() => run(() => unscheduleEpisode(e.id), 'Naplánování je zrušené.')} disabled={busy}>Zrušit naplánování</Button>}
      </div>

      {posts.map(p => (
        <div key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm flex-wrap" style={{ borderTop: '1px solid #eef5f1', marginTop: 8 }}>
          <div><b>{NETWORKS[p.network]}</b> · {dt(p.published_at || p.publish_at)}
            {p.permalink && <> · <a href={p.permalink} target="_blank" rel="noreferrer" className="underline font-bold" style={{ color: '#1a8a18' }}>Otevřít</a></>}
            {p.error && <div className="text-xs" style={{ color: '#b91c1c' }}>{p.error}</div>}
          </div>
          <div className="flex items-center gap-2">
            {p.status === 'scheduled' && <Button small disabled={busy || !ctx.masterOn} onClick={async () => (await ask(`Zveřejnit hned na ${NETWORKS[p.network]}?`)) && run(() => publishNow(p.id), 'Zveřejňuje se — může to trvat pár minut.')}>Zveřejnit hned</Button>}
            <Pill s={POST_STATUS[p.status] || POST_STATUS.scheduled} />
          </div>
        </div>
      ))}
    </div>
  )
}
