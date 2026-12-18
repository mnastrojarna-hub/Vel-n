// ===== _tests/ai_agents_live_tools_test.ts =====
// AI agenti (2026-12-17): živé nástroje nad falešnou DB — čísla a stavy jdou z dat (změna dat = změna odpovědi),
// vypnuté přepínače = žádný prodej a žádné ceny, chybějící RPC / tabulka / sloupec = neutrální odpověď.
import { assert, assertEquals, assertStringIncludes } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { FakeDb } from './fake-supabase.ts'
import { appChannel, loadChannelFlags, WEB_CHANNEL } from '../_shared/agent-knowledge/channel.ts'
import { KNOWLEDGE_TOPICS, liveToolDefs } from '../_shared/agent-knowledge/live-tools.ts'
import { execLiveTool } from '../_shared/agent-knowledge/live-tools-exec.ts'
import { subPurchaseCodes } from '../_shared/agent-knowledge/topic-subscription-codes.ts'
import { subCompanyInvoice } from '../_shared/agent-knowledge/topic-subscription-company.ts'
import { bankHereCs, bankKindsOf, bankTransferFor, codesOf, companyKindsOf, deadlinesOf } from '../_shared/agent-knowledge/payment-facts.ts'
import { paymentsTopicCs } from '../_shared/agent-knowledge/topic-payments.ts'
import { ownerFactsCs } from '../_shared/agent-knowledge/owner-facts.ts'
import { agentMsg } from '../_shared/agent-knowledge/agent-messages.ts'
import { subscriptionPromptBlock } from '../_shared/subscription/public-info.ts'
import { staleHits } from './ai-agents-helpers.ts'

type Row = Record<string, unknown>
const ANDROID = appChannel({ platform: 'android', app_version: '5.0.5' })
const IOS = appChannel({ platform: 'ios', app_version: '5.0.5' })
const plan = (over: Row = {}): Row => ({ code: 'standard', name: 'STANDARD', monthly_price: 4990, monthly_total: 59880, annual_price: 55090, annual_saving: 4790,
  max_rental_days: 5, pause_days: 7, max_future_bookings: 2, staffed_branches: true, delivery_km_rate: 20, delivery_base_fee: 500, sold_out: false, ...over })
const offer = (over: Row = {}): Row => ({ sales_open: true, currency: 'CZK', period_months: 12, annual_discount_pct: 8, withdrawal_days: 14, cz_only: true, plans: [plan()], ...over })
const flagsDb = (keys: string[], tables: Record<string, Row[]> = {}) => new FakeDb({ feature_flags: keys.map((key) => ({ key, enabled: true })), app_settings: [], ...tables })
const web = (sb: FakeDb, extra: Row = {}) => ({ sb, ch: WEB_CHANNEL, lang: 'cs', ...extra })

Deno.test('živé nástroje: přepínače kanálu — iPhone potřebuje oba, chybějící řádek = vypnuto, výbava výchozí zapnutá', async () => {
  const none = await loadChannelFlags(new FakeDb({}), 'web')
  assertEquals([none.subscription, none.crypto, none.eshop, none.gear.enabled, none.gear.selfService, none.gear.appVisible], [false, false, true, true, false, false])
  const db = flagsDb(['subscription_app', 'crypto_payments_app', 'crypto_payments_app_ios'],
    { app_settings: [{ key: 'gear_rental', value: { enabled: false, app_visible: true, self_service_enabled: true } }] })
  const a = await loadChannelFlags(db, 'app'), i = await loadChannelFlags(db, 'app_ios'), w = await loadChannelFlags(db, 'web')
  assertEquals([a.subscription, i.subscription, w.subscription], [true, false, false])
  assertEquals([a.crypto, i.crypto, w.crypto], [true, true, false])
  assertEquals(a.gear, { enabled: false, appVisible: true, selfService: true })
  // rozbitý klient nevyhodí
  assertEquals((await loadChannelFlags({ from() { throw new Error('down') } }, 'app')).loaded, false)
})

