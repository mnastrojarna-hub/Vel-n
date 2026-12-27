import test from 'node:test'
import assert from 'node:assert/strict'
import { toMetaEvent, tooOld, reportMetaConversions } from '../src/ads/metaConversions.js'

const NOW = Date.parse('2027-04-10T12:00:00Z')
const ID = '11111111-2222-3333-4444-555555555555'
const row = (over = {}, b = {}) => ({ booking_id: ID, click_kind: 'fbclid', click_id: 'IwAR0abcdefghijklmnopqrstuvwxyz', clicked_at: '2027-04-08T09:00:00Z', client_ua: 'Mozilla/5.0 (iPhone)',
  attempts: 0, bookings: { payment_status: 'paid', total_price: 5600, created_at: '2027-04-09T10:00:00Z', is_test: false, ...b }, ...over })

test('událost jen pro zaplacenou ostrou rezervaci s klikem z Facebooku', () => {
  const e = toMetaEvent(row(), NOW)
  assert.deepEqual(e, { booking_id: ID, fbclid: 'IwAR0abcdefghijklmnopqrstuvwxyz', clicked_at: '2027-04-08T09:00:00Z', value: 5600, ua: 'Mozilla/5.0 (iPhone)', event_time: Date.parse('2027-04-09T10:00:00Z') / 1000 })
  assert.equal(toMetaEvent(row({}, { payment_status: 'unpaid' }), NOW), null)
  assert.equal(toMetaEvent(row({}, { is_test: true }), NOW), null)
  assert.equal(toMetaEvent(row({}, { total_price: 0 }), NOW), null)
  assert.equal(toMetaEvent(row({ click_kind: 'gclid' }), NOW), null)   // klik z Googlu Facebooku nikdy
})

test('starší rezervace dostane čerstvý čas události (Facebook bere nejvýš 7 dní) a po 30 dnech se neposílá', () => {
  const e = toMetaEvent(row({}, { created_at: '2027-03-30T10:00:00Z' }), NOW)
  assert.equal(e.event_time, NOW / 1000 - 60)
  assert.equal(tooOld(row({}, { created_at: '2027-03-30T10:00:00Z' }), NOW), false)
  assert.equal(tooOld(row({}, { created_at: '2027-03-01T10:00:00Z' }), NOW), true)
  assert.equal(tooOld(row({}, { created_at: '2027-03-01T10:00:00Z', payment_status: 'unpaid' }), NOW), false)
})

function fake(rows, answer = {}) {
  const patches = [], asked = []
  const ask = async (b) => { asked.push(b); return b.part === 'pixel' ? (answer.pixel || { ok: true, pixel_id: '123456789012345' }) : (answer.send ? answer.send(b) : { ok: true, received: 1, trace: 'T1' }) }
  return { ask, asked, patches, io: { rows: async () => rows, patch: async (id, v) => { patches.push([id, v]) } } }
}
const ON = { ads: { meta_conversions: { enabled: true } } }

test('vypnuté hlášení nic nečte ani neposílá', async () => {
  const f = fake([row()])
  assert.equal(await reportMetaConversions({ ads: {} }, f.ask, f.io, NOW), null)
  assert.equal(f.asked.length, 0)
})

test('zaplacená se odešle a označí, nezaplacená čeká, bez typu prohlížeče a příliš stará se odmítne', async () => {
  const f = fake([row(), row({ booking_id: 'b2' }, { payment_status: 'unpaid' }), row({ booking_id: 'b3', client_ua: null }), row({ booking_id: 'b4' }, { created_at: '2027-02-01T10:00:00Z' })])
  const out = await reportMetaConversions(ON, f.ask, f.io, NOW)
  assert.deepEqual(out, { accepted: 1, rejected: 2, waiting: 1 })
  const sent = f.asked.filter((b) => b.part === 'send')
  assert.equal(sent.length, 1)
  assert.equal(sent[0].pixel_id, '123456789012345')
  assert.deepEqual(Object.keys(sent[0].event).sort(), ['booking_id', 'clicked_at', 'event_time', 'fbclid', 'ua', 'value'])   // nic osobního
  const ok = f.patches.find(([id]) => id === ID)[1]
  assert.deepEqual({ status: ok.status, value: ok.sent_value, trace: ok.request_id }, { status: 'accepted', value: 5600, trace: 'T1' })
  assert.deepEqual(f.patches.filter(([, v]) => v.status === 'rejected').map(([id]) => id), ['b3', 'b4'])
})

test('bez měřicího kódu se nic neposílá; odmítnutí Facebookem zvýší počet pokusů', async () => {
  const f = fake([row()], { pixel: { ok: false, error: 'U reklamního účtu 123456789 není žádný měřicí kód webu.' } })
  const out = await reportMetaConversions(ON, f.ask, f.io, NOW)
  assert.equal(out.waiting, 1)
  assert.ok(out.error && !out.error.includes('123456789'))
  assert.equal(f.patches.length, 0)
  const g = fake([row({ attempts: 2 })], { send: () => ({ ok: false, error: 'Invalid parameter' }) })
  assert.deepEqual(await reportMetaConversions(ON, g.ask, g.io, NOW), { accepted: 0, rejected: 0, waiting: 1 })
  assert.deepEqual(g.patches[0][1], { attempts: 3, last_error: 'Invalid parameter' })
  const h = fake([row()], { send: () => ({ ok: false, off: true, error: 'vypnuto' }) })
  await reportMetaConversions(ON, h.ask, h.io, NOW)
  assert.equal(h.patches.length, 0)
})
