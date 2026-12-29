import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { LoadError } from '../../components/ui/States'
import { adminStatus, adminTest, kickWorker } from './mktApi'
import { H, Muted, Msg, errText, dt } from './mktUi'
import { Fold } from './mktFold'
import MktGoogleAdsLogin from './MktGoogleAdsLogin'

// Připojení služeb: které přístupy jsou uložené (hodnoty se do Velínu nikdy nedostanou), kam je majitel vkládá,
// a zkouška spojení. Jen tady se ukazují názvy klíčů.
const EDGE = [
  ['MKT_GITHUB_TOKEN', 'GitHub — tlačítka spustí práci hned (bez něj se čeká, až ji GitHub spustí podle plánu, i hodiny)'],
  ['MKT_META_TOKEN', 'Meta — Instagram a Facebook'],
  ['MKT_YT_CLIENT_ID', 'YouTube — ID klienta'], ['MKT_YT_CLIENT_SECRET', 'YouTube — tajný klíč klienta'], ['MKT_YT_REFRESH_TOKEN', 'YouTube — trvalé přihlášení'],
]
const WORKER = [
  ['ANTHROPIC_API_KEY', 'Claude — scénáře a kampaně'], ['KLING_API_KEY', 'Kling — obrázky a video'], ['OPENAI_API_KEY', 'OpenAI — druhý kreslíř obrázků (nepovinné)'], ['GEMINI_API_KEY', 'Google Gemini — druhý výrobce videa (nepovinné)'], ['ELEVENLABS_API_KEY', 'ElevenLabs — hlas'],
  ['GOOGLE_ADS_SA_JSON', 'Google Ads — servisní účet, nebo přihlášení Google účtem (GOOGLE_ADS_CLIENT_ID, _CLIENT_SECRET, _REFRESH_TOKEN)'], ['SKLIK_API_KEY', 'Sklik — klíč rozhraní'],
]
const TESTS = [
  ['meta', 'Instagram a Facebook', ['MKT_META_TOKEN']], ['youtube', 'YouTube', ['MKT_YT_CLIENT_ID', 'MKT_YT_CLIENT_SECRET', 'MKT_YT_REFRESH_TOKEN']], ['github', 'GitHub (spouští zpracování na pozadí)', ['MKT_GITHUB_TOKEN']],
]
const Row = ({ ok, name, label }) => (
  <div className="flex items-center justify-between gap-3 py-1.5 text-sm" style={{ borderBottom: '1px solid #eef5f1' }}>
    <div className="min-w-0">{label}<div className="text-xs" style={{ color: '#6b7280', fontFamily: 'monospace', overflowWrap: 'anywhere' }}>{name}</div></div>
    <span className="font-extrabold whitespace-nowrap" style={{ color: ok == null ? '#6b7280' : ok ? '#1a8a18' : '#b91c1c' }}>{ok == null ? '? nezjištěno' : ok ? '✓ uloženo' : '✗ chybí'}</span>
  </div>
)
/** Shrnutí seznamu do hlavičky bloku: kolik je uložených a jestli něco chybí. */
const tally = (list) => {
  if (list.some(v => v == null)) return { summary: 'Stav zatím není zjištěný' }
  const ok = list.filter(Boolean).length, miss = list.length - ok
  return { summary: `uložených ${ok} z ${list.length}`, badge: miss ? { label: `chybí ${miss}` } : { label: 'vše uloženo', bg: '#dcfce7', color: '#166534' } }
}

