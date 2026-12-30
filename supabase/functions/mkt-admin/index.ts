// mkt-admin — obsluha sekce Velínu „Marketing“ (seriál, sítě, kampaně).
//
// Akce (POST, JSON { action }):
//   status   co je nasazené a připojené: databázová část, které přístupy jsou uložené (jen ano / ne,
//            nikdy hodnota), poslední hlášení pracovníka
//   kick     probudí pracovníka (GitHub Actions workflow marketing-worker.yml), když ve frontě čeká práce;
//            volá plánovač mkt_tick (service) i Velín po zařazení práce; { check: true } z Velínu = jen ať pracovník
//            ohlásí, které přístupy má (spustí se i při vypnutém vypínači a prázdné frontě)
//   test     zkouška spojení: { service: 'meta' | 'youtube' | 'github' } — jen čtení, nic nemění
//   meta_media  podklady z Facebooku pro zálohu (příspěvky stránky, obrázky a texty reklam) — jen čtení,
//            jen pro server (pracovník); vrací adresy obrázků a texty bez tokenu, viz media.ts
//   meta_conv   zaplacená rezervace z reklamy na Facebooku → Meta (jen server, jen když je hlášení zapnuté);
//            { part: 'pixel' } = zkouška, zda je měřicí kód webu dosažitelný (jen čte), viz conv.ts
//   meta_ads    správce kampaní na Facebooku a Instagramu: změna rozpočtu, pozastavení / zapnutí a založení
//            kampaně (vždy pozastavené) — jen server a jen když je zápis ve Velínu zapnutý, viz ads.ts
// Volat smí server (cron) a účet Velínu s přístupem do Marketingu. Bez SQL 20261226* vrací sql_missing.
// Přístupy (Supabase → Edge Functions → Secrets), všechny volitelné — co chybí, to se jen ohlásí:
//   MKT_GITHUB_TOKEN (spouštění workflow), MKT_META_TOKEN (Instagram + Facebook),
//   MKT_YT_CLIENT_ID, MKT_YT_CLIENT_SECRET, MKT_YT_REFRESH_TOKEN (YouTube).
// Moduly: status.ts, kick.ts, test.ts, media.ts, conv.ts, ads.ts; společné _shared/mkt/core.ts.
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { CORS, json, loadSettings, mktCaller, serviceClient } from '../_shared/mkt/core.ts';
import { buildStatus } from './status.ts';
import { kickWorker } from './kick.ts';
import { testService } from './test.ts';
import { metaMedia } from './media.ts';
import { metaConversion } from './conv.ts';
import { metaAds } from './ads.ts';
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
  const action = typeof body.action === 'string' ? body.action : 'status';
  try {
    const { missing, settings } = await loadSettings(sb);
    if (action === 'status') return json(await buildStatus(sb, missing, settings));
    if (missing) return json({
      success: false,
      error: 'sql_missing'
    });
    if (action === 'kick') return json(await kickWorker(sb, settings, caller.kind, body.check === true));
    if (action === 'test') return json(await testService(settings, String(body.service || '')));
    if (action === 'meta_media') return caller.kind === 'service' ? json(await metaMedia(settings, body)) : json({
      success: false,
      error: 'forbidden'
    }, 403);
    if (action === 'meta_ads') return caller.kind === 'service' ? json(await metaAds(settings, body)) : json({
      success: false,
      error: 'forbidden'
    }, 403);
    if (action === 'meta_conv') return json(await metaConversion(settings, body, caller.kind === 'service'));
    return json({
      success: false,
      error: 'unknown_action'
    }, 400);
  } catch (e) {
    console.error('mkt-admin', action, e.message);
    return json({
      success: false,
      error: 'internal',
      detail: String(e.message || e).slice(0, 300)
    }, 500);
  }
});