Deno.test('živé nástroje: předplatné — bez SQL / vypnutý prodej žádné ceny; zapnuto = čísla z dat', async () => {
  const noSql = new FakeDb({})
  for (const ctx of [web(noSql), { sb: noSql, ch: ANDROID, lang: 'cs' }]) {
    const r = await execLiveTool('get_subscription_info', {}, ctx) as Row
    assertEquals(r.sales_open, false)
    assert(!('plans' in r) && !JSON.stringify(r).includes('4990'))
    assertStringIncludes(String(r.instruction), 'Předplatné teď v nabídce nemáme.')
    assert(!String(r.instruction).includes('připravujeme ho'), 'vypnuté = mlčet, žádné „připravujeme“')
    assert(!(r.links as Row).offer, 'odkaz na nabídku při vypnutém prodeji')
  }
  assertEquals(await subscriptionPromptBlock(noSql, 'web'), '')
  const closed = new FakeDb({}); closed.rpcs.get_subscription_offer = () => ({ data: offer({ sales_open: false }), error: null })
  assertEquals((await execLiveTool('get_subscription_info', {}, web(closed)) as Row).sales_open, false)
  assertEquals(await subscriptionPromptBlock(closed, 'web'), '')

  const open = new FakeDb({})
  let current = offer()
  open.rpcs.get_subscription_offer = (a) => ({ data: { ...current, _src: a.p_source }, error: null })
  const r1 = await execLiveTool('get_subscription_info', {}, web(open)) as Row
  const p1 = (r1.plans as Row[])[0]
  assertEquals([r1.sales_open, p1.monthly_price, p1.max_upcoming_bookings_at_once, p1.pause_days, r1.withdrawal_days], [true, 4990, 2, 7, 14])
  assert(!('max_future_bookings' in p1) && !('late_cancel_hours' in r1) && !('dunning' in r1), 'pole, která server nevrátil, se nedomýšlejí')
  assertStringIncludes(String((r1.links as Row).offer), '/predplatne')
  // změna ve Velínu → jiná odpověď, bez nasazení
  current = offer({ plans: [plan({ monthly_price: 6100, max_future_bookings: 4 })], late_cancel_hours: 36, self_service_delivery: true, renewal_notice_days: [30, 7] })
  open.rpcs._sub_cfg = () => ({ data: { dunning: { reminder_days: [0, 5], suspend_day: 21, final_notice_day: 40, accelerate_day: 50, accelerated_due_days: 10, cancel_booking_hours_before: 12 } }, error: null })
  const r2 = await execLiveTool('get_subscription_info', {}, { sb: open, ch: IOS, lang: 'cs' }) as Row
  assertEquals([(r2.plans as Row[])[0].monthly_price, (r2.plans as Row[])[0].max_upcoming_bookings_at_once, r2.late_cancel_hours, r2.self_service_delivery], [6100, 4, 36, true])
  assertEquals((r2.dunning as Row).suspend_day, 21)
  assertEquals(open.calls.filter((c) => c.fn === 'get_subscription_offer').map((c) => (c.data as Row).p_source), ['web', 'app_ios'])
  const block = await subscriptionPromptBlock(open, 'web')
  assertStringIncludes(block, '6 100 Kč měsíčně')
  assertStringIncludes(block, 'Maximální počet nadcházejících rezervací najednou: 4')
  assertEquals(staleHits(block + JSON.stringify(r2)), [])
})

