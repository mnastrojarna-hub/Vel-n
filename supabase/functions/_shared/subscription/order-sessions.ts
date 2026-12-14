// ===== _shared/subscription/order-sessions.ts — otevřené platební stránky Stripe zrušených objednávek (P13 F-K FK3) =====
// Po zaplacení jedné objednávky předplatného se sourozenci téhož účelu ruší (orders.ts). Jejich otevřená stránka
// Stripe Checkout se musí ukončit také — jinak ji zákazník v jiné záložce ještě zaplatí:
//  • `expireCheckout` — hned; klientem Stripe volajícího, jinak přímo přes API s klíčem z prostředí (potvrzení
//    platby z fio-sync / krypta klienta Stripe nemá). Nikdy nevyhodí a potvrzení platby nezdrží déle než 6 s;
//  • `sweepOrderSessions` — úklid v každém běhu subscription-cron: zrušené objednávky předplatného s uloženou
//    relací, které se ukončit nepodařilo (výpadek Stripe, starší běh bez klíče). Hotové se značí v
//    `shop_orders.subscription_meta.session_closed` (relace starší 26 h zanikla sama — Stripe je drží nejdéle 24 h).
// Platba, která přesto projde (stránka dokončená dřív, než se ukončila), končí vratkou: SQL ji při potvrzení
// objednávky odmítne a založí řádek subscription_refunds → událost late_payment_refund → vratka (life-events.ts).
// Bez SQL předplatného (chybí sloupce) úklid nic nedělá.
import { type Row, type Sb, subLog } from './core.ts'
import type { StripeLike } from './stripe.ts'

export type ExpireResult = 'expired' | 'gone' | 'error' | 'no_stripe'
const PURPOSES = ['annual', 'renewal', 'upgrade', 'accelerated', 'installments']
/** Stripe: relaci už nejde ukončit (prošlá / dokončená / neexistuje) = není co dělat. */
const GONE = /status|expired|complete|no such/i

export async function expireCheckout(stripe: StripeLike | null, sessionId: string, fetchImpl: typeof fetch = fetch): Promise<ExpireResult> {
  if (!sessionId.startsWith('cs_')) return 'gone'
  if (stripe) {
    try { await stripe.checkout.sessions.expire(sessionId); return 'expired' } catch (e) { return GONE.test(String((e as Error).message || '')) ? 'gone' : 'error' }
  }
  const key = Deno.env.get('STRIPE_SECRET_KEY') || ''
  if (!key) return 'no_stripe'
  try {
    const r = await fetchImpl(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}/expire`, { method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(6000) })
    if (r.ok) { await r.body?.cancel(); return 'expired' }
    const j = await r.json().catch(() => ({})) as { error?: { message?: string } }
    // 400 / 404 = relace už není otevřená; 401 / 429 / 5xx = zkusit příště
    return (r.status === 400 || r.status === 404) && GONE.test(String(j.error?.message || 'status')) ? 'gone' : 'error'
  } catch { return 'error' }
}

/** Značka „relace vyřízena“ na objednávce (úklid ji příště přeskočí). */
export async function markSessionClosed(sb: Sb, orderId: string, meta: unknown, result: ExpireResult, nowIso: string): Promise<void> {
  if (result !== 'expired' && result !== 'gone') return
  try {
    await sb.from('shop_orders').update({ subscription_meta: { ...((meta && typeof meta === 'object' ? meta : {}) as Row), session_closed: nowIso, session_result: result } })
      .eq('id', orderId)
  } catch { /* úklid to zkusí znovu */ }
}

/** Úklid: zrušené objednávky předplatného s relací Stripe, která ještě nebyla ukončena. Vrací počet vyřízených. */
export async function sweepOrderSessions(sb: Sb, stripe: StripeLike | null, o: { nowMs?: number; limit?: number; fetchImpl?: typeof fetch } = {}): Promise<number> {
  const now = o.nowMs ?? Date.now()
  let rows: Row[] = []
  try {
    const { data, error } = await sb.from('shop_orders').select('id, stripe_session_id, subscription_id, subscription_purpose, subscription_meta, cancelled_at')
      .eq('status', 'cancelled').eq('payment_status', 'pending').in('subscription_purpose', PURPOSES).like('stripe_session_id', 'cs_%')
      .gte('cancelled_at', new Date(now - 26 * 3600e3).toISOString()).is('subscription_meta->>session_closed', null).limit(o.limit ?? 25)
    if (error) return 0
    rows = (data || []) as Row[]
  } catch { return 0 }
  let done = 0
  for (const r of rows) {
    const res = await expireCheckout(stripe, String(r.stripe_session_id), o.fetchImpl ?? fetch)
    if (res === 'no_stripe') break
    await markSessionClosed(sb, String(r.id), r.subscription_meta, res, new Date(now).toISOString())
    if (res === 'expired' || res === 'gone') done++
    if (res === 'expired') await subLog(sb, 'order_session_expired', 'ok', { order_id: r.id, subscription_id: r.subscription_id, session: r.stripe_session_id, via: 'sweep' })
  }
  return done
}
