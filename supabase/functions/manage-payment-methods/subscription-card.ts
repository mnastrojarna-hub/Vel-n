// ===== manage-payment-methods/subscription-card.ts =====
// Karta předplatného (P11b 4.8): kartu, ze které Stripe strhává splátky / obnovení, nejde smazat, dokud zákazník
// nemá jinou uloženou kartu — s jinou kartou se předplatné nejdřív přepne na ni, pak se smaže. Bez SQL předplatného
// (tabulka chybí) nebo bez živého předplatného kartou → null = dnešní chování.
// deno-lint-ignore no-explicit-any
type Sb = any
// deno-lint-ignore no-explicit-any
type StripeLike = any

const H = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }

export async function subscriptionCardGuard(sb: Sb, stripe: StripeLike, userId: string, pmId: string): Promise<Response | null> {
  let subId: string | null = null
  try {
    const { data, error } = await sb.from('subscriptions').select('stripe_subscription_id')
      .eq('user_id', userId).eq('pay_channel', 'card').in('status', ['active', 'suspended'])
      .not('stripe_subscription_id', 'is', null).limit(1)
    if (error || !data?.length) return null
    subId = String(data[0].stripe_subscription_id)
  } catch { return null }
  let usesThis = false
  try {
    const sub = await stripe.subscriptions.retrieve(subId)
    if (sub?.status === 'canceled') return null
    const dpm = typeof sub?.default_payment_method === 'string' ? sub.default_payment_method : sub?.default_payment_method?.id
    usesThis = !dpm || dpm === pmId          // bez vlastní karty předplatné bere výchozí kartu zákazníka
  } catch { return null }
  if (!usesThis) return null
  let other: string | null = null
  try {
    const { data } = await sb.from('payment_methods').select('stripe_payment_method_id, is_default')
      .eq('user_id', userId).neq('stripe_payment_method_id', pmId).order('is_default', { ascending: false }).limit(1)
    other = data?.[0]?.stripe_payment_method_id ?? null
  } catch { /* žádná jiná */ }
  if (other) {
    try {
      await stripe.subscriptions.update(subId, { default_payment_method: other })
      return null
    } catch { /* nepřepnuto → odmítnout */ }
  }
  return new Response(JSON.stringify({ success: false, code: 'subscription_card',
    error: 'Z této karty se platí vaše předplatné MotoGo24. Nejdřív přidejte jinou kartu, pak tuto můžete smazat.' }),
  { status: 409, headers: H })
}
