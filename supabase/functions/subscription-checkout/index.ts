// ===== subscription-checkout =====
// MotoGo24 Předplatné — koupě a platby zákazníka (P2b §2–5, P11b 4.6–4.8). Web i appka volají POST s JWT zákazníka.
//   action 'buy'     — koupě: karta = Stripe Checkout (Subscription měsíčně / ročně), převod / krypto = roční objednávka;
//                      `codes` = slevové kódy / dárkové poukazy (sleva na první období; bez SQL slev → `discount_unsupported`)
//   action 'cancel_pending' — zákazník ruší svou nezaplacenou koupi (cancel.ts; bez SQL → `cancel_unsupported`)
//   action 'upgrade' — vyšší tarif: karta = doklad Stripe přesně na doplatek z nabídky SQL (nekaretní předplatné:
//                      Checkout objednávky), převod / krypto = objednávka; pay_method card | bank | crypto vždy (P13 B5)
//   action 'pay'     — úhrada: karta = otevřený doklad Stripe, jinak Checkout objednávky; převod / krypto = objednávka
//                      renewal / accelerated / installments (účel se odvodí ze stavu, když ho klient nepošle)
//   action 'switch_monthly' — přechod roční → měsíční platba kartou od dalšího období (P13 B3)
//   action 'rebind_card'    — nová karta měsíčního předplatného, kterému zaniklo Stripe předplatné (P13 F)
//   action 'order_status'   — co se stalo se zaplacenou objednávkou předplatného (applied / revived / not_revived; P13 F)
//   action 'portal'  — Stripe zákaznický portál (výměna karty předplatného)
// Ostatní volby (obnovení, tarif dalšího období, start hned, odstoupení, stav) volá klient přímo jako RPC (P12).
// verify_jwt = false (config.toml): token ověřuje funkce sama (auth.getUser). Bez SQL předplatného → 503 `subscription_unavailable`.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { CORS, json, subAvailable, subLang } from '../_shared/subscription/core.ts'
import { buy } from './buy.ts'
import { cancelPending } from './cancel.ts'
import { pay, portal, upgrade } from './pay.ts'
import { orderStatus } from './order.ts'
import { rebindCard, switchMonthly } from './switch.ts'
import { withReasons } from '../_shared/reasons/response.ts'

export type Ctx = {
  // deno-lint-ignore no-explicit-any
  sb: any; user: { id: string; email: string | null }; body: Record<string, unknown>; req: Request; lang: ReturnType<typeof subLang>
}

/** Každé odmítnutí nese strojový kód v `error` i `code` (web čte `reason || code || error` — P13 F7). */
export async function withCode(res: Response): Promise<Response> {
  if (res.status < 400) return res
  try {
    const j = await res.clone().json()
    if (j && j.success === false && j.error && !j.code) return json({ ...j, code: j.error }, res.status)
  } catch { /* není JSON */ }
  return res
}

Deno.serve((req: Request) => withReasons(req, serve, { cors: CORS, source: 'subscription-checkout' }))

async function serve(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ success: false, error: 'method_not_allowed' }, 405)
  const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) ?? '')
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  let user: Ctx['user'] | null = null
  try {
    const { data } = token ? await sb.auth.getUser(token) : { data: { user: null } }
    if (data?.user) user = { id: data.user.id, email: data.user.email ?? null }
  } catch { /* neplatný token */ }
  if (!user) return json({ success: false, error: 'unauthenticated', code: 'auth_required' }, 401)
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { return json({ success: false, error: 'invalid_json' }, 400) }
  if (!(await subAvailable(sb))) return json({ success: false, error: 'subscription_unavailable', code: 'subscription_unavailable' }, 503)
  const ctx: Ctx = { sb, user, body, req, lang: subLang(body.locale ?? body.language) }
  try {
    switch (String(body.action || '')) {
      case 'buy': return await withCode(await buy(ctx))
      case 'cancel_pending': return await withCode(await cancelPending(ctx))
      case 'upgrade': return await withCode(await upgrade(ctx))
      case 'pay': return await withCode(await pay(ctx))
      case 'switch_monthly': return await withCode(await switchMonthly(ctx))
      case 'rebind_card': return await withCode(await rebindCard(ctx))
      case 'order_status': return await withCode(await orderStatus(ctx))
      case 'portal': return await withCode(await portal(ctx))
      default: return json({ success: false, error: 'unknown_action', code: 'unknown_action' }, 400)
    }
  } catch (e) {
    try { await sb.from('debug_log').insert({ source: 'subscription-checkout', action: String(body.action || ''), status: 'error',
      error_message: (e as Error).message, request_data: { user_id: user.id } }) } catch { /* ignore */ }
    return json({ success: false, error: 'internal_error', code: 'internal_error' }, 500)
  }
}