Deno.test('živé nástroje: platby — krypto jen s RPC i přepínačem, mince z dat; převod jen na webu', async () => {
  const off = await execLiveTool('get_payment_options', {}, web(new FakeDb({}))) as Row
  assertEquals((off.crypto as Row).enabled, false)
  assertStringIncludes(String((off.crypto as Row).note), 'sám ji NIKDY nezmiňuj')
  assertStringIncludes(String((off.crypto as Row).note), 'kryptoměnou teď platit nejde')
  const bank = (r: Row) => (r.methods as Row[]).find((m) => m.method === 'bank_transfer_qr') as Row
  assertEquals(bank(off).available, true)
  assertStringIncludes(String(bank(off).note), 'automaticky')
  // RPC říká „ano“ (service role = tichý režim), ale přepínač kanálu je vypnutý → vypnuto
  const noFlag = new FakeDb({ feature_flags: [], app_settings: [] })
  noFlag.rpcs.get_crypto_payment_options = () => ({ data: { enabled: true, assets: [{ asset: 'BTC', min_confirmations: 2 }], min_czk: 200 }, error: null })
  assertEquals(((await execLiveTool('get_payment_options', {}, web(noFlag)) as Row).crypto as Row).enabled, false)
  const on = flagsDb(['crypto_payments_web'])
  on.rpcs.get_crypto_payment_options = () => ({ data: { enabled: true, assets: [{ asset: 'LTC', min_confirmations: 6, address: 'NESMI_VEN' }], min_czk: 350, quote_minutes_booking: 20 }, error: null })
  const r = await execLiveTool('get_payment_options', {}, web(on)) as Row
  assertEquals(r.crypto, { enabled: true, assets: [{ asset: 'LTC', min_confirmations: 6 }], min_czk: 350, quote_minutes_booking: 20, quote_minutes_other: undefined, note: (r.crypto as Row).note })
  assert(!JSON.stringify(r).includes('NESMI_VEN'), 'adresa peněženky nesmí do odpovědi')
  // aplikace: převod ne, na iPhonu Apple Pay; krypto v app zapnuté jen pro app, ne pro iPhone
  const app = flagsDb(['crypto_payments_app']); app.rpcs.get_crypto_payment_options = on.rpcs.get_crypto_payment_options
  const ra = await execLiveTool('get_payment_options', {}, { sb: app, ch: ANDROID, lang: 'cs' }) as Row
  const ri = await execLiveTool('get_payment_options', {}, { sb: app, ch: IOS, lang: 'cs' }) as Row
  assertEquals([bank(ra).available, (ra.crypto as Row).enabled, (ri.crypto as Row).enabled], [false, true, false])
  assert((ri.methods as Row[]).some((m) => m.method === 'apple_pay') && (ra.methods as Row[]).some((m) => m.method === 'google_pay'))
})

Deno.test('živé nástroje: kalendář poboček jen z branch_closures; bez tabulky nic netvrdí', async () => {
  const db = new FakeDb({ branches: [{ id: 'b1', name: 'Mezná', type: 'obslužná' }], branch_closures: [] })
  const empty = await execLiveTool('get_branch_calendar', {}, web(db)) as Row
  assertEquals(empty.closures, [])
  assertStringIncludes(String(empty.note), 'celoročně')
  assertStringIncludes(String(empty.winter_advice), 'Chorvatsk')
  db.tables.branch_closures.push({ branch_id: 'b1', closed_from: '2099-01-10', closed_to: '2099-01-20' }, { branch_id: 'b1', closed_from: '2001-01-01', closed_to: '2001-02-01' })
  const one = await execLiveTool('get_branch_calendar', {}, web(db)) as Row
  assertEquals(one.closures, [{ branch_id: 'b1', branch: 'Mezná', closed_from: '2099-01-10', closed_to: '2099-01-20' }])
  assertStringIncludes(String(one.note), 'JEN v uvedených obdobích')
  db.missingCols.add('closed_from')
  const broken = await execLiveTool('get_branch_calendar', {}, web(db)) as Row
  assertEquals([broken.available, broken.closures], [false, undefined])
  assertEquals(staleHits(JSON.stringify([empty, one, broken])), [])
})

Deno.test('živé nástroje: get_knowledge — všechna témata, živý stav přepínačů a provozovatel z dat, bez zastaralých vět', async () => {
  const db = flagsDb([], { app_settings: [{ key: 'company_info', value: { name: 'Zkušební s.r.o.', ico: '99887766', address: 'Zkušební 1, Praha', vat_payer: true } }] })
  assertEquals((await execLiveTool('get_knowledge', { topic: 'nesmysl' }, web(db)) as Row).error, 'unknown_topic')
  const texts: Record<string, string> = {}
  for (const ch of [WEB_CHANNEL, ANDROID, IOS]) {
    for (const topic of KNOWLEDGE_TOPICS) {
      const r = await execLiveTool('get_knowledge', { topic }, { sb: db, ch, lang: 'cs' }) as Row
      assert(typeof r.text === 'string' && (r.text as string).length > 300, `téma ${topic} (${ch.source}) je prázdné`)
      assertEquals(staleHits(String(r.text)), [], `zastaralé formulace: ${topic} (${ch.source})`)
      texts[`${ch.source}:${topic}`] = String(r.text)
    }
  }
  assertStringIncludes(texts['web:operator'], 'Zkušební s.r.o.')
  assertStringIncludes(texts['web:operator'], 'ANO — plátce DPH')
  assertStringIncludes(texts['web:subscription'], 'PRODEJ PŘEDPLATNÉHO JE V TOMTO KANÁLU TEĎ VYPNUTÝ')
  assertStringIncludes(texts['web:subscription'], 'maximální počet nadcházejících rezervací najednou')
  assertStringIncludes(texts['web:gear_rental'], 'samoobslužná pobočka VYPNUTÁ')
  assertStringIncludes(texts['web:payments'], 'variabilní')
  assertStringIncludes(texts['app:swap_sos'], 'ýměn')
  // zapnutí ve Velínu se projeví bez nasazení
  db.tables.feature_flags.push({ key: 'subscription_web', enabled: true })
  db.tables.app_settings.push({ key: 'gear_rental', value: { self_service_enabled: true } })
  db.rpcs.get_subscription_offer = () => ({ data: offer({ self_service_delivery: true }), error: null })
  const sub = await execLiveTool('get_knowledge', { topic: 'subscription' }, web(db)) as Row
  assertStringIncludes(String(sub.text), 'PRODEJ V TOMTO KANÁLU BĚŽÍ')
  assert(!String(sub.text).includes('TEĎ VYPNUTÝ'))
  assertStringIncludes(String((await execLiveTool('get_knowledge', { topic: 'gear_rental' }, web(db)) as Row).text), 'samoobslužná pobočka ZAPNUTÁ')
})

