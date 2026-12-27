// Úloha „ads_run“ (1–2× týdně z plánovače, nebo ručně z Velínu): stáhne stav kampaní, spočítá fakta
// v kódu, nechá Claude vyhodnotit a navrhnout změny, každý návrh prožene pojistkami a uloží ho ke
// schválení. Sama nic nemění — provedení je zvláštní úloha (ads_apply) a jen při zapnutém zápisu.
import { sb, must, pragueDay, addDays } from '../db.js'
import { askJson } from '../claude.js'
import { syncAll, normStatus } from './sync.js'
import { guardProposal } from './guard.js'
import { budgetUse, weekdayUse, ownResults, latestTerms } from './runFacts.js'
import { SYSTEM, VERDICT_SCHEMA } from './runPrompt.js'
import { loadRampLimits } from './rampDb.js'

const sum = (rows, k) => rows.reduce((a, r) => a + Number(r[k] || 0), 0)
const r0 = (v) => Math.round(v)

/** Poslední známý stav každé kampaně + čísla za 7 / předchozích 7 / 28 dní. */
export function campaignFacts(rows, today) {
  const by = new Map()
  for (const r of rows) {
    const key = `${r.platform}:${r.external_id}`
    if (!by.has(key)) by.set(key, [])
    by.get(key).push(r)
  }
  const d7 = addDays(today, -7), d14 = addDays(today, -14), d28 = addDays(today, -28)
  return [...by.values()].map((list) => {
    list.sort((a, b) => (a.day < b.day ? -1 : 1))
    const last = list[list.length - 1]
    const span = (from, to) => list.filter((r) => r.day > from && r.day <= to)
    const agg = (l) => ({ cost: r0(sum(l, 'cost_czk')), clicks: sum(l, 'clicks'), impressions: sum(l, 'impressions'),
      conversions: Math.round(sum(l, 'conversions') * 10) / 10, conv_value: r0(sum(l, 'conv_value_czk')) })
    return { platform: last.platform, id: last.external_id, name: last.name, status: normStatus(last.status), channel: last.channel,
      budget_czk: last.budget_czk == null ? null : Number(last.budget_czk), shared_budget: last.meta?.shared_budget === true,
      budget_id: last.meta?.budget_id ?? null, type: last.meta?.type ?? null,
      last_7d: agg(span(d7, today)), prev_7d: agg(span(d14, d7)), last_28d: agg(span(d28, today)),
      budget_use: budgetUse(span(d14, today), last.budget_czk == null ? null : Number(last.budget_czk)),
      by_weekday: weekdayUse(span(d28, today), last.budget_czk == null ? null : Number(last.budget_czk)) }
  })
}

/** Útrata od začátku měsíce: celkem a po platformách (pro stropy útraty). */
export function spendThisMonth(snaps, platformOf, today) {
  const monthSpendBy = {}
  for (const s of snaps) {
    if (s.day < `${today.slice(0, 7)}-01`) continue
    const p = platformOf[s.account_id] || 'other'
    monthSpendBy[p] = (monthSpendBy[p] || 0) + Number(s.cost_czk || 0)
  }
  return { monthSpend: Object.values(monthSpendBy).reduce((a, b) => a + b, 0), monthSpendBy }
}

/** Pravidelné (plánované) vyhodnocení začíná až od data ads.run_from (RRRR-MM-DD); ruční „Vyhodnotit teď“ běží vždy. */
export const startsLater = (ads, job, today) => (job?.payload?.trigger === 'cron' && /^\d{4}-\d{2}-\d{2}$/.test(String(ads?.run_from || '')) && today < ads.run_from ? ads.run_from : null)

