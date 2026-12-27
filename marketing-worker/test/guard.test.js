import test from 'node:test'
import assert from 'node:assert/strict'
import { guardProposal, dailyTotal } from '../src/ads/guard.js'

const ads = { daily_cap_czk: 4000, monthly_cap_czk: 100000, max_change_pct: 20, google_ads: { enabled: true }, sklik: { enabled: false } }
const campaigns = [
  { platform: 'google_ads', id: '1', name: 'Brand', status: 'enabled', budget_czk: 1000, shared_budget: false, budget_id: 'b1' },
  { platform: 'google_ads', id: '2', name: 'Obecná', status: 'enabled', budget_czk: 2500, shared_budget: false, budget_id: 'b2' },
  { platform: 'google_ads', id: '3', name: 'Zima', status: 'paused', budget_czk: 800, shared_budget: false, budget_id: 'b3' },
  { platform: 'google_ads', id: '4', name: 'Sdílená A', status: 'enabled', budget_czk: 300, shared_budget: true, budget_id: 'bs' },
  { platform: 'google_ads', id: '5', name: 'Sdílená B', status: 'enabled', budget_czk: 300, shared_budget: true, budget_id: 'bs' },
]
const ctx = { ads, campaigns, monthSpend: 20000, daysLeft: 10 }
const g = (p) => guardProposal({ platform: 'google_ads', ...p }, ctx)

test('součet denních rozpočtů počítá sdílený rozpočet jednou a vynechá pozastavené', () => {
  assert.equal(dailyTotal(campaigns), 3800)
})
test('zvýšení v povoleném kroku projde', () => {
  const r = g({ action: 'set_budget', campaign_id: '1', to: 1150 })
  assert.equal(r.ok, true); assert.deepEqual(r.change, { from: 1000, to: 1150 }); assert.equal(r.tier, 2)
})
test('příliš velký krok se ořízne na povolené procento', () => {
  const r = g({ action: 'set_budget', campaign_id: '1', to: 3000 })
  assert.equal(r.change.to, 1200); assert.equal(r.change.clamped, true); assert.equal(r.change.wanted, 3000)
})
test('denní strop zastaví zvýšení', () => {
  const r = g({ action: 'set_budget', campaign_id: '2', to: 3000 })   // 3800 - 2500 + 3000 = 4300 > 4000
  assert.equal(r.ok, false); assert.match(r.reasons.join(' '), /denní strop/)
})
test('měsíční strop zastaví zvýšení', () => {
  const r = guardProposal({ platform: 'google_ads', action: 'set_budget', campaign_id: '1', to: 1100 }, { ...ctx, monthSpend: 70000 })
  assert.equal(r.ok, false); assert.match(r.reasons.join(' '), /měsíční strop/)
})
test('snížení projde i při překročeném stropu', () => {
  const r = guardProposal({ platform: 'google_ads', action: 'set_budget', campaign_id: '2', to: 2100 }, { ...ctx, monthSpend: 99000 })
  assert.equal(r.ok, true); assert.equal(r.change.to, 2100)
})
test('sdílený rozpočet se nemění automaticky', () => {
  assert.match(g({ action: 'set_budget', campaign_id: '4', to: 320 }).reasons.join(' '), /sdílený/)
})
test('neznámá kampaň, vypnutá platforma a neznámá akce se zastaví', () => {
  assert.equal(g({ action: 'pause_campaign', campaign_id: '99' }).ok, false)
  assert.equal(guardProposal({ platform: 'sklik', action: 'pause_campaign', campaign_id: '1' }, ctx).ok, false)
  assert.equal(g({ action: 'delete_everything', campaign_id: '1' }).ok, false)
})
test('pozastavit jde jen zapnutou, zapnout jen pozastavenou — a zapnutí hlídá strop', () => {
  assert.equal(g({ action: 'pause_campaign', campaign_id: '1' }).ok, true)
  assert.equal(g({ action: 'pause_campaign', campaign_id: '3' }).ok, false)
  assert.equal(g({ action: 'enable_campaign', campaign_id: '1' }).ok, false)
  const r = g({ action: 'enable_campaign', campaign_id: '3' })   // 3800 + 800 = 4600 > 4000
  assert.equal(r.ok, false); assert.match(r.reasons.join(' '), /denní strop/)
})
test('vylučující slovo: ořez mezer, výchozí shoda, délka', () => {
  const r = g({ action: 'add_negative', campaign_id: '1', keyword: '  zdarma   půjčení ', match_type: 'nesmysl' })
  assert.equal(r.ok, true); assert.deepEqual(r.change, { keyword: 'zdarma půjčení', match_type: 'phrase' }); assert.equal(r.tier, 1)
  assert.equal(g({ action: 'add_negative', campaign_id: '1', keyword: '' }).ok, false)
  assert.equal(g({ action: 'add_negative', campaign_id: '1', keyword: 'a '.repeat(11) }).ok, false)
})
test('poznámka projde vždy a nic nemění', () => {
  const r = guardProposal({ platform: 'sklik', action: 'note' }, ctx)
  assert.equal(r.ok, true); assert.deepEqual(r.change, {})
})

