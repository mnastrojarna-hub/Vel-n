// Zakládání přímo v chatu za vypínači ai_chat_booking_* (2026-12-18): vypnuto = chování beze změny (jen předvyplněný
// formulář); zapnuto = nástroj + pravidla jen pro zapnutý druh. Výbava a předplatné jdou stejnou cestou jako web.
// deno-lint-ignore-file no-explicit-any
import { assert, assertEquals, assertStringIncludes } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { previewWebAgent } from '../ai-public-agent/preview.ts'
import { PUBLIC_TOOLS, publicTools } from '../ai-public-agent/tools-defs.ts'
import { FLAGS_OFF, loadChannelFlags } from '../_shared/agent-knowledge/channel.ts'
import { createGearRental, gearRefusal } from '../ai-public-agent/chat-create-gear.ts'
import { createSubscriptionOrder, subRefusal } from '../ai-public-agent/chat-create-sub.ts'

const BR = '11111111-1111-1111-1111-111111111111'
const BK = '22222222-2222-2222-2222-222222222222'
const names = (t: Array<{ name: string }>) => t.map((x) => x.name)
const CREATE = ['create_booking_request', 'create_gear_rental_request', 'create_subscription_order']

function fakeSb(rows: Array<{ key: string; enabled: boolean }>, rpcResult: any = null) {
  const calls: any[] = []
  const sb: any = {
    calls,
    from: (t: string) => ({
      select: () => ({
        in: () => Promise.resolve({ data: t === 'feature_flags' ? rows : [], error: null }),
        eq: () => ({ maybeSingle: () => Promise.resolve({ data: { value: {} }, error: null }) }),
      }),
      update: (v: any) => ({ eq: (_c: string, id: string) => { calls.push({ update: t, v, id }); return Promise.resolve({ error: null }) } }),
    }),
    rpc: (fn: string, p: any) => { calls.push({ rpc: fn, p }); return Promise.resolve({ data: rpcResult, error: null }) },
  }
  return sb
}

Deno.test('vypnuto (výchozí): žádný nástroj na zakládání, prompt bez pravidel zakládání', async () => {
  assertEquals(FLAGS_OFF.chatBooking, { moto: false, gear: false, subscription: false })
  assertEquals(publicTools(FLAGS_OFF), PUBLIC_TOOLS)
  assertEquals(publicTools(null), PUBLIC_TOOLS)
  const p = previewWebAgent()
  assert(!names(p.tools).some((n) => CREATE.includes(n)))
  assert(!p.systemText.includes('V CHATU JE ZAPNUT'))
  assertStringIncludes(p.systemText, '6. REZERVACI V CHATU NEZAKLÁDÁŠ')
  // chybějící řádky i řádky s enabled=false = vypnuto
  assertEquals((await loadChannelFlags(fakeSb([]), 'web')).chatBooking, { moto: false, gear: false, subscription: false })
  assertEquals((await loadChannelFlags(fakeSb([{ key: 'ai_chat_booking_gear', enabled: false }]), 'web')).chatBooking.gear, false)
})

Deno.test('vypínače se čtou jen pro web a každý zvlášť', async () => {
  const rows = [{ key: 'ai_chat_booking_moto', enabled: true }, { key: 'ai_chat_booking_subscription', enabled: true }]
  assertEquals((await loadChannelFlags(fakeSb(rows), 'web')).chatBooking, { moto: true, gear: false, subscription: true })
  assertEquals((await loadChannelFlags(fakeSb(rows), 'app')).chatBooking, { moto: false, gear: false, subscription: false })
  assertEquals((await loadChannelFlags(fakeSb(rows), 'app_ios')).chatBooking, { moto: false, gear: false, subscription: false })
})

