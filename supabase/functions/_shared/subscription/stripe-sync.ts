// ===== _shared/subscription/stripe-sync.ts =====
// Srovnání Stripe se stavem předplatného tam, kde peníze přišly JINUDY než kartou přes Stripe (P13 B3, B5, A7):
//  • dluh / další období zaplacené převodem, kryptem nebo hotově → otevřené faktury Stripe se označí „zaplaceno
//    mimo Stripe“ (karta se už nikdy nestrhne za totéž) a strhávání se odloží na správný den;
//  • přechod roční → měsíční platba: karta se zadá hned, první splátka první den dalšího období (zkušební doba);
//  • zastavení VŠECH Stripe předplatných našeho řádku (konec, odstoupení, zesplatnění, jiná volba platby).
// Nic tady nevyhazuje — volající dostane výsledek a rozhodne (opakovat / obsluha).
import { addDays, pragueMidnightTs, round2, type Row } from './core.ts'
import { stopStripeSub, type StripeLike } from './stripe.ts'

const LIVE = new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused'])
const idOf = (v: unknown): string | null => typeof v === 'string' ? v : (v && typeof v === 'object' && typeof (v as Row).id === 'string' ? String((v as Row).id) : null)

/** První den dalšího období jako konec zkušební doby; null = je to dřív než za 49 h (Stripe Checkout chce
 *  aspoň 48 h) → bez odkladu, první splátka nového období se strhne hned (jako obnovení 3 dny předem). */
export function switchTrialEnd(endsAt: string, nowMs = Date.now()): number | null {
  const ts = pragueMidnightTs(addDays(String(endsAt).slice(0, 10), 1))
  return ts * 1000 - nowMs >= 49 * 3600e3 ? ts : null
}

/** Stejné datum o rok později (konec dalšího ročního období + 1 den). */
export function plusYear(ymd: string): string {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y + 1, m - 1, d)).toISOString().slice(0, 10)
}

/** Živá Stripe předplatná patřící našemu řádku: propojené id + všechna zákazníkova s `metadata.mg_sub_id`. */
export async function liveStripeSubs(stripe: StripeLike, row: Row, customerId?: string | null): Promise<Row[]> {
  const out = new Map<string, Row>()
  const linked = row.stripe_subscription_id ? String(row.stripe_subscription_id) : null
  if (linked) {
    try { const s = await stripe.subscriptions.retrieve(linked); if (s && LIVE.has(String(s.status))) out.set(linked, s as Row) } catch { /* pryč */ }
  }
  if (customerId) {
    try {
      const list = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 30 })
      for (const s of (list?.data || []) as Row[]) {
        if (String(((s.metadata || {}) as Row).mg_sub_id || '') === String(row.id) && LIVE.has(String(s.status))) out.set(String(s.id), s)
      }
    } catch { /* jen propojené */ }
  }
  return [...out.values()]
}

/** Zastaví všechna živá Stripe předplatná řádku (kromě `keep`). Vrací počet a zda některé selhalo. */
export async function stopAllStripeSubs(stripe: StripeLike, row: Row, customerId: string | null | undefined, reason: string,
  keep?: string | null): Promise<{ stopped: number; failed: boolean }> {
  let stopped = 0, failed = false
  for (const s of await liveStripeSubs(stripe, row, customerId)) {
    if (keep && String(s.id) === keep) continue
    const r = await stopStripeSub(stripe, String(s.id), reason)
    if (r === 'error') failed = true; else stopped++
  }
  return { stopped, failed }
}

/** Otevřené faktury Stripe předplatného označí jako zaplacené mimo Stripe (od nejstarší). `amount` = kolik peněz
 *  přišlo (null = uhrazeno vše dlužné). Značka `mg_oob` na faktuře → webhook `invoice.paid` ji nezapočítá podruhé.
 *  Fakturu, kterou nejde označit (právě se platí kartou / už je zaplacená), nechá být — případnou dvojí platbu
 *  pak pozná webhook a vrátí ji. */