export async function adsRun(job, settings) {
  const ads = settings.ads || {}
  const today = pragueDay()
  const later = startsLater(ads, job, today)
  if (later) return { result: { skipped: `pravidelné vyhodnocení začíná ${later}` } }
  const run = must(await sb.from('mkt_ad_runs').insert({ trigger: job.payload?.trigger === 'cron' ? 'cron' : 'manual', mode: ads.mode || 'shadow',
    model: ads.model || null }).select('id').single(), 'založení běhu')
  const fail = async (error) => { await sb.from('mkt_ad_runs').update({ status: 'failed', error: String(error).slice(0, 900), finished_at: new Date().toISOString() }).eq('id', run.id) }
  try {
    const sync = await syncAll(settings)
    const accounts = must(await sb.from('mkt_ad_accounts').select('id, platform').eq('active', true), 'účty')
    const platformOf = Object.fromEntries(accounts.map((a) => [a.id, a.platform]))
    const snaps = accounts.length ? must(await sb.from('mkt_ad_snapshots').select('*').eq('level', 'campaign').gte('day', addDays(today, -35)).limit(20000), 'čísla kampaní') : []
    const campaigns = campaignFacts(snaps.map((s) => ({ ...s, platform: platformOf[s.account_id] })).filter((s) => s.platform && ads[s.platform]?.enabled === true), today)
    if (!campaigns.length) {
      const note = `Není co vyhodnocovat — žádná zapnutá reklamní platforma nevrátila kampaně.${Object.keys(sync).length ? ` Stav: ${JSON.stringify(sync)}` : ''}`
      await sb.from('mkt_ad_runs').update({ status: 'done', report_md: note, facts: { sync }, finished_at: new Date().toISOString() }).eq('id', run.id)
      return { result: { note } }
    }
    // plánovaný běh se nevolá naprázdno: dokud žádná kampaň neběží a nic neutrácí, nestojí vyhodnocení nic
    if (job.payload?.trigger === 'cron' && !campaigns.some((c) => c.status === 'enabled' || c.last_28d.cost > 0)) {
      const note = 'Žádná kampaň neběží a za poslední čtyři týdny nic neutratila — není co vyhodnocovat. Vyhodnocování se rozběhne samo, jakmile kampaně spustíte.'
      await sb.from('mkt_ad_runs').update({ status: 'done', report_md: note, facts: { sync }, finished_at: new Date().toISOString() }).eq('id', run.id)
      return { result: { note: 'nic neběží' } }
    }
    const terms = latestTerms(must(await sb.from('mkt_ad_snapshots').select('name, parent_id, clicks, cost_czk, conversions, account_id, day').eq('level', 'search_term')
      .gte('day', addDays(today, -3)).order('day', { ascending: false }).order('cost_czk', { ascending: false }).limit(1500), 'hledané výrazy'))
    const own = await ownResults(addDays(today, -28))
    if (own) {
      for (const c of campaigns) { const o = own.find((x) => x.campaign === String(c.id)); if (o) c.own_28d = { bookings: o.bookings, paid: o.paid, revenue: o.revenue } }
    }
    const days = must(await sb.from('mkt_daily_facts').select('*').gte('day', addDays(today, -56)).order('day'), 'denní čísla')
    const weather = must(await sb.from('mkt_weather_daily').select('day, tmax, tmin, precip_mm, is_forecast').gte('day', addDays(today, -14)).order('day'), 'počasí')
    const rules = must(await sb.from('mkt_ad_rules').select('body').eq('active', true).order('created_at'), 'pravidla')
    const past = must(await sb.from('mkt_ad_proposals').select('platform, action, target, change, reason, status, created_at, applied_at, review')
      .order('created_at', { ascending: false }).limit(25), 'dřívější návrhy')
    const { monthSpend, monthSpendBy } = spendThisMonth(snaps, platformOf, today)
    const daysInMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate()
    const ramp = await loadRampLimits(ads, today)   // postupný náběh: horní mez rozpočtu kampaní založených z Velínu
    const guardCtx = { ads, campaigns, monthSpend, monthSpendBy, daysLeft: daysInMonth - Number(today.slice(8, 10)) + 1, ramp }
    const facts = {
      today, weekday: new Date(`${today}T12:00:00Z`).getUTCDay(),
      limits: { daily_cap_czk: ads.daily_cap_czk, monthly_cap_czk: ads.monthly_cap_czk, max_change_pct: ads.max_change_pct, month_spend_czk: r0(monthSpend),
        ramp_max_budget: Object.fromEntries([...ramp].map(([k, v]) => [k.slice(k.indexOf(':') + 1), v])),
        // platformy s vlastním měsíčním stropem (Facebook a Instagram): strop a útrata od začátku měsíce
        platforms: Object.fromEntries(Object.keys(monthSpendBy).filter((k) => Number(ads[k]?.monthly_cap_czk) > 0).map((k) => [k, { monthly_cap_czk: Number(ads[k].monthly_cap_czk), month_spend_czk: r0(monthSpendBy[k]) }])) },
      campaigns,
      search_terms_14d: terms.map((t) => ({ term: t.name, campaign_id: t.parent_id, platform: platformOf[t.account_id], clicks: t.clicks, cost: r0(t.cost_czk), conversions: t.conversions })),
      business_days: days.map((d) => ({ day: d.day, bookings_paid: d.bookings_paid, revenue: r0(d.revenue_czk), new_customers: d.new_customers,
        visits: d.visits, visits_paid: d.visits_by?.paid ?? 0, ad_cost: r0(d.ad_cost_czk), expected_bookings: d.expected, expected_range: [d.expected_low, d.expected_high] })),
      own_other_28d: own ? own.filter((x) => !campaigns.some((c) => String(c.id) === x.campaign)).slice(0, 25) : null,
      weather, owner_rules: rules.map((r) => r.body), previous_proposals: past, sync,
    }
    const r = await askJson({ model: ads.model, effort: 'high', system: SYSTEM, schema: VERDICT_SCHEMA,
      user: `Fakta (částky v Kč):\n${JSON.stringify(facts)}` })

    // staré nerozhodnuté návrhy nahrazuje nový běh
    await sb.from('mkt_ad_proposals').update({ status: 'expired' }).eq('status', 'proposed')
    const accountId = Object.fromEntries(accounts.map((a) => [a.platform, a.id]))
    const accountOf = new Map(snaps.map((s) => [`${platformOf[s.account_id]}:${s.external_id}`, s.account_id]))   // Facebook může mít víc účtů
    const rows = (r.data.proposals || []).slice(0, 30).map((p) => {
      const g = guardProposal({ platform: p.platform, action: p.action, campaign_id: p.campaign_id, to: p.new_daily_budget_czk, keyword: p.keyword, match_type: p.match_type }, guardCtx)
      return { run_id: run.id, account_id: accountOf.get(`${p.platform}:${p.campaign_id}`) ?? accountId[p.platform] ?? null, platform: p.platform, action: p.action, target: g.target, change: g.change,
        reason: p.reason || '', expected: p.expected || '', tier: g.tier, status: g.status, guard: g.ok && !g.change.clamped ? null : { reasons: g.reasons, clamped: g.change.clamped === true },
        review_after: addDays(today, Math.max(3, Math.min(60, Number(p.review_after_days) || 14))) }
    })
    const saved = rows.length ? must(await sb.from('mkt_ad_proposals').insert(rows).select('id, tier, status, action'), 'uložení návrhů') : []
    // režim „auto“ se zapnutým zápisem: drobnosti (do nastavené úrovně) se provedou bez čekání na schválení
    if (ads.mode === 'auto' && ads.write_enabled === true) {
      for (const p of saved.filter((x) => x.status === 'proposed' && x.action !== 'note' && x.tier <= (Number(ads.auto_tier) || 1))) {
        await sb.from('mkt_ad_proposals').update({ status: 'approved', decided_at: new Date().toISOString() }).eq('id', p.id)
        await sb.from('mkt_jobs').insert({ kind: 'ads_apply', payload: { proposal_id: p.id, auto: true } })
      }
    }
    must(await sb.from('mkt_ad_runs').update({ status: 'done', model: r.model, facts, verdict: r.data, report_md: r.data.summary_md,
      tokens_in: r.tokens_in, tokens_out: r.tokens_out, cost_usd: r.usd, finished_at: new Date().toISOString() }).eq('id', run.id), 'uložení běhu')
    return { result: { proposals: rows.length, blocked: rows.filter((x) => x.status === 'blocked').length },
      cost_czk: Math.round(r.usd * (Number(settings.studio?.usd_czk) || 23) * 100) / 100 }
  } catch (e) {
    await fail(e.message || e)
    throw e
  }
}