Deno.test('zapnuto: nástroj i pravidla jen pro zapnutý druh', () => {
  const moto = previewWebAgent({ flags: { chatBooking: { moto: true } } })
  assertEquals(names(moto.tools).filter((n) => CREATE.includes(n)), ['create_booking_request'])
  assertStringIncludes(moto.systemText, 'ZAKLÁDÁNÍ REZERVACE MOTORKY V CHATU JE ZAPNUTÉ')
  assertStringIncludes(moto.systemText, 'M1. POVINNÝ CHECKLIST')
  assertStringIncludes(moto.systemText, 'M2. PO `create_booking_request`')
  assert(!moto.systemText.includes('ZAKLÁDÁNÍ VÝPŮJČKY JEN VÝBAVY V CHATU JE ZAPNUTÉ'))

  const gear = previewWebAgent({ flags: { chatBooking: { gear: true } } })
  assertEquals(names(gear.tools).filter((n) => CREATE.includes(n)), ['create_gear_rental_request'])
  assertStringIncludes(gear.systemText, 'ZAKLÁDÁNÍ VÝPŮJČKY JEN VÝBAVY V CHATU JE ZAPNUTÉ')
  // výbava ve Velínu vypnutá → pravidla zakládání se neukážou
  assert(!previewWebAgent({ flags: { chatBooking: { gear: true }, gear: { enabled: false } } }).systemText.includes('V CHATU JE ZAPNUTÉ'))

  // předplatné: pravidla jen když prodej na webu běží
  assert(!previewWebAgent({ flags: { chatBooking: { subscription: true } } }).systemText.includes('KOUPĚ PŘEDPLATNÉHO V CHATU JE ZAPNUTÁ'))
  const sub = previewWebAgent({ flags: { chatBooking: { subscription: true }, subscription: true }, subBlock: 'PŘEDPLATNÉ: běží' })
  assertStringIncludes(sub.systemText, 'KOUPĚ PŘEDPLATNÉHO V CHATU JE ZAPNUTÁ')
  assertEquals(names(sub.tools).filter((n) => CREATE.includes(n)), ['create_subscription_order'])
})

const GEAR_ARGS = {
  branch_id: BR, start_date: '2027-06-10', end_date: '2027-06-12', items: [{ key: 'helmet', size: 'L' }, { key: 'boots', size: 43 }],
  name: 'Jana Nováková', email: 'Jana@Example.com', phone: '774111222', street: 'Dlouhá 1', city: 'Jihlava', zip: '58601',
  password: 'tajne1234', consent_vop: true, consent_gdpr: true, customer_language: 'cs', promo_code: 'KOD1',
}

Deno.test('výbava: bez souhlasů / hesla / kusů se RPC vůbec nevolá', async () => {
  for (const bad of [{ consent_vop: false }, { consent_gdpr: undefined }, { password: 'kratke' }, { items: [] }, { branch_id: 'x' }, { end_date: '2027-06-01' }]) {
    const sb = fakeSb([])
    const r = await createGearRental(sb, { ...GEAR_ARGS, ...bad }, 'cs') as any
    assert(r.error, JSON.stringify(bad))
    assertEquals(sb.calls.length, 0)
  }
})

Deno.test('výbava: úspěch → stejné RPC jako web, cena ze serveru, tlačítko platby', async () => {
  const sb = fakeSb([], { success: true, booking_id: BK, booking_number: 'ABCD1234', total: 840, subtotal: 900, discount: 60, days: 3, per_day: 300, is_new_user: true, lines: [] })
  const r = await createGearRental(sb, { ...GEAR_ARGS, payment_method: 'qr' }, 'cs') as any
  assertEquals([r.success, r.amount_kc, r.payment_method, r.password_set], [true, 840, 'qr', true])
  assertStringIncludes(r.payment_url, `/pujceni-obleceni?resume=${BK}&flow=qr`)
  const call = sb.calls.find((c: any) => c.rpc === 'create_web_gear_booking').p
  assertEquals(call.p_items, [{ key: 'helmet', size: 'L' }, { key: 'boots', size: '43' }])
  assertEquals(call.p_customer.email, 'jana@example.com')
  assertEquals(call.p_consents, { vop: true, gdpr: true, marketing: false })
  assertEquals(call.p_codes, ['KOD1'])
  assert(!('p_price' in call) && !('p_total' in call))
  assert(sb.calls.some((c: any) => c.update === 'bookings' && c.v.created_via_ai === true && c.id === BK))
  // existující účet: heslo se nemění a agent to nesmí tvrdit
  const ex = await createGearRental(fakeSb([], { success: true, booking_id: BK, total: 300, is_new_user: false }), GEAR_ARGS, 'cs') as any
  assertEquals(ex.password_set, false)
  assertStringIncludes(ex.password_notice, 'NEZMĚNILO')
  assertStringIncludes(ex.payment_url, `resume=${BK}`)
  assert(!ex.payment_url.includes('flow=qr'))
})

Deno.test('výbava: odmítnutí serveru se nikdy nevydá za založenou výpůjčku', async () => {
  for (const code of ['out_of_stock', 'branch_closed', 'bad_code', 'email_exists', 'disabled', 'neznamy_kod']) {
    const r = await createGearRental(fakeSb([], { error: code }), GEAR_ARGS, 'cs') as any
    assert(!r.success && !r.payment_url, code)
    assertStringIncludes(r.error, 'NEBYLA vytvořena')
  }
  assertEquals(gearRefusal({ success: true, booking_id: BK }), null)
  assert(gearRefusal({ success: true }) !== null)
})

