// ===== crypto-payment/handler.ts =====
// Ověření volajícího + rozcestník akcí (popis v index.ts). Uvnitř běží service role; oprávnění hlídá funkce sama:
//   rezervace  vlastník (JWT) / admin / server; bez přihlášení jen WEBOVÁ rezervace (znalost UUID — jako qr-payment)
//   request_id / order_id   znalost UUID = oprávnění (jen platební údaje, žádné osobní)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { authClassify } from '../_shared/auth.ts'
import { assetPublic, isAsset, ASSETS } from '../_shared/crypto/assets.ts'
import { cryptoSqlMissing, requestDetails } from '../_shared/crypto/request.ts'
import { handleCreate } from './create.ts'
import { bookingHold } from './hold.ts'
import { handleRefundGet, handleRefundSet } from './refund-actions.ts'
import { allow, clientIp } from './limit.ts'
import { type Caller, CORS, fail, isUuid, json, privileged, type Row, type Sb } from './util.ts'

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return fail('method_not_allowed', 405)
  const url = Deno.env.get('SUPABASE_URL') || ''
  const key = (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) || ''
  const sb = createClient(url, key)
  const body = (await req.json().catch(() => ({}))) as Row
  const action = typeof body?.action === 'string' ? body.action : ''
  const ip = clientIp(req)
  try {
    if (action === 'refund_get') {
      if (!allow('rg:' + ip, 30, 60_000)) return fail('rate_limited', 429)
      return await handleRefundGet(sb, body)
    }
    if (action === 'refund_set') {
      if (!allow('rs:' + ip, 10, 600_000)) return fail('rate_limited', 429)
      return await handleRefundSet(sb, body)
    }
    const caller = await authClassify(req) as Caller
    if (action === 'options') return await options(req, caller, body)
    if (action === 'create') {
      if (!privileged(caller) && !allow('cr:' + ip, 12, 60_000)) return fail('rate_limited', 429)
      return await handleCreate(sb, caller, body, { url, key }, ip)
    }
    if (action === 'request') {
      if (!privileged(caller) && !allow('rq:' + ip, 120, 60_000)) return fail('rate_limited', 429)
      return await readRequest(sb, caller, body)
    }
    if (action === 'cancel') return await cancel(sb, caller, body)
    return fail('unknown_action')
  } catch (e) {
    console.error('[crypto-payment]', action, (e as Error).message)
    return fail('internal_error', 500)
  }
}

/** Mince k nabídce. RPC běží pod JWT volajícího (admin vidí i při vypnutém přepínači). */
async function options(req: Request, caller: Caller, body: Row): Promise<Response> {
  const source = body.source === 'app' || body.source === 'app_ios' ? body.source : 'web'
  const anon = (Deno.env.get('SB_PUBLISHABLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY')) || ''
  const auth = req.headers.get('Authorization') || ''
  const client = caller.kind === 'user' || caller.kind === 'admin'
    ? createClient(Deno.env.get('SUPABASE_URL') || '', anon, { global: { headers: { Authorization: auth } } })
    : createClient(Deno.env.get('SUPABASE_URL') || '', anon)
  const off = { success: true, enabled: false, assets: [] as unknown[] }
  try {
    const { data, error } = await client.rpc('get_crypto_payment_options', { p_source: source })
    if (error) return json(cryptoSqlMissing(error) ? off : { ...off, error: 'options_failed' })
    const d = (data || {}) as Row
    const assets = (Array.isArray(d.assets) ? d.assets as Row[] : []).filter((a) => isAsset(a.asset)).map((a) => ({
      ...assetPublic(ASSETS[a.asset as keyof typeof ASSETS]), min_confirmations: Number(a.min_confirmations) || 0,
    }))
    // R3-4: se známou rezervací i SKUTEČNÝ konec držení pro nový požadavek (kratší, když už dřív jeden vznikl)
    let hold: Record<string, unknown> = {}
    const qb = Number(d.quote_minutes_booking) || null
    if (isUuid(body.booking_id) && qb && d.enabled === true) {
      const sb = createClient(Deno.env.get('SUPABASE_URL') || '', (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) || '')
      if (await bookingAccess(sb, caller, body.booking_id) === 'ok') hold = (await bookingHold(sb, body.booking_id, qb)) || {}
    }
    return json({ success: true, enabled: d.enabled === true && assets.length > 0, assets,
      quote_minutes_booking: qb, quote_minutes_other: Number(d.quote_minutes_other) || null,
      min_czk: Number(d.min_czk) || null, ...hold })
  } catch { return json(off) }
}

/** Smí volající číst / rušit platbu rezervace? (vlastník, admin, server, nebo webová rezervace) */
export async function bookingAccess(sb: Sb, caller: Caller, bookingId: string): Promise<'ok' | 'not_found' | 'forbidden'> {
  const { data: b } = await sb.from('bookings').select('id, user_id, booking_source').eq('id', bookingId).maybeSingle()
  if (!b) return 'not_found'
  if (privileged(caller)) return 'ok'
  if (caller.kind === 'user' && caller.userId && caller.userId === b.user_id) return 'ok'
  return b.booking_source === 'web' ? 'ok' : 'forbidden'
}

async function readRequest(sb: Sb, caller: Caller, body: Row): Promise<Response> {
  const rId = isUuid(body.request_id) ? body.request_id : null
  const oId = !rId && isUuid(body.order_id) ? body.order_id : null
  const bId = !rId && !oId && isUuid(body.booking_id) ? body.booking_id : null
  if (!rId && !oId && !bId) return fail('missing_identifier')
  if (bId) {
    const acc = await bookingAccess(sb, caller, bId)
    if (acc === 'not_found') return json({ success: true, status: 'none' })
    if (acc === 'forbidden') return fail('login_required', 401)
  }
  const { data, error } = await sb.rpc('get_crypto_payment_request', { p_request_id: rId, p_booking_id: bId, p_order_id: oId })
  if (error) return cryptoSqlMissing(error) ? fail('crypto_unavailable', 503) : fail('request_failed', 500)
  const d = (data || {}) as Row
  if (d.error) return fail(String(d.error), d.error === 'login_required' ? 401 : 400)
  if (d.status === 'none') return json({ success: true, status: 'none' })
  return json({ success: true, ...requestDetails(d) })
}

async function cancel(sb: Sb, caller: Caller, body: Row): Promise<Response> {
  if (!isUuid(body.request_id)) return fail('missing_request_id')
  const { data: r, error } = await sb.from('crypto_payment_requests').select('id, booking_id, order_id, status').eq('id', body.request_id).maybeSingle()
  if (error) return cryptoSqlMissing(error) ? fail('crypto_unavailable', 503) : fail('request_failed', 500)
  if (!r) return fail('not_found', 404)
  if (r.booking_id) {
    const acc = await bookingAccess(sb, caller, String(r.booking_id))
    if (acc === 'forbidden') return fail('forbidden', 403)
  }
  const note = privileged(caller) ? (typeof body.note === 'string' ? body.note.slice(0, 200) : null) : 'zrušeno zákazníkem'
  const { data, error: e2 } = await sb.rpc('cancel_crypto_payment_request', { p_request_id: r.id, p_note: note })
  if (e2) return fail('cancel_failed', 500)
  const d = (data || {}) as Row
  if (d.success !== true) return json({ success: false, error: d.error || 'cancel_failed', status: d.status ?? null }, d.error === 'wrong_status' ? 409 : 400)
  return json({ success: true, request_id: r.id, status: 'cancelled' })
}
