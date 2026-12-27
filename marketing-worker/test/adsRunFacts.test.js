import test from 'node:test'
import assert from 'node:assert/strict'
import { budgetUse, sumOwn, latestTerms, weekdayUse } from '../src/ads/runFacts.js'
import { campaignFacts, startsLater } from '../src/ads/run.js'

const day = (d, cost, lost, share) => ({ day: d, cost_czk: cost, meta: lost == null ? {} : { is: { lost_budget: lost, share } } })

test('čerpání rozpočtu: průměr, dny na stropu, ztráta kvůli rozpočtu', () => {
  const u = budgetUse([day('2027-04-01', 600, 0.4, 0.5), day('2027-04-02', 0), day('2027-04-03', 580, 0.2, 0.7), day('2027-04-04', 300, 0.0999, 0.9)], 600)
  assert.deepEqual(u, { days: 3, avg_daily_cost: 493, spent_pct_of_budget: 82, days_at_limit: 2, lost_to_budget_pct: 23, search_share_pct: 70 })
  assert.equal(budgetUse([day('2027-04-01', 0)], 600), null)
  assert.equal(budgetUse([day('2027-04-01', 100)], null), null)
  assert.equal(budgetUse([day('2027-04-01', 100)], 600).lost_to_budget_pct, null)
})
test('vlastní výsledky: součty podle kampaně, jen zaplacené do tržeb, zkušební ven', () => {
  const b = (payment_status, total_price, is_test = false) => ({ payment_status, total_price, is_test })
  const rows = [
    { utm_source: 'google', utm_medium: 'cpc', utm_campaign: '111', bookings: b('paid', 3000) },
    { utm_source: 'google', utm_medium: 'cpc', utm_campaign: '111', bookings: [b('unpaid', 2000)] },
    { utm_source: 'google', utm_medium: 'cpc', utm_campaign: '111', bookings: b('paid', 9999, true) },
    { utm_source: 'google', utm_medium: 'cpc', utm_campaign: '222', bookings: b('partial_refund', 1500.4) },
    { utm_source: null, utm_medium: null, utm_campaign: null, bookings: b('paid', 700) },
  ]
  assert.deepEqual(sumOwn(rows), [
    { source: 'google', medium: 'cpc', campaign: '111', bookings: 2, paid: 1, revenue: 3000 },
    { source: 'google', medium: 'cpc', campaign: '222', bookings: 1, paid: 1, revenue: 1500 },
  ])
  assert.deepEqual(sumOwn(null), [])
})
test('hledané výrazy: z opakovaných stažení zůstane to poslední, nejdražší napřed', () => {
  const t = (d, name, cost) => ({ day: d, account_id: 'a', parent_id: '1', name, cost_czk: cost })
  const out = latestTerms([t('2027-04-01', 'pujcovna motorek', 500), t('2027-04-04', 'pujcovna motorek', 120), t('2027-04-04', 'bazar motorek', 300)], 5)
  assert.deepEqual(out.map((x) => [x.name, x.cost_czk]), [['bazar motorek', 300], ['pujcovna motorek', 120]])
})
test('fakta kampaně nesou čerpání rozpočtu', () => {
  const rows = [1, 2, 3].map((i) => ({ platform: 'google_ads', external_id: '9', name: 'K', status: 'enabled', channel: 'search', budget_czk: 600,
    day: `2027-04-0${i}`, cost_czk: 590, clicks: 40, impressions: 400, conversions: 1, conv_value_czk: 0, meta: { budget_id: 'b', is: { lost_budget: 0.5, share: 0.4 } } }))
  const [c] = campaignFacts(rows, '2027-04-03')
  assert.equal(c.budget_use.days_at_limit, 3); assert.equal(c.budget_use.lost_to_budget_pct, 50)
})

test('weekdayUse: útrata a narážení na rozpočet podle dne v týdnu', () => {
  const days = ['2027-04-05', '2027-04-06', '2027-04-07', '2027-04-08', '2027-04-09', '2027-04-12', '2027-04-16']
  const cost = [600, 200, 0, 300, 590, 580, 610]
  const rows = days.map((day, i) => ({ day, cost_czk: cost[i], conversions: 1 }))
  const w = weekdayUse(rows, 600)
  assert.deepEqual(w.map((x) => x.day), ['po', 'út', 'čt', 'pá'])   // středa bez útraty se nepočítá
  assert.deepEqual(w[0], { day: 'po', days: 2, avg_cost: 590, at_limit: 2, conversions: 2 })
  assert.deepEqual(w[3], { day: 'pá', days: 2, avg_cost: 600, at_limit: 2, conversions: 2 })
  assert.equal(w[1].at_limit, 0)
  assert.equal(weekdayUse(rows.slice(0, 2), 600), null)   // málo dní = žádný úsudek
})

test('healthText: do protokolu jdou jen počty a obecné kódy stavu', async () => {
  const { healthText } = await import('../src/ads/sync.js')
  const rows = [{ id: '1', day: '2027-03-30', impressions: 12, name: 'Tajný název', cost_czk: 987 }, { id: '2', day: '2027-03-30', impressions: 0 },
    { id: '1', day: '2027-03-29', impressions: 3 }, { id: '2', day: '2027-03-29', impressions: 4 }, { id: '1', day: '2027-03-30', impressions: 5 }]
  const t = healthText({ enabled: 3, eligible: 2, limited: 1, other: 0, reasons: { BUDGET_CONSTRAINED: 1 } }, rows, '2027-03-30')
  assert.equal(t, 'zapnutých kampaní 3, z toho se smí zobrazovat 2, omezených 1, jiný stav 0 (budget_constrained 1×); se zobrazením dnes 1, včera 2')
  assert.ok(!/Tajný|987/.test(t))
  assert.equal(healthText(null, rows, '2027-03-30'), '')
})

test('pravidelné vyhodnocení začíná až od zadaného data; ruční spuštění běží vždy', () => {
  const ads = { run_from: '2027-03-20' }, cron = { payload: { trigger: 'cron' } }
  assert.equal(startsLater(ads, cron, '2027-03-19'), '2027-03-20')
  assert.equal(startsLater(ads, cron, '2027-03-20'), null)
  assert.equal(startsLater(ads, cron, '2027-04-01'), null)
  assert.equal(startsLater(ads, { payload: {} }, '2027-01-05'), null)   // ruční „Vyhodnotit teď“
  assert.equal(startsLater({}, cron, '2027-01-05'), null)               // bez data = hned
  assert.equal(startsLater({ run_from: 'brzy' }, cron, '2027-01-05'), null)
})
