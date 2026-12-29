import { useState, useEffect, useCallback } from 'react'
import Button from '../../components/ui/Button'
import { LoadError } from '../../components/ui/States'
import { listSourceExports } from './mktApi'
import { Notice, Muted, Msg, num, dt } from './mktUi'
import { queueJob, OffNote } from './mktActions'
import { Fold, Stats, Downloads } from './mktFold'

// Podklad k rozboru reklamy: ke každé rezervaci zpětně dohledá, odkud ten den člověk na web přišel (záznam návštěv,
// bez cookies), a spočítá příchody na web podle zdroje. Jen čte. Soubor leží v neveřejném úložišti; v tabulkách
// není číslo rezervace ani údaj o zákazníkovi.

export default function MktSourcesExport({ ctx }) {
  const [jobs, setJobs] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [err, setErr] = useState(null)
  const load = useCallback(async () => { const r = await listSourceExports(); if (r.ok) { setJobs(r.data || []); setErr(null) } else setErr(r.lost ? 'network' : r.code) }, [])
  useEffect(() => { load() }, [load, ctx.tick])

  const last = jobs?.[0], running = last && ['queued', 'running'].includes(last.status)
  const m = jobs?.find(j => j.status === 'done' && j.result?.sources_export)?.result?.sources_export
  useEffect(() => { if (!running) return undefined; const t = setInterval(load, 20000); return () => clearInterval(t) }, [running, load])

  async function start() {
    if (busy) return
    setBusy(true); setMsg(null)
    const m2 = await queueJob('measure', { sources_export: true, trigger: 'manual' }, 'Příprava zařazena — trvá několik minut. Soubor se tu objeví sám.')
    setBusy(false); setMsg(m2); load()
  }

  const summary = err ? 'Stav se nepodařilo načíst' : running ? 'Právě se připravuje…' : m ? `Připraveno ${dt(m.at)} · rezervací ${num(m.bookings)} · zdroj dohledán u ${num(m.matched)} z ${num(m.web)} webových` : 'Zatím nepřipraveno'
  return (
    <Fold id="measure.sources_export" title="Podklad k rozboru: rezervace a odkud přišly" summary={summary}
      badge={last?.status === 'failed' ? { label: 'Poslední příprava se nepovedla', bg: '#fee2e2', color: '#b91c1c' } : null}>
      <Muted>Ke každé rezervaci od začátku roku zpětně dohledá, odkud ten den člověk na web přišel (Facebook, Instagram, Google, Seznam, napřímo…), a spočítá příchody na web podle zdroje po měsících. Nic nemění. V tabulkách není číslo rezervace ani údaj o zákazníkovi.</Muted>
      <div className="mt-3"><Button green onClick={start} disabled={busy || running || !ctx.masterOn}>{running ? 'Připravuji…' : 'Připravit podklad'}</Button></div>
      <div className="mt-2"><OffNote ctx={ctx} /></div>
      {err && <div className="mt-3"><LoadError error={err} onRetry={load} what="připravené podklady" /></div>}
      {msg && <div className="mt-3"><Msg m={msg} /></div>}
      {last?.status === 'failed' && <div className="mt-3"><Notice tone="bad">Poslední příprava se nepovedla: {last.error || 'neznámá chyba'}</Notice></div>}
      {m && (
        <div className="mt-4 grid grid-cols-1 gap-3">
          <Stats items={[['Rezervace', num(m.bookings)], ['Z webu', num(m.web)], ['Zdroj dohledán', num(m.matched)], ['Z toho jistě', num(m.sure)]]} />
          <Downloads items={[{ label: 'Rezervace a jejich zdroj', note: 'tabulky pro Excel: rezervace, souhrn po měsících, příchody na web', files: m.files }]} />
          {(m.notes || []).length > 0 && <Notice>{m.notes.join(' · ')}</Notice>}
        </div>
      )}
    </Fold>
  )
}
