import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import { ask } from '../../lib/ask'
import { LoadError, Loading } from '../../components/ui/States'
import { listBuilds, loadLaunches, importBuilds, decideBuild, launchBuild, kickWorker, sourcesAds } from './mktApi'
import { H, Muted, Msg, PLATFORMS, errText, czk, isoDay } from './mktUi'
import { SubFold, plural } from './mktFold'
import { isMeta, packImages } from './MktBuildsMeta'
import { hasGoogleImages } from './MktBuildsGoogle'
import { rampToday } from './MktRamp'
import { oldSearchItems } from './mktBuildFile'
import { launchState } from './mktCamp'
import { capText, writesOn } from './mktMoney'
import { askCost } from './mktActions'
import MktBuildRow, { STEPS, stepOf } from './MktBuildRow'

// Nová kampaň jako průvodce: nahrát návrh → zkontrolovat → založit pozastavenou → spustit. Kampaň se v reklamním
// systému založí VŽDY pozastavená (marketing-worker/src/ads/build.js, metaBuild.js); spuštění je další krok a projde
// stropy útraty. Karta se ukáže, až existuje tabulka mkt_ad_builds; zakládat a spouštět smí jen majitel.
const ERR = {
  write_disabled: 'Zápis do tohoto reklamního systému je vypnutý. Zapněte ho v Nastavení → Pokročilé → Správce kampaní (režim „po schválení“, povolený zápis a zapnutý reklamní systém) a zkuste to znovu.',
  invalid_input: 'Soubor neobsahuje návrhy kampaní ve správném tvaru.', invalid_item: 'Některý návrh v souboru nemá název nebo má neznámý reklamní systém.', wrong_state: 'Návrh je mezitím v jiném stavu — obnovte stránku.',
  account_missing: 'U kampaně chybí reklamní účet, do kterého byla založena — spusťte ji ručně ve Správci reklam.',
}
const NOT_YET = 'Databáze ještě kampaně pro Facebook neumí (čeká na nasazení). Zkuste to za pár minut znovu.'
const err = (r) => ERR[r?.code] || errText(r)
const where = (b) => PLATFORMS[isMeta(b) ? 'meta_ads' : 'google_ads']
const DONE = ['running', 'removed']