Deno.test('živé nástroje: rezervace — jen vlastní / ověřená; VS a částky jen po plném ověření; nikdy adresa ani token', async () => {
  const B1 = '11111111-1111-4111-8111-aaaaaaaa0001', B2 = '22222222-2222-4222-8222-bbbbbbbb0002'
  const db = new FakeDb({
    bookings: [
      { id: B1, user_id: 'u1', status: 'pending', payment_status: 'unpaid', total_price: 3200, pay_channel: 'qr', payment_vs: '2600000123', qr_requested_at: '2099-01-01T10:00:00Z', created_at: '2026-12-01' },
      { id: B2, user_id: 'u2', status: 'reserved', payment_status: 'paid', total_price: 9900, pay_channel: 'card', payment_vs: '2600000999', created_at: '2026-12-02' },
    ],
    crypto_payment_requests: [{ booking_id: B1, kind: 'booking', asset: 'BTC', status: 'detected', amount_czk: 3200, amount_crypto: '0.0012', address: 'bc1-NESMI-VEN', created_at: '2026-12-03' }],
    crypto_refunds: [{ booking_id: B1, status: 'awaiting_address', asset: 'BTC', amount_czk: 500, token: 'TOKEN-NESMI-VEN', created_at: '2026-12-04' }],
    app_settings: [],
  })
  db.rpcs.get_booking_cancel_terms = (a) => ({ data: { success: true, refund_pct: 50, refund_amount: 1600, free_cancel: false, reason: 'band', status: 'pending', cancellable: true, _b: a.p_booking_id }, error: null })
  const app = { sb: db, ch: ANDROID, lang: 'cs', userSb: db, userId: 'u1' }
  // cizí rezervace: nic
  for (const name of ['get_cancel_terms', 'get_booking_payment_state', 'get_gear_add_options']) {
    const r = await execLiveTool(name, { booking_id: B2 }, app) as Row
    assertEquals(r.verified, false, name)
    assert(!JSON.stringify(r).includes('9900') && !JSON.stringify(r).includes('2600000999'))
  }
  // vlastní rezervace (UUID i krátké číslo)
  const ct = await execLiveTool('get_cancel_terms', { booking_id: '#AAAA0001' }, app) as Row
  assertEquals([ct.verified, ct.refund_pct, ct.refund_amount_czk, ct.cancellable], [true, 50, 1600, true])
  db.rpcs.get_booking_cancel_terms = () => ({ data: { success: true, refund_pct: 100, refund_amount: 3200, free_cancel: true, reason: 'subscriber', status: 'reserved', cancellable: true }, error: null })
  const ct2 = await execLiveTool('get_cancel_terms', { booking_id: B1 }, app) as Row
  assertEquals([ct2.refund_pct, ct2.free_cancel], [100, true])
  assertStringIncludes(String(ct2.note), 'předplatitel')
  const ps = await execLiveTool('get_booking_payment_state', { booking_id: B1 }, app) as Row
  assertEquals([ps.paid, ps.pay_channel, (ps.bank_transfer as Row).variable_symbol, (ps.bank_transfer as Row).expires_at, ps.total_price_czk], [false, 'qr', '2600000123', '2099-01-01T14:00:00.000Z', 3200])
  assertEquals([(ps.crypto_payment as Row).status, (ps.crypto_refund as Row).status], ['detected', 'awaiting_address'])
  const dump = JSON.stringify(ps)
  assert(!dump.includes('NESMI') && !dump.includes('"address"') && !dump.includes('"token"'), 'adresa / token v odpovědi')
  // web: jen číslo rezervace = stav bez částek a bez VS; plné ověření = s nimi; neověřeno = nic
  const light = await execLiveTool('get_booking_payment_state', { booking_id: B1 }, web(db, { resolveBooking: () => Promise.resolve({ id: B1, full: false }) })) as Row
  assertEquals([light.verification, light.payment_status, light.total_price_czk, (light.bank_transfer as Row).variable_symbol, (light.crypto_payment as Row).amount_czk], ['booking_number_only', 'unpaid', undefined, undefined, undefined])
  assertEquals((await execLiveTool('get_cancel_terms', { booking_id: B1 }, web(db, { resolveBooking: () => Promise.resolve({ id: B1, full: false }) })) as Row).needs_full_verification, true)
  assertEquals((await execLiveTool('get_booking_payment_state', { booking_id: B1 }, web(db, { resolveBooking: () => Promise.resolve({ error: 'not_found' }) })) as Row).verified, false)
  assertEquals((await execLiveTool('get_booking_payment_state', { booking_id: B1 }, web(db)) as Row).verified, false, 'web bez ověření volajícím agentem')
  // SQL plateb ještě není: sloupce chybí → stav ze základních sloupců, bez pádu
  db.missingCols.add('pay_channel'); db.missingCols.add('payment_vs')
  const old = await execLiveTool('get_booking_payment_state', { booking_id: B1 }, app) as Row
  assertEquals([old.verified, old.payment_status, old.bank_transfer], [true, 'unpaid', undefined])
})

