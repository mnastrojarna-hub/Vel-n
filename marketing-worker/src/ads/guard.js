// Pojistky správce kampaní — čistý kód bez sítě (testovaný). Každý návrh, ať ho navrhne Claude nebo
// kdokoli jiný, projde tudy PŘED uložením i těsně PŘED provedením. Model stropy jen vidí, nehlídá je.
//
// Kampaň: { platform, id, name, status: 'enabled'|'paused'|…, budget_czk: number|null, shared_budget: boolean }
// Stropy: ads.daily_cap_czk (součet denních rozpočtů zapnutých kampaní), ads.monthly_cap_czk
// (útrata v měsíci + zbytek měsíce × nový denní součet), ads.max_change_pct (krok jedné změny rozpočtu).
// Platforma může mít navíc vlastní měsíční strop ads.<platforma>.monthly_cap_czk (její útrata v měsíci
// + zbytek měsíce × její nový denní součet; útrata po platformách = ctx.monthSpendBy). Platí oba stropy.
// Postupný náběh (ctx.ramp = Map „platforma:kampaň“ → Kč denně, viz ramp.js): dokud neplatí plný plán,
// nejde rozpočet kampaně založené z Velínu zvednout nad plán × dnešní procento. Mez jen zpřísňuje.

export const ACTIONS = ['set_budget', 'pause_campaign', 'enable_campaign', 'add_negative', 'note']
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d)
const round = (v) => Math.round(v)
export const PLATFORM_NAME = { google_ads: 'Google Ads', sklik: 'Sklik', meta_ads: 'Facebook a Instagram' }

/** Součet denních rozpočtů zapnutých kampaní (sdílené rozpočty se počítají jednou). */
export function dailyTotal(campaigns) {
  const seen = new Set()
  let total = 0
  for (const c of campaigns) {
    if (c.status !== 'enabled' || c.budget_czk == null) continue
    const key = c.shared_budget && c.budget_id ? `${c.platform}:b:${c.budget_id}` : `${c.platform}:c:${c.id}`
    if (seen.has(key)) continue
    seen.add(key)
    total += num(c.budget_czk)
  }
  return total
}

/**
 * @param {{platform: string, action: string, campaign_id?: string, to?: number, keyword?: string, match_type?: string}} p
 * @param {{ads: object, campaigns: object[], monthSpend: number, monthSpendBy?: object, daysLeft: number, ramp?: Map<string, number>}} ctx
 * @returns {{ok: boolean, status: 'proposed'|'blocked', tier: number, reasons: string[], target: object, change: object}}
 */