export default function MktBuilds({ ctx }) {
  const [d, setD] = useState(null)      // { rows, launches } | { missing } | { error }
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const load = useCallback(async () => {
    const r = await listBuilds()
    if (!r.ok) { setD(r.missing ? { missing: true } : { error: r.lost ? 'network' : r.code }); return }
    const l = await loadLaunches(r.data)
    setD({ rows: r.data || [], launches: l.ok ? l.data : null, launchError: l.ok ? null : l.lost ? 'network' : l.code })
  }, [])
  useEffect(() => { load() }, [load, ctx.tick])
  if (!d) return <Card><Loading compact /></Card>
  if (d.missing) return null
  if (d.error) return <LoadError error={d.error} onRetry={load} what="nové kampaně" />

  const ads = ctx.settings.ads || {}, boss = ctx.superadmin === true
  const writes = (b) => writesOn(ads) && ads[isMeta(b) ? 'meta_ads' : 'google_ads']?.enabled === true
  // co je se založenou kampaní doopravdy; když se to nepodařilo zjistit, tlačítko Spustit se neukáže
  const stateOf = (b) => (b.status !== 'built' ? null : d.launches ? launchState(b, d.launches.enables, d.launches.snaps) : { state: 'unknown' })
  const list = d.rows.map(b => ({ b, live: stateOf(b) }))
  const active = list.filter(x => !DONE.includes(x.live?.state)), done = list.filter(x => DONE.includes(x.live?.state))

  async function run(fn, ok, kick = false) {
    if (busy) return
    setBusy(true); setMsg(null)
    const r = await fn()
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: err(r) }); return }
    if (kick) kickWorker()
    setMsg({ t: ok(r.data) }); load(); ctx.bump()
  }
  async function upload(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    let items, images
    try { const j = JSON.parse(await file.text()); items = Array.isArray(j) ? j : j.campaigns; images = Array.isArray(j) ? null : j.images } catch { items = null }
    if (!Array.isArray(items) || !items.length) { setMsg({ bad: true, t: ERR.invalid_input }); return }
    const old = oldSearchItems(items)   // starší soubor bez obrázků by jen přepsal návrhy něčím, co se nezaloží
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
    run(() => importBuilds(items), x => `Nahráno: nových ${x.added}, přepsaných ${x.updated}${x.skipped ? `, beze změny ${x.skipped} (už schválené nebo založené)` : ''}. Teď je zkontrolujte.`)
  }
  const create = async (b) => (await ask(`Založit kampaň „${b.name}“ (${where(b)})?\nZaloží se POZASTAVENÁ — nic neutrácí, dokud ji nespustíte. Před zápisem se návrh ještě jednou zkontroluje.`, { title: 'Založit pozastavenou kampaň', confirmLabel: 'Založit pozastavenou' }))
    && run(() => decideBuild(b.id, 'approve'), () => 'Zakládá se — výsledek se tu ukáže za pár minut.', true)
  const launch = async (b) => {
    const now = rampToday(ads, b), plan = Number(b.spec?.daily_budget_czk)
    const q = `SPUSTIT kampaň „${b.name}“ (${where(b)})?\nZačne hned utrácet, až ${czk(now)} denně${now < plan ? ` (postupný náběh; plný plán je ${czk(plan)} denně)` : ''}.\nPřed spuštěním se zkontrolují stropy útraty: denně ${capText(ads.daily_cap_czk)}, měsíčně ${capText(ads.monthly_cap_czk)}.`
    if (await askCost(q, 'Spustit kampaň')) run(() => launchBuild(b.id), x => (x?.already ? 'Spuštění už je zadané.' : 'Spouští se — výsledek se tu ukáže za pár minut.'), true)
  }
  const drop = async (b) => (await ask(`Zahodit návrh „${b.name}“?`, { danger: true, confirmLabel: 'Zahodit návrh' })) && run(() => decideBuild(b.id, 'reject'), () => 'Návrh zahozen.')
  const row = ({ b, live }) => <MktBuildRow key={b.id} {...{ b, live, ads, boss, busy, create, launch, drop }} canWrite={writes(b) && ctx.masterOn} />

  const at = (n) => active.filter(x => stepOf(x.b, x.live) === n).length
  return (
    <Card>
      <H>Nová kampaň</H>
      <ol className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {STEPS.map(([title, text], i) => (
          <li key={title} className="rounded-card p-3 text-sm" style={{ background: at(i + 1) ? '#f1faf7' : '#fafcfb', border: `1px solid ${at(i + 1) ? '#74FB71' : '#e2efe9'}` }}>
            <div className="font-extrabold" style={{ color: '#1a2e22' }}>{i + 1}. {title}{at(i + 1) > 0 && <span style={{ color: '#1a8a18' }}> · {plural(at(i + 1), ['kampaň', 'kampaně', 'kampaní'])}</span>}</div>
            <div className="mt-1" style={{ color: '#4b5563' }}>{text}</div>
            {i === 0 && (boss
              ? <label className={`inline-flex items-center mt-2 rounded-btn text-sm font-extrabold uppercase tracking-wide ${busy ? 'opacity-50' : 'cursor-pointer'}`} style={{ padding: '7px 14px', background: '#74FB71', color: '#1a2e22' }}>Nahrát návrh<input type="file" accept=".json,application/json" aria-label="Nahrát návrh ze souboru" className="sr-only" disabled={busy} onChange={upload} /></label>
              : <div className="mt-2 font-bold" style={{ color: '#92400e' }}>Návrh nahrává jen majitel.</div>)}
          </li>
        ))}
      </ol>
      {active.some(x => ['draft', 'failed'].includes(x.b.status) || ['ready', 'paused'].includes(x.live?.state)) && active.some(x => !writes(x.b)) && (
        <div className="mt-3"><Msg m={{ warn: true, t: 'U některých návrhů je zápis do jejich reklamního systému vypnutý — můžete si je prohlédnout, založit a spustit je půjde po zapnutí v Nastavení → Pokročilé → Správce kampaní.' }} /></div>
      )}
      {d.launchError && <div className="mt-3"><LoadError error={d.launchError} onRetry={load} what="jestli jsou založené kampaně spuštěné" /></div>}
      {msg && <div className="mt-3"><Msg m={msg} /></div>}
      {!active.length && <div className="mt-3"><Muted>Žádná nová kampaň se teď nepřipravuje.</Muted></div>}
      {active.map(row)}
      {!!done.length && <div className="mt-3"><SubFold id="ads.builds.done" title="Už spuštěné" count={`(${done.length})`}>{done.map(row)}</SubFold></div>}
    </Card>
  )
}