Deno.test('živé nástroje: seznam nástrojů podle kanálu; cizí název vrací undefined; pád klienta = neutrální odpověď', async () => {
  const webNames = liveToolDefs('web').map((t) => t.name), appNames = liveToolDefs('app').map((t) => t.name)
  for (const n of ['get_my_subscription', 'check_subscription_booking', 'get_gear_add_options']) assert(appNames.includes(n) && !webNames.includes(n), n)
  for (const n of ['get_knowledge', 'get_subscription_info', 'get_payment_options', 'get_branch_calendar', 'get_cancel_terms', 'get_booking_payment_state']) assert(webNames.includes(n) && appNames.includes(n), n)
  assertEquals(await execLiveTool('search_motorcycles', {}, web(new FakeDb({}))), undefined)
  // bez JWT zákazníka (agent zpráv ve Velínu) se nic neověřuje jeho jménem
  assertEquals((await execLiveTool('check_subscription_booking', { moto_id: 'x' }, { sb: new FakeDb({}), ch: ANDROID, lang: 'cs' }) as Row).available, false)
  const boom = { from() { throw new Error('db down') }, rpc() { throw new Error('db down') } }
  for (const n of [...appNames]) {
    const r = await execLiveTool(n, { topic: 'payments', booking_id: 'x' }, { sb: boom, ch: ANDROID, lang: 'cs', userSb: boom, userId: 'u1' })
    assert(r && typeof r === 'object', `${n} má vrátit objekt i při pádu DB`)
  }
})

