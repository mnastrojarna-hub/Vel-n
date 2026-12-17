// Úplnost vysvětlení odmítnutí: KAŽDÝ kód, který mohou vrátit funkce předplatného / krypta / vratek (edge i SQL),
// musí mít v registru _shared/reasons text pro zákazníka (8 jazyků) i pro obsluhu. Test kódy sbírá ze zdrojů sám —
// nový kód bez textu = červený test.
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { explain, FAMILY_TEXTS, knownCode, REASON_CODES, REASON_LANGS, SPECIFIC_CS, withReason } from '../_shared/reasons/index.ts'
import { reasonResponse, withReasons } from '../_shared/reasons/response.ts'

const FN = new URL('../', import.meta.url).pathname
const ROOT = new URL('../../../', import.meta.url).pathname
const PLAN = ROOT + '.claude/plan-krypto-predplatne/'
// Soubory edge funkcí předplatného, krypta a vratek (adresář = všechny .ts; soubor = prefix názvu).
const EDGE: Array<[string, RegExp | null]> = [
  ['subscription-checkout', null], ['_shared/subscription', null], ['_shared/crypto', null], ['crypto-payment', null],
  ['crypto-sync', null], ['subscription-cron', null], ['process-refund', null],
  ['process-payment', /^(sub-|crypto-)/], ['webhook-receiver', /^(sub|subscription)/],
]
// Řetězce, které vzor zachytí, ale nejsou kódy odmítnutí (mince, stavy, druhy záznamů).
const NOT_CODES = new Set(['btc', 'dgb', 'ltc', 'usdc_erc20', 'usdt_erc20', 'usdt_trc20', 'no_fallback_', 'subscription_late_payment', 'code'])
const EDGE_RX = [
  /\b(?:error|code)\s*:\s*'([a-z][a-z0-9_]{2,})'/g,
  /\bfail\w*\(\s*'([a-z][a-z0-9_]{2,})'/g,
  /\brefuse\(\s*\d+\s*,\s*'([a-z][a-z0-9_]{2,})'/g,
  /status:\s*'(?:review|needs_review)'\s*,\s*reason:\s*'([a-z][a-z0-9_]{2,})'/g, // platba předaná obsluze k posouzení
]
// `'error', 'x'` v jsonb_build_object — ne výčet stavů (… 'needs_review', 'error', 'ignored').
const SQL_RX = [/(?<!'\s*,\s*)'error'\s*,\s*'([a-z][a-z0-9_]{2,})'/g, /RAISE EXCEPTION\s+'([A-Za-z_][A-Za-z0-9_]*)'/g]

function scan(text: string, rx: RegExp[], into: Set<string>) {
  for (const r of rx) for (const m of text.matchAll(r)) if (!NOT_CODES.has(m[1])) into.add(m[1])
}
function edgeCodes(): Set<string> {
  const out = new Set<string>()
  for (const [dir, only] of EDGE) {
    for (const f of Deno.readDirSync(FN + dir)) {
      if (!f.isFile || !f.name.endsWith('.ts') || (only && !only.test(f.name))) continue
      scan(Deno.readTextFileSync(`${FN}${dir}/${f.name}`), EDGE_RX, out)
    }
  }
  return out
}
function sqlCodes(): Set<string> {
  const out = new Set<string>()
  const dir = ROOT + 'supabase/migrations/'
  for (const f of Deno.readDirSync(dir)) {
    if (f.isFile && /^2026121[45].*\.sql$/.test(f.name)) scan(Deno.readTextFileSync(dir + f.name), SQL_RX, out)
  }
  return out
}
function jsonCodes(file: string, pick: (j: Record<string, unknown>) => string[]): Set<string> | null {
  try { return new Set(pick(JSON.parse(Deno.readTextFileSync(PLAN + file)))) } catch { return null }
}
function gaps(codes: Iterable<string>): string[] {
  const bad: string[] = []
  for (const c of codes) {
    const k = knownCode(c)
    if (!k) { bad.push(`${c}: není v registru`); continue }
    const [family, staff] = REASON_CODES[k]
    if (!staff || staff.trim().length < 20) bad.push(`${c}: chybí text pro obsluhu`)
    for (const l of REASON_LANGS) if (!(FAMILY_TEXTS[l][family] || '').trim()) bad.push(`${c}: chybí text zákazníka (${l}, rodina ${family})`)
  }
  return bad
}

Deno.test('registr: každá rodina má text ve všech 8 jazycích a každý kód platnou rodinu + text obsluhy', () => {
  const fam = Object.keys(FAMILY_TEXTS.cs)
  for (const l of REASON_LANGS) assertEquals(Object.keys(FAMILY_TEXTS[l]).sort(), [...fam].sort(), `rodiny ${l}`)
  assertEquals(gaps(Object.keys(REASON_CODES)), [])
  for (const c of Object.keys(SPECIFIC_CS)) assert(REASON_CODES[c], `konkrétní česká věta bez kódu v registru: ${c}`)
})

Deno.test('pokrytí: kódy z edge funkcí předplatného / krypta / vratek', () => {
  const codes = edgeCodes()
  assert(codes.size >= 85, `edge kódů ${codes.size}`)
  assertEquals(gaps(codes), [])
  console.log(`    edge: ${codes.size} kódů, 100 % má text zákazníka (8 jazyků) i obsluhy`)
})

Deno.test('pokrytí: kódy ze SQL předplatného a krypta (migrace 20261214*, 20261215*)', () => {
  const codes = sqlCodes()
  assert(codes.size >= 80, `SQL kódů ${codes.size}`)
  assertEquals(gaps(codes), [])
  console.log(`    SQL: ${codes.size} kódů, 100 %`)
})

Deno.test('pokrytí: odmitnuti_kody.json a predplatne_texty_kodu.json (podklady SQL)', () => {
  const a = jsonCodes('odmitnuti_kody.json', (j) => (j.refusals as Array<Record<string, unknown>>)
    .filter((r) => r.code && !r.dynamic).map((r) => String(r.code)))
  const b = jsonCodes('predplatne_texty_kodu.json', (j) => Object.keys(j.codes as Record<string, unknown>))
  if (!a || !b) { console.log('    podklady v .claude/plan-krypto-predplatne nejsou k dispozici — zdroj přeskočen'); return }
  assertEquals(gaps(a), []); assertEquals(gaps(b), [])
  console.log(`    odmitnuti_kody.json: ${a.size} kódů, predplatne_texty_kodu.json: ${b.size} kódů, 100 %`)
})

Deno.test('explain: jazyk, konkrétní česká věta s parametry, kód za dvojtečkou, neznámý kód', () => {
  assertEquals(explain('sub_too_long', 'de').message, FAMILY_TEXTS.de.sub_too_long)
  assertEquals(explain('sub_too_long', 'ua').message, FAMILY_TEXTS.uk.sub_too_long)
  const p = explain('sub_branch', 'cs', { plan: 'START' })
  assert(p.message.includes('START')); assert(p.staff_message.endsWith('[kód: sub_branch]'))
  assertEquals(explain('sub_branch', 'cs').message, FAMILY_TEXTS.cs.sub_moto) // bez parametrů text rodiny, nikdy „{plan}“
  assertEquals(explain('SUBAPPLY:sub_too_long').code, 'sub_too_long')
  assertEquals(explain('payment_required', 'pl').message, FAMILY_TEXTS.pl.swap_pay_first)
  const u = explain('totally_new_code', 'en')
  assertEquals(u.known, false); assert(u.message.includes('totally_new_code')); assert(u.staff_message.includes('není v registru'))
  for (const c of Object.keys(REASON_CODES)) for (const l of REASON_LANGS) assert(!/\{\w+\}/.test(explain(c, l).message), `${c}/${l}`)
})

Deno.test('odpověď: doplní message + staff_message, nic nepřepíše, úspěch nechá být', async () => {
  const j = (b: unknown, status = 400) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', 'X-A': '1' } })
  const r = await (await reasonResponse(j({ success: false, error: 'sold_out' }), 'en', true)).json()
  assertEquals(r.error, 'sold_out'); assertEquals(r.message, FAMILY_TEXTS.en.sub_sold_out); assert(r.staff_message)
  // zákazník: jen message — text pro obsluhu nedostane, ani když ho do odpovědi vložila sama funkce
  const cust = await (await reasonResponse(j({ success: false, error: 'sold_out' }), 'en')).json()
  assertEquals(cust.message, FAMILY_TEXTS.en.sub_sold_out); assertEquals('staff_message' in cust, false)
  const okCust = await (await reasonResponse(j({ success: true, code: 'subscription_nothing_paid', message: 'm', staff_message: 's' }, 200), 'cs', () => Promise.resolve(false))).json()
  assertEquals(okCust, { success: true, code: 'subscription_nothing_paid', message: 'm' })
  const okStaff = await (await reasonResponse(j({ success: true, message: 'm', staff_message: 's' }, 200), 'cs', true)).json()
  assertEquals(okStaff.staff_message, 's')
  const keep = await reasonResponse(j({ success: false, code: 'not_paid', error: 'Booking is not paid', message: 'vlastní text' }), 'cs', true)
  assertEquals(keep.headers.get('X-A'), '1')
  const k = await keep.json(); assertEquals(k.message, 'vlastní text'); assertEquals(k.error, 'Booking is not paid'); assert(k.staff_message.includes('not_paid'))
  const ok = j({ success: true, error: null }, 200); assertEquals(await reasonResponse(ok, 'cs'), ok)
  assertEquals((withReason({ success: true, code: 'fio_refund_sent' }) as Record<string, unknown>).message, undefined)
})

Deno.test('neošetřená výjimka (Stripe / DB mimo provoz) = stabilní kód + srozumitelný text, nikdy holá 500', async () => {
  const req = new Request('http://x/', { method: 'POST', body: JSON.stringify({ locale: 'pl' }) })
  const anon = await (await withReasons(new Request('http://x/', { method: 'POST', body: '{}' }), () => { throw new Error('x') }, { staff: () => Promise.resolve(false) })).json()
  assertEquals(anon.code, 'internal_error'); assert(anon.message); assertEquals('staff_message' in anon, false)
  const res = await withReasons(req, () => { throw new Error('connect ECONNREFUSED 10.0.0.1 secret-ish detail') }, { fallback: 'refund_failed', staff: () => Promise.resolve(true) })
  assertEquals(res.status, 500)
  const b = await res.json()
  assertEquals(b.code, 'refund_failed'); assertEquals(b.message, FAMILY_TEXTS.pl.refund_staff)
  assert(!JSON.stringify(b).includes('ECONNREFUSED')); assert(b.staff_message.includes('refund_failed'))
  const raw = await withReasons(new Request('http://x/', { method: 'POST', body: '{}' }),
    () => Promise.resolve(new Response(JSON.stringify({ success: false, code: 'refund_failed', error: 'Refund failed: boom' }), { status: 500, headers: { 'Content-Type': 'application/json' } })), { staff: () => Promise.resolve(false) })
  const rb = await raw.json(); assertEquals(rb.message, FAMILY_TEXTS.cs.refund_staff); assertEquals(rb.error, 'Refund failed: boom')
})
