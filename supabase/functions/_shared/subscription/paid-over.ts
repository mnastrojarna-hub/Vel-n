// ===== _shared/subscription/paid-over.ts =====
// R1-1: platba za rezervaci, kterou mezitím potvrdilo PŘEDPLATNÉ (0 Kč, payment_method 'subscription'), se nikdy tiše
// nenechá: karta → celá automatická vratka (jednou — zámek a klíč v duplicate-payment.ts), převod / krypto → ruční
// vratka ve frontě obsluhy. Rezervace s doplatkem (doprava, dny navíc) má payment_method podle skutečné platby →
// sem nespadne. Bez SQL předplatného (chybí sloupec subscription_id) vždy false = dnešní chování.
import { refundDuplicatePayment, type StripeDupLike } from '../duplicate-payment.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
export const SUB_KEEP = 'předplatné — rezervaci potvrdilo předplatné, platba nebyla potřeba'
export const SUB_PAID_OVER_NOTE = 'rezervace je hrazená předplatným — platba je navíc, vraťte ji'

/** Je rezervace zaplacená předplatným (potvrzená za 0 Kč)? */
export async function bookingPaidBySubscription(sb: Sb, bookingId: string): Promise<boolean> {
  try {
    const { data, error } = await sb.from('bookings').select('payment_status, payment_method, subscription_id').eq('id', bookingId).maybeSingle()
    if (error || !data) return false
    return data.payment_status === 'paid' && data.payment_method === 'subscription' && !!data.subscription_id
  } catch { return false }
}

/** Karta: platba `piId` přišla k rezervaci hrazené předplatným → vrátit celou. true = vyřízeno tady (volající už nic nevrací).
 *  Platba s přibalenou objednávkou e-shopu se nevrací sama (zboží je z téže platby) — jen obsluha. */
export async function refundCardPaidOverSubscription(sb: Sb, stripe: StripeDupLike, a: { bookingId: string; piId: string; via: string }): Promise<boolean> {
  if (!a.piId || !(await bookingPaidBySubscription(sb, a.bookingId))) return false
  let amountCzk = 0, bundled = false, mine = true
  try {
    const pi = await stripe.paymentIntents.retrieve(a.piId)
    amountCzk = Number(pi?.amount || 0) / 100
    const md = (pi?.metadata || {}) as Record<string, string>
    bundled = !!md.shop_order_id
    // jen platba CELÉ rezervace; doplatek úpravy (dny navíc, doprava) jde jinou cestou a nikdy sem nepatří
    mine = (md.type || 'booking') === 'booking' && (!md.booking_id || md.booking_id === a.bookingId)
  } catch { /* částka jen do e-mailu */ }
  if (!mine) return false
  await refundDuplicatePayment(sb, stripe, { piId: a.piId, table: 'bookings', refId: a.bookingId, keepRef: SUB_KEEP,
    amountCzk, via: a.via + ' / předplatné', autoRefund: !bundled })
  return true
}

/** P13 C2 — `confirm_payment` odmítl oživit zrušenou výpůjčku z předplatného (`sub_not_revived`): rezervace zůstává
 *  zrušená, platba je zapsaná a vrací se celá přes process-refund (dobropis). SQL vratku odesílá samo, jenže u karty
 *  v té chvíli ještě nemusí znát PaymentIntent → tady se nejdřív uloží a vratka se vyžádá znovu (process-refund stejnou
 *  částku do 15 min nezdvojí; Stripe nevrátí víc, než bylo strženo). Vrací true, když vratku process-refund přijal. */
export async function refundNotRevivedBooking(sb: Sb, a: { bookingId: string; piId?: string | null; sessionId?: string | null; code?: string | null; via: string },
  fetchImpl: typeof fetch = fetch): Promise<boolean> {
  let total = 0
  try {
    if (a.piId) {
      await sb.from('bookings').update({ stripe_payment_intent_id: a.piId, ...(a.sessionId ? { stripe_session_id: a.sessionId } : {}) })
        .eq('id', a.bookingId).is('stripe_payment_intent_id', null)
    }
    const { data } = await sb.from('bookings').select('total_price').eq('id', a.bookingId).maybeSingle()
    total = Number(data?.total_price || 0)
  } catch { /* vratku zkusíme i tak */ }
  let ok = false, detail = ''
  if (total > 0) {
    try {
      const url = Deno.env.get('SUPABASE_URL') ?? '', key = (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) ?? ''
      const r = await fetchImpl(`${url}/functions/v1/process-refund`, { method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, apikey: key },
        body: JSON.stringify({ booking_id: a.bookingId, amount: total, reason: 'subscription_late_payment', source: 'subscription' }) })
      const j = await r.json().catch(() => ({})) as Record<string, unknown>
      ok = r.ok && j?.success !== false
      detail = String(j?.code || j?.error || '')
    } catch (e) { detail = (e as Error).message }
  }
  try {
    await sb.from('debug_log').insert({ source: 'subscription', action: 'booking_not_revived', component: a.via, status: ok || total <= 0 ? 'warning' : 'error',
      request_data: { booking_id: a.bookingId, payment_ref: a.piId || a.sessionId || null, code: a.code || null, amount: total },
      error_message: ok || total <= 0 ? null : 'vratka se nepodařila: ' + detail })
  } catch { /* ignore */ }
  if (!ok && total > 0) {
    // vratka neprošla ani napodruhé → člověk (peníze jsou stržené za zrušenou rezervaci)
    try {
      const url = Deno.env.get('SUPABASE_URL') ?? '', key = (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) ?? ''
      await fetchImpl(`${url}/functions/v1/send-email`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, apikey: key },
        body: JSON.stringify({ to: 'info@motogo24.cz', subject: `⚠️ Předplatné: vratka pozdní platby se nepodařila — rezervace #${a.bookingId.slice(-8).toUpperCase()}`,
          idempotency_key: `sub-notrev-${a.bookingId}-${String(a.piId || a.sessionId || 'x').slice(-24)}`,
          raw_html: `<p>Platba ${a.piId || a.sessionId || ''} (${total} Kč) přišla ke zrušené výpůjčce z předplatného, kterou už nešlo obnovit (${a.code || 'sub_ended'}). `
            + `Automatická vratka se nepodařila (${detail || 'bez odpovědi'}) — <strong>vraťte celou částku ručně</strong> (Velín → rezervace → Vrátit platbu).</p>` }) })
    } catch { /* ignore */ }
  }
  return ok
}
