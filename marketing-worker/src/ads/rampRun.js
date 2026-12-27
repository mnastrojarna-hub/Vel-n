// Denní krok postupného náběhu rozpočtu (součást úlohy „measure“). Kampaním založeným z Velínu zvedá rozpočet
// k plánu × dnešní procento (ramp.js). Krok je běžný návrh změny rozpočtu: projde pojistkami (stropy útraty,
// největší změna najednou — větší skok se tím rozloží do několika dní) a provede ho úloha „ads_apply“, která
// stav načte znovu a pojistky zopakuje. Běží jen při povoleném zápisu; ve stínovém režimu se nic nemění.
// Kalendář náběhu uložil majitel, proto kroky nečekají na další schválení. Do protokolu jdou jen počty.
import { sb, must, pragueDay, addDays } from '../db.js'
import { guardProposal } from './guard.js'
import { syncAll } from './sync.js'
import { campaignFacts, spendThisMonth } from './run.js'
import { rampSteps, rampOn, rampPct, rampTarget, rampState, rampLimits } from './ramp.js'
import { rampBuilds } from './rampDb.js'

export async function rampRun(settings, today = pragueDay()) {
  const ads = settings.ads || {}
  if (!rampSteps(ads).length || ads.write_enabled !== true || (ads.mode || 'shadow') === 'shadow') return null
  const builds = (await rampBuilds()).filter((b) => ads[b.platform]?.enabled === true && rampOn(ads, b.platform))
  if (!builds.length) return null
  const past = must(await sb.from('mkt_ad_proposals').select('platform, status, target, change, result, created_at').eq('action', 'set_budget')
    .not('target->ramp', 'is', null).order('created_at', { ascending: false }).limit(400), 'kroky náběhu')
  // nejvýš jeden krok kampaně denně (i když se měření spustí víckrát)
  const recent = new Set(past.filter((p) => p.status !== 'blocked' && Date.now() - new Date(p.created_at).getTime() < 20 * 3600_000).map((p) => `${p.platform}:${p.target?.campaign_id}`))
  const due = [...rampState(builds, past)].map(([key, s]) => ({ key, platform: key.slice(0, key.indexOf(':')), id: key.slice(key.indexOf(':') + 1), ...s }))
    .map((s) => ({ ...s, pct: rampPct(ads, s.platform, today) })).filter((s) => !s.pending && !recent.has(s.key) && s.at < s.pct - 0.01)
  if (!due.length) return null

  await syncAll(settings, 3)   // čerstvý stav a rozpočty kampaní
  const accounts = must(await sb.from('mkt_ad_accounts').select('id, platform').eq('active', true), 'účty')
  const platformOf = Object.fromEntries(accounts.map((a) => [a.id, a.platform]))
  const snaps = must(await sb.from('mkt_ad_snapshots').select('*').eq('level', 'campaign').gte('day', addDays(today, -35)).limit(20000), 'čísla kampaní')
  const campaigns = campaignFacts(snaps.map((s) => ({ ...s, platform: platformOf[s.account_id] })).filter((s) => s.platform && ads[s.platform]?.enabled === true), today)
  const accountOf = new Map(snaps.map((s) => [`${platformOf[s.account_id]}:${s.external_id}`, s.account_id]))
  const { monthSpend, monthSpendBy } = spendThisMonth(snaps, platformOf, today)
  const daysInMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate()
  const ctx = { ads, campaigns, monthSpend, monthSpendBy, daysLeft: daysInMonth - Number(today.slice(8, 10)) + 1, ramp: rampLimits(ads, builds, today) }

  const rows = []
  for (const s of due) {
    const c = campaigns.find((x) => x.platform === s.platform && String(x.id) === s.id)
    const want = c ? rampTarget({ budget: Number(c.budget_czk), planned: s.planned, floor: s.floor, at: s.at, pct: s.pct }) : null
    if (!want) continue
    const g = guardProposal({ platform: s.platform, action: 'set_budget', campaign_id: s.id, to: want }, ctx)
    if (!g.ok && s.lastBlocked) continue   // zastavený krok se neukládá každý den znovu
    rows.push({ account_id: accountOf.get(s.key) ?? null, platform: s.platform, action: 'set_budget', target: { ...g.target, ramp: { from_pct: s.at, pct: s.pct } }, change: g.change,
      reason: `Postupný náběh rozpočtu: dnes platí ${s.pct} % plánu (plán ${Math.round(s.planned)} Kč denně). Větší skok se rozloží do několika dní.`, expected: '', tier: g.tier,
      status: g.ok ? 'approved' : 'blocked', guard: g.ok && !g.change.clamped ? null : { reasons: g.reasons, clamped: g.change.clamped === true },
      ...(g.ok ? { decided_at: new Date().toISOString() } : {}), review_after: addDays(today, 14) })
  }
  if (!rows.length) return null
  const saved = must(await sb.from('mkt_ad_proposals').insert(rows).select('id, status'), 'uložení kroků náběhu')
  const go = saved.filter((x) => x.status === 'approved')
  if (go.length) must(await sb.from('mkt_jobs').insert(go.map((p) => ({ kind: 'ads_apply', payload: { proposal_id: p.id, auto: true, ramp: true } }))), 'úlohy náběhu')
  return `kroků ${go.length}${saved.length > go.length ? `, zastaveno pojistkou ${saved.length - go.length}` : ''}`
}
