// ===== _tests/storno_chain_flow_test.ts =====
// Řetěz výměny motorky (process-refund/chain.ts, 2026-12-17) — celé handlery nad falešným Stripe + DB (storno-harness.ts).
// Po výměně: část A (cena 1200) nese platbu 3000 Kč a doklad, navazující část B (continues_booking_id → A,
// cena 1800) nemá platbu žádnou. Z plateb A nesmí odejít peníze, které drží B:
//  C1  storno A zákazníkem (služba) → vrátí se 1200 Kč, dobropis 1200; požadavek nad to (3000) se ořízne a obsluha dostane
//      mail, KTERÁ část drží kolik a proč; „plná vratka“ obsluhy potom nevrátí nic dalšího,
//  C2  storno A z Velínu s plnou vratkou → 1200 Kč (ne celých 3000), mail obsluze jmenuje část B,
//  C3  storno B → B nemá vlastní platbu: ruční dobropis 1800 Kč (obsluha posílá převodem), kartou nic; následná plná
//      vratka A vrátí nejvýš 1200 Kč → celkem ven nikdy víc než zaplacených 3000 Kč,
//  C4  B zrušená BEZ záznamu o stornu a bez dobropisu → drží dál celou cenu a mail obsluze to říká výslovně.
// Spouští storno_hotfix_test.ts (podproces s import mapou storno-flow-map.json).
// deno-lint-ignore-file no-explicit-any
import { ADMIN_ID, BID, bk, boot, call, creditNotes, dbNow, deliver, fresh, insert, opsMails, rows, world } from './storno-harness.ts'

const MAPPED = (() => { try { return import.meta.resolve('https://esm.sh/stripe@14').startsWith('file:') } catch { return false } })()
if (MAPPED) await boot()
const B = '22222222-3333-4444-8555-666666666666'
const liveKc = () => world().refunds.filter((r: any) => r.status === 'succeeded' || r.status === 'pending').reduce((s: number, r: any) => s + r.amount, 0) / 100
const cnOf = (id: string) => creditNotes().filter((c: any) => c.booking_id === id).reduce((s: number, c: any) => s + Math.abs(Number(c.total || 0)), 0)
const part = (id: string) => rows('bookings').find((x: any) => x.id === id)
const capMail = () => opsMails.filter((m) => /oříznuta/.test(m.subject)).at(-1)
const text = (h: string) => h.replace(/<[^>]+>/g, '')

function chain() {
  fresh(10); opsMails.length = 0
  const a = bk(); a.total_price = 1200
  rows('bookings').push({ ...a, id: B, continues_booking_id: BID, total_price: 1800, stripe_payment_intent_id: null })
}
async function cancel(id: string, amt: number | null, by: 'customer' | 'admin') {
  const b = part(id)
  Object.assign(b, { status: 'cancelled', cancelled_at: new Date().toISOString(), cancelled_by: by === 'admin' ? ADMIN_ID : b.user_id,
    cancelled_by_source: by === 'admin' ? 'velin' : 'app', ...(by === 'admin' ? { payment_status: 'refund_pending' } : {}) })
  if (amt != null) await insert('booking_cancellations', { booking_id: id, cancelled_by: b.cancelled_by, reason: 'Storno', refund_amount: amt, refund_percent: 100, created_at: dbNow() })
}
const pr = (body: Record<string, unknown>, as: 'service' | 'admin') => call('process-refund', body, as)