export async function settleOutOfBand(stripe: StripeLike, stripeSubId: string, amount: number | null, ref: string):
  Promise<{ settled: string[]; skipped: string[]; error?: string }> {
  const settled: string[] = [], skipped: string[] = []
  let list: Row[] = []
  try {
    const r = await stripe.invoices.list({ subscription: stripeSubId, status: 'open', limit: 24 })
    list = ((r?.data || []) as Row[]).slice().sort((a, b) => Number(a.created || 0) - Number(b.created || 0))
  } catch (e) {
    if (/No such subscription|resource_missing/i.test((e as Error).message)) return { settled, skipped }
    return { settled, skipped, error: (e as Error).message }
  }
  let left = amount == null ? Infinity : round2(amount)
  for (const inv of list) {
    const due = round2(Number(inv.amount_remaining ?? inv.amount_due ?? 0) / 100)
    if (due <= 0) continue
    if (((inv.metadata || {}) as Row).mg_upgrade) continue   // doklad doplatku vyššího tarifu není splátka
    if (left + 0.5 < due) { skipped.push(String(inv.id)); continue }
    try {
      await stripe.invoices.update(String(inv.id), { metadata: { mg_oob: ref.slice(0, 200) } })
      await stripe.invoices.pay(String(inv.id), { paid_out_of_band: true }, { idempotencyKey: `sub-oob-${inv.id}` })
      settled.push(String(inv.id)); left = round2(left - due)
    } catch (e) {
      if (/already paid|invoice_already_paid|is not open|payment_intent.*processing/i.test((e as Error).message)) { skipped.push(String(inv.id)); continue }
      return { settled, skipped, error: (e as Error).message }
    }
  }
  return { settled, skipped }
}

/** Odloží další stržení karty na den `nextChargeYmd` (období zaplacené jinak než kartou) a nastaví cenu dalšího
 *  období bez dorovnání. Stripe dovolí odklad nejvýš 730 dní. */
export async function deferCharges(stripe: StripeLike, stripeSubId: string, nextChargeYmd: string,
  price: { amount: number; interval: 'month' | 'year' } | null, key: string): Promise<'ok' | 'gone' | 'error'> {
  try {
    const sub = await stripe.subscriptions.retrieve(stripeSubId)
    if (!sub || !LIVE.has(String(sub.status))) return 'gone'
    const ts = pragueMidnightTs(nextChargeYmd)
    if (ts * 1000 <= Date.now() + 3600e3) return 'ok'
    const params: Row = { trial_end: ts, proration_behavior: 'none', metadata: { mg_next: '' } }
    const item = sub?.items?.data?.[0]
    const product = idOf(item?.price?.product)
    if (price && item && product && (Number(item?.price?.unit_amount || 0) !== Math.round(price.amount * 100) ||
      String(item?.price?.recurring?.interval || '') !== price.interval)) {
      params.items = [{ id: item.id, price_data: { currency: 'czk', product, unit_amount: Math.round(price.amount * 100), recurring: { interval: price.interval } } }]
    }
    if (sub.cancel_at_period_end) params.cancel_at_period_end = false
    await stripe.subscriptions.update(stripeSubId, params, { idempotencyKey: key })
    return 'ok'
  } catch (e) { return /No such subscription|resource_missing/i.test((e as Error).message) ? 'gone' : 'error' }
}

/** Nová cena Stripe předplatného BEZ dorovnání (vyšší tarif zaplacený jinak než kartou přes Stripe). */
export async function repriceNoProration(stripe: StripeLike, stripeSubId: string, price: { amount: number; interval: 'month' | 'year' },
  key: string): Promise<'ok' | 'gone' | 'error'> {
  try {
    const sub = await stripe.subscriptions.retrieve(stripeSubId)
    if (!sub || !LIVE.has(String(sub.status))) return 'gone'
    const item = sub?.items?.data?.[0]
    const product = idOf(item?.price?.product)
    if (!item || !product) return 'gone'
    if (Number(item?.price?.unit_amount || 0) === Math.round(price.amount * 100) && String(item?.price?.recurring?.interval || '') === price.interval) return 'ok'
    await stripe.subscriptions.update(stripeSubId, { proration_behavior: 'none', metadata: { mg_next: '' },
      items: [{ id: item.id, price_data: { currency: 'czk', product, unit_amount: Math.round(price.amount * 100), recurring: { interval: price.interval } } }] },
    { idempotencyKey: key })
    return 'ok'
  } catch (e) { return /No such subscription|resource_missing/i.test((e as Error).message) ? 'gone' : 'error' }
}
