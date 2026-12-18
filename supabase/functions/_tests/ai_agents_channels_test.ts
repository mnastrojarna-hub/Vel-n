// ===== _tests/ai_agents_channels_test.ts =====
// AI agenti (2026-12-17): nástroje přes vstupní body jednotlivých agentů — aplikace (executeTool), agent zpráv ve
// Velínu (stejné nástroje bez JWT zákazníka, prompt se stejnými pravidly) a nabídka výpůjčky výbavy (samoobslužná
// pobočka jen po zapnutí ve Velínu, slevové kódy do kalkulace serveru).
import { assert, assertEquals, assertStringIncludes } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { FakeDb } from './fake-supabase.ts'
import { staleHits } from './ai-agents-helpers.ts'
import { executeTool } from '../ai-moto-agent/tools-executor.ts'
import { AGENT_TOOLS, executeAgentTool } from '../ai-customer-messages-suggest/admin-tools.ts'
import { buildSystem } from '../ai-customer-messages-suggest/prompt.ts'
import { appChannel } from '../_shared/agent-knowledge/channel.ts'
import { getGearRentalOffer } from '../_shared/agent-knowledge/gear-offer.ts'
import { SELF_SERVICE_TITLE } from '../_shared/agent-knowledge/topic-self-service.ts'

type Row = Record<string, unknown>
// deno-lint-ignore no-explicit-any
const any = (v: unknown) => v as any

Deno.test('aplikace: executeTool vede živé nástroje s kanálem a JWT zákazníka', async () => {
  const admin = new FakeDb({ feature_flags: [], app_settings: [] })
  const user = new FakeDb({})
  user.rpcs.get_my_subscription = (a) => ({ data: { has_subscription: true, plan_name: 'PREMIUM', paid_until: '2027-03-01', _src: a.p_source }, error: null })
  user.rpcs.subscription_check_booking = () => ({ data: { ok: false, code: 'sub_pause', next_possible_date: '2027-01-20' }, error: null })
  const ios = appChannel({ platform: 'ios' })
  const mine = await executeTool('get_my_subscription', {}, any(admin), 'u1', 'cs', { ch: ios, userSb: any(user) }) as Row
  assertEquals([mine.has_subscription, mine.plan_name, mine._src], [true, 'PREMIUM', 'app_ios'])
  const chk = await executeTool('check_subscription_booking',
    { moto_id: '11111111-1111-4111-8111-111111111111', start_date: '2027-01-10', end_date: '2027-01-12' }, any(admin), 'u1', 'cs', { ch: ios, userSb: any(user) }) as Row
  assertEquals([chk.ok, chk.next_possible_date], [false, '2027-01-20'])
  assert(typeof chk.hint === 'string')
  // starší volání bez kanálu (appka nic neposílá) = kanál aplikace, bez JWT → nic netvrdí
  const old = await executeTool('get_my_subscription', {}, any(admin), 'u1') as Row
  assertEquals(old.has_subscription, false)
  const info = await executeTool('get_subscription_info', {}, any(admin), 'u1') as Row
  assertEquals(info.sales_open, false)
})

