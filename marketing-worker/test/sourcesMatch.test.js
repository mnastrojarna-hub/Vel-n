import test from 'node:test'
import assert from 'node:assert/strict'
import { sourceOf, inApp, pickVisitor, pickFormVisitor, sessionSource, bookingRow, summarize, pathFilter, CONF } from '../src/sourcesMatch.js'

const FB_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/500.0;FBBV/1]'
const IG_UA = 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0.0.0'
const CHROME = 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36'
const T = '2026-07-10T10:00:00Z'
const at = (min) => new Date(Date.parse(T) + min * 60000).toISOString()

test('zdroj návštěvy: označení v odkazu má přednost, pak odkud přišel, pak prohlížeč v aplikaci', () => {
  assert.deepEqual(sourceOf({ utm_source: 'Facebook', referrer_type: 'search', referrer_domain: 'google.com' }), { zdroj: 'facebook', podle: 'oznaceni_v_odkazu' })
  assert.equal(sourceOf({ referrer_type: 'social', referrer_domain: 'l.facebook.com' }).zdroj, 'facebook')
  assert.equal(sourceOf({ referrer_type: 'social', referrer_domain: 'l.instagram.com' }).zdroj, 'instagram')
  assert.equal(sourceOf({ referrer_type: 'search', referrer_domain: 'google.cz' }).zdroj, 'google')
  assert.equal(sourceOf({ referrer_type: 'search', referrer_domain: 'search.seznam.cz' }).zdroj, 'seznam')
  assert.equal(sourceOf({ referrer_type: 'referral', referrer_domain: 'motorkari.cz' }).zdroj, 'jiny_web')
  assert.deepEqual(sourceOf({ referrer_type: 'direct', user_agent: FB_UA }), { zdroj: 'facebook', podle: 'prohlizec_v_aplikaci' })
  assert.equal(sourceOf({ referrer_type: 'direct', user_agent: IG_UA }).zdroj, 'instagram')
  assert.equal(sourceOf({ referrer_type: 'direct', user_agent: CHROME }).zdroj, 'primo')
  assert.equal(sourceOf({ referrer_type: 'internal', user_agent: FB_UA }).zdroj, '')
  assert.equal(inApp(CHROME), '')
})

test('návštěvník stránky potvrzení: první po založení; víc lidí v okně = nejistá shoda', () => {
  const one = pickVisitor(T, [{ ts: at(4), host: 'motogo24.cz', visitor_hash: 'a' }, { ts: at(9), host: 'motogo24.cz', visitor_hash: 'a' }])
  assert.deepEqual(one, { host: 'motogo24.cz', visitor_hash: 'a', sure: true })
  const two = pickVisitor(T, [{ ts: at(12), host: 'motogo24.cz', visitor_hash: 'b' }, { ts: at(3), host: 'motogo24.cz', visitor_hash: 'a' }])
  assert.equal(two.visitor_hash, 'a'); assert.equal(two.sure, false)
  assert.equal(pickVisitor(T, [{ ts: at(45), host: 'motogo24.cz', visitor_hash: 'a' }, { ts: at(-5), host: 'motogo24.cz', visitor_hash: 'c' }]), null)
  assert.equal(pickFormVisitor(T, [{ ts: at(-30), host: 'motogo24.cz', visitor_hash: 'x' }, { ts: at(-2), host: 'motogo24.cz', visitor_hash: 'y' }]).visitor_hash, 'y')
  assert.equal(pickFormVisitor(T, [{ ts: at(-50), host: 'motogo24.cz', visitor_hash: 'x' }]), null)
  // kdo načetl formulář pár vteřin před cizí rezervací, ji neudělal — bere se ten, kdo měl čas ho vyplnit
  const sec = (s) => new Date(Date.parse(T) + s * 1000).toISOString()
  assert.equal(pickFormVisitor(T, [{ ts: at(-6), host: 'motogo24.cz', visitor_hash: 'x' }, { ts: sec(-10), host: 'motogo24.cz', visitor_hash: 'reklama' }]).visitor_hash, 'x')
  assert.equal(pickFormVisitor(T, [{ ts: sec(-10), host: 'motogo24.cz', visitor_hash: 'jediny' }]).visitor_hash, 'jediny')
})