// Facebook a Instagram: vlastní měsíční strop platformy vedle celkového, bez vylučujících slov
const adsM = { daily_cap_czk: 20000, monthly_cap_czk: 350000, max_change_pct: 20, google_ads: { enabled: true }, meta_ads: { enabled: true, monthly_cap_czk: 150000 } }
const campM = [
  { platform: 'google_ads', id: '1', name: 'Hledání', status: 'enabled', budget_czk: 5000, shared_budget: false },
  { platform: 'meta_ads', id: '10', name: 'Jižní Morava', status: 'enabled', budget_czk: 2000, shared_budget: false },
  { platform: 'meta_ads', id: '11', name: 'Vysočina', status: 'paused', budget_czk: 1600, shared_budget: false },
  { platform: 'meta_ads', id: '12', name: 'Stará, rozpočet na sestavách', status: 'paused', budget_czk: null, shared_budget: false },
]
const m = (p, extra = {}) => guardProposal({ platform: 'meta_ads', ...p }, { ads: adsM, campaigns: campM, monthSpend: 100000, monthSpendBy: { google_ads: 60000, meta_ads: 40000 }, daysLeft: 20, ...extra })

test('Facebook: zvýšení do stropu platformy projde, nad něj se zastaví', () => {
  assert.equal(m({ action: 'set_budget', campaign_id: '10', to: 2400 }).ok, true)   // 40 000 + 2 400 × 20 = 88 000
  const r = m({ action: 'set_budget', campaign_id: '10', to: 2400 }, { monthSpendBy: { meta_ads: 110000 } })   // 110 000 + 48 000
  assert.equal(r.ok, false); assert.match(r.reasons.join(' '), /Facebook a Instagram.*150000/)
})
test('Facebook: zapnutí kampaně počítá do stropu platformy její rozpočet', () => {
  assert.equal(m({ action: 'enable_campaign', campaign_id: '11' }).ok, true)   // 40 000 + 3 600 × 20 = 112 000
  assert.equal(m({ action: 'enable_campaign', campaign_id: '11' }, { monthSpendBy: { meta_ads: 90000 } }).ok, false)   // 90 000 + 72 000
})
test('Facebook: strop platformy se netýká změn na Googlu a útrata Googlu se do něj nepočítá', () => {
  const r = guardProposal({ platform: 'google_ads', action: 'set_budget', campaign_id: '1', to: 6000 },
    { ads: adsM, campaigns: campM, monthSpend: 100000, monthSpendBy: { google_ads: 60000, meta_ads: 149000 }, daysLeft: 20 })
  assert.equal(r.ok, true)
})
test('Facebook: kampaň bez rozpočtu na úrovni kampaně se nezapne ani nezmění, vylučující slova nejsou', () => {
  assert.match(m({ action: 'enable_campaign', campaign_id: '12' }).reasons.join(' '), /nemá denní rozpočet na úrovni kampaně/)
  assert.equal(m({ action: 'set_budget', campaign_id: '12', to: 500 }).ok, false)
  assert.match(m({ action: 'add_negative', campaign_id: '10', keyword: 'bazar' }).reasons.join(' '), /nemají/)
  assert.equal(m({ action: 'pause_campaign', campaign_id: '10' }).ok, true)
})
test('Facebook: vypnutá platforma se zastaví', () => {
  const r = guardProposal({ platform: 'meta_ads', action: 'pause_campaign', campaign_id: '10' }, { ads: { ...adsM, meta_ads: { sync: true } }, campaigns: campM, monthSpend: 0, daysLeft: 5 })
  assert.equal(r.ok, false)
})
