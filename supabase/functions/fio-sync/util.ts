// ===== fio-sync/util.ts =====
// Společné typy a drobné pomůcky synchronizace Fio účtu (bez vzdálených importů — testovatelné).
// „Stav“ (caps.state) = SQL 20261130a1 je nasazené (fio_sync_state, nové sloupce fio_transactions,
// RPC fio_sync_begin/end, fio_claim_transactions); „requests“ = SQL 20261130b (bank_payment_requests).
// Bez nich se funkce chová PŘESNĚ jako před změnou (jen staré sloupce a stavy).
// deno-lint-ignore no-explicit-any
/** Přechodná chyba — pohyb zůstane ve frontě a zkusí se znovu (nejdéle 30 minut). */ export class RetryError extends Error {
  bookingId;
  requestId;
  constructor(msg, bookingId = null, requestId = null){
    super(msg);
    this.bookingId = bookingId;
    this.requestId = requestId;
  }
}
export const fmtAmount = (n)=>(Math.round((Number(n) || 0) * 100) / 100).toFixed(2);
export const round2 = (n)=>Math.round((Number(n) || 0) * 100) / 100;
export const short = (id)=>String(id || '').slice(-8).toUpperCase();
export const nowIso = (env)=>new Date(env?.now ? env.now() : Date.now()).toISOString();
/** VS plátce → jen číslice bez úvodních nul (banky VS doplňují nulami; naše VS nulou nezačínají). */ export const vsDigits = (vs)=>String(vs ?? '').replace(/\D/g, '').replace(/^0+/, '');
/** Chybí tabulka / sloupec / funkce (SQL ještě není nasazené)? */ export function isMissing(e) {
  if (!e) return false;
  return /PGRST20[245]|42P01|42703|42883|could not find the (function|table|'?\w+'? column)|does not exist/i.test(`${e.code || ''} ${e.message || ''}`);
}
export async function debugLog(sb, action, status, data, err) {
  try {
    await sb.from('debug_log').insert({
      source: 'fio-sync',
      action,
      component: 'fio',
      status,
      request_data: data,
      error_message: err || null
    });
  } catch  {}
}
/** Volání jiné edge funkce service klíčem (generate-invoice, send-booking-email, send-email). */ export function edgePost(env, fn, body) {
  return fetch(env.url + '/functions/v1/' + fn, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + env.key,
      apikey: env.key
    },
    body: JSON.stringify(body)
  });
}
export async function audit(sb, action, entityType, entityId, data) {
  try {
    await sb.from('admin_audit_log').insert({
      admin_id: null,
      action,
      entity_type: entityType,
      entity_id: entityId,
      new_data: data
    });
  } catch  {}
}