Deno.test('živé nástroje: kódy při koupi předplatného jen když je ohlásí server; smlouva, vozík a zima podle majitele', async () => {
  assertEquals(subPurchaseCodes(null), { supported: false, vouchers: false })
  assertEquals(subPurchaseCodes(offer()), { supported: false, vouchers: false })
  assertEquals(subPurchaseCodes(offer({ purchase_codes: true })), { supported: true, vouchers: true })
  assertEquals(subPurchaseCodes(offer({ discount_codes: true })), { supported: true, vouchers: true }) // klíč ze SQL 20261218e
  assertEquals(subPurchaseCodes(offer({ discount_codes: { enabled: true, gift_vouchers: false } })), { supported: true, vouchers: false })
  assertEquals(subPurchaseCodes(offer({ purchase_codes: { enabled: false } })), { supported: false, vouchers: false })

  const db = new FakeDb({})
  let current = offer()
  db.rpcs.get_subscription_offer = () => ({ data: current, error: null })
  const off = await execLiveTool('get_subscription_info', {}, web(db)) as Row
  assertEquals((off.purchase_discount_codes as Row).supported, false)
  const tOff = String((await execLiveTool('get_knowledge', { topic: 'subscription' }, web(db)) as Row).text)
  assertStringIncludes(tOff, 'teď slevový kód ani poukaz uplatnit nejde')
  assert(!tOff.includes('KROMĚ kódů ze Slevomatu'), 'mechanika slevy se netvrdí, dokud ji server nehlásí')
  current = offer({ purchase_codes: true })
  const on = await execLiveTool('get_subscription_info', {}, web(db)) as Row
  assertEquals([(on.purchase_discount_codes as Row).supported, (on.purchase_discount_codes as Row).gift_vouchers], [true, true])
  const tOn = String((await execLiveTool('get_knowledge', { topic: 'subscription' }, web(db)) as Row).text)
  for (const frag of ['KROMĚ kódů ze Slevomatu', 'JEN prvního období', 'navíc k roční slevě', 'obnovení na další období je už za plnou cenu', 'na doplatek vyššího tarifu se sleva nepřenáší',
    'číslo řidičského průkazu', 'STEJNÝCH podmínek jako u běžné rezervace', 'je v ceně, ale jen na obslužné pobočce', 'KALENDÁŘNÍ DNY', 'koupit jde i před jeho získáním', 'procentní nejvýš jeden', 'smlouva žádnou sezónu neuvádí', 'renewal_charge_days_before']) assertStringIncludes(tOn, frag)
  assertEquals(staleHits(tOff + tOn), [])
})

Deno.test('živé nástroje: faktura na firmu u předplatného jen když ji ohlásí server (pracovní klíč company_invoice)', async () => {
  assertEquals([subCompanyInvoice(null), subCompanyInvoice(offer()), subCompanyInvoice(offer({ company_invoice: false }))], [false, false, false])
  assertEquals([subCompanyInvoice(offer({ company_invoice: true })), subCompanyInvoice(offer({ company_invoice: { enabled: true } })), subCompanyInvoice(offer({ company_details: { supported: true } }))], [true, true, true])
  const db = new FakeDb({})
  let current = offer()
  db.rpcs.get_subscription_offer = () => ({ data: current, error: null })
  const off = await execLiveTool('get_subscription_info', {}, web(db)) as Row
  assertEquals((off.company_invoice as Row).supported, false)
  assertStringIncludes(String((off.company_invoice as Row).note), 'zařídí obsluha')
  const tOff = String((await execLiveTool('get_knowledge', { topic: 'subscription' }, web(db)) as Row).text)
  assertStringIncludes(tOff, 'Fakturu na firmu k předplatnému zařídí obsluha')
  assert(!tOff.includes('server ji TEĎ hlásí jako možnou'))
  current = offer({ company_invoice: true })
  const on = await execLiveTool('get_subscription_info', {}, web(db)) as Row
  assertEquals((on.company_invoice as Row).supported, true)
  const tOn = String((await execLiveTool('get_knowledge', { topic: 'subscription' }, web(db)) as Row).text)
  assertStringIncludes(tOn, 'Při koupi předplatného jde zadat firemní údaje')
  for (const x of [tOff, tOn]) assertStringIncludes(x, 'předplatitel ale v žebříčku je jako ostatní')
})

Deno.test('živé nástroje: převod — dostupnost a lhůty z jednoho místa (dnes web ano, aplikace ne); údaj serveru má přednost', async () => {
  const and = appChannel({ platform: 'android', app_version: '5.0.5' })
  assertEquals([bankTransferFor(WEB_CHANNEL).available, bankTransferFor(and).available, bankTransferFor(WEB_CHANNEL).bookingHours], [true, false, 4])
  const srv = bankTransferFor(and, { bank_transfer: { enabled: true, booking_hours: 3 } })
  assertEquals([srv.available, srv.bookingHours, srv.changeMinutes, srv.fromServer], [true, 3, 60, true])
  assertStringIncludes(bankHereCs(and), 'teď NENABÍZÍ')
  assertStringIncludes(bankHereCs(and, srv), 'NABÍZÍ — potvrzení samo')
  const db = new FakeDb({})
  const bank = (r: Row) => (r.methods as Row[]).find((m) => m.method === 'bank_transfer_qr') as Row
  const a = bank(await execLiveTool('get_payment_options', {}, { sb: db as never, ch: and, lang: 'cs' } as never) as Row)
  assertEquals([a.available, a.available_on_web, (a.deadlines_on_web as Row).booking_hours], [false, true, 4])
  const w = bank(await execLiveTool('get_payment_options', {}, web(db)) as Row)
  assertEquals([w.available, (w.deadlines as Row).booking_hours, (w.deadlines as Row).booking_change_minutes, (w.deadlines as Row).shop_order_days], [true, 4, 60, 7])
  // texty agentů dostupnost ani lhůtu netvrdí natvrdo mimo tento zdroj
  const pay = String((await execLiveTool('get_knowledge', { topic: 'payments' }, { sb: db as never, ch: and, lang: 'cs' } as never) as Row).text)
  assertStringIncludes(pay, 'tento kanál teď NENABÍZÍ')
  assert(!/QR \/ převod v aplikaci NENÍ|\(jen web\)/.test(pay))
})

