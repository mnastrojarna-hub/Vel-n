import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Tabs from '../../components/ui/Tabs'
import { LoadError, Loading } from '../../components/ui/States'
import { ask } from '../../lib/ask'
import { VIEWS } from './mktPlaces'
import { saveSetting, listJobs } from './mktApi'
import { Pill, H, Muted, Msg, JOB_KIND, JOB_STATUS, errText, czk, dt } from './mktUi'
import { Fold } from './mktFold'
import MktNetworks from './MktNetworks'
import MktStudioForm from './MktStudioForm'
import MktAdsForm from './MktAdsForm'
import MktConnections from './MktConnections'

// Nastavení: Základní (vypínač, sítě, výroba videí) · Pokročilé (správce kampaní, poslední práce) · Připojení služeb.
export const TURN_ON_TEXT = 'Zapnout Marketing?\nZačne se denně počítat měření a podle nastavení i vyhodnocovat kampaně. Videa se vyrábějí jen z dílů, které zadáte, a zveřejní se jen to, co schválíte a naplánujete.'

export default function MktSettings({ ctx }) {
  const { pohled } = ctx.place
  return (
    <div>
      <Tabs small active={pohled} onChange={k => ctx.go('nastaveni', { pohled: k })} tabs={VIEWS.nastaveni} />
      {pohled === 'zakladni' && (
        <div className="grid grid-cols-1 gap-4">
          <MasterSwitch ctx={ctx} />
          <MktNetworks ctx={ctx} />
          <MktStudioForm ctx={ctx} />
        </div>
      )}
      {pohled === 'pokrocile' && <div className="grid grid-cols-1 gap-4"><MktAdsForm ctx={ctx} /><LastJobs ctx={ctx} /></div>}
      {pohled === 'pripojeni' && <MktConnections ctx={ctx} />}
    </div>
  )
}

function MasterSwitch({ ctx }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const on = ctx.masterOn
  async function toggle() {
    if (busy) return
    const ok = on ? await ask('Vypnout Marketing?\nHned se zastaví zveřejňování, výroba videí i práce s kampaněmi. Kampaně, které už běží v reklamních systémech, poběží dál — ty se zastavují tam.', { title: 'Vypnout Marketing', danger: true, confirmLabel: 'Vypnout Marketing' })
      : await ask(TURN_ON_TEXT, { title: 'Zapnout Marketing', danger: true, confirmLabel: 'Zapnout Marketing' })
    if (!ok) return
    setBusy(true); setMsg(null)
    const r = await saveSetting('master', { ...ctx.settings.master, enabled: !on })
    if (r.ok) await ctx.reloadSettings()
    setBusy(false)
    setMsg(r.ok ? { t: on ? 'Marketing je vypnutý — nic se samo neděje.' : 'Marketing je zapnutý.' } : { bad: true, t: errText(r) })
  }
  return (
    <Card>
      <H>Hlavní vypínač</H>
      <div className="flex items-center gap-3 flex-wrap">
        <Pill s={on ? { label: 'Zapnuto', bg: '#dcfce7', color: '#166534' } : { label: 'Vypnuto', bg: '#f3f4f6', color: '#4b5563' }} />
        <Button green={!on} disabled={busy || !ctx.superadmin} onClick={toggle}>{on ? 'Vypnout Marketing' : 'Zapnout Marketing'}</Button>
      </div>
      <div className="mt-2"><Muted>{ctx.superadmin ? 'Vypnutí okamžitě zastaví zveřejňování, výrobu videí i práci s kampaněmi. Rozběhnutá výroba jednoho videa se dokončí.' : 'Přepnout ho může jen majitel (superadmin).'}</Muted></div>
      {msg && <div className="mt-2"><Msg m={msg} /></div>}
    </Card>
  )
}

function LastJobs({ ctx }) {
  const [jobs, setJobs] = useState(null)
  const [err, setErr] = useState(null)
  const load = useCallback(async () => { const r = await listJobs(25); if (r.ok) { setJobs(r.data || []); setErr(null) } else setErr(r.lost ? 'network' : r.code) }, [])
  useEffect(() => { load() }, [load, ctx.tick])
  const failed = (jobs || []).filter(j => j.status === 'failed').length, last = jobs?.[0]
  return (
    <Fold id="set.jobs" title="Poslední práce na pozadí" summary={err ? 'Seznam se nepodařilo načíst' : last ? `${JOB_KIND[last.kind] || last.kind} · ${dt(last.finished_at || last.started_at || last.created_at)}` : jobs ? 'Zatím nic neběželo' : null}
      badge={failed ? { label: `${failed}× chyba`, bg: '#fee2e2', color: '#b91c1c' } : null}>
      <LoadError error={err} onRetry={load} what="poslední práce" />
      {!jobs && !err && <Loading compact />}
      {jobs && !jobs.length && <Muted>Zatím nic neběželo.</Muted>}
      {(jobs || []).map(j => (
        <div key={j.id} className="flex items-start justify-between gap-3 py-1.5 text-sm" style={{ borderBottom: '1px solid #eef5f1' }}>
          <div className="min-w-0"><b>{JOB_KIND[j.kind] || j.kind}</b> <span className="text-xs" style={{ color: '#6b7280' }}>{dt(j.finished_at || j.started_at || j.created_at)}{Number(j.cost_czk) > 0 && ` · ${czk(j.cost_czk)}`}</span>
            {j.error && <div className="text-xs" style={{ color: '#b91c1c', overflowWrap: 'anywhere' }}>{j.error}</div>}{j.result?.note && <div className="text-xs" style={{ color: '#6b7280' }}>{j.result.note}</div>}</div>
          <Pill s={JOB_STATUS[j.status] || JOB_STATUS.queued} />
        </div>
      ))}
    </Fold>
  )
}
