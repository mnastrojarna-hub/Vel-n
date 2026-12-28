import { useState, useEffect } from 'react'
import Button from '../../components/ui/Button'
import { listBuilds, importBuilds, decideBuild, launchBuild, kickWorker, sourcesAds } from './mktApi'
import { Pill, Notice, Muted, PLATFORMS, errText, czk, dt, isoDay } from './mktUi'
import { Fold } from './mktFold'
import { isMeta, metaLine, packImages, MetaDetail, GoogleMedia, GroupMedia, googleMediaCount } from './MktBuildsMeta'
import { rampToday, rampNote } from './MktRamp'
import { googleKind, googleImages, googleLine, googleDetailLabel, hasGoogleImages, GoogleDetail } from './MktBuildsGoogle'
import { ask } from '../../lib/ask'

// Nové kampaně (Google Ads — vyhledávání tady, Performance Max a bannery v MktBuildsGoogle.jsx; Facebook
// a Instagram — MktBuildsMeta.jsx): návrh se nahraje ze souboru, majitel
// ho schválí a pracovník kampaň založí VŽDY pozastavenou (marketing-worker/src/ads/build.js, metaBuild.js).
// Spuštění je další krok — projde stropy útraty. Karta se ukáže, až existuje tabulka mkt_ad_builds;
// zakládat a spouštět smí jen majitel.
const tone = (bg, color) => ({ bg, color })
const STATUS = {
  draft: { label: 'Návrh — čeká na vás', ...tone('#fef3c7', '#92400e') }, approved: { label: 'Zakládá se', ...tone('#dbeafe', '#1e40af') },
  building: { label: 'Zakládá se', ...tone('#dbeafe', '#1e40af') }, built: { label: 'Založena', ...tone('#dcfce7', '#166534') },
  failed: { label: 'Nepovedlo se', ...tone('#fee2e2', '#991b1b') }, rejected: { label: 'Zahozeno', ...tone('#f3f4f6', '#4b5563') },
}
const ERR = { write_disabled: 'Zápis do tohoto reklamního systému je vypnutý. Zapněte ho v Marketing → Nastavení → Správce kampaní (režim „po schválení“, povolený zápis a zapnutá platforma) a zkuste to znovu.',
  invalid_input: 'Soubor neobsahuje návrhy kampaní ve správném tvaru.', invalid_item: 'Některý návrh v souboru nemá název nebo má neznámý reklamní systém.', wrong_state: 'Návrh je mezitím v jiném stavu — obnovte stránku.',
  account_missing: 'U kampaně chybí reklamní účet, do kterého byla založena — spusťte ji ručně ve Správci reklam.' }
const NOT_YET = 'Databáze ještě kampaně pro Facebook neumí (čeká na nasazení). Zkuste to za pár minut znovu.'
const where = (b) => PLATFORMS[isMeta(b) ? 'meta_ads' : 'google_ads']
const err = (r) => ERR[r?.code] || errText(r)
const MATCH = { exact: 'přesně', phrase: 'fráze', broad: 'volně' }
const count = (s) => {
  const g = Array.isArray(s?.groups) ? s.groups : []
  return { groups: g.length, keywords: g.reduce((a, x) => a + (x.keywords?.length || 0), 0), ads: g.reduce((a, x) => a + (x.ads?.length || 0), 0), negatives: s?.negatives?.length || 0 }
}
const kwText = (k) => (typeof k === 'string' ? k : `${k.text}${k.match && k.match !== 'phrase' ? ` (${MATCH[k.match] || k.match})` : ''}`)

function Detail({ s }) {
  return (
    <div className="mt-2 grid gap-2 text-sm" style={{ color: '#1a2e22' }}>
      {s.area && <div><b>Kde se ukazuje:</b> {s.area}</div>}
      {s.note && <div><b>Poznámka:</b> {s.note}</div>}
      <GoogleMedia s={s} />
      {(s.groups || []).map((g, i) => (
        <div key={i} className="rounded-card p-2" style={{ background: '#f8fcfa', border: '1px solid #e2efe9' }}>
          <div className="font-extrabold">{g.name}</div>
          <GroupMedia g={g} />
          <div><b>Slova:</b> {(g.keywords || []).map(kwText).join(' · ')}</div>
          {(g.ads || []).map((a, j) => (
            <div key={j} className="mt-1">
              <div><b>Nadpisy:</b> {(a.headlines || []).join(' | ')}</div>
              <div><b>Popisky:</b> {(a.descriptions || []).join(' | ')}</div>
            </div>
          ))}
        </div>
      ))}
      {s.callouts?.length > 0 && <div><b>Doplňky textu:</b> {s.callouts.join(' · ')}</div>}
      {s.negatives?.length > 0 && <div><b>Vylučující slova:</b> {s.negatives.map(kwText).join(' · ')}</div>}
    </div>
  )
}

