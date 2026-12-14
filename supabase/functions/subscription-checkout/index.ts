// ===== subscription-checkout =====
// MotoGo24 Předplatné — koupě a platby zákazníka (P2b §2–5, P11b 4.6–4.8). Web i appka volají POST s JWT zákazníka.
//   action 'buy'     — koupě: karta = Stripe Checkout (Subscription měsíčně / ročně), převod / krypto = roční objednávka
//   action 'upgrade' — vyšší tarif: karta = Stripe (doplatek fakturou s dorovnáním), převod / krypto = objednávka
//   action 'pay'     — úhrada: karta = odkaz na otevřenou fakturu Stripe; převod / krypto = objednávka renewal / accelerated / installments
//   action 'portal'  — Stripe zákaznický portál (výměna karty předplatného)
// Ostatní volby (obnovení, tarif dalšího období, start hned, odstoupení, stav) volá klient přímo jako RPC (P12).
// verify_jwt = false (config.toml): token ověřuje funkce sama (auth.getUser). Bez SQL předplatného → 503 `subscription_unavailable`.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { CORS, json, subAvailable, subLang } from '../_shared/subscription/core.ts'
import { buy } from './buy.ts'
import { pay, portal, upgrade } from './pay.ts'

export type Ctx = {
  // deno-lint-ignore no-explicit-any
  sb: any; user: { id: string; email: string | null }; body: Record<string, unknown>; req: Request; lang: ReturnType<typeof subLang>
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ success: false, error: 'method_not_allowed' }, 405)
  const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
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
      case 'buy': return await buy(ctx)
      case 'upgrade': return await upgrade(ctx)
      case 'pay': return await pay(ctx)
      case 'portal': return await portal(ctx)
      default: return json({ success: false, error: 'unknown_action' }, 400)
    }
  } catch (e) {
    try { await sb.from('debug_log').insert({ source: 'subscription-checkout', action: String(body.action || ''), status: 'error',
      error_message: (e as Error).message, request_data: { user_id: user.id } }) } catch { /* ignore */ }
    return json({ success: false, error: 'internal_error' }, 500)
  }
})
