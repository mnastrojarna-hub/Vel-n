// Postupný náběh rozpočtu (ramp.js) a jeho mez v pojistkách (guard.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rampSteps, rampOn, rampPct, rampFloor, rampBudget, rampStart, rampTarget, rampAfter, rampState, rampLimits } from '../src/ads/ramp.js'
import { guardProposal } from '../src/ads/guard.js'

const STEPS = [{ from: '2027-04-01', pct: 50 }, { from: '2027-03-20', pct: 10 }, { from: '2027-03-27', pct: 20 }, { from: '2027-05-01', pct: 100 }]
const ads = { ramp: { steps: STEPS }, max_change_pct: 20, daily_cap_czk: 20000, monthly_cap_czk: 243000, meta_ads: { enabled: true, monthly_cap_czk: 43000 }, google_ads: { enabled: true } }

test('kroky náběhu: seřazené podle data, neplatné vynechané; bez kroků žádný náběh', () => {
  assert.deepEqual(rampSteps(ads).map((s) => s.pct), [10, 20, 50, 100])
  assert.deepEqual(rampSteps({ ramp: { steps: [{ from: 'zítra', pct: 10 }, { from: '2027-03-20', pct: 0 }, { from: '2027-03-20', pct: 130 }] } }), [])
  assert.equal(rampOn({}, 'meta_ads'), false)
  assert.equal(rampPct({}, 'meta_ads', '2027-03-21'), 100)
  assert.equal(rampOn({ ramp: { steps: STEPS, skip: ['google_ads'] } }, 'google_ads'), false)
  assert.equal(rampPct({ ramp: { steps: STEPS, skip: ['google_ads'] } }, 'google_ads', '2027-03-21'), 100)
})

test('procento plánu podle kalendáře; před prvním krokem platí první krok', () => {
  assert.equal(rampPct(ads, 'meta_ads', '2026-12-28'), 10)
  assert.equal(rampPct(ads, 'meta_ads', '2027-03-26'), 10)
  assert.equal(rampPct(ads, 'meta_ads', '2027-03-27'), 20)
  assert.equal(rampPct(ads, 'meta_ads', '2027-04-30'), 50)
  assert.equal(rampPct(ads, 'meta_ads', '2027-05-01'), 100)
})

test('rozpočet při založení: procento plánu, nikdy pod nejnižší rozpočet ani nad plán', () => {
  const one = { daily_budget_czk: 640, adsets: [{}] }, two = { daily_budget_czk: 100, adsets: [{}, {}] }
  assert.equal(rampFloor('meta_ads', two), 100)
  assert.equal(rampFloor('google_ads', {}), 10)
  assert.equal(rampBudget(640, 10, 50), 64)
  assert.deepEqual(rampStart(ads, 'meta_ads', one, '2026-12-28'), { budget: 64, ramp: { planned: 640, floor: 50, pct: 10 } })
  assert.deepEqual(rampStart(ads, 'meta_ads', two, '2026-12-28'), { budget: 100, ramp: { planned: 100, floor: 100, pct: 100 } })   // malá kampaň začíná na plném plánu
  assert.equal(rampStart(ads, 'meta_ads', { daily_budget_czk: 300, adsets: [{}] }, '2026-12-28').budget, 50)
  assert.equal(rampStart(ads, 'meta_ads', one, '2027-04-10').budget, 320)
  assert.equal(rampStart({}, 'meta_ads', one, '2026-12-28'), null)
  assert.equal(rampStart({ ramp: { steps: STEPS, skip: ['google_ads'] } }, 'google_ads', { daily_budget_czk: 800 }, '2026-12-28'), null)
})

test('další cíl: poměrně k dnešnímu procentu, snížení od správce zůstává zachované', () => {
  assert.equal(rampTarget({ budget: 64, planned: 640, floor: 50, at: 10, pct: 10 }), null)
  assert.equal(rampTarget({ budget: 64, planned: 640, floor: 50, at: 10, pct: 20 }), 128)
  assert.equal(rampTarget({ budget: 256, planned: 640, floor: 50, at: 50, pct: 100 }), 512)   // správce ubral z 320 na 256 → po náběhu 512, ne 640
  assert.equal(rampTarget({ budget: 400, planned: 640, floor: 50, at: 50, pct: 100 }), 640)   // nikdy nad plán
  assert.equal(rampTarget({ budget: 700, planned: 640, floor: 50, at: 50, pct: 100 }), null)
  assert.equal(rampTarget({ budget: null, planned: 640, floor: 50, at: 10, pct: 20 }), null)
  assert.equal(rampAfter(10, 64, 77, 20), 12.03)
  assert.equal(rampAfter(18, 115, 128, 20), 20)
})