export default function MktConnections({ ctx }) {
  const [st, setSt] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [test, setTest] = useState({})
  const load = useCallback(async () => {
    const r = await adminStatus()
    if (r.ok) { setSt(r.data); setErr(null) } else setErr(r.lost ? 'network' : r.code)
  }, [])
  useEffect(() => { load() }, [load, ctx.tick])

  const sec = st?.worker?.secrets, edge = (n) => (st?.edge ? !!st.edge[n] : null)
  // Google Ads: stačí servisní účet, nebo trojice z přihlášení Google účtem
  const has = (n) => (!sec ? null : n === 'GOOGLE_ADS_SA_JSON' ? !!(sec[n] || (sec.GOOGLE_ADS_CLIENT_ID && sec.GOOGLE_ADS_CLIENT_SECRET && sec.GOOGLE_ADS_REFRESH_TOKEN)) : !!sec[n])

  async function run(service) {
    setTest(t => ({ ...t, [service]: { busy: true } }))
    const r = await adminTest(service)
    setTest(t => ({ ...t, [service]: r.ok ? { ...r.data, ok: r.data.ok !== false } : { ok: false, lines: [errText(r)] } }))
  }
  async function check() {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await kickWorker(true)
    setBusy(false); load()
    setMsg(r.ok ? { t: 'Zjišťuje se, které přístupy jsou na GitHubu uložené — za minutu klepněte na „Obnovit stav“.' } : { bad: true, t: errText(r) })
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <LoadError error={err} onRetry={load} what="stav přístupů" />
      <Card>
        <H>Zkouška spojení</H>
        {TESTS.map(([service, label, names]) => {
          const t = test[service], miss = names.filter(n => edge(n) === false)
          return (
            <div key={service} className="py-2" style={{ borderBottom: '1px solid #eef5f1' }}>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="text-sm"><b>{label}</b>{miss.length > 0 && <div className="text-xs" style={{ color: '#92400e' }}>Chybí: {miss.join(', ')}</div>}</div>
                <Button small onClick={() => run(service)} disabled={t?.busy || (service === 'github' && !st?.edge?.MKT_GITHUB_TOKEN)}>{t?.busy ? 'Zkouším…' : 'Vyzkoušet spojení'}</Button>
              </div>
              {t && !t.busy && (
                <div role="status" className="mt-2 text-sm rounded-card p-3" style={{ background: t.ok ? '#f1faf7' : '#fee2e2', color: t.ok ? '#1a2e22' : '#b91c1c' }}>
                  {(t.lines?.length ? t.lines : [t.ok ? 'V pořádku.' : 'Spojení se nepodařilo.']).map((l, i) => <div key={i}>{l}</div>)}
                </div>
              )}
            </div>
          )
        })}
      </Card>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 items-start">
        <Fold id="set.edge" title="Přístupy v Supabase" {...tally(EDGE.map(([n]) => edge(n)))}>
          <Muted>Zadávají se v Supabase → Edge Functions → Secrets.</Muted>
          <div className="mt-2">{EDGE.map(([n, l]) => <Row key={n} name={n} label={l} ok={edge(n)} />)}</div>
        </Fold>
        <Fold id="set.worker" title="Přístupy na GitHubu" {...tally(WORKER.map(([n]) => has(n)))}>
          <Muted>Zadávají se v GitHub → repozitář → Settings → Secrets and variables → Actions. Bez přístupu MKT_GITHUB_TOKEN se zpracování na pozadí spouští jen podle plánu GitHubu; ručně ho spustíte v GitHub → Actions → „Marketing — pracovník“ → Run workflow. Stav se zjistí při jeho běhu{st?.worker?.at ? ` (naposledy ${dt(st.worker.at)})` : ' — zatím neběžel'}.</Muted>
          <div className="mt-2">{WORKER.map(([n, l]) => <Row key={n} name={n} label={l} ok={has(n)} />)}</div>
          <div className="mt-3 flex gap-2 flex-wrap"><Button small disabled={busy || !st?.edge?.MKT_GITHUB_TOKEN} onClick={check}>Zjistit přístupy</Button>
            <Button small disabled={busy} onClick={load}>Obnovit stav</Button></div>
          {msg && <div className="mt-2"><Msg m={msg} /></div>}
        </Fold>
      </div>
      {ctx.superadmin && <MktGoogleAdsLogin saved={has('GOOGLE_ADS_SA_JSON') === true} />}
    </div>
  )
}