function fakeFetch(status: number, body: any) {
  const seen: any[] = []
  const fn = ((url: string, init: any) => { seen.push({ url, init }); return Promise.resolve(new Response(JSON.stringify(body), { status })) }) as unknown as typeof fetch
  return { fn, seen }
}
const ENV = { url: 'https://x.supabase.co', key: 'service' }
const SUB_ARGS = { plan: 'standard', billing: 'monthly', consent_contract: true, consent_terms: true, consent_monthly_card: true, customer_language: 'cs' }
const TOKEN = 'aaa.bbb.ccc'

Deno.test('předplatné: nepřihlášený → nic se nevolá, odkaz na formulář', async () => {
  const f = fakeFetch(200, { success: true })
  const r = await createSubscriptionOrder(SUB_ARGS, 'cs', ENV, null, f.fn) as any
  assertEquals(r.error, 'login_required')
  assertEquals(f.seen.length, 0)
  const expired = await createSubscriptionOrder(SUB_ARGS, 'cs', ENV, TOKEN, fakeFetch(401, { success: false, error: 'unauthenticated' }).fn) as any
  assertEquals(expired.error, 'login_required')
})

Deno.test('předplatné: bez souhlasů a s nepovolenou kombinací se nic nevolá', async () => {
  for (const bad of [{ consent_contract: false }, { consent_terms: undefined }, { consent_monthly_card: false }, { payment_method: 'bank' }, { plan: '' }, { billing: 'x' }]) {
    const f = fakeFetch(200, { success: true, checkout_url: 'https://pay' })
    const r = await createSubscriptionOrder({ ...SUB_ARGS, ...bad }, 'cs', ENV, TOKEN, f.fn) as any
    assert(r.error && !r.success, JSON.stringify(bad))
    assertEquals(f.seen.length, 0)
  }
})

Deno.test('předplatné: koupě jde pod přihlášením zákazníka stejnou cestou jako web', async () => {
  const f = fakeFetch(200, { success: true, number: 'P-1', plan_code: 'standard', first_amount: 1990, price_period: 1990, checkout_url: 'https://checkout.stripe.com/x' })
  const r = await createSubscriptionOrder({ ...SUB_ARGS, promo_code: 'KOD1' }, 'cs', ENV, TOKEN, f.fn) as any
  assertEquals([r.success, r.payment_url, r.first_amount_kc], [true, 'https://checkout.stripe.com/x', 1990])
  const { url, init } = f.seen[0]
  assertEquals(url, 'https://x.supabase.co/functions/v1/subscription-checkout')
  assertEquals(init.headers.Authorization, `Bearer ${TOKEN}`)
  assert(!JSON.stringify(init.headers).includes('service'))
  const body = JSON.parse(init.body)
  assertEquals([body.action, body.plan, body.billing, body.pay_method, body.source, body.codes], ['buy', 'standard', 'monthly', 'card', 'web', ['KOD1']])
  assertEquals(body.consents, { contract: true, terms: true, early_start: false, monthly_card: true })
  assert(!JSON.stringify(r).includes(TOKEN))

  const bank = await createSubscriptionOrder({ ...SUB_ARGS, billing: 'annual', payment_method: 'bank' }, 'cs', ENV, TOKEN,
    fakeFetch(200, { success: true, number: 'P-2', first_amount: 19900, confirm_url: 'https://motogo24.cz/potvrzeni?order_id=1&flow=qr', vs: '123', iban: 'CZ00', amount: 19900 }).fn) as any
  assertEquals([bank.payment_url, bank.bank_payment.variable_symbol, bank.bank_payment.amount_kc], ['https://motogo24.cz/potvrzeni?order_id=1&flow=qr', '123', 19900])

  const free = await createSubscriptionOrder({ ...SUB_ARGS, billing: 'annual' }, 'cs', ENV, TOKEN, fakeFetch(200, { success: true, free: true, activated: true }).fn) as any
  assertEquals([free.activated, free.payment_url], [true, undefined])
})

Deno.test('předplatné: odmítnutí serveru se nikdy nevydá za objednané', async () => {
  for (const code of ['sales_closed', 'already_subscribed', 'sold_out', 'bad_code', 'neznamy']) {
    const r = await createSubscriptionOrder(SUB_ARGS, 'cs', ENV, TOKEN, fakeFetch(409, { success: false, error: code }).fn) as any
    assert(!r.success && !r.payment_url, code)
    assertStringIncludes(r.error, 'NEBYLO objednáno')
  }
  assertEquals(subRefusal('underage').code, 'underage')
})