Deno.test('živé nástroje: telefon — SOS nonstop, běžné dotazy denně 8:00–17:00 (jedno místo, všechny jazyky)', () => {
  const facts = ownerFactsCs('+420 774 256 271')
  assertStringIncludes(facts, 'NONSTOP (24/7)')
  assertStringIncludes(facts, 'denně 8:00–17:00 (včetně sobot a nedělí)')
  assertEquals(staleHits(facts), [])
  for (const lang of ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk']) {
    for (const key of ['disabled', 'appDisabled'] as const) {
      const m = agentMsg(lang, key)
      assert(!m.includes('{') && /8(:00|h)–17/.test(m), `${lang}/${key}: ${m}`)
      assertEquals(staleHits(m), [])
    }
  }
})

Deno.test('živé nástroje: převod — odpověď get_payment_capabilities (SQL 20261219a): jednotná lhůta a převod v appce', () => {
  const and = appChannel({ platform: 'android', app_version: '5.0.6' })
  const caps = (enabled: boolean) => ({ hold: { unified: true, booking_minutes: 180, change_minutes: 180, order_minutes: 180 },
    bank_transfer: { enabled, booking: enabled } })
  const on = bankTransferFor(and, caps(true)), off = bankTransferFor(and, caps(false)), web = bankTransferFor(WEB_CHANNEL, caps(true))
  assertEquals([on.available, off.available, web.available, on.unified, on.bookingMinutes, on.orderMinutes], [true, false, true, true, 180, 180])
  const d = deadlinesOf(on)
  assertEquals([d.booking, d.booking_change, d.shop_voucher_subscription, d.booking_hours], ['3 hodiny', '3 hodiny', '3 hodiny', 3])
  assertEquals(deadlinesOf(bankTransferFor(WEB_CHANNEL)).shop_voucher_subscription, '7 dní')
})

Deno.test('platby: druhy převodu, firma a kódy ze serveru; bez RPC dnešní stav', () => {
  const app = appChannel({ platform: 'android', app_version: '5.0.6' })
  const off = bankTransferFor(app)
  assertEquals(bankKindsOf(off, app), [])
  assertEquals(companyKindsOf(off, app), ['gear'])
  assertEquals(codesOf(off), null)
  assertEquals(bankKindsOf(bankTransferFor(WEB_CHANNEL), WEB_CHANNEL).includes('shop'), true)
  const caps = { hold: { unified: true, booking_minutes: 180, change_minutes: 180, order_minutes: 180 },
    bank_transfer: { enabled: true, booking: true, gear: true, shop: true, subscription_annual: true, subscription_payment: false },
    company_invoice: { booking: true, gear: true, subscription: true, shop: false }, codes: { voucher_order: { promo: true, voucher: false } } }
  const on = { ...bankTransferFor(app, caps), caps }
  assertEquals(bankKindsOf(on, app), ['booking', 'gear', 'shop', 'subscription_annual'])
  assertEquals(companyKindsOf(on, app), ['booking', 'gear', 'subscription'])
  assertEquals((codesOf(on)!.voucher_order as Record<string, unknown>).voucher, false)
  assertStringIncludes(paymentsTopicCs(app, false, on), 'V TOMTO kanálu jen u: rezervace motorky, výpůjčka výbavy, objednávka e-shopu, roční předplatné')
  assertStringIncludes(paymentsTopicCs(app, false), 'nikde — převodem se platí na webu')
  assertEquals(bankKindsOf({ ...on, caps: { ...caps, bank_transfer: { enabled: false, booking: true } } }, app), [])
})
