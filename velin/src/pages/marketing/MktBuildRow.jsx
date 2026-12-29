import { useState } from 'react'
import Button from '../../components/ui/Button'
import { Pill, PLATFORMS, czk, dt } from './mktUi'
import { isMeta, metaLine, MetaDetail, GoogleMedia, GroupMedia, googleMediaCount } from './MktBuildsMeta'
import { googleKind, googleImages, googleLine, googleDetailLabel, GoogleDetail } from './MktBuildsGoogle'
import { rampNote } from './MktRamp'
import { CostButton } from './mktActions'

// Jedna nová kampaň v průvodci: v jakém je kroku, co přesně obsahuje a jediné tlačítko, které je teď na řadě.
export const STEPS = [
  ['Nahrát návrh', 'Soubor s návrhem připraví Claude v konverzaci — řekněte mu, jakou kampaň chcete, a soubor (.json) sem nahrajte.'],
  ['Zkontrolovat', 'Projděte slova, texty, obrázky, kde se reklama ukáže a kolik smí utratit.'],
  ['Založit pozastavenou', 'Kampaň vznikne v reklamním systému, ale stojí. Nic neutrácí.'],
  ['Spustit', 'Teprve tímto krokem začne kampaň utrácet. Spouští ji jen majitel.'],
]
const tone = (bg, color) => ({ bg, color })
const AMBER = tone('#fef3c7', '#92400e'), BLUE = tone('#dbeafe', '#1e40af'), GREEN = tone('#dcfce7', '#166534'), RED = tone('#fee2e2', '#991b1b'), GRAY = tone('#f3f4f6', '#4b5563')
const LIVE = {
  ready: { label: 'Založená, pozastavená', ...AMBER }, launching: { label: 'Spouští se', ...BLUE }, running: { label: 'Spuštěna', ...GREEN },
  paused: { label: 'Pozastavená', ...AMBER }, removed: { label: 'Odstraněná', ...GRAY }, unknown: { label: 'Založená', ...GRAY },
}
const STATUS = { draft: { label: 'Čeká na kontrolu', ...AMBER }, approved: { label: 'Zakládá se', ...BLUE }, building: { label: 'Zakládá se', ...BLUE }, failed: { label: 'Založení se nepovedlo', ...RED } }
/** Ve kterém kroku průvodce návrh je (2–4). */
export const stepOf = (b, live) => (b.status === 'draft' || b.status === 'failed' ? 2 : b.status === 'approved' || b.status === 'building' ? 3 : live ? 4 : 3)

const MATCH = { exact: 'přesně', phrase: 'fráze', broad: 'volně' }
const kwText = (k) => (typeof k === 'string' ? k : `${k.text}${k.match && k.match !== 'phrase' ? ` (${MATCH[k.match] || k.match})` : ''}`)
const count = (s) => {
  const g = Array.isArray(s?.groups) ? s.groups : []
  return { groups: g.length, keywords: g.reduce((a, x) => a + (x.keywords?.length || 0), 0), ads: g.reduce((a, x) => a + (x.ads?.length || 0), 0), negatives: s?.negatives?.length || 0 }
}

function SearchDetail({ s }) {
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

export default function MktBuildRow({ b, live, ads, boss, busy, canWrite, create, launch, drop }) {
  const [open, setOpen] = useState(false)
  const meta = isMeta(b), kind = meta ? 'meta' : googleKind(b.spec), c = count(b.spec), where = PLATFORMS[meta ? 'meta_ads' : 'google_ads']
  const pics = kind === 'search' ? googleMediaCount(b.spec) : googleImages(b.spec), fresh = ['draft', 'failed'].includes(b.status)
  const st = live?.state
  return (
    <div className="py-3" style={{ borderTop: '1px solid #eef5f1', marginTop: 12 }}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex-1" style={{ minWidth: 220 }}>
          <div className="text-sm font-extrabold">{b.name} <span className="text-xs font-normal" style={{ color: '#6b7280' }}>{where} · krok {stepOf(b, live)} ze 4</span></div>
          <div className="text-sm" style={{ color: '#1a2e22' }}>{meta ? metaLine(b.spec, rampNote(ads, b)) : kind !== 'search' ? googleLine(b.spec, rampNote(ads, b)) : `${czk(b.spec?.daily_budget_czk)} denně${rampNote(ads, b)} · klik nejvýš ${czk(b.spec?.cpc_cap_czk)} · sestav ${c.groups} · slov ${c.keywords} · reklam ${c.ads} · vylučujících slov ${c.negatives} · obrázků ${pics}`}</div>
          {!meta && fresh && pics === 0 && <div className="text-sm" style={{ color: '#991b1b' }}>Návrh nemá obrázky — reklama bez obrázku se nezakládá. Zahoďte ho a nahrajte nový návrh s obrázky.</div>}
          {b.status === 'built' && <div className="text-xs" style={{ color: '#6b7280' }}>Založena {dt(b.built_at)}{st === 'ready' ? ' — stojí a nic neutrácí.' : st === 'running' ? ' a spuštěná — její čísla jsou v tabulce kampaní.' : st === 'launching' ? ' — spouští se, výsledek se tu ukáže za pár minut.' : st === 'paused' ? ' — po spuštění byla pozastavená, teď neutrácí.' : st === 'removed' ? ' — v reklamním systému už není.' : '.'}</div>}
          {live?.reason && <div className="text-sm mt-1" style={{ color: '#991b1b' }}>Spuštění se nepovedlo: {live.reason}</div>}
          {b.status === 'failed' && <div className="text-sm mt-1" style={{ color: '#991b1b' }}>{(b.result?.reasons || ['Důvod se nepodařilo zjistit.']).map((r, i) => <div key={i}>• {r}</div>)}</div>}
          <button type="button" aria-expanded={open} className="text-sm font-extrabold underline cursor-pointer mt-1 max-lg:min-h-[40px]" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18' }} onClick={() => setOpen(!open)}>{open ? 'Skrýt podrobnosti' : meta ? 'Zkontrolovat cílení, texty a bannery' : kind !== 'search' ? googleDetailLabel(b.spec).replace('Zobrazit', 'Zkontrolovat') : 'Zkontrolovat slova, texty a obrázky'}</button>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {boss && fresh && <Button small green disabled={busy || !canWrite} onClick={() => create(b)}>{b.status === 'failed' ? 'Zkusit znovu' : 'Založit pozastavenou'}</Button>}
          {boss && fresh && <Button small disabled={busy} onClick={() => drop(b)}>Zahodit</Button>}
          {boss && (st === 'ready' || st === 'paused') && <CostButton small disabled={busy || !canWrite} onClick={() => launch(b)}>{st === 'paused' ? 'Spustit znovu' : 'Spustit kampaň'}</CostButton>}
          <Pill s={(b.status === 'built' ? LIVE[st] : STATUS[b.status]) || STATUS.draft} />
        </div>
      </div>
      {open && (meta ? <MetaDetail s={b.spec || {}} /> : kind !== 'search' ? <GoogleDetail s={b.spec || {}} /> : <SearchDetail s={b.spec || {}} />)}
    </div>
  )
}
