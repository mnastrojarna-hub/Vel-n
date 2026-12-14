// ===== subscription-cron =====
// MotoGo24 Předplatné — zpracování událostí s `notify` (subscription_events) po subscription_tick (pg_cron, hodinově)
// nebo ručně: e-maily (P6), Stripe (obnovení 3 dny předem, konec, zastavení, vratky), upozornění obsluze.
// Jen service_role / admin (volá ho subscription_tick přes net.http_post). Výsledek: subscription_events_mark (ok / chyba
// k dalšímu pokusu; po 5 neúspěších upozornění obsluze a uzavření). Bez SQL předplatného → { skipped: true }.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { CORS, json, loadSub, rpc, type Row, subAvailable, subLog, SVC_KEY } from '../_shared/subscription/core.ts'
import { adminNotice } from '../_shared/subscription/mail.ts'
import { trustedCallerKind } from '../_shared/auth.ts'
import { stripe } from '../process-payment/stripe-customer.ts'
import { loadCfg, makeCtx, type Res } from './ctx.ts'
import { dispatch } from './dispatch.ts'

const MAX_ATTEMPTS = 5
const BATCH = 40

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  // služba (subscription_tick) nebo aktivní admin (ruční spuštění z Velínu)
  if (!(await trustedCallerKind(req))) return json({ success: false, error: 'forbidden' }, 403)
  const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', SVC_KEY())
  if (!(await subAvailable(sb))) return json({ success: true, skipped: true })
  const { data: events, error } = await sb.from('subscription_events')
    .select('id, subscription_id, booking_id, type, data, created_at, dedupe_key')
    .eq('notify', true).is('processed_at', null).order('created_at', { ascending: true }).limit(BATCH)
  if (error) return json({ success: false, error: error.message }, 500)
  const cfg = await loadCfg(sb)
  const done: number[] = []
  const out: Row[] = []
  for (const e of (events || []) as Row[]) {
    const id = Number(e.id)
    const tries = Number(((e.data || {}) as Row).attempts || 0)
    let res: Res
    try {
      const sub = await loadSub(sb, String(e.subscription_id))
      if (!sub) res = 'ok'
      else res = await dispatch(await makeCtx(sb, stripe, sub, cfg), e)
    } catch (err) { res = { error: (err as Error).message } }
    if (res === 'ok') done.push(id)
    else if (res !== 'defer') {
      if (tries + 1 >= MAX_ATTEMPTS) {
        done.push(id)
        await adminNotice('Událost předplatného se nepodařilo zpracovat', [['Událost', `${String(e.type)} #${id}`], ['Chyba', res.error]])
      } else await rpc(sb, 'subscription_events_mark', { p_ids: [id], p_error: res.error })
    }
    out.push({ id, type: e.type, result: typeof res === 'string' ? res : res.error })
  }
  if (done.length) await rpc(sb, 'subscription_events_mark', { p_ids: done, p_error: null })
  if (out.length) await subLog(sb, 'cron_run', 'ok', { events: out })
  return json({ success: true, processed: done.length, events: out })
})
