import { useState } from 'react'
import Button from '../../components/ui/Button'
import { saveEpisodeText, scheduleEpisode, unscheduleEpisode } from './mktApi'
import { H, L, Pill, Msg, Muted, Toggle, inputCls, inputStyle, NETWORKS, POST_STATUS, errText, dt, localInput } from './mktUi'
import { More } from './mktFold'
import { CostButton, CostLegend, askCost, OffNote } from './mktActions'
import PostAction from './MktPostAction'

// Texty k příspěvkům a naplánování zveřejnění na jednotlivé sítě. Čas se zadává v místním čase.
const tomorrow18 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(18, 0, 0, 0); return localInput(d) }
const textsOf = (e) => ({
  instagram: e.captions?.instagram || '', facebook: e.captions?.facebook || '',
  yt_title: e.captions?.youtube?.title || '', yt_desc: e.captions?.youtube?.description || '',
})

export default function MktSchedule({ episode: e, posts, ctx, onChanged, failedAll = false }) {
  const pub = ctx.settings.publish || {}
  const enabled = Object.keys(NETWORKS).filter(n => pub[n]?.enabled)
  const [cap, setCap] = useState(() => textsOf(e))
  const [at, setAt] = useState(() => (e.publish_at && new Date(e.publish_at) > new Date() ? localInput(new Date(e.publish_at)) : tomorrow18()))
  const [nets, setNets] = useState(() => (posts.length ? posts.filter(p => p.status !== 'canceled').map(p => p.network) : enabled))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const locked = posts.some(p => p.status === 'publishing' || p.status === 'published')
  const canSchedule = (e.status === 'approved' || e.status === 'scheduled') && !locked
  const changed = JSON.stringify(cap) !== JSON.stringify(textsOf(e))
  const F = (k) => ({ className: inputCls, style: inputStyle, disabled: locked, value: cap[k], onChange: x => setCap({ ...cap, [k]: x.target.value }) })

  const captions = () => ({ instagram: cap.instagram.trim(), facebook: cap.facebook.trim(), youtube: { title: cap.yt_title.trim(), description: cap.yt_desc.trim() } })
  async function run(fn, ok) {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await fn(); setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    setMsg({ t: ok }); onChanged()
  }
  const saveTexts = () => run(() => saveEpisodeText(e.id, { captions: captions() }), 'Texty jsou uložené.')
  const schedule = async () => {
    const q = `Naplánovat zveřejnění na ${dt(new Date(at).toISOString())}?\nKam: ${nets.map(n => NETWORKS[n]).join(', ')}.\nV tu dobu se díl zveřejní sám, už bez dalšího dotazu. Do té doby jde čas změnit nebo naplánování zrušit.${ctx.masterOn ? '' : '\nMarketing je vypnutý — dokud ho majitel nezapne, nic se nezveřejní.'}`
    if (!(await askCost(q, 'Naplánovat', 'Naplánovat zveřejnění'))) return
    run(async () => {
      const s = await saveEpisodeText(e.id, { captions: captions() })
      if (!s.ok) return s
      return scheduleEpisode(e.id, new Date(at).toISOString(), nets)
    }, 'Naplánováno — zveřejní se samo.')
  }

  return (
    <div>
      <H>{canSchedule ? 'Texty a zveřejnění' : 'Texty k příspěvkům'}</H>
      <div className="grid grid-cols-1 gap-3">
        <div><L>Instagram</L><textarea rows={3} {...F('instagram')} /></div>
        <div><L>Facebook</L><textarea rows={3} {...F('facebook')} /></div>
        <div><L>YouTube — název</L><input maxLength={100} {...F('yt_title')} /></div>
        <div><L>YouTube — popis</L><textarea rows={2} {...F('yt_desc')} /></div>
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
            {!enabled.length && <Muted>Žádná síť není zapnutá (Nastavení → Základní → Sítě).</Muted>}
          </div>
        </div>
      )}
      {msg && <div className="mt-3"><Msg m={msg} /></div>}
      {!locked && (
        <div className="mt-3">
          <div className="flex gap-2 flex-wrap items-center">
            {canSchedule
              ? <CostButton onClick={schedule} disabled={busy || !at || !nets.length}>{failedAll ? 'Naplánovat znovu' : e.status === 'scheduled' ? 'Změnit naplánování' : 'Naplánovat'}</CostButton>
              : <Button green={changed} onClick={saveTexts} disabled={busy}>Uložit texty</Button>}
            {changed && <span className="text-xs font-bold" style={{ color: '#92400e' }}>Texty mají neuložené změny.</span>}
          </div>
          {canSchedule && <div className="mt-2"><CostLegend /></div>}
          {canSchedule && (
            <More>
              <div className="flex gap-2 flex-wrap">
                <Button onClick={saveTexts} disabled={busy}>Uložit texty</Button>
                {e.status === 'scheduled' && <Button onClick={() => run(() => unscheduleEpisode(e.id), 'Naplánování je zrušené.')} disabled={busy}>Zrušit naplánování</Button>}
              </div>
              {e.status === 'scheduled' && <Muted>Naplánované příspěvky mají texty z doby naplánování. Nové texty se do nich dostanou až tlačítkem „{failedAll ? 'Naplánovat znovu' : 'Změnit naplánování'}“.</Muted>}
            </More>
          )}
        </div>
      )}

      {posts.length > 0 && <div className="mt-4"><H>Příspěvky na sítích</H>{posts.some(p => ['scheduled', 'failed'].includes(p.status)) && <OffNote ctx={ctx} />}</div>}
      {posts.map(p => (
        <div key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm flex-wrap" style={{ borderTop: '1px solid #eef5f1' }}>
          <div className="flex-1" style={{ minWidth: 180 }}><b>{NETWORKS[p.network]}</b> · {dt(p.published_at || p.publish_at)}
            {p.permalink && <> · <a href={p.permalink} target="_blank" rel="noreferrer" className="underline font-bold" style={{ color: '#1a8a18' }}>Otevřít</a></>}
            {p.error && <div className="text-xs" style={{ color: '#b91c1c' }}>{p.error}</div>}
          </div>
          <div className="flex items-center gap-2">
            <PostAction p={p} ctx={ctx} onDone={m => { setMsg(m); onChanged() }} />
            <Pill s={POST_STATUS[p.status] || POST_STATUS.scheduled} />
          </div>
        </div>
      ))}
    </div>
  )
}