export default function MktBuilds({ ctx }) {
  const [rows, setRows] = useState(null)
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [again, setAgain] = useState(0)
  useEffect(() => {
    let live = true
    listBuilds().then(r => { if (live) setRows(r.ok ? r.data || [] : null) })
    return () => { live = false }
  }, [ctx.tick, again])
  if (!rows) return null
  const ads = ctx.settings.ads || {}
  const writeOn = ads.write_enabled === true && (ads.mode || 'shadow') !== 'shadow'
  const writes = (b) => writeOn && ads[isMeta(b) ? 'meta_ads' : 'google_ads']?.enabled === true
  const boss = ctx.superadmin === true

  async function run(fn, done, kick = false) {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await fn()
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: err(r) }); return }
    if (kick) kickWorker()
    setMsg({ t: done(r.data) }); setAgain(x => x + 1)
  }
  async function upload(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    let items, images
    try { const j = JSON.parse(await file.text()); items = Array.isArray(j) ? j : j.campaigns; images = Array.isArray(j) ? null : j.images } catch { items = null }
    if (!Array.isArray(items) || !items.length) { setMsg({ bad: true, t: ERR.invalid_input }); return }
    const old = items.filter(it => it?.platform !== 'meta_ads' && (it?.type || 'search') === 'search' && (googleMediaCount(it) === 0 || !it?.logo))   // starší soubor bez obrázků by jen přepsal návrhy něčím, co se nezaloží
    if (old.length) { setMsg({ bad: true, t: `Tohle je starší soubor: ${old.length === 1 ? 'kampaň' : 'kampaně'} pro vyhledávání v něm nemá obrázky nebo logo. Nic se nenahrálo — vyberte novější soubor (v názvu má datum a „s-fotkami“).` }); return }
    const fb = items.some(it => it?.platform === 'meta_ads')
    if (fb || items.some(hasGoogleImages)) {   // nejdřív uložit obrázky z návrhu
      setBusy(true); setMsg({ t: 'Nahrávám obrázky z návrhu…' })
      const day = isoDay(new Date()), ready = fb ? await sourcesAds(day, day) : {}
      const packed = ready.missing ? { ok: false, t: NOT_YET } : await packImages(items, images)
      setBusy(false)
      if (!packed.ok) { setMsg({ bad: true, t: packed.t }); return }
      items = packed.items
    }
    run(() => importBuilds(items), d => `Nahráno: nových ${d.added}, přepsaných ${d.updated}${d.skipped ? `, beze změny ${d.skipped} (už schválené nebo založené)` : ''}.`)
  }
  const create = async (b) => (await ask(`Založit kampaň „${b.name}“ (${where(b)})?\n\nZaloží se POZASTAVENÁ — nic neutrácí, dokud ji nespustíte. Před zápisem se návrh ještě jednou zkontroluje.`))
    && run(() => decideBuild(b.id, 'approve'), () => 'Zakládá se — za pár minut obnovte stránku.', true)
  const launch = async (b) => (await ask(`SPUSTIT kampaň „${b.name}“?\n\nZačne utrácet až ${czk(rampToday(ads, b))} denně${rampToday(ads, b) < Number(b.spec?.daily_budget_czk) ? ` (postupný náběh; plný plán je ${czk(b.spec?.daily_budget_czk)} denně)` : ''}. Před spuštěním se zkontrolují stropy útraty.`, { title: 'Spustit kampaň' }))
    && run(() => launchBuild(b.id), d => (d?.already ? 'Spuštění už je zadané.' : 'Spouští se — průběh uvidíte níže v návrzích změn.'), true)

  const waiting = rows.filter(b => b.status === 'draft').length, built = rows.filter(b => b.status === 'built').length
  const summary = rows.length ? [built && `založených (pozastavených) ${built}`, rows.length - built - waiting > 0 && `ostatních ${rows.length - built - waiting}`].filter(Boolean).join(' · ') || 'návrhy ke schválení' : 'Zatím tu žádný návrh není'
  return (
    <Fold id="ads.builds" title="Nové kampaně" defaultOpen={rows.length > 0} summary={summary}
      badge={waiting ? { label: `${waiting} ${waiting === 1 ? 'návrh čeká' : waiting < 5 ? 'návrhy čekají' : 'návrhů čeká'} na vás` } : null}
      right={boss && <label className="text-sm font-bold cursor-pointer" style={{ color: '#1a8a18' }}>Nahrát návrh ze souboru<input type="file" accept=".json,application/json" className="hidden" disabled={busy} onChange={upload} /></label>}>
      <Muted>Kampaň se v reklamním systému založí vždy pozastavená. Utrácet začne, až ji tady sami spustíte.</Muted>
      {rows.some(b => ['draft', 'failed', 'built'].includes(b.status) && !writes(b)) && <div className="mt-2"><Notice>U některých návrhů je zápis do jejich reklamního systému vypnutý — můžete si je prohlédnout, založit a spustit je půjde po zapnutí v Nastavení → Správce kampaní.</Notice></div>}
      {msg && <div className="mt-2"><Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice></div>}
      {rows.length === 0 && <div className="mt-2"><Muted>Zatím tu žádný návrh není.</Muted></div>}
      {rows.map(b => {
        const c = count(b.spec), st = STATUS[b.status] || STATUS.draft, meta = isMeta(b), kind = meta ? 'meta' : googleKind(b.spec)
        const pics = kind === 'search' ? googleMediaCount(b.spec) : googleImages(b.spec)
        return (
          <div key={b.id} className="py-3" style={{ borderBottom: '1px solid #eef5f1' }}>
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex-1" style={{ minWidth: 220 }}>
                <div className="text-sm font-extrabold">{b.name} <span className="text-xs font-normal" style={{ color: '#6b7280' }}>{where(b)}</span></div>
                <div className="text-sm" style={{ color: '#1a2e22' }}>{meta ? metaLine(b.spec, rampNote(ads, b)) : kind !== 'search' ? googleLine(b.spec, rampNote(ads, b)) : `${czk(b.spec?.daily_budget_czk)} denně${rampNote(ads, b)} · klik nejvýš ${czk(b.spec?.cpc_cap_czk)} · sestav ${c.groups} · slov ${c.keywords} · reklam ${c.ads} · vylučujících slov ${c.negatives} · obrázků ${pics}`}</div>
                {!meta && ['draft', 'failed'].includes(b.status) && pics === 0 && <div className="text-sm" style={{ color: '#991b1b' }}>Návrh nemá obrázky — reklama bez obrázku se nezakládá. Zahoďte ho a nahrajte nový návrh s obrázky.</div>}
                {b.status === 'built' && <div className="text-xs" style={{ color: '#6b7280' }}>Založena {dt(b.built_at)} — je pozastavená ({where(b)}).</div>}
                {b.status === 'failed' && <div className="text-sm mt-1" style={{ color: '#991b1b' }}>{(b.result?.reasons || ['Důvod se nepodařilo zjistit.']).map((r, i) => <div key={i}>• {r}</div>)}</div>}
                <button type="button" className="text-xs font-bold mt-1" style={{ color: '#1a8a18' }} onClick={() => setOpen(open === b.id ? null : b.id)}>{open === b.id ? 'Skrýt podrobnosti' : meta ? 'Zobrazit cílení, texty a bannery' : kind !== 'search' ? googleDetailLabel(b.spec) : 'Zobrazit slova, texty a obrázky'}</button>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {boss && ['draft', 'failed'].includes(b.status) && <Button small green disabled={busy || !writes(b)} onClick={() => create(b)}>{b.status === 'failed' ? 'Zkusit znovu' : 'Založit pozastavenou'}</Button>}
                {boss && ['draft', 'failed'].includes(b.status) && <Button small disabled={busy} onClick={async () => (await ask(`Zahodit návrh „${b.name}“?`, { danger: true })) && run(() => decideBuild(b.id, 'reject'), () => 'Návrh zahozen.')}>Zahodit</Button>}
                {boss && b.status === 'built' && <Button small green disabled={busy || !writes(b)} onClick={() => launch(b)}>Spustit kampaň</Button>}
                <Pill s={st} />
              </div>
            </div>
            {open === b.id && (meta ? <MetaDetail s={b.spec || {}} /> : kind !== 'search' ? <GoogleDetail s={b.spec || {}} /> : <Detail s={b.spec || {}} />)}
          </div>
        )
      })}
    </Fold>
  )
}
