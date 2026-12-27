import test from 'node:test'
import assert from 'node:assert/strict'
import { firstAction, dayRow, accountRows, syncMeta } from '../src/ads/metaSync.js'

const CAMPS = [
  { id: '1001', name: 'Kampaň A', objective: 'OUTCOME_SALES', status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: '25000' },
  { id: '1002', name: 'Kampaň B', objective: 'OUTCOME_TRAFFIC', status: 'PAUSED', effective_status: 'PAUSED' },
  { id: '1003', name: 'Stará', objective: 'OUTCOME_AWARENESS', effective_status: 'ARCHIVED' },
]
const DAY = { campaign_id: '1001', campaign_name: 'Kampaň A', objective: 'OUTCOME_SALES', date_start: '2027-04-02', date_stop: '2027-04-02', account_currency: 'CZK',
  spend: '248.50', impressions: '4100', clicks: '90', inline_link_clicks: '61',
  actions: [{ action_type: 'landing_page_view', value: '40' }, { action_type: 'purchase', value: '2' }, { action_type: 'omni_purchase', value: '2' }],
  action_values: [{ action_type: 'omni_purchase', value: '5600' }, { action_type: 'purchase', value: '5600' }] }

test('nákupy se berou z jednoho druhu akce, nesčítají se překrývající druhy', () => {
  assert.equal(firstAction(DAY.actions), 2)
  assert.equal(firstAction(DAY.action_values), 5600)
  assert.equal(firstAction([{ action_type: 'offsite_conversion.fb_pixel_purchase', value: '3' }]), 3)
  assert.equal(firstAction(undefined), 0)
})

test('řádek dne: útrata v korunách, rozpočet z haléřů, kliky na odkaz', () => {
  const r = dayRow(DAY, new Map(CAMPS.map((c) => [c.id, c])))
  assert.deepEqual({ id: r.external_id, day: r.day, cost: r.cost_czk, budget: r.budget_czk, clicks: r.clicks, conv: r.conversions, value: r.conv_value_czk, status: r.status, channel: r.channel },
    { id: '1001', day: '2027-04-02', cost: 248.5, budget: 250, clicks: 61, conv: 2, value: 5600, status: 'active', channel: 'outcome_sales' })
  assert.equal(r.meta.all_clicks, 90)
})

test('běžící a pozastavené kampaně bez provozu dostanou dnešní řádek, archivované ne', () => {
  const rows = accountRows(CAMPS, [DAY, { ...DAY, date_start: 'x' }], '2027-04-03')
  assert.deepEqual(rows.map((r) => `${r.external_id}:${r.day}`), ['1001:2027-04-02', '1001:2027-04-03', '1002:2027-04-03'])
  assert.equal(accountRows(CAMPS, [DAY], '2027-04-02').filter((r) => r.external_id === '1001').length, 1)
})

function fake(over = {}) {
  const saved = [], marks = [], asked = []
  const ask = async (b) => {
    asked.push(b)
    if (over[b.part]) return over[b.part](b)
    if (b.part === 'accounts') return { ok: true, items: [{ id: 'act_987654321', name: 'Účet', currency: 'CZK' }, { id: 'act_111111111', name: 'Cizí', currency: 'EUR' }], next: null }
    if (b.part === 'campaigns') return { ok: true, items: CAMPS, next: null }
    if (b.part === 'insights') return { ok: true, items: [DAY], next: null }
    return { ok: false, error: 'neznámá část' }
  }
  const io = { ensureAccount: async (platform, external_id, patch) => ({ id: 'u1', platform, external_id, ...patch }),
    saveRows: async (acc, level, rows) => { saved.push({ acc, level, rows }) }, mark: async (id, error) => { marks.push([id, error]) } }
  return { ask, io, saved, marks, asked }
}

test('stažení: jen účet v korunách, období od–do, hlášení bez názvů a částek', async () => {
  const f = fake()
  const out = await syncMeta(f.io, 35, f.ask, '2027-04-03')
  assert.equal(out, 'ok (3 řádků, účtů 1, v jiné měně přeskočeno 1)')
  assert.equal(f.saved.length, 1)
  assert.equal(f.saved[0].acc.platform, 'meta_ads')
  assert.equal(f.saved[0].acc.external_id, 'act_987654321')
  const q = f.asked.find((b) => b.part === 'insights')
  assert.deepEqual({ view: q.view, from: q.from, to: q.to, id: q.id }, { view: 'day', from: '2027-02-27', to: '2027-04-03', id: 'act_987654321' })
  assert.deepEqual(f.marks, [['u1', null]])
  assert.ok(!/Kampaň|248|987654321/.test(out))
})

test('chybějící token a chyba Facebooku se ohlásí, čísla účtů se skryjí', async () => {
  assert.match(await syncMeta(fake({ accounts: async () => ({ ok: false, missing: true, error: 'Chybí token' }) }).io, 35, fake({ accounts: async () => ({ ok: false, missing: true }) }).ask), /chybí token Facebooku/)
  const f = fake({ insights: async () => ({ ok: false, error: 'Unsupported get request for act_987654321' }) })
  const out = await syncMeta(f.io, 35, f.ask, '2027-04-03')
  assert.match(out, /^chyba: /)
  assert.ok(!out.includes('987654321'))
  assert.equal(f.saved.length, 0)
  assert.equal(f.marks[0][0], 'u1')
  assert.ok(f.marks[0][1])
})

test('útrata po reklamách: řádek reklama × den s číslem kampaně; když ji databáze neumí, stažení kampaní nespadne', async () => {
  const AD = { ad_id: '501', ad_name: 'duvody-ducati', campaign_id: '1001', date_start: '2027-04-02', spend: '120.5', impressions: '900', inline_link_clicks: '14', clicks: '20' }
  const insights = async (b) => ({ ok: true, items: b.view === 'ad_day' ? [AD, { ...AD, ad_id: '' }] : [DAY], next: null })
  const f = fake({ insights })
  assert.equal(await syncMeta(f.io, 35, f.ask, '2027-04-03'), 'ok (3 řádků, účtů 1, po reklamách 1, v jiné měně přeskočeno 1)')
  const ad = f.saved.find((s) => s.level === 'ad').rows[0]
  assert.deepEqual([ad.external_id, ad.parent_id, ad.name, ad.day, ad.cost_czk, ad.clicks], ['501', '1001', 'duvody-ducati', '2027-04-02', 120.5, 14])
  const g = fake({ insights })
  g.io.saveRows = async (acc, level) => { if (level === 'ad') throw new Error('check constraint') }
  assert.equal(await syncMeta(g.io, 35, g.ask, '2027-04-03'), 'ok (3 řádků, účtů 1, v jiné měně přeskočeno 1)')
  assert.deepEqual(g.marks, [['u1', null]])
})
