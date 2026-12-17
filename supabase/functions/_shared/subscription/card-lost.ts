// ===== _shared/subscription/card-lost.ts — ztracená vazba platební karty (P13 F-K FK1, FK2) =====
// Stripe předplatné zaniklo mimo MotoGo24 → zákazník dostane e-mail `subscription_card_lost` (co se stalo, do kdy má
// zaplaceno, kde kartu zadat znovu). PRÁVĚ JEDNOU:
//  • e-mail posílá subscription-cron z události `card_lost` (značka `data.mailed` + klíč idempotence události);
//  • událost zapisuje SQL `subscription_card_lost`; dokud ji SQL nezapisuje, zapíše ji webhook sám
//    (`_sub_event`, klíč `card_lost:<stripe předplatné>` — tentýž klíč smí použít i SQL → jedna událost);
//  • dvě události k téže ztrátě (SQL s jiným klíčem + webhook) → druhá e-mail neposílá (`cardLostAlreadyMailed`);
//  • `_sub_event` není k dispozici → webhook pošle e-mail přímo s klíčem idempotence podle Stripe předplatného.
import { fmtDate, type Row, rpc, type Sb, subLang } from './core.ts'
import { baseVars, sendSubMail } from './mail.ts'

export const CARD_LOST_SLUG = 'subscription_card_lost'
export const cardLostKey = (stripeSub: string) => 'card_lost:' + stripeSub
/** Co má obsluha udělat — podle toho, které Stripe předplatné zaniklo (`which` z SQL `subscription_card_lost`). */
export const LOST_HOW: Record<string, string> = {
  current: 'Zákazník dostane e-mail s výzvou zadat kartu znovu (správa předplatného), může platit i převodem / kryptem; nezaplacené splátky hlídá systém (upomínky).',
  next_period: 'Šlo o kartu zadanou pro měsíční platbu DALŠÍHO období — to zůstává s roční platbou, dokud zákazník kartu nezadá znovu (dostane e-mail).',
  previous: 'Šlo o dosavadní Stripe předplatné; karta pro další období je zadaná — nic dalšího není potřeba.',
}
export const lostHow = (which: unknown): string => LOST_HOW[String(which || 'current')] || LOST_HOW.current

/** E-mail má smysl jen tam, kde zákazník kartu znovu zadat může: měsíční platba (teď nebo od dalšího období). */
export function cardLostWanted(sub: Row | null): boolean {
  return !!sub && ['active', 'suspended'].includes(String(sub.status)) && (sub.billing === 'monthly' || sub.next_billing === 'monthly')
}

/** Do kdy má zákazník zaplaceno (měsíční: paid_until, jinak konec období). */
export const paidUntilOf = (sub: Row): unknown => sub.paid_until || sub.ends_at

/** Už k této ztrátě karty e-mail odešel z jiné události (posledních 24 h)? */
export async function cardLostAlreadyMailed(sb: Sb, subId: string, exceptEventId: unknown, nowMs: number): Promise<boolean> {
  try {
    const { data } = await sb.from('subscription_events').select('id, data').eq('subscription_id', subId).eq('type', 'card_lost')
      .gte('created_at', new Date(nowMs - 24 * 3600e3).toISOString()).limit(20)
    return ((data || []) as Row[]).some((e) => String(e.id) !== String(exceptEventId)
      && Array.isArray(((e.data || {}) as Row).mailed) && (((e.data as Row).mailed) as string[]).includes(CARD_LOST_SLUG))
  } catch { return false }
}

/** Webhook: postará se, aby e-mail odešel — přes událost `card_lost` (cron), nouzově přímo. Nikdy nevyhodí. */
export async function raiseCardLost(sb: Sb, sub: Row, stripeSub: string, reason: string, nowMs = Date.now()): Promise<'event_exists' | 'event_raised' | 'mailed' | 'skip' | 'failed'> {
  if (!cardLostWanted(sub)) return 'skip'
  const subId = String(sub.id)
  try {
    // SQL (`subscription_card_lost`) událost právě zapsalo → pošle ji cron, tady nic
    const { data } = await sb.from('subscription_events').select('id').eq('subscription_id', subId).eq('type', 'card_lost')
      .gte('created_at', new Date(nowMs - 15 * 60e3).toISOString()).limit(1)
    if (data?.length) return 'event_exists'
  } catch { /* zkusit zapsat */ }
  const r = await rpc(sb, '_sub_event', { p_sub: subId, p_type: 'card_lost', p_data: { stripe_subscription: stripeSub, reason, by: 'webhook' },
    p_dedupe: cardLostKey(stripeSub), p_notify: true, p_booking: null })
  if (!r.error) return r.data?.value === false ? 'event_exists' : 'event_raised'
  // událost nejde zapsat → e-mail přímo; opakované doručení webhooku zastaví klíč idempotence u poskytovatele
  try {
    const { data: p } = await sb.from('profiles').select('id, email, full_name, language').eq('id', sub.user_id).maybeSingle()
    const lang = subLang(sub.language || p?.language)
    const m = await sendSubMail({ slug: CARD_LOST_SLUG, lang, to: String(p?.email || ''), customerId: String(sub.user_id || '') || null,
      vars: { ...baseVars(sub, p as Row | null, lang), paid_until: fmtDate(paidUntilOf(sub), lang) }, idemKey: `sub-cardlost-${subId}-${stripeSub}` })
    return m.ok ? 'mailed' : 'failed'
  } catch { return 'failed' }
}