Deno.test('agent zpráv (Velín): má stejné živé nástroje a prompt se stejnými pravidly, bez zastaralých vět', async () => {
  const names = AGENT_TOOLS.map((t) => t.name)
  for (const n of ['get_knowledge', 'get_subscription_info', 'get_cancel_terms', 'get_booking_payment_state', 'get_my_subscription']) assert(names.includes(n), n)
  assertEquals(new Set(names).size, names.length)
  const db = new FakeDb({ subscriptions: [{ user_id: 'c1', number: 'P-1', plan_code: 'start', plan_name: 'START', billing: 'monthly', status: 'active', paid_until: '2027-02-01' }],
    bookings: [{ id: '33333333-3333-4333-8333-cccccccc0003', user_id: 'c2', status: 'reserved', payment_status: 'paid', total_price: 1 }], feature_flags: [], app_settings: [] })
  const sub = await executeAgentTool(any(db), 'get_my_subscription', {}, 'c1', 'cs') as Row
  assertEquals([sub.has_subscription, sub.plan_name], [true, 'START'])
  // rezervace jiného zákazníka než z vlákna se neotevře
  assertEquals((await executeAgentTool(any(db), 'get_booking_payment_state', { booking_id: '33333333-3333-4333-8333-cccccccc0003' }, 'c1', 'cs') as Row).verified, false)
  assertEquals((await executeAgentTool(any(db), 'get_cancel_terms', { booking_id: '33333333-3333-4333-8333-cccccccc0003' }, null, 'cs') as Row).verified, false)
  const k = { pubCfg: {}, motoCfg: {}, company: { name: 'MotoGo24 s.r.o.', ico: '29909864', address: 'Mezná 9, 393 01 Mezná' }, fleet: [], branches: [], kb: '' }
  const ctx = { thread: { subject: 'Dotaz' }, channel: 'email', customerId: null, customer: null, bookingContext: '', bookingsList: '', history: [], focus: null, staffExamples: '' }
  const sys = buildSystem({}, any(k), any(ctx))
  const text = sys.map((b) => b.text).join('\n\n')
  assert(sys[0].cache_control, 'stabilní část agenta zpráv zůstává cachovaná')
  for (const m of ['38. BEZPEČNOST — ANTI-INJECTION', '46. MAPA TÉMAT', '6. REZERVACI V CHATU NEZAKLÁDÁŠ', 'get_branch_calendar', 'SÍDLO']) assertStringIncludes(text, m)
  assertEquals(text.split('\n' + SELF_SERVICE_TITLE).length - 1, 1, 'postup samoobsluhy jednou')
  assertEquals(staleHits(text), [])
})

Deno.test('výpůjčka výbavy: samoobslužná pobočka jen po zapnutí ve Velínu; kódy jdou do kalkulace serveru', async () => {
  const BR1 = '44444444-4444-4444-8444-444444444441', BR2 = '44444444-4444-4444-8444-444444444442'
  const mk = (gear: Row | null) => {
    const db = new FakeDb({
      app_settings: gear ? [{ key: 'gear_rental', value: gear }] : [],
      gear_rental_prices: [{ key: 'helmet', kind: 'item', label: 'Helma', sizes: ['M', 'L'], price_per_day: 150, sort_order: 1, is_active: true, translations: {} }],
      branches: [{ id: BR1, name: 'Mezná', type: 'obslužná', active: true, is_open: true }, { id: BR2, name: 'Velké Němčice', type: 'samoobslužná', active: true, is_open: true }],
    })
    db.rpcs.branch_is_closed = () => ({ data: false, error: null })
    return db
  }
  const off = await getGearRentalOffer(any(mk(null)), {}) as Row
  assertEquals([off.enabled, off.self_service_available, (off.branches as Row[]).map((b) => b.name)], [true, false, ['Mezná']])
  assertStringIncludes(String(off.rules), 'zatím NEPŮJČUJE')
  assertEquals((off.items as Row[])[0].price_per_day, 150)
  const on = await getGearRentalOffer(any(mk({ self_service_enabled: true, app_visible: true, max_days: 9 })), {}) as Row
  assertEquals([on.self_service_available, on.app_available, on.max_days, (on.branches as Row[]).length], [true, true, 9, 2])
  assertEquals((await getGearRentalOffer(any(mk({ enabled: false })), {}) as Row).enabled, false)
  // samoobslužná pobočka zadaná ručně při vypnutém přepínači = chybná pobočka
  assertEquals((await getGearRentalOffer(any(mk(null)), { branch_id: BR2 }) as Row).branch_error, 'bad_branch')
  // slevové kódy: server je umí → předají se; starší server parametr nezná → kalkulace bez nich s příznakem
  const args = { branch_id: BR1, start_date: '2099-05-01', end_date: '2099-05-02', items: [{ key: 'helmet', size: 'M' }], codes: ['JARO10'] }
  const newer = mk(null)
  newer.rpcs.quote_gear_booking = (a) => ({ data: { total: 270, codes_seen: a.p_codes }, error: null })
  assertEquals(((await getGearRentalOffer(any(newer), args) as Row).quote as Row), { total: 270, codes_seen: ['JARO10'] })
  const older = mk(null)
  older.rpcs.quote_gear_booking = (a) => 'p_codes' in a ? { data: null, error: { code: 'PGRST202', message: 'no function' } } : { data: { total: 300 }, error: null }
  assertEquals(((await getGearRentalOffer(any(older), args) as Row).quote as Row), { total: 300, codes_not_checked: true })
  assertEquals(staleHits(JSON.stringify([off, on])), [])
})
