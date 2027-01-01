// ===== crypto-sync/handler.ts =====
// Vstup edge funkce crypto-sync: ověření volajícího (opsané z fio-sync/handler.ts: service key / service_role JWT /
// klíč z app_settings / admin JWT) + akce:
//   {} / {action:'sync'}                 běh synchronizace (cron crypto_sync_tick; Velín „Synchronizovat teď“)
//   {action:'process', request_id}       přepočet + potvrzení jednoho požadavku
//   {action:'overview'}                  přehled pro Velín (RPC admin_crypto_overview pod JWT volajícího)
//   {action:'derive_preview', asset, xpub?, addr_type?}   prvních 5 adres z veřejného klíče (nic neukládá)
//   {action:'wallet_fill', asset}        zásoba adres z uloženého klíče + prvních 5 k ověření
//   {action:'wallet_save', asset, mode, xpub?, address?, addr_type?, min_confirmations?}   uložit peněženku (kontrola
//                                        adresy vč. kontrolního součtu Etherea → RPC admin_crypto_wallet_save)
//   derive_preview / wallet_fill / wallet_save: z Velína JEN superadmin (běžný admin veřejný klíč nevidí — L19)
//   pair / pair_cross / resolve / fetch_tx → admin-actions.ts; refund_* → refund-admin.ts
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isServiceRole } from '../_shared/auth.ts';
import { cryptoSqlMissing } from '../_shared/crypto/request.ts';
import { processOne, runSync } from './run.ts';
import { derivePreview, walletFill, walletSave } from './wallet.ts';
import { adminAction } from './admin-actions.ts';
import { ADMIN_ONLY, SERVICE_ONLY } from './refund-admin.ts';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};
const json = (o, status = 200)=>new Response(JSON.stringify(o), {
    status,
    headers: {
      ...CORS,
      'Content-Type': 'application/json'
    }
  });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function handle(req) {
  if (req.method === 'OPTIONS') return new Response('ok', {
    headers: CORS
  });
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
  const SERVICE_KEY = Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const ANON_KEY = Deno.env.get('SB_PUBLISHABLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  const sb = createClient(SUPABASE_URL, SERVICE_KEY);
  // ── Auth: service key / service_role claim / klíč z app_settings / admin JWT (jako fio-sync) ──
  let bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (bearer.length > 1 && bearer.startsWith('"') && bearer.endsWith('"')) bearer = bearer.slice(1, -1);
  const svcMatch = bearer.length > 0 && bearer === SERVICE_KEY;
  const roleMatch = !svcMatch && await isServiceRole(bearer);
  let appMatch = false;
  if (!svcMatch && !roleMatch && bearer.length > 0) {
    const { data: row } = await sb.from('app_settings').select('value').eq('key', 'service_role_key').maybeSingle();
    appMatch = !!row && bearer === String(row.value ?? '').replace(/^"|"$/g, '');
  }
  let adminMatch = false;
  const callerClient = ()=>createClient(SUPABASE_URL, ANON_KEY, {
      global: {
        headers: {
          Authorization: `Bearer ${bearer}`
        }
      }
    });
  if (!svcMatch && !roleMatch && !appMatch && bearer.length > 0) {
    try {
      const { data: isAdmin } = await callerClient().rpc('is_admin');
      adminMatch = isAdmin === true;
    } catch (_) {}
  }
  if (!svcMatch && !roleMatch && !appMatch && !adminMatch) return json({
    success: false,
    error: 'forbidden'
  }, 403);
  const service = svcMatch || roleMatch || appMatch;
  const body = await req.json().catch(()=>({}));
  const action = typeof body?.action === 'string' ? body.action : 'sync';
  const env = {
    url: SUPABASE_URL,
    key: SERVICE_KEY
  };
  try {
    if (action === 'sync') {
      const r = await runSync(sb, env);
      return json(r.body, r.status);
    }
    if (action === 'process') {
      if (typeof body.request_id !== 'string' || !UUID.test(body.request_id)) return json({
        success: false,
        error: 'missing_request_id'
      }, 400);
      return json(await processOne(sb, env, body.request_id));
    }
    if (action === 'overview') {
      // service volající nemá is_admin() → přehled jen pro admina (RPC pod jeho JWT)
      if (service) return json({
        success: false,
        error: 'admin_only'
      }, 400);
      const { data, error } = await callerClient().rpc('admin_crypto_overview');
      if (error) return json({
        success: false,
        error: cryptoSqlMissing(error) ? 'crypto_unavailable' : 'overview_failed'
      }, 400);
      return json(data);
    }
    if (action === 'derive_preview' || action === 'wallet_fill' || action === 'wallet_save') {
      if (!service) {
        // L19: veřejný klíč peněženky (z něj jdou odvodit všechny adresy a zůstatky) jen superadminovi
        let sup = false;
        try {
          sup = (await callerClient().rpc('is_superadmin')).data === true;
        } catch  {}
        if (!sup) return json({
          success: false,
          error: 'forbidden'
        }, 403);
      }
      if (action === 'wallet_save') {
        if (service) return json({
          success: false,
          error: 'admin_only'
        }, 400);
        return json(await walletSave(callerClient, body));
      }
      return json(action === 'derive_preview' ? await derivePreview(sb, body) : await walletFill(sb, body.asset));
    }
    // rozhodnutí obsluhy se audituje pod jejím účtem — server je za ni nedělá
    if (ADMIN_ONLY.includes(action) && service) return json({
      success: false,
      error: 'admin_only'
    }, 400);
    // e-maily zařazené z SQL (pg_net) — jen server
    if (SERVICE_ONLY.includes(action) && !service) return json({
      success: false,
      error: 'forbidden'
    }, 403);
    const r = await adminAction({
      sb,
      caller: callerClient,
      env,
      service
    }, action, body);
    if (r) return json(r.body, r.status);
    return json({
      success: false,
      error: 'unknown_action'
    }, 400);
  } catch (e) {
    console.error('[crypto-sync]', action, e.message);
    return json({
      success: false,
      error: 'internal_error'
    }, 500);
  }
}
