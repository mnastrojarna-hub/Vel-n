// ===== _shared/subscription/renewal.ts =====
// Stržení první platby DALŠÍHO období kartou 3 dny předem (P11b 5.2) — bez dvojího stržení (R1 nálezy 6, 13):
//  • jednou na číslo období: značka `mg_renewed=<období>` na Stripe předplatném → opakovaná událost nic nestrhne;
//  • doklad dalšího období už existuje (otevřený → zaplatit, koncept → Stripe ho sám dokončí) → nevynucovat nový;
//  • od 2. roku se Stripe ve stejný den strhává SÁM (konec jeho cyklu = náš den stržení) → když jeho cyklus končí do
//    36 h, jen nastavíme cenu dalšího období a necháme ho; jinak vynutíme nový začátek cyklu „teď“;
//  • naplánovaný konec (`cancel_at` i `cancel_at_period_end`) se maže — obnovení platí, splátky nového období poběží;
//  • klíč idempotence na POKUS (číslo pokusu události) — neúspěšný pokus se neopakuje starou odpovědí.
import type { Row } from './core.ts'
import type { StripeLike } from './stripe.ts'

const idOf = (v: unknown): string | null => typeof v === 'string' ? v : (v && typeof v === 'object' && typeof (v as Row).id === 'string' ? String((v as Row).id) : null)
const GONE = /No such subscription|resource_missing/i

export type RenewalResult = 'paying' | 'charged' | 'already' | 'waiting' | 'error' | 'gone'

export async function chargeRenewal(stripe: StripeLike, subId: string, nextPeriod: number,
  price: { amount: number; interval: 'month' | 'year' }, attempt = 0, nowMs = Date.now()): Promise<RenewalResult> {
  try {
    const sub = await stripe.subscriptions.retrieve(subId)
    if (!sub || sub.status === 'canceled' || sub.status === 'incomplete_expired') return 'gone'
    const md = (sub.metadata || {}) as Row
    if (String(md.mg_renewed || '') === String(nextPeriod)) return 'already'
    // doklad, který za další období už vznikl (ne doplatek vyššího tarifu, ne starší než 5 dnů)
    for (const status of ['open', 'draft']) {
      const list = await stripe.invoices.list({ subscription: subId, status, limit: 10 })
      const inv = ((list?.data || []) as Row[]).find((i) => !((i.metadata || {}) as Row).mg_upgrade && Number(i.amount_due || 0) > 0 &&
        (!i.created || Number(i.created) * 1000 >= nowMs - 5 * 864e5))
      if (!inv) continue
      if (status === 'open') { try { await stripe.invoices.pay(String(inv.id)) } catch { /* výsledek přijde webhookem */ } }
      return 'paying'
    }
    const item = sub.items?.data?.[0]
    const product = idOf(item?.price?.product)
    const cents = Math.round(price.amount * 100)
    const priceDiffers = !!item && !!product && (Number(item?.price?.unit_amount || 0) !== cents || String(item?.price?.recurring?.interval || '') !== price.interval)
    const params: Row = { proration_behavior: 'none' }
    if (priceDiffers) params.items = [{ id: item.id, price_data: { currency: 'czk', product, unit_amount: cents, recurring: { interval: price.interval } } }]
    if (sub.cancel_at_period_end) params.cancel_at_period_end = false
    else if (sub.cancel_at) params.cancel_at = ''
    const periodEnd = Number(sub.current_period_end || item?.current_period_end || 0) * 1000
    const own = sub.status !== 'trialing' && periodEnd > 0 && periodEnd <= nowMs + 36 * 3600e3
    if (own) {
      // Stripe strhne sám na konci svého cyklu; jen cena dalšího období a zrušení naplánovaného konce
      params.metadata = { mg_next: `renewal:${nextPeriod}`, mg_stop: '' }
      if (priceDiffers || params.cancel_at_period_end === false || params.cancel_at === '' || md.mg_next !== `renewal:${nextPeriod}`) {
        await stripe.subscriptions.update(subId, params, { idempotencyKey: `sub-renew-own-${subId}-${nextPeriod}-${attempt}` })
      }
      return 'waiting'
    }
    params.metadata = { mg_next: `renewal:${nextPeriod}`, mg_renewed: String(nextPeriod), mg_stop: '' }
    if (sub.status === 'trialing') params.trial_end = 'now'; else params.billing_cycle_anchor = 'now'
    await stripe.subscriptions.update(subId, params, { idempotencyKey: `sub-renew-${subId}-${nextPeriod}-${attempt}` })
    return 'charged'
  } catch (e) { return GONE.test((e as Error).message) ? 'gone' : 'error' }
}
