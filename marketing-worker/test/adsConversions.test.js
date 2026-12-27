import test from 'node:test'
import assert from 'node:assert/strict'
import { toEvent, destination, verdict, ACTION_NAME, GOOGLE_KINDS } from '../src/ads/conversions.js'

const row = (b, extra = {}) => ({ booking_id: '11111111-2222-3333-4444-555555555555', click_kind: 'gclid', click_id: 'Cj0KCQiA-test_click_id_1234567890', attempts: 0,
  bookings: { payment_status: 'paid', total_price: 4578.5, created_at: '2027-04-03T10:15:30.123+02:00', is_test: false, ...b }, ...extra })

test('konverze: zaplacená rezervace jde Googlu s částkou, časem, číslem rezervace a souhlasem — bez osobních údajů', () => {
  assert.deepEqual(toEvent(row({})), { adIdentifiers: { gclid: 'Cj0KCQiA-test_click_id_1234567890' }, eventTimestamp: '2027-04-03T08:15:30Z',
    transactionId: '11111111-2222-3333-4444-555555555555', conversionValue: 4578.5, currency: 'CZK', eventSource: 'WEB',
    consent: { adUserData: 'CONSENT_GRANTED', adPersonalization: 'CONSENT_GRANTED' } })
  assert.deepEqual(toEvent(row({}, { click_kind: 'wbraid' })).adIdentifiers, { wbraid: 'Cj0KCQiA-test_click_id_1234567890' })
  assert.match(ACTION_NAME, /zaplacená rezervace/)
})

test('konverze: nezaplacená, zkušební ani nulová rezervace se nehlásí', () => {
  for (const b of [{ payment_status: 'unpaid' }, { payment_status: 'refunded' }, { is_test: true }, { total_price: 0 }]) assert.equal(toEvent(row(b)), null)
  assert.ok(toEvent(row({ payment_status: 'partial_refund' })))
  assert.equal(toEvent({ booking_id: 'x', click_kind: 'gclid', click_id: 'y' }), null)
})

test('konverze: cíl nahrání = účet + číslo akce; nadřazený účet jen když se liší', () => {
  assert.deepEqual(destination({ customer_id: '123-456-7890' }, 55), { operatingAccount: { accountType: 'GOOGLE_ADS', accountId: '1234567890' }, productDestinationId: '55' })
  assert.equal(destination({ customer_id: '1234567890', login_customer_id: '1234567890' }, 55).loginAccount, undefined)
  assert.deepEqual(destination({ customer_id: '1234567890', login_customer_id: '999-000-1111' }, 55).loginAccount, { accountType: 'GOOGLE_ADS', accountId: '9990001111' })
})

test('konverze: výsledek nahrání — přijato, zpracovává se, zkusit znovu, odmítnuto', () => {
  const now = Date.parse('2027-04-10T12:00:00Z'), fresh = '2027-04-10T06:00:00Z', old = '2027-04-05T06:00:00Z'
  const st = (requestStatus, reason) => ({ requestStatusPerDestination: [{ requestStatus, ...(reason ? { errorInfo: { errorCounts: [{ recordCount: '1', reason }] } } : {}) }] })
  assert.deepEqual(verdict(st('SUCCESS'), fresh, now), { state: 'accepted' })
  assert.deepEqual(verdict(st('FAILED', 'PROCESSING_ERROR_REASON_DUPLICATE_TRANSACTION_ID'), fresh, now), { state: 'accepted' })
  assert.deepEqual(verdict(st('PROCESSING'), fresh, now), { state: 'processing' })
  assert.deepEqual(verdict({}, fresh, now), { state: 'processing' })
  assert.deepEqual(verdict(st('PROCESSING'), old, now), { state: 'retry', reason: 'bez odpovědi' })
  assert.deepEqual(verdict(st('FAILED', 'PROCESSING_ERROR_REASON_TOO_RECENT_CLICK'), fresh, now), { state: 'retry', reason: 'TOO_RECENT_CLICK' })
  assert.deepEqual(verdict(st('FAILED'), fresh, now), { state: 'retry', reason: 'FAILED' })
  assert.deepEqual(verdict(st('FAILED', 'PROCESSING_ERROR_REASON_EXPIRED_CLICK'), fresh, now), { state: 'rejected', reason: 'EXPIRED_CLICK' })
})

test('klik z jiné sítě než Google se Googlu nikdy neposílá', () => {
  const paid = { payment_status: 'paid', total_price: 2500, created_at: '2027-04-01T10:00:00Z', is_test: false }
  for (const k of GOOGLE_KINDS) assert.ok(toEvent({ booking_id: 'b', click_kind: k, click_id: 'x'.repeat(30), bookings: paid }))
  assert.equal(toEvent({ booking_id: 'b', click_kind: 'fbclid', click_id: 'x'.repeat(30), bookings: paid }), null)
  assert.equal(toEvent({ booking_id: 'b', click_id: 'x'.repeat(30), bookings: paid }), null)
})