test('stav náběhu se počítá z provedených kroků; rozpracovaný krok brání dalšímu', () => {
  const builds = [{ platform: 'meta_ads', campaign_id: '111', result: { ramp: { planned: 640, floor: 50, pct: 10 } } },
    { platform: 'meta_ads', campaign_id: '222', result: { ramp: { planned: 640, floor: 50, pct: 10 } } },
    { platform: 'google_ads', campaign_id: '333', result: { counts: {} } }]
  const steps = [   // od nejnovějšího
    { platform: 'meta_ads', status: 'approved', target: { campaign_id: '222', ramp: { from_pct: 10 } }, change: { from: 64, to: 77 } },
    { platform: 'meta_ads', status: 'failed', target: { campaign_id: '111', ramp: { from_pct: 12.03 } }, change: { from: 77, to: 92 } },
    { platform: 'meta_ads', status: 'applied', target: { campaign_id: '111', ramp: { from_pct: 10 } }, change: { from: 64, to: 80 }, result: { change: { from: 64, to: 77 } } },
  ]
  const s = rampState(builds, steps)
  assert.equal(s.size, 2)   // kampaň založená bez náběhu se neřídí
  assert.equal(s.get('meta_ads:111').at, 12.03)
  assert.equal(s.get('meta_ads:111').pending, false)
  assert.equal(s.get('meta_ads:222').at, 10)
  assert.equal(s.get('meta_ads:222').pending, true)
  assert.equal(rampState(builds, [{ platform: 'meta_ads', status: 'blocked', target: { campaign_id: '111', ramp: { from_pct: 10 } }, change: {} }]).get('meta_ads:111').lastBlocked, true)
})

test('pojistka: během náběhu nejde rozpočet nad plán × dnešní procento, snížit jde vždy', () => {
  const builds = [{ platform: 'meta_ads', campaign_id: '111', result: { ramp: { planned: 640, floor: 50, pct: 10 } } }]
  const ramp = rampLimits(ads, builds, '2027-03-28')
  assert.equal(ramp.get('meta_ads:111'), 128)
  assert.equal(rampLimits(ads, builds, '2027-05-02').size, 0)   // po náběhu už mez neplatí
  const ctx = (budget, status = 'enabled') => ({ ads, campaigns: [{ platform: 'meta_ads', id: '111', name: 'k', status, budget_czk: budget }], monthSpend: 0, monthSpendBy: {}, daysLeft: 4, ramp })
  const up = guardProposal({ platform: 'meta_ads', action: 'set_budget', campaign_id: '111', to: 150 }, ctx(120))
  assert.equal(up.ok, true)
  assert.equal(up.change.to, 128)
  assert.equal(up.change.clamped, true)
  const stop = guardProposal({ platform: 'meta_ads', action: 'set_budget', campaign_id: '111', to: 150 }, ctx(128))
  assert.equal(stop.ok, false)
  assert.match(stop.reasons[0], /postupný náběh/)
  assert.equal(guardProposal({ platform: 'meta_ads', action: 'set_budget', campaign_id: '111', to: 110 }, ctx(128)).change.to, 110)
  assert.equal(guardProposal({ platform: 'meta_ads', action: 'enable_campaign', campaign_id: '111' }, ctx(128, 'paused')).ok, true)
  assert.match(guardProposal({ platform: 'meta_ads', action: 'enable_campaign', campaign_id: '111' }, ctx(640, 'paused')).reasons[0], /postupný náběh/)
  // krok náběhu se řídí největší změnou najednou: 64 → 128 jde po 20 %
  const step = guardProposal({ platform: 'meta_ads', action: 'set_budget', campaign_id: '111', to: 128 }, ctx(64))
  assert.equal(step.change.to, 77)
  // bez náběhu se pojistky chovají jako dřív
  assert.equal(guardProposal({ platform: 'meta_ads', action: 'set_budget', campaign_id: '111', to: 150 }, { ...ctx(128), ramp: undefined }).change.to, 150)
})
