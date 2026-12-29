import { useState, useEffect, useCallback } from 'react'
import Button from '../../components/ui/Button'
import { LoadError } from '../../components/ui/States'
import { listMetaMedia } from './mktApi'
import { Notice, Muted, Msg, num, dt } from './mktUi'
import { queueJob, OffNote } from './mktActions'
import { Fold, Stats, Downloads } from './mktFold'

// Podklady z Facebooku a Instagramu: příspěvky s ohlasem, bannery / texty reklam a přehled kampaní s útratou (reklamní účet Meta).
// Jen čte. Balíky leží v neveřejném úložišti; odkazy ke stažení vidí jen přihlášený správce.

export default function MktMetaMedia({ ctx }) {
  const [jobs, setJobs] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [err, setErr] = useState(null)
  const load = useCallback(async () => { const r = await listMetaMedia(); if (r.ok) { setJobs(r.data || []); setErr(null) } else setErr(r.lost ? 'network' : r.code) }, [])
  useEffect(() => { load() }, [load, ctx.tick])

  const last = jobs?.[0], running = last && ['queued', 'running'].includes(last.status)
  const done = jobs?.find(j => j.status === 'done' && j.result?.meta_media), m = done?.result?.meta_media
  useEffect(() => { if (!running) return undefined; const t = setInterval(load, 20000); return () => clearInterval(t) }, [running, load])

  async function start() {
    if (busy) return
    setBusy(true); setMsg(null)
    const m2 = await queueJob('ads_sync', { meta_media: true, trigger: 'manual' }, 'Stahování zařazeno — trvá několik minut. Výsledek se tu objeví sám.')
    setBusy(false); setMsg(m2); load()
  }

  const n = (v) => (v == null ? null : num(v))
  const downloads = m ? [
    { label: 'Příspěvky stránky na Facebooku', note: `${num(m.posts)} příspěvků s ohlasem, ${num(m.post_images)} obrázků`, files: m.files?.posts },
    { label: 'Příspěvky na Instagramu', note: `${num(m.ig_posts)} příspěvků s ohlasem, ${num(m.ig_images)} obrázků`, files: m.files?.instagram },
    { label: 'Reklamy a kampaně', note: 'bannery, texty reklam, kampaně, útrata a výkon', files: m.files?.ads }] : []
  const summary = err ? 'Stav se nepodařilo načíst' : running ? 'Právě se stahuje…' : m ? `Staženo ${dt(m.at)} · příspěvků ${num(m.posts)}${m.ig_posts != null ? ` · Instagram ${num(m.ig_posts)}` : ''}${m.campaigns != null ? ` · kampaní ${num(m.campaigns)}` : ''}` : 'Zatím nestaženo'
  return (
    <Fold id="ads.meta" title="Podklady z Facebooku a Instagramu" summary={summary}
      badge={last?.status === 'failed' ? { label: 'Poslední stahování se nepovedlo', bg: '#fee2e2', color: '#b91c1c' } : null}>
      <Muted>Stáhne příspěvky stránky a Instagramu s ohlasem, bannery a texty reklam a přehled kampaní s útratou. Nic nemění. Potřebuje připojený Facebook (Nastavení → Připojení služeb).</Muted>
      <div className="mt-3"><Button green onClick={start} disabled={busy || running || !ctx.masterOn}>{running ? 'Stahuji…' : 'Stáhnout bannery a příspěvky z Facebooku'}</Button></div>
      <div className="mt-2"><OffNote ctx={ctx} /></div>
      {err && <div className="mt-3"><LoadError error={err} onRetry={load} what="stažené podklady" /></div>}
      {msg && <div className="mt-3"><Msg m={msg} /></div>}
      {last?.status === 'failed' && <div className="mt-3"><Notice tone="bad">Poslední stahování se nepovedlo: {last.error || 'neznámá chyba'}</Notice></div>}
      {m && (
        <div className="mt-4 grid grid-cols-1 gap-3">
          <Stats items={[['Příspěvky stránky', n(m.posts)], ['Příspěvky Instagramu', n(m.ig_posts)], ['Kampaně', n(m.campaigns)], ['Sestavy reklam', n(m.adsets)], ['Reklamy', n(m.ads)], ['Bannery reklam', n(m.ad_images)], ['Texty reklam', n(m.creatives)]]} />
          <Downloads items={downloads} />
          {(m.notes || []).length > 0 && <Notice>{m.notes.join(' · ')}</Notice>}
        </div>
      )}
    </Fold>
  )
}
