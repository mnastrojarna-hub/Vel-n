import { L, Muted, Toggle, inputCls, inputStyle, czk, isoDay } from './mktUi'

// Postupný náběh rozpočtu (mkt_settings.ads.ramp): kampaň založená z Velínu začne na části plánovaného
// denního rozpočtu a roste podle kalendáře. Stejně počítá pracovník (marketing-worker/src/ads/ramp.js).
const DAY = /^\d{4}-\d{2}-\d{2}$/
const skips = (ads) => (Array.isArray(ads?.ramp?.skip) ? ads.ramp.skip : [])
export const rampSteps = (ads) => (Array.isArray(ads?.ramp?.steps) ? ads.ramp.steps : []).map(s => ({ from: String(s?.from || ''), pct: Math.round(Number(s?.pct)) }))
  .filter(s => DAY.test(s.from) && s.pct >= 1 && s.pct <= 100).sort((a, b) => (a.from < b.from ? -1 : 1))

/** Kolik procent plánu platí dnes (bez náběhu 100). */
export function rampPct(ads, platform, day = isoDay(new Date())) {
  const steps = rampSteps(ads)
  if (!steps.length || skips(ads).includes(platform)) return 100
  let pct = steps[0].pct
  for (const s of steps) if (s.from <= day) pct = s.pct
  return pct
}

/** Nejvyšší denní rozpočet návrhu dnes: plán × dnešní procento (ne pod nejnižší rozpočet, ne nad plán). */
export function rampToday(ads, b) {
  const platform = b?.platform === 'meta_ads' ? 'meta_ads' : 'google_ads'
  const planned = Math.round(Number(b?.spec?.daily_budget_czk || 0))
  if (b?.status === 'built' && !b?.result?.ramp) return planned   // kampaň založená bez náběhu běží na plném plánu
  const floor = platform === 'meta_ads' ? 50 * Math.max(1, (b?.spec?.adsets || []).length) : 10
  return Math.min(planned, Math.max(floor, Math.round(planned * rampPct(ads, platform) / 100)))
}
export const rampNote = (ads, b) => (rampToday(ads, b) < Math.round(Number(b?.spec?.daily_budget_czk || 0)) ? ` · postupný náběh: teď nejvýš ${czk(rampToday(ads, b))} denně` : '')

export const rampRows = (ads) => { const s = rampSteps(ads).map(x => ({ from: x.from, pct: String(x.pct) })); while (s.length < 5) s.push({ from: '', pct: '' }); return s.slice(0, 8) }
export const rampOnOf = (ads) => ({ google_ads: !skips(ads).includes('google_ads'), meta_ads: !skips(ads).includes('meta_ads') })

/** Řádky formuláře → hodnota k uložení, nebo chyba. */
export function rampValue(rows, on) {
  const steps = []
  for (const r of rows) {
    if (!r.from && String(r.pct).trim() === '') continue
    const pct = Number(String(r.pct).trim())
    if (!DAY.test(r.from) || !Number.isInteger(pct) || pct < 1 || pct > 100) return { error: 'Postupný náběh: každý řádek potřebuje datum a celé číslo 1–100 (nebo ho nechte celý prázdný).' }
    steps.push({ from: r.from, pct })
  }
  steps.sort((a, b) => (a.from < b.from ? -1 : 1))
  return { value: { steps, skip: Object.keys(on).filter(k => !on[k]) } }
}

export function RampFields({ rows, setRows, on, setOn, ro }) {
  const edit = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  return (
    <div className="sm:col-span-2">
      <L>Postupný náběh rozpočtu — kolik procent plánovaného denního rozpočtu platí od kterého dne</L>
      <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1.5">
        {rows.map((r, i) => <label key={i} className="flex items-center gap-1 text-sm">od
          <input type="date" className={inputCls} style={{ ...inputStyle, width: 160 }} value={r.from} onChange={e => edit(i, 'from', e.target.value)} />
          <input className={inputCls} style={{ ...inputStyle, width: 64 }} inputMode="numeric" placeholder="—" value={r.pct} onChange={e => edit(i, 'pct', e.target.value)} /> %</label>)}
      </div>
      <div className="flex gap-4 flex-wrap pt-2">
        <Toggle label="Platí pro Google Ads" checked={on.google_ads} disabled={ro} onChange={v => setOn({ ...on, google_ads: v })} />
        <Toggle label="Platí pro Facebook a Instagram" checked={on.meta_ads} disabled={ro} onChange={v => setOn({ ...on, meta_ads: v })} />
      </div>
      <div className="mt-1"><Muted>Kampaň založená z Velínu vznikne s dnešním procentem plánu a dál roste sama podle těchto dní — větší skok se rozloží do několika dní, vždy v mezích stropů. Dokud neplatí 100 %, nejde její rozpočet zvednout výš; snížit jde kdykoli. Před prvním dnem platí první řádek. Všechny řádky prázdné = bez náběhu. Roste jen při povoleném zápisu.</Muted></div>
    </div>
  )
}
