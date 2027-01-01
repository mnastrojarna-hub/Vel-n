// mkt-publish — publikace příspěvků na Instagram, Facebook a YouTube a čtení jejich statistik.
//
// Akce (POST, JSON { action }):
//   publish   vezme příspěvky, kterým nastal čas (RPC mkt_claim_due_posts), a zveřejní je; rozpracované
//             nahrání (Instagram kontejner se zpracovává) dokončí při dalším běhu. Volá plánovač mkt_tick
//             každých 5 minut, z Velínu tlačítko „Zveřejnit teď“ ({ post_id } posune čas na teď).
//   metrics   jednou denně uloží čísla zveřejněných příspěvků (posledních 60 dní) do mkt_post_metrics.
// Při vypnutém hlavním vypínači (mkt_settings.master.enabled) nic nepublikuje. Síť bez zapnutí nebo bez
// přístupu dostane příspěvek do stavu „failed“ se srozumitelným důvodem — nic se neztratí, jde naplánovat znovu.
// Volat smí server (cron) a účet Velínu s přístupem do Marketingu. Bez SQL 20261226* vrací sql_missing.
// Přístupy: MKT_META_TOKEN (Instagram, Facebook), MKT_YT_CLIENT_ID / MKT_YT_CLIENT_SECRET / MKT_YT_REFRESH_TOKEN.
// Moduly: run.ts (běh), instagram.ts, facebook.ts, youtube.ts, metrics.ts; společné _shared/mkt/*.
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { CORS, json, loadSettings, masterOn, mktCaller, serviceClient } from '../_shared/mkt/core.ts';
import { runPublish } from './run.ts';
import { runMetrics } from './metrics.ts';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
serve(async (req)=>{
  if (req.method === 'OPTIONS') return new Response('ok', {
    headers: CORS
  });
  if (req.method !== 'POST') return json({
    success: false,
    error: 'method_not_allowed'
  }, 405);
  const sb = serviceClient();
  const caller = await mktCaller(req, sb);
  if (!caller.kind) return json({
    success: false,
    error: 'forbidden'
  }, 403);
  const body = await req.json().catch(()=>({}));
  const action = typeof body.action === 'string' ? body.action : 'publish';
  try {
    const { missing, settings } = await loadSettings(sb);
    if (missing) return json({
      success: false,
      error: 'sql_missing'
    });
    if (!masterOn(settings)) return json({
      success: false,
      error: 'master_off'
    });
    if (action === 'publish') {
      if (typeof body.post_id === 'string' && UUID.test(body.post_id)) {
        // čekající posune na teď; příspěvek s chybou zkusí od začátku znovu (Velín se předtím ptá)
        const now = Date.now();
        await sb.from('mkt_posts').update({
          status: 'scheduled',
          attempts: 0,
          error: null,
          publish_at: new Date(now - 10_000).toISOString(),
          updated_at: new Date(now).toISOString()
        }).eq('id', body.post_id).in('status', [
          'scheduled',
          'failed'
        ]);
      }
      return json(await runPublish(sb, settings));
    }
    if (action === 'metrics') return json(await runMetrics(sb, settings));
    return json({
      success: false,
      error: 'unknown_action'
    }, 400);
  } catch (e) {
    console.error('mkt-publish', action, e.message);
    return json({
      success: false,
      error: 'internal',
      detail: String(e.message || e).slice(0, 300)
    }, 500);
  }
});