test('návrat z platební brány není zdroj návštěvy', () => {
  assert.deepEqual(sourceOf({ referrer_type: 'referral', referrer_domain: 'checkout.stripe.com' }), { zdroj: '', podle: '' })
  const day = [
    { ts: at(-20), path: '/', referrer_type: 'search', referrer_domain: 'www.google.com' },
    { ts: at(-3), path: '/rezervace', referrer_type: 'referral', referrer_domain: 'checkout.stripe.com' },
  ]
  assert.equal(sessionSource(day, T).zdroj, 'google')
})

test('zdroj dne: poslední příchod odjinud než napřímo před rezervací', () => {
  const s = sessionSource([
    { ts: at(-200), path: '/', referrer_type: 'search', referrer_domain: 'google.cz', user_agent: CHROME, device: 'desktop' },
    { ts: at(-199), path: '/katalog', referrer_type: 'internal', user_agent: CHROME },
    { ts: at(-40), path: '/rezervace', referrer_type: 'direct', user_agent: FB_UA, device: 'mobile' },
    { ts: at(-5), path: '/rezervace', referrer_type: 'direct', user_agent: CHROME },
    { ts: at(8), path: '/potvrzeni', referrer_type: 'referral', referrer_domain: 'checkout.stripe.com', user_agent: CHROME },
  ], T)
  assert.equal(s.zdroj, 'facebook'); assert.equal(s.prvni_zdroj, 'google'); assert.equal(s.vsechny_zdroje, 'google, facebook, primo')
  assert.equal(s.v_aplikaci, 'facebook'); assert.equal(s.prvni_stranka, '/'); assert.equal(s.stranek, 4); assert.equal(s.minut_od_prichodu, 200)
  assert.equal(sessionSource([{ ts: at(-3), path: '/rezervace', referrer_type: 'direct', user_agent: CHROME }], T).zdroj, 'primo')
  assert.equal(sessionSource([], T), null)
})

test('řádek rezervace nenese číslo rezervace ani zákazníka; souhrn počítá tržby jen ze zaplacených', () => {
  const b = { id: 'u-1', user_id: 'u-9', created_at: '2026-07-10T22:30:00Z', total_price: 5400, payment_status: 'paid', status: 'completed', booking_source: 'web', booking_kind: 'moto', start_date: '2026-07-12', end_date: '2026-07-14' }
  const r = bookingRow(b, { kind: 'jista', host: 'motogo24.cz' }, { zdroj: 'facebook', podle: 'prohlizec_v_aplikaci', stranek: 3 })
  assert.equal(r.den, '2026-07-11'); assert.equal(r.mesic, '2026-07'); assert.equal(r.dni, 3); assert.equal(r.zaplaceno, 1); assert.equal(r.zdroj, 'facebook')
  assert.ok(!JSON.stringify(r).includes('u-1') && !JSON.stringify(r).includes('u-9'))
  const app = bookingRow({ ...b, booking_source: 'app', payment_status: 'unpaid' }, null, null)
  assert.equal(app.zdroj, 'aplikace'); assert.equal(app.shoda, '')
  assert.equal(bookingRow(b, null, null).zdroj, 'nezjisteno'); assert.equal(bookingRow(b, null, null).shoda, 'zadna')
  const sum = summarize([r, { ...r, zaplaceno: 0 }, app])
  assert.deepEqual(sum.find((x) => x.zdroj === 'facebook'), { mesic: '2026-07', zdroj: 'facebook', rezervaci: 2, zaplacenych: 1, trzby: 5400 })
  assert.equal(pathFilter(CONF).split(',')[0], 'path.like.*potvrzeni')
})