Deno.test({ name: 'řetěz C1: storno A zákazníkem → 1200 Kč, požadavek nad to oříznut s vysvětlením, plná vratka potom nic', ignore: !MAPPED, fn: async () => {
  const bad: string[] = []
  chain(); await cancel(BID, 1200, 'customer')
  const r = await pr({ booking_id: BID, reason: 'cancellation', amount: 1200 }, 'service'); await deliver()
  if (r?.success !== true || liveKc() !== 1200 || cnOf(BID) !== 1200 || cnOf(B) !== 0) bad.push(`storno A: ${JSON.stringify(r)}, vráceno ${liveKc()}, dobropisy A ${cnOf(BID)} / B ${cnOf(B)}`)
  if (part(B).status !== 'reserved' || part(B).payment_status !== 'paid') bad.push(`část B změněna: ${part(B).status} / ${part(B).payment_status}`)
  const again = await pr({ booking_id: BID, reason: 'cancellation' }, 'admin'); await deliver()
  if (liveKc() !== 1200 || cnOf(BID) !== 1200) bad.push(`plná vratka po stornu: ${JSON.stringify(again)}, vráceno ${liveKc()}`)
  // požadavek služby nad strop (chybná částka) → oříznut, mail jmenuje část B a důvod
  chain(); await cancel(BID, 1200, 'customer')
  await pr({ booking_id: BID, reason: 'cancellation', amount: 3000 }, 'service'); await deliver()
  const m = capMail()
  if (liveKc() !== 1200) bad.push(`požadavek 3000: vráceno ${liveKc()} (čekáno 1200)`)
  if (!m || !/#66666666[^;.]*platí \(není zrušená\)[^;.]*1800 Kč/.test(text(m.html))) bad.push(`mail obsluze nejmenuje část B: ${m ? text(m.html) : '—'}`)
  if (bad.length) throw new Error(bad.join('\n'))
} })

Deno.test({ name: 'řetěz C2: storno A z Velínu s plnou vratkou → jen 1200 Kč z 3000 a mail obsluze, kdo drží zbytek', ignore: !MAPPED, fn: async () => {
  chain(); await cancel(BID, 1200, 'admin')
  const r = await pr({ booking_id: BID, reason: 'cancellation' }, 'admin'); await deliver()
  const m = capMail()
  if (r?.success !== true || liveKc() !== 1200 || cnOf(BID) !== 1200 || part(BID).payment_status !== 'refunded' || part(B).payment_status !== 'paid'
    || !m || !/zbývá 3000 Kč, z toho 1800 Kč kryje navazující části/.test(text(m.html)) || !/#66666666/.test(m.html)) {
    throw new Error(`${JSON.stringify(r)}, vráceno ${liveKc()}, dobropisy ${cnOf(BID)}, stavy ${part(BID).payment_status} / ${part(B).payment_status}, mail ${m ? text(m.html) : '—'}`)
  }
} })

Deno.test({ name: 'řetěz C3: storno B → ruční dobropis 1800 Kč, kartou nic; plná vratka A pak nejvýš 1200 Kč (celkem ≤ zaplaceno)', ignore: !MAPPED, fn: async () => {
  const bad: string[] = []
  chain(); await cancel(B, 1800, 'customer')
  const r = await pr({ booking_id: B, reason: 'cancellation', amount: 1800 }, 'service'); await deliver()
  if (r?.code !== 'manual_refund_pending' || liveKc() !== 0 || cnOf(B) !== 1800 || part(B).payment_status !== 'refund_pending') {
    bad.push(`storno B: ${JSON.stringify(r)}, kartou ${liveKc()}, dobropisy B ${cnOf(B)}, stav ${part(B).payment_status}`)
  }
  if (part(BID).status !== 'reserved' || part(BID).payment_status !== 'paid') bad.push(`část A změněna: ${part(BID).status} / ${part(BID).payment_status}`)
  await pr({ booking_id: BID, reason: 'manual' }, 'admin'); await deliver()
  const out = liveKc() + cnOf(B)
  if (liveKc() !== 1200 || out > 3000) bad.push(`plná vratka A po stornu B: kartou ${liveKc()} Kč, celkem ven ${out} Kč (zaplaceno 3000)`)
  if (bad.length) throw new Error(bad.join('\n'))
} })

Deno.test({ name: 'řetěz C4: B zrušená bez záznamu o stornu → drží celou cenu a mail obsluze to říká výslovně', ignore: !MAPPED, fn: async () => {
  chain(); await cancel(B, null, 'admin'); part(B).payment_status = 'paid'
  await pr({ booking_id: BID, reason: 'manual', amount: 3000 }, 'admin'); await deliver()
  const m = capMail()
  if (liveKc() !== 1200 || !m || !/#66666666 je zrušená BEZ záznamu o stornu[^;.]*= 1800 Kč/.test(text(m.html))) {
    throw new Error(`vráceno ${liveKc()} Kč, mail ${m ? text(m.html) : '—'}`)
  }
} })
