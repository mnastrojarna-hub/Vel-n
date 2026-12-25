/**
 * MotoGo24 — Slevomat Partner API klient
 * --------------------------------------
 * Ověření (voucherCheck) a uplatnění (voucherApply) Slevomat voucherů.
 * Dokumentace: https://www.slevomat.cz/api  (HTTP GET, JSON odpověď).
 *
 * Flow na webu (rezervace, pole „Kód poukazu"):
 *   1) action='check'  → ověří voucher u Slevomatu; je-li zaplacený a nepoužitý,
 *      namapuje variant/product → Kč hodnotu a založí řádek v `vouchers`
 *      (source='slevomat', status='active'). Web pak pokračuje jako u běžného
 *      dárkového poukazu (hodnota se odečte z ceny, zbytek se doplatí).
 *   2) action='apply'  → po zaplacení rezervace uplatní voucher u Slevomatu
 *      (voucherApply) a nastaví náš voucher na status='redeemed'.
 *
 * ⚠️ POZOR (z dokumentace): voucherCheck/voucherApply se NEVZTAHUJE na vouchery
 *    v kategorii „cestování" (chyba 1112/1212 = „voucher musí být uplatněn pouze
 *    skrze rezervaci"). Pokud Slevomat zařadí naši akci do cestování, tato cesta
 *    nefunguje a uplatnění musí jít přes jejich rezervační systém — NUTNO OVĚŘIT.
 *
 * Secret:   SLEVOMAT_PARTNER_TOKEN  (unikátní partnerský token)
 * Config:   app_settings.slevomat_voucher_map = { "<variant|product id>": <Kč>, ... }
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsResponse, jsonResponse, errorResponse, corsHeaders } from '../_shared/cors.ts';
import { isTrustedCaller, forbidden } from '../_shared/auth.ts';

const SLEVOMAT_API = 'https://www.slevomat.cz/api';

/** Slevomat chybové kódy → české hlášky (check 11xx, apply 12xx). */
const ERR: Record<number, string> = {
  1101: 'Chybí token nebo kód voucheru',
  1102: 'Neplatný partnerský token',
  1103: 'Voucher s tímto kódem neexistuje',
  1104: 'Objednávka voucheru nebyla zaplacena',
  1105: 'Voucher už byl uplatněn',
  1106: 'Voucher byl refundován',
  1107: 'Voucher nebo objednávka byly stornovány',
  1108: 'Akce už byla vyúčtována — nelze uplatnit další vouchery',
  1109: 'Platnost voucherů této akce ještě nezačala',
  1111: 'Interní chyba Slevomatu',
  1112: 'Voucher musí být uplatněn pouze přes rezervaci (kategorie cestování)',
};
/** Apply kódy 12xx mají stejný význam jako 11xx — namapuj na stejné hlášky. */
function errMsg(code: number): string {
  return ERR[code] ?? ERR[code - 100] ?? `Slevomat chyba ${code}`;
}

/**
 * Slevomat chybový kód → náš slevomat_apply_status (sledování ve `vouchers`).
 * Normalizuje apply (12xx) na check (11xx). 'already_redeemed' bereme jako
 * hotovo (voucher JE na Slevomatu uplatněn), zbytek je terminální chyba.
 * Neznámý/přechodný kód → 'failed' (může se zkusit znovu).
 */
function applyStatusFromCode(code: number): string {
  const c = code >= 1200 ? code - 100 : code;
  switch (c) {
    case 1105: return 'already_redeemed';
    case 1103: return 'invalid';
    case 1104: return 'not_paid';
    case 1106:
    case 1107: return 'cancelled';
    case 1108: // akce už vyúčtována — nelze uplatnit
    case 1112: return 'invalid'; // jen přes rezervaci (cestování) → API apply nepůjde
    // 1109 (platnost ještě nezačala) je dočasné → 'failed' (zkusit znovu později)
    default: return 'failed';
  }
}

