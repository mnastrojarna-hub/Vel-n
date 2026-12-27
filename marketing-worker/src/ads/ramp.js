// Postupný náběh rozpočtu — čistý kód bez sítě (testovaný). Majitel 2026-12-27: začít s 10 % plánovaného
// rozpočtu, poslední týden března 20 %, duben 50 %, pak plný plán — ať jsou vidět čísla dřív, než poběží celá částka.
// Nastavení mkt_settings.ads.ramp = { steps: [{ from: 'RRRR-MM-DD', pct: 1–100 }], skip: ['google_ads'] }.
// Platí pro kampaně založené z Velínu (mkt_ad_builds): plán = denní rozpočet z návrhu, kampaň vznikne
// s dnešním procentem plánu a dál roste podle kalendáře. Náběh pojistky jen zpřísňuje: dokud neplatí 100 %,
// nesmí rozpočet kampaně nad plán × dnešní procento (guard.js); každý krok navíc projde běžnými pojistkami.

const DAY = /^\d{4}-\d{2}-\d{2}$/
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN)

/** Platné kroky náběhu seřazené podle data. */
export function rampSteps(ads) {
  const list = Array.isArray(ads?.ramp?.steps) ? ads.ramp.steps : []
  return list.map((s) => ({ from: String(s?.from || ''), pct: Math.round(num(s?.pct)) }))
    .filter((s) => DAY.test(s.from) && s.pct >= 1 && s.pct <= 100).sort((a, b) => (a.from < b.from ? -1 : 1))
}

/** Platí náběh pro platformu? (prázdný seznam kroků = žádný náběh) */
export const rampOn = (ads, platform) => rampSteps(ads).length > 0 && !(Array.isArray(ads?.ramp?.skip) ? ads.ramp.skip : []).includes(platform)

/** Kolik procent plánu platí v daný den; před prvním krokem platí první krok, bez náběhu 100. */
export function rampPct(ads, platform, day) {
  if (!rampOn(ads, platform)) return 100
  const steps = rampSteps(ads)
  let pct = steps[0].pct
  for (const s of steps) if (s.from <= day) pct = s.pct
  return pct
}

/** Nejnižší denní rozpočet, pod který náběh nejde: Facebook 50 Kč na sestavu, jinde 10 Kč. */
export const rampFloor = (platform, spec) => (platform === 'meta_ads' ? 50 * Math.max(1, Array.isArray(spec?.adsets) ? spec.adsets.length : 1) : 10)

/** Denní rozpočet při daném procentu plánu (nikdy nad plán, nikdy pod nejnižší rozpočet). */
export const rampBudget = (planned, pct, floor) => Math.min(Math.round(planned), Math.max(Math.round(floor), Math.round(planned * pct / 100)))

/** Rozpočet, se kterým kampaň vznikne, a údaje o náběhu k uložení u návrhu (null = náběh se netýká). */
export function rampStart(ads, platform, spec, day) {
  const planned = Math.round(num(spec?.daily_budget_czk))
  if (!rampOn(ads, platform) || !(planned > 0)) return null
  const budget = rampBudget(planned, rampPct(ads, platform, day), rampFloor(platform, spec))
  return { budget, ramp: { planned, floor: rampFloor(platform, spec), pct: Math.round(budget / planned * 10000) / 100 } }
}

/**
 * Další cíl rozpočtu kampaně v náběhu, nebo null (není co zvedat).
 * at = na kolika procentech plánu kampaň je (podle provedených kroků náběhu — snížení od správce kampaní
 * se do něj nepočítá, takže zůstane zachované i po dalším kroku), pct = kolik procent platí dnes.
 */
export function rampTarget({ budget, planned, floor, at, pct }) {
  if (!(budget > 0) || !(planned > 0) || !(at > 0) || at >= pct - 0.01) return null
  const want = Math.min(rampBudget(planned, pct, floor), Math.max(Math.round(floor), Math.round(budget * pct / at)))
  return want > Math.round(budget) ? want : null
}

/** Procento plánu po provedeném kroku (rozpočet šel z from na to). */
export const rampAfter = (at, from, to, pct) => (from > 0 && to > 0 ? Math.min(pct, Math.round(at * to / from * 100) / 100) : at)

/**
 * Stav náběhu kampaní z provedených kroků. builds = založené návrhy (platform, campaign_id, result.ramp),
 * steps = návrhy náběhu od nejnovějšího (target.ramp, status, result.change). Vrací Map „platforma:kampaň“ →
 * { planned, floor, at, pending, lastBlocked }.
 */
export function rampState(builds, steps) {
  const out = new Map()
  for (const b of builds) {
    const r = b?.result?.ramp
    if (!b?.campaign_id || !(num(r?.planned) > 0) || !(num(r?.pct) > 0)) continue
    out.set(`${b.platform}:${b.campaign_id}`, { planned: num(r.planned), floor: num(r.floor) > 0 ? num(r.floor) : 10, at: num(r.pct), pending: false, lastBlocked: false, seen: false })
  }
  const first = new Set()
  for (const p of steps) {   // od nejnovějšího: první provedený krok kampaně určuje, kde kampaň je
    const s = out.get(`${p.platform}:${p.target?.campaign_id}`)
    if (!s) continue
    if (p.status === 'approved' || p.status === 'applying') s.pending = true
    if (!first.has(s)) { first.add(s); s.lastBlocked = p.status === 'blocked' }
    if (s.seen || !['applied', 'rolled_back'].includes(p.status)) continue
    const ch = p.result?.change || p.change || {}
    s.at = rampAfter(num(p.target?.ramp?.from_pct) > 0 ? num(p.target.ramp.from_pct) : s.at, num(ch.from), num(ch.to), 100)
    s.seen = true
  }
  return out
}

/** Horní mez rozpočtu pro pojistky: Map „platforma:kampaň“ → Kč denně; jen dokud neplatí 100 % plánu. */
export function rampLimits(ads, builds, day) {
  const out = new Map()
  for (const b of builds) {
    const r = b?.result?.ramp, pct = rampPct(ads, b.platform, day)
    if (!b?.campaign_id || !(num(r?.planned) > 0) || !rampOn(ads, b.platform) || pct >= 100) continue
    out.set(`${b.platform}:${b.campaign_id}`, rampBudget(num(r.planned), pct, num(r.floor) > 0 ? num(r.floor) : 10))
  }
  return out
}
