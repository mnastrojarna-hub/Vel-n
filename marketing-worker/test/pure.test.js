import test from 'node:test'
import assert from 'node:assert/strict'
import { cuesFromWords, toSrt, toAss } from '../src/studio/subtitles.js'
import { wordsFromChars } from '../src/studio/tts.js'
import { segmentSeconds } from '../src/studio/assemble.js'
import { expectedFor, quantile } from '../src/baseline.js'
import { campaignFacts } from '../src/ads/run.js'
import { usageUsd } from '../src/claude.js'
import { toMicros, fromMicros, digits } from '../src/ads/google.js'

test('znaky s časy → slova', () => {
  const chars = [...'Já jet!'], st = chars.map((_, i) => i * 0.1), en = chars.map((_, i) => i * 0.1 + 0.1)
  const w = wordsFromChars(chars, st, en)
  assert.deepEqual(w.map((x) => x.text), ['Já', 'jet!'])
  assert.equal(w[0].start, 0); assert.ok(Math.abs(w[1].end - 0.7) < 1e-9)
})
test('titulky: krátké řádky, konec věty ukončí titulek, časy se nepřekrývají', () => {
  const words = 'Baba mít moped. Moped být nejlepší motorka na celý svět a možná i dál'.split(' ').map((t, i) => ({ text: t, start: i * 0.3, end: i * 0.3 + 0.25 }))
  const cues = cuesFromWords(words)
  assert.equal(cues[0].text, 'Baba mít moped.')
  assert.ok(cues.every((c) => c.text.length <= 24))
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].start >= cues[i - 1].end)
  assert.ok(cues.every((c) => c.end > c.start))
  assert.match(toSrt(cues), /^1\n00:00:00,000 --> 00:00:0\d,\d{3}\nBaba mít moped\.\n/)
  const ass = toAss(cues)
  assert.match(ass, /PlayResY: 1920/); assert.match(ass, /Dialogue: 0,0:00:00\.00,/)
})
test('dlouhá pauza mezi slovy rozdělí titulek', () => {
  const cues = cuesFromWords([{ text: 'Ano', start: 0, end: 0.3 }, { text: 'ne', start: 2, end: 2.2 }])
  assert.equal(cues.length, 2)
})
test('délka segmentu: plán omezený délkou klipu, hlas se musí vejít', () => {
  assert.equal(segmentSeconds({ planned: 4, voice: 3.2, clip: 5 }), 4)      // plán je delší než hlas
  assert.equal(segmentSeconds({ planned: 3, voice: 3.6, clip: 3 }), 4.3)    // hlas je delší než klip → obraz se podrží
  assert.equal(segmentSeconds({ planned: 6, voice: 0, clip: 5 }), 5)
  assert.equal(segmentSeconds({ planned: 4, voice: 0, clip: 5 }), 4)
})
test('očekávání: medián stejných dnů v týdnu, málo dat = null', () => {
  const h = new Map()
  const day = (n) => new Date(Date.UTC(2026, 5, 20) + n * 86400000).toISOString().slice(0, 10)
  assert.equal(expectedFor(h, day(0)), null)
  ;[2, 4, 6, 8, 10].forEach((v, i) => h.set(day(-7 * (i + 1)), v))
  h.set(day(-1), 100)   // jiný den v týdnu se nepočítá
  assert.deepEqual(expectedFor(h, day(0)), { expected: 6, low: 3.6, high: 8.4 })
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5)
})
test('očekávání: sezónní poměr z loňska zvedne úroveň', () => {
  const h = new Map()
  const base = Date.UTC(2026, 5, 20)
  const day = (n) => new Date(base + n * 86400000).toISOString().slice(0, 10)
  for (let w = 1; w <= 8; w++) h.set(day(-7 * w), 10)
  for (let i = -70; i < -14; i++) h.set(day(-364 + i), 4)
  for (let i = -14; i <= 14; i++) h.set(day(-364 + i), 6)
  assert.equal(expectedFor(h, day(0)).expected, 15)   // 10 × (6 / 4)
})
test('fakta kampaní: poslední stav + součty za období', () => {
  const rows = [
    { platform: 'google_ads', external_id: '1', name: 'Brand', status: 'enabled', channel: 'search', budget_czk: 500, day: '2026-06-01', cost_czk: 100, clicks: 10, impressions: 100, conversions: 1, conv_value_czk: 3000, meta: {} },
    { platform: 'google_ads', external_id: '1', name: 'Brand', status: 'enabled', channel: 'search', budget_czk: 500, day: '2026-06-12', cost_czk: 200, clicks: 20, impressions: 300, conversions: 0, conv_value_czk: 0, meta: {} },
    { platform: 'google_ads', external_id: '1', name: 'Brand 2', status: 'paused', channel: 'search', budget_czk: 650, day: '2026-06-20', cost_czk: 50, clicks: 5, impressions: 50, conversions: 0, conv_value_czk: 0, meta: { budget_id: 'b1' } },
  ]
  const [c] = campaignFacts(rows, '2026-06-20')
  assert.equal(c.name, 'Brand 2'); assert.equal(c.status, 'paused'); assert.equal(c.budget_czk, 650); assert.equal(c.budget_id, 'b1')
  assert.equal(c.last_7d.cost, 50); assert.equal(c.prev_7d.cost, 200); assert.equal(c.last_28d.cost, 350)
})
test('ceny a převody', () => {
  assert.equal(usageUsd('claude-opus-5-6', { input_tokens: 1e6, output_tokens: 1e6 }), 24)
  assert.equal(toMicros(600), '600000000'); assert.equal(fromMicros('412350000'), 412.35); assert.equal(digits('123-456-7890'), '1234567890')
})
