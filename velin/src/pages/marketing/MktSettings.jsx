import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { saveSetting, adminStatus, adminTest, kickWorker, listJobs } from './mktApi'
import { Notice, Pill, H, Muted, Toggle, JOB_KIND, JOB_STATUS, errText, czk, dt } from './mktUi'
import { Fold, Group } from './mktFold'
import MktStudioForm from './MktStudioForm'
import MktAdsForm from './MktAdsForm'
import MktGoogleAdsLogin from './MktGoogleAdsLogin'
import { ask } from '../../lib/ask'

// Nastavení: hlavní vypínač, seznam přístupů (jen jestli jsou uložené — hodnoty se do Velínu nikdy nedostanou),
// výroba videí, správce kampaní a poslední práce pracovníka.
const EDGE = [
  ['MKT_GITHUB_TOKEN', 'GitHub — tlačítka spustí práci hned (bez něj se čeká, až ji GitHub spustí podle plánu, i hodiny)'],
  ['MKT_META_TOKEN', 'Meta — Instagram a Facebook'],
  ['MKT_YT_CLIENT_ID', 'YouTube — ID klienta'], ['MKT_YT_CLIENT_SECRET', 'YouTube — tajný klíč klienta'], ['MKT_YT_REFRESH_TOKEN', 'YouTube — trvalé přihlášení'],
]
const WORKER = [
  ['ANTHROPIC_API_KEY', 'Claude — scénáře a kampaně'], ['KLING_API_KEY', 'Kling — obrázky a video'], ['OPENAI_API_KEY', 'OpenAI — druhý kreslíř obrázků (nepovinné)'], ['GEMINI_API_KEY', 'Google Gemini — druhý výrobce videa (nepovinné)'], ['ELEVENLABS_API_KEY', 'ElevenLabs — hlas'],
  ['GOOGLE_ADS_SA_JSON', 'Google Ads — servisní účet, nebo přihlášení Google účtem (GOOGLE_ADS_CLIENT_ID, _CLIENT_SECRET, _REFRESH_TOKEN)'], ['SKLIK_API_KEY', 'Sklik — klíč API'],
]
const Row = ({ ok, name, label }) => (
  <div className="flex items-center justify-between gap-3 py-1.5 text-sm" style={{ borderBottom: '1px solid #eef5f1' }}>
    <div>{label}<div className="text-xs" style={{ color: '#6b7280', fontFamily: 'monospace' }}>{name}</div></div>
    <span className="font-extrabold whitespace-nowrap" style={{ color: ok == null ? '#6b7280' : ok ? '#1a8a18' : '#b91c1c' }}>{ok == null ? '? nezjištěno' : ok ? '✓ uloženo' : '✗ chybí'}</span>
  </div>
)

// Shrnutí seznamu přístupů do hlavičky bloku: kolik je uložených a jestli něco chybí.
const tally = (list) => {
  if (list.some(v => v == null)) return { summary: 'Stav zatím není zjištěný' }
  const ok = list.filter(Boolean).length, miss = list.length - ok
  return { summary: `uložených ${ok} z ${list.length}`, badge: miss ? { label: `chybí ${miss}` } : { label: 'vše uloženo', bg: '#dcfce7', color: '#166534' } }
}