type SlevomatJson = {
  result?: boolean;
  data?: { voucherData?: Record<string, unknown> };
  error?: { code?: number; message?: string };
} | null;

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return corsResponse();

  try {
    const token = Deno.env.get('SLEVOMAT_PARTNER_TOKEN');
    if (!token) return errorResponse('SLEVOMAT_PARTNER_TOKEN není nastaven', 500);

    const body = await req.json().catch(() => ({})) as { action?: string; code?: string };
    const action = (body.action ?? 'check').toLowerCase();
    const code = (body.code ?? '').trim();
    if (!code) return errorResponse('Chybí kód voucheru', 400);
    if (action !== 'check' && action !== 'apply') return errorResponse('Neznámá akce (check|apply)', 400);
    // BEZPEČNOST 2026-10-11: 'apply' (nahlášení uplatnění na Slevomat = kód se
    // zákazníkovi „spálí“) smí jen důvěryhodný volající — DB triggery
    // redeem_booking_discounts_on_paid / slevomat_auto_apply_on_redeem
    // (Bearer app_settings.service_role_key) nebo aktivní admin. 'check' zůstává
    // veřejný (web / appka ověřují kód v rezervačním formuláři).
    if (action === 'apply' && !(await isTrustedCaller(req))) return forbidden(corsHeaders, 'trusted_caller_only');

    const sb = createClient(
      Deno.env.get('SUPABASE_URL')!,
      (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))!,
    );

    // Volání Slevomat API — vrací i surové tělo (raw), protože při souběhu
    // dvou apply volání umí Slevomat vrátit ne-JSON (chybovou stránku).
    const callSlevomat = async (endpoint: 'voucherapply' | 'vouchercheck') => {
      const res = await fetch(`${SLEVOMAT_API}/${endpoint}?code=${encodeURIComponent(code)}&token=${encodeURIComponent(token)}`);
      const raw = await res.text();
      let json: SlevomatJson = null;
      try { json = JSON.parse(raw); } catch { /* ne-JSON */ }
      return { http: res.status, raw, json };
    };

    const logSlevomat = (component: string, r: { http: number; raw: string; json: SlevomatJson }) =>
      sb.from('debug_log').insert({
        source: 'slevomat-voucher', action, component,
        status: r.json?.result ? 'ok' : 'error',
        request_data: { code, http_status: r.http },
        response_data: r.json ?? { raw: r.raw.slice(0, 2000) },
        error_message: r.json?.error?.message ?? (r.json ? null : 'no-json'),
      });

    // =====================================================================
    // APPLY — nahlášení uplatnění na Slevomat + zápis výsledku do
    // vouchers.slevomat_apply_* (volají DB triggery redeem_booking_discounts
    // a trg_slevomat_auto_apply — na rezervační cestě tedy běží 2× SOUBĚŽNĚ).
    // Idempotentní: když už je slevomat_applied_at, Slevomat znovu nevoláme.
    // Souběh: read-check nestačí (oba čtou před zápisem druhého), proto navíc
    //   • ne-JSON odpověď se ověřuje přes vouchercheck (1105 = reálně uplatněn),
    //   • neúspěch NIKDY nepřepíše už zapsaný úspěch (guard na applied_at NULL).
    // =====================================================================
    if (action === 'apply') {
      const { data: existing } = await sb
        .from('vouchers')
        .select('id, slevomat_applied_at, slevomat_apply_attempts')
        .eq('code', code)
        .maybeSingle();
      if (existing?.slevomat_applied_at) {
        return jsonResponse({ valid: true, action, already: true, status: 'applied', voucher_id: existing.id });
      }

      const apply = await callSlevomat('voucherapply');
      await logSlevomat('voucherapply', apply);

      const nowIso = new Date().toISOString();
      const attempts = (existing?.slevomat_apply_attempts ?? 0) + 1;

      if (apply.json?.result === true) {
        await sb.from('vouchers').update({
          slevomat_apply_status: 'applied',
          slevomat_applied_at: nowIso,
          slevomat_apply_last_at: nowIso,
          slevomat_apply_error: null,
          slevomat_apply_attempts: attempts,
        }).eq('code', code);
        return jsonResponse({ valid: true, action, status: 'applied', voucher_id: existing?.id ?? null });
      }

      // Ne-JSON odpověď ≠ neúspěch: požadavek mohl na Slevomatu projít (souběh
      // dvou apply, useknuté tělo…). Ověř přes vouchercheck — 1105 „už uplatněn"
      // znamená, že voucher na Slevomatu uplatněný JE → bereme jako hotovo.
      let ecode = apply.json?.error?.code ?? 0;
      if (!apply.json) {
        const verify = await callSlevomat('vouchercheck');
        await logSlevomat('voucherapply-verify', verify);
        const vcode = verify.json?.error?.code ?? 0;
        if (vcode === 1105) ecode = 1105;
      }

      const st = ecode ? applyStatusFromCode(ecode) : 'failed';
      const msg = ecode ? errMsg(ecode) : 'Uplatnění se nepodařilo (no-json)';
      const done = st === 'already_redeemed'; // na Slevomatu už uplatněno = hotovo
      const upd: Record<string, unknown> = {
        slevomat_apply_status: st,
        slevomat_apply_last_at: nowIso,
        slevomat_apply_error: done ? null : msg,
        slevomat_apply_attempts: attempts,
      };
      if (done) upd.slevomat_applied_at = nowIso;
      // Neúspěch zapisuj jen dokud úspěch nezapsal někdo jiný (souběžné volání).
      let q = sb.from('vouchers').update(upd).eq('code', code);
      if (!done) q = q.is('slevomat_applied_at', null);
      await q;
      return jsonResponse({ valid: done, action, status: st, slevomat_error_code: ecode, error: done ? null : msg }, 200);
    }

    // =====================================================================
    // CHECK — ověření voucheru u Slevomatu + založení řádku ve `vouchers`
    // (web rezervace: pole „Kód poukazu"). Beze změny chování.
    // =====================================================================
    // BEZPEČNOST 2026-10-11: u nás už NEaktivní voucher (redeemed/expired/cancelled)
    // check NIKDY nepřepíše zpět na 'active' (upsert níže) — dřív stačilo zavolat
    // check znovu, když u nás proběhlo uplatnění, ale apply na Slevomatu selhal
    // (1109 / přechodná chyba), a voucher šel použít podruhé.
    const { data: local, error: localErr } = await sb.from('vouchers').select('status').eq('code', code).maybeSingle();
    if (localErr) return errorResponse('Voucher se nepodařilo ověřit — zkuste to prosím za chvíli znovu.', 503);
    if (local && local.status !== 'active') {
      const why = local.status === 'redeemed' ? ERR[1105]
        : local.status === 'cancelled' ? ERR[1107] : 'Platnost voucheru vypršela';
      return jsonResponse({ valid: false, action, status: local.status, error: why }, 200);
    }

    const check = await callSlevomat('vouchercheck');
    await logSlevomat('vouchercheck', check);
    const json = check.json;

    if (!json || json.result !== true) {
      const ecode = json?.error?.code ?? 0;
      return jsonResponse({ valid: false, slevomat_error_code: ecode, error: ecode ? errMsg(ecode) : 'Voucher se nepodařilo ověřit' }, 200);
    }

    const vd = (json.data?.voucherData ?? {}) as Record<string, unknown>;

    // Mapování variant/product → Kč hodnota (app_settings.slevomat_voucher_map).
    const { data: mapRow } = await sb.from('app_settings').select('value').eq('key', 'slevomat_voucher_map').maybeSingle();
    const map = (mapRow?.value ?? {}) as Record<string, number>;
    const amount = map[String(vd.variant)] ?? map[String(vd.product)] ?? null;
    if (amount == null) {
      return jsonResponse({
        valid: false,
        error: 'Hodnota voucheru není namapována — doplňte product/variant do slevomat_voucher_map.',
        product: vd.product ?? null, variant: vd.variant ?? null, voucherData: vd,
      }, 200);
    }

    const row: Record<string, unknown> = {
      code, amount, currency: 'CZK', status: 'active', source: 'slevomat', category: 'experience',
      description: (vd.productName ?? vd.title ?? 'Slevomat voucher') as string,
    };
    if (vd.validFrom) row.valid_from = String(vd.validFrom).slice(0, 10);
    if (vd.validTo) row.valid_until = String(vd.validTo).slice(0, 10);

    // Existující řádek jen aktualizuj, dokud je 'active' (souběžné uplatnění mezi
    // čtením výše a zápisem ho tak nevrátí do hry); nový kód založ jako dřív.
    const { data: voucher, error: upErr } = local
      ? await sb.from('vouchers').update(row).eq('code', code).eq('status', 'active')
        .select('id, code, amount, status').maybeSingle()
      : await sb
      .from('vouchers')
      .upsert(row, { onConflict: 'code' })
      .select('id, code, amount, status')
      .maybeSingle();

    if (upErr) {
      return jsonResponse({ valid: true, action, amount, status: 'active', voucher_id: null, warning: `Voucher ověřen, ale zápis selhal: ${upErr.message}`, voucherData: vd }, 200);
    }

    return jsonResponse({ valid: true, action, voucher_id: voucher?.id ?? null, amount, status: 'active', voucherData: vd });
  } catch (e) {
    return errorResponse(`Chyba: ${(e as Error).message}`, 500);
  }
});
