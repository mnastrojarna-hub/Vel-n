// ===== subscription-cron =====
// MotoGo24 Předplatné — zpracování událostí s `notify` (subscription_events): e-maily (P6), Stripe (obnovení 3 dny
// předem, konec, zastavení, vratky, srovnání po platbě mimo Stripe), upozornění obsluze. Volá ho subscription_tick
// (pg_cron), rozdělovač každých pár minut a edge funkce hned po platbě (`kickCron`) — souběh je bezpečný (run.ts).
// Jen service_role / admin. Bez SQL předplatného → { skipped: true }.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { CORS, json, kickCron, subAvailable, SVC_KEY } from '../_shared/subscription/core.ts';
import { trustedCallerKind } from '../_shared/auth.ts';
import { stripe } from '../process-payment/stripe-customer.ts';
import { runCron } from './run.ts';
Deno.serve(async (req)=>{
  if (req.method === 'OPTIONS') return new Response('ok', {
    headers: CORS
  });
  // služba (subscription_tick, webhook, potvrzení platby) nebo aktivní admin (ruční spuštění z Velínu)
  if (!await trustedCallerKind(req)) return json({
    success: false,
    error: 'forbidden'
  }, 403);
  const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', SVC_KEY());
  if (!await subAvailable(sb)) return json({
    success: true,
    skipped: true
  });
  const res = await runCron(sb, stripe);
  // nestihlo se vše v časovém okně → navázat dalším během (neblokuje odpověď déle než 0,5 s)
  if (res.more === true) await kickCron(500);
  return json(res, res.success === false ? 500 : 200);
});