export default function MktSettings({ ctx }) {
  const [st, setSt] = useState(null)
  const [stErr, setStErr] = useState(null)
  const [jobs, setJobs] = useState([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const refresh = useCallback(async () => {
    const [a, j] = await Promise.all([adminStatus(), listJobs(25)])
    if (a.ok) { setSt(a.data); setStErr(null) } else setStErr(errText(a))
    setJobs(j.data || [])
  }, [])
  useEffect(() => { refresh() }, [refresh, ctx.tick])

  const sec = st?.worker?.secrets
  const failed = jobs.filter(j => j.status === 'failed').length
  // Google Ads: stačí servisní účet, nebo trojice OAuth
  const has = (n) => (!sec ? null : n === 'GOOGLE_ADS_SA_JSON' ? !!(sec[n] || (sec.GOOGLE_ADS_CLIENT_ID && sec.GOOGLE_ADS_CLIENT_SECRET && sec.GOOGLE_ADS_REFRESH_TOKEN)) : !!sec[n])

  async function run(fn, ok) {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await fn(); setBusy(false)
    setMsg(r.ok ? { t: ok(r.data) } : { bad: true, t: errText(r) }); refresh()
  }
  const toggleMaster = async (v) => {
    if (v && !(await ask('Zapnout Marketing? Začne se denně počítat měření a podle nastavení i vyhodnocovat kampaně. Videa se vyrábějí jen z dílů, které zadáte, a zveřejní se jen to, co schválíte a naplánujete.'))) return
    run(async () => { const r = await saveSetting('master', { ...ctx.settings.master, enabled: v }); if (r.ok) await ctx.reloadSettings(); return r }, () => (v ? 'Marketing je zapnutý.' : 'Marketing je vypnutý — nic se samo neděje.'))
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      {msg && <Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice>}
      <Card>
        <H>Hlavní vypínač</H>
        <Toggle label={ctx.masterOn ? 'Marketing je zapnutý' : 'Marketing je vypnutý'} checked={ctx.masterOn} disabled={busy || !ctx.superadmin} onChange={toggleMaster} />
        <div className="mt-1"><Muted>{ctx.superadmin ? 'Vypnutí okamžitě zastaví zveřejňování, výrobu videí i práci s kampaněmi. Rozběhnutá výroba jednoho videa se dokončí.' : 'Přepnout ho může jen majitel (superadmin).'}</Muted></div>
      </Card>

      <Group all>Přístupy a klíče</Group>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 items-start">
        <Fold id="set.edge" title="Přístupy v Supabase" {...tally(EDGE.map(([n]) => (st?.edge ? !!st.edge[n] : null)))}>
          <Muted>Zadávají se v Supabase → Edge Functions → Secrets.</Muted>
          {stErr && <div className="mt-2"><Notice tone="bad">Stav přístupů se nepodařilo zjistit — {stErr}</Notice></div>}
          <div className="mt-2">{EDGE.map(([n, l]) => <Row key={n} name={n} label={l} ok={st?.edge ? !!st.edge[n] : null} />)}</div>
          <div className="mt-3"><Button small disabled={busy || !st?.edge?.MKT_GITHUB_TOKEN} onClick={() => run(async () => { const r = await adminTest('github'); return r.ok && r.data.ok === false ? { ok: false, code: r.data.lines?.[0] } : r }, d => d.lines?.[0] || 'V pořádku.')}>Vyzkoušet GitHub</Button></div>
        </Fold>
        <Fold id="set.worker" title="Přístupy na GitHubu" {...tally(WORKER.map(([n]) => has(n)))}>
          <Muted>Zadávají se v GitHub → repozitář → Settings → Secrets and variables → Actions. Bez přístupu MKT_GITHUB_TOKEN se pracovník spouští jen podle plánu GitHubu; ručně ho spustíte v GitHub → Actions → „Marketing — pracovník“ → Run workflow. Stav se zjistí při jeho běhu{st?.worker?.at ? ` (naposledy ${dt(st.worker.at)})` : ' — zatím neběžel'}.</Muted>
          <div className="mt-2">{WORKER.map(([n, l]) => <Row key={n} name={n} label={l} ok={has(n)} />)}</div>
          <div className="mt-3"><Button small disabled={busy || !st?.edge?.MKT_GITHUB_TOKEN} onClick={() => run(() => kickWorker(true), () => 'Pracovník zjišťuje přístupy — do minuty klepněte na Obnovit stav.')}>Zjistit přístupy</Button>{' '}
            <Button small disabled={busy} onClick={refresh}>Obnovit stav</Button></div>
        </Fold>
      </div>

      {ctx.superadmin && <MktGoogleAdsLogin saved={has('GOOGLE_ADS_SA_JSON') === true} />}

      <Group>Jak má marketing pracovat</Group>
      <MktStudioForm ctx={ctx} />
      <MktAdsForm ctx={ctx} />

      <Group>Provoz</Group>
      <Fold id="set.jobs" title="Poslední práce" summary={jobs.length ? `${JOB_KIND[jobs[0].kind] || jobs[0].kind} · ${dt(jobs[0].finished_at || jobs[0].started_at || jobs[0].created_at)}` : 'Zatím nic neběželo'}
        badge={failed ? { label: `${failed}× chyba`, bg: '#fee2e2', color: '#b91c1c' } : null}>
        {!jobs.length && <Muted>Zatím nic neběželo.</Muted>}
        {jobs.map(j => (
          <div key={j.id} className="flex items-start justify-between gap-3 py-1.5 text-sm" style={{ borderBottom: '1px solid #eef5f1' }}>
            <div className="min-w-0"><b>{JOB_KIND[j.kind] || j.kind}</b> <span className="text-xs" style={{ color: '#6b7280' }}>{dt(j.finished_at || j.started_at || j.created_at)}{Number(j.cost_czk) > 0 && ` · ${czk(j.cost_czk)}`}</span>
              {j.error && <div className="text-xs" style={{ color: '#b91c1c', overflowWrap: 'anywhere' }}>{j.error}</div>}{j.result?.note && <div className="text-xs" style={{ color: '#6b7280' }}>{j.result.note}</div>}</div>
            <Pill s={JOB_STATUS[j.status] || JOB_STATUS.queued} />
          </div>
        ))}
      </Fold>
    </div>
  )
}
