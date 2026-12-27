import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { listMetaMedia, enqueue, kickWorker } from './mktApi'
import { Notice, H, Muted, errText, num, dt } from './mktUi'

// Podklady z Facebooku a Instagramu: příspěvky s ohlasem, bannery / texty reklam a přehled kampaní s útratou (reklamní účet Meta).
// Jen čte. Balíky leží v neveřejném úložišti; odkazy vydává pracovník a vidí je jen přihlášený správce.
const mb = (b) => `${num(Number(b || 0) / 1e6, 1)} MB`

export default function MktMetaMedia({ ctx }) {
  const [jobs, setJobs] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const load = useCallback(async () => { const r = await listMetaMedia(); if (r.ok) setJobs(r.data || []); else { setJobs([]); setMsg({ bad: true, t: errText(r) }) } }, [])
  useEffect(() => { load() }, [load, ctx.tick])

  const last = jobs?.[0], running = last && ['queued', 'running'].includes(last.status)
  const done = jobs?.find(j => j.status === 'done' && j.result?.meta_media), m = done?.result?.meta_media
  useEffect(() => { if (!running) return undefined; const t = setInterval(load, 20000); return () => clearInterval(t) }, [running, load])

  async function start() {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await enqueue('ads_sync', { meta_media: true, trigger: 'manual' })
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    kickWorker(); load()
    setMsg({ t: 'Stahování zařazeno — trvá několik minut. Výsledek se tu objeví sám.' })
  }

  const part = (label, list) => (list || []).filter(f => f?.url).map((f, i, a) => [`${label}${a.length > 1 ? ` ${i + 1}/${a.length}` : ''}`, f])
  const links = [...part('Příspěvky', m?.files?.posts), ...part('Instagram', m?.files?.instagram), ...part('Reklamy', m?.files?.ads)]
  return (
    <Card>
      <H>Podklady z Facebooku</H>
      <Muted>Stáhne příspěvky stránky a Instagramu s ohlasem, bannery a texty reklam a přehled kampaní s útratou (v balíku „Reklamy“). Nic nemění. Potřebuje token Facebooku (Nastavení → přístupy).</Muted>
      <div className="mt-3"><Button green onClick={start} disabled={busy || running}>{running ? 'Stahuji…' : 'Stáhnout bannery a příspěvky z Facebooku'}</Button></div>
      {msg && <div className="mt-3"><Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice></div>}
      {last?.status === 'failed' && <div className="mt-3"><Notice tone="bad">Poslední stahování se nepovedlo: {last.error || 'neznámá chyba'}</Notice></div>}
      {m && (
        <div className="mt-3 text-sm">
          <div>Staženo {dt(m.at)}: příspěvků {num(m.posts)} (obrázků {num(m.post_images)}){m.ig_posts != null ? `, příspěvků Instagramu ${num(m.ig_posts)}` : ''}{m.campaigns != null ? `, kampaní ${num(m.campaigns)}, reklam ${num(m.ads)}` : ''}, obrázků reklam {num(m.ad_images)}, textů reklam {num(m.creatives)}.</div>
          {links.length > 0 && <div className="mt-2 flex gap-3 flex-wrap">{links.map(([l, f]) => <a key={f.path} href={f.url} target="_blank" rel="noreferrer" style={{ color: '#0f766e', textDecoration: 'underline' }}>{l} ({mb(f.bytes)})</a>)}</div>}
          {(m.notes || []).length > 0 && <div className="mt-2"><Notice>{m.notes.join(' · ')}</Notice></div>}
        </div>
      )}
    </Card>
  )
}
