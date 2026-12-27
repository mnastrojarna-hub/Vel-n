import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { listAdArchives, enqueue, kickWorker } from './mktApi'
import { Notice, H, Muted, errText, num, dt } from './mktUi'

// Záloha celé historie účtu Google Ads: spuštění, souhrn (roky, kampaně) a odkazy ke stažení.
// Data leží v neveřejném úložišti; odkazy vydává pracovník a vidí je jen přihlášený správce.
const CHANNEL = { search: 'vyhledávání', display: 'obsahová síť', performance_max: 'Performance Max', video: 'video', shopping: 'nákupy', demand_gen: 'Demand Gen', discovery: 'Discovery', multi_channel: 'aplikace' }
const STATUS = { enabled: 'běží', paused: 'pozastavená', removed: 'odstraněná' }
const mb = (b) => `${num(Number(b || 0) / 1e6, 1)} MB`
const money = (v, cur) => `${Math.round(Number(v || 0)).toLocaleString('cs-CZ')} ${cur === 'CZK' || !cur ? 'Kč' : cur}`
const th = { padding: 6, whiteSpace: 'nowrap' }

function Table({ head, rows }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" style={{ borderCollapse: 'collapse', minWidth: 640 }}>
        <thead><tr style={{ color: '#6b7280', textAlign: 'right' }} className="text-xs">{head.map((h, i) => <th key={h} style={{ ...th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={i} style={{ borderTop: '1px solid #eef5f1', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.map((c, j) => <td key={j} style={{ ...th, textAlign: j ? 'right' : 'left', whiteSpace: j ? 'nowrap' : 'normal' }}>{c}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  )
}
/** Sloupce společné rokům i kampaním: útrata, kliky, cena kliku, konverze, cena konverze, hodnota, návratnost. */
const cells = (x, cur) => [money(x.cost, cur), num(x.clicks), x.clicks > 0 ? money(x.cost / x.clicks, cur) : '—', num(x.conversions, 1),
  x.conversions > 0 ? money(x.cost / x.conversions, cur) : '—', x.value > 0 ? money(x.value, cur) : '—', x.value > 0 && x.cost > 0 ? `${num((x.value / x.cost) * 100)} %` : '—']
const HEAD = ['Útrata', 'Kliky', 'Cena kliku', 'Konverze', 'Cena konverze', 'Hodnota konverzí', 'Návratnost']

export default function MktAdsArchive({ ctx }) {
  const [jobs, setJobs] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [all, setAll] = useState(false)
  const load = useCallback(async () => { const r = await listAdArchives(); if (r.ok) setJobs(r.data || []); else { setJobs([]); setMsg({ bad: true, t: errText(r) }) } }, [])
  useEffect(() => { load() }, [load, ctx.tick])

  const last = jobs?.[0], running = last && ['queued', 'running'].includes(last.status)
  const done = jobs?.find(j => j.status === 'done' && j.result?.archive)
  const a = done?.result?.archive, cur = a?.currency
  useEffect(() => { if (!running) return undefined; const t = setInterval(load, 20000); return () => clearInterval(t) }, [running, load])

  async function start() {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await enqueue('ads_sync', { archive: true, trigger: 'manual' })
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    kickWorker(); load()
    setMsg({ t: 'Záloha zařazena — stahuje se celá historie účtu, trvá to několik minut. Výsledek se tu objeví sám.' })
  }

  const camps = a?.campaigns || []
  const img = a?.files?.images, imgParts = img?.parts || (img?.url ? [img] : [])   // obrázky bývají ve více balících
  const links = [['Tabulky pro Excel', a?.files?.tables], ['Úplná data', a?.files?.json],
    ...imgParts.map((f, i) => [`Obrázky z reklam${imgParts.length > 1 ? ` ${i + 1}/${imgParts.length}` : ` (${img.count})`}`, f])].filter(([, f]) => f?.url)
  const login = ctx.settings.google_ads_status   // zapisuje pracovník: e-mail servisního účtu a jestli účet Google Ads vidí
  const copy = async () => { try { await navigator.clipboard.writeText(login.login_email); setMsg({ t: 'E-mail zkopírován.' }) } catch { window.prompt('Zkopírujte e-mail:', login.login_email) } }
  return (
    <Card>
      <H right={<Button small onClick={start} disabled={busy || running || !ctx.masterOn || !ctx.superadmin}>{running ? 'Záloha běží…' : 'Zálohovat celou historii'}</Button>}>Google Ads — záloha celé historie</H>
      <Muted>Stáhne vše, co Google o účtu vydá: kampaně, sestavy, inzeráty, klíčová slova, hledané výrazy, obrázky a čísla den po dni za všechny roky. Jen čte, v reklamách nic nemění. Soubory jsou v neveřejném úložišti.</Muted>
      {msg && <div className="mt-2"><Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice></div>}
      {last?.status === 'failed' && <div className="mt-2"><Notice tone="bad">Poslední záloha ({dt(last.finished_at)}) se nepovedla — {last.error}</Notice></div>}
      {running && last.error && <div className="mt-2"><Notice tone="bad">Pokus se nepovedl, zkusí se znovu — {last.error}</Notice></div>}
      {jobs && !a && !running && last?.status !== 'failed' && <div className="mt-2"><Muted>Záloha zatím neproběhla.</Muted></div>}
      {login?.ok === false && login.login_email && !running && (
        <div className="mt-2 text-sm" style={{ padding: 12, borderRadius: 14, background: '#fff7ed', border: '1px solid #fed7aa' }}>
          <b>Zbývá jeden krok v Google Ads:</b> přidat tohoto uživatele (Správce → Přístup a zabezpečení → modré „+“), úroveň přístupu <b>Standardní</b>:
          <div className="mt-1 flex items-center gap-2 flex-wrap"><code style={{ overflowWrap: 'anywhere' }}>{login.login_email}</code><Button small onClick={copy}>Zkopírovat e-mail</Button>
            <a href="https://ads.google.com/aw/accountaccess/users" target="_blank" rel="noreferrer" className="font-extrabold" style={{ color: '#1a8a18' }}>Otevřít Google Ads ↗</a></div>
          <div className="mt-1" style={{ color: '#6b7280' }}>Potom klepněte nahoře na „Zálohovat celou historii“. Kdyby Google Ads přidání odmítl, použijte Nastavení → „Google Ads — přihlášení Google účtem“.</div>
          <div className="mt-1" style={{ color: '#6b7280' }}>Už ho tam máte a záloha ho pořád nevidí? Na téže stránce Google Ads zkontrolujte, že je v seznamu uživatelů (ne mezi žádostmi čekajícími na schválení druhým správcem) a že nemá úroveň „Jen e-mail“.</div>
        </div>
      )}

      {a && (
        <div className="mt-3 grid gap-4">
          <div className="text-sm">
            <b>{a.account}</b> — zálohováno {dt(a.at)}{a.from ? `, data od ${a.from} do ${a.to}` : ', účet zatím nemá žádná čísla'}; {num(a.rows)} řádků v {a.reports.filter(r => !r.error).length} přehledech.
            {a.partial && <b style={{ color: '#92400e' }}> Záloha je neúplná — spusťte ji znovu.</b>}
            {img?.error && <b style={{ color: '#92400e' }}> Část obrázků se nepodařilo uložit.</b>}
            <div className="mt-2 flex gap-3 flex-wrap">
              {links.map(([l, f]) => <a key={f.path} href={f.url} target="_blank" rel="noreferrer" className="font-extrabold" style={{ color: '#1a8a18' }}>⬇ {l} ({mb(f.bytes)})</a>)}
            </div>
          </div>

          {a.years?.length > 0 && <div><div className="text-sm font-extrabold mb-1">Roky</div>
            <Table head={['Rok', ...HEAD]} rows={a.years.map(y => [<b key="y">{y.year}</b>, ...cells(y, cur)])} /></div>}

          {camps.length > 0 && <div><div className="text-sm font-extrabold mb-1">Kampaně za celou historii ({camps.length})</div>
            <Table head={['Kampaň', ...HEAD]} rows={(all ? camps : camps.slice(0, 12)).map(c => [
              <span key="c"><b>{c.name}</b><div className="text-xs" style={{ color: '#6b7280' }}>{CHANNEL[c.channel] || c.channel}{c.status && ` · ${STATUS[c.status] || c.status}`} · {c.from} – {c.to}</div></span>, ...cells(c, cur)])} />
            {camps.length > 12 && <div className="mt-2"><Button small onClick={() => setAll(v => !v)}>{all ? 'Jen největší' : `Zobrazit všech ${camps.length}`}</Button></div>}</div>}

          <details className="text-sm">
            <summary className="cursor-pointer font-extrabold">Co všechno záloha obsahuje</summary>
            <div className="mt-2 grid gap-1">{a.reports.map(r => (
              <div key={r.n} className="flex justify-between gap-3" style={{ borderBottom: '1px solid #eef5f1', color: r.error ? '#b91c1c' : undefined }}>
                <span>{r.t}{r.dropped?.length > 0 && <span style={{ color: '#6b7280' }}> (údajů, které Google nevydal: {r.dropped.length})</span>}</span>
                <span className="whitespace-nowrap" style={{ fontVariantNumeric: 'tabular-nums' }}>{r.error ? 'nedostupné' : num(r.rows)}</span>
              </div>
            ))}</div>
          </details>
          <Muted>Konverze a jejich hodnotu hlásí Google podle toho, jak bylo v účtu nastavené měření — návratnost je proto jen tak přesná, jak přesné bylo měření. Výši rozpočtů Google vydává jen dnešní; skutečná denní útrata je v tabulkách celá. Odkazy ke stažení platí rok.</Muted>
        </div>
      )}
    </Card>
  )
}