export function guardProposal(p, ctx) {
  const ads = ctx.ads || {}
  const reasons = []
  const block = (r) => { reasons.push(r) }
  const c = ctx.campaigns.find((x) => x.platform === p.platform && String(x.id) === String(p.campaign_id))
  const target = c ? { campaign_id: String(c.id), campaign_name: c.name, budget_id: c.budget_id ?? null } : { campaign_id: p.campaign_id ? String(p.campaign_id) : null }
  let change = {}
  let tier = 3
  const total = dailyTotal(ctx.campaigns)
  const dailyCap = num(ads.daily_cap_czk), monthlyCap = num(ads.monthly_cap_czk), maxPct = Math.min(num(ads.max_change_pct, 20), 50)
  const own = ctx.campaigns.filter((x) => x.platform === p.platform), ownTotal = dailyTotal(own), ownCap = num(ads[p.platform]?.monthly_cap_czk)
  // delta = o kolik se změní součet denních rozpočtů (celkový i té platformy)
  const capCheck = (delta) => {
    const newTotal = total + delta, days = Math.max(0, num(ctx.daysLeft))
    if (dailyCap > 0 && newTotal > dailyCap + 0.5) block(`denní strop: součet rozpočtů by byl ${round(newTotal)} Kč, strop je ${round(dailyCap)} Kč`)
    const projected = num(ctx.monthSpend) + newTotal * days
    if (monthlyCap > 0 && projected > monthlyCap + 0.5) block(`měsíční strop: do konce měsíce by vyšlo asi ${round(projected)} Kč, strop je ${round(monthlyCap)} Kč`)
    const ownProjected = num(ctx.monthSpendBy?.[p.platform]) + (ownTotal + delta) * days
    if (ownCap > 0 && ownProjected > ownCap + 0.5) block(`měsíční strop — ${PLATFORM_NAME[p.platform] || p.platform}: do konce měsíce by vyšlo asi ${round(ownProjected)} Kč, strop je ${round(ownCap)} Kč`)
  }

  const limit = c ? num(ctx.ramp?.get?.(`${p.platform}:${String(c.id)}`)) : 0
  if (!ACTIONS.includes(p.action)) block(`neznámá akce „${p.action}“`)
  else if (p.action === 'note') tier = 1
  else if (ads[p.platform]?.enabled !== true) block(`platforma ${p.platform} není zapnutá`)
  else if (!c) block('kampaň neexistuje v posledním staženém stavu')
  else if (p.action === 'set_budget') {
    const from = c.budget_czk, want = num(p.to, NaN)
    if (from == null || !(from > 0)) block('kampaň nemá vlastní denní rozpočet, který by šel měnit')
    else if (c.shared_budget) block('rozpočet je sdílený s dalšími kampaněmi — změnu je potřeba udělat ručně')
    else if (!(want > 0)) block('chybí nová výše rozpočtu')
    else {
      // krok změny se ořízne na povolené procento (směrem k původní hodnotě)
      const lo = from * (1 - maxPct / 100), hi = from * (1 + maxPct / 100)
      let to = round(Math.min(hi, Math.max(lo, want)))
      const over = limit > 0 && to > from && to > limit   // postupný náběh: nejvýš plán × dnešní procento
      if (over) to = Math.max(round(limit), round(from))
      change = { from, to, ...(to !== round(want) ? { wanted: round(want), clamped: true } : {}) }
      if (to === round(from)) block(over ? `postupný náběh rozpočtu: dnes nejvýš ${round(limit)} Kč denně` : 'změna je po oříznutí na povolený krok nulová')
      if (to > from && c.status === 'enabled') capCheck(to - from)
      tier = 2
    }
  } else if (p.action === 'pause_campaign') {
    if (c.status !== 'enabled') block('kampaň není zapnutá')
    change = { from: c.status, to: 'paused' }
  } else if (p.action === 'enable_campaign') {
    if (c.status !== 'paused') block('kampaň není pozastavená')
    change = { from: c.status, to: 'enabled' }
    // kampaň bez rozpočtu na úrovni kampaně by stropy útraty neviděly (Facebook: rozpočet na sestavách)
    if (p.platform === 'meta_ads' && !(num(c.budget_czk) > 0)) block('kampaň nemá denní rozpočet na úrovni kampaně — stropy útraty by ji neviděly; spusťte ji ručně ve Správci reklam')
    if (limit > 0 && num(c.budget_czk) > limit + 0.5) block(`postupný náběh rozpočtu: dnes nejvýš ${round(limit)} Kč denně, kampaň má ${round(num(c.budget_czk))} Kč — nejdřív rozpočet snižte`)
    capCheck(num(c.budget_czk))
  } else if (p.action === 'add_negative' && p.platform === 'meta_ads') {
    block('vylučující slova Facebook a Instagram nemají')
  } else if (p.action === 'add_negative') {
    const kw = String(p.keyword || '').trim().replace(/\s+/g, ' ')
    const match = ['exact', 'phrase', 'broad'].includes(p.match_type) ? p.match_type : 'phrase'
    if (!kw) block('chybí vylučující slovo')
    else if (kw.length > 80 || kw.split(' ').length > 10) block('vylučující slovo je příliš dlouhé')
    change = { keyword: kw, match_type: match }
    tier = 1
  }
  return { ok: reasons.length === 0, status: reasons.length ? 'blocked' : 'proposed', tier, reasons, target, change }
}
