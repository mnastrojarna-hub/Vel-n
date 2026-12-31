// ===== _shared/reasons/response.ts — každá chybová odpověď nese `message` (zákazník); `staff_message` jen pro obsluhu / server =====
// Obal kolem obsluhy požadavku: úspěšné odpovědi a odpovědi bez JSON pouští beze změny, k odmítnutí (HTTP ≥ 400 nebo
// `success:false`) doplní z registru text ke kódu (`code` → `error` → `reason`). Pole jsou jen PŘIDANÁ — `error`,
// `code` a vše ostatní zůstává, starší klienti se nemění. Výjimka z obsluhy = stabilní kód + text, nikdy holá 500.
import { isTrustedCaller } from '../auth.ts';
import { explain, reasonLang, withReason } from './index.ts';
/** Jazyk zákazníka z těla požadavku (`locale` / `language` / `lang`); nezjištěno = čeština. */ export async function requestLang(req) {
  if (!req) return 'cs';
  try {
    const b = await req.json();
    return reasonLang(b?.locale ?? b?.language ?? b?.lang);
  } catch  {
    return 'cs';
  }
}
/** `staff` = volající je obsluha / server: jen ta dostane `staff_message`; zákazník vždy jen `message`. */ export async function reasonResponse(res, lang, staff = false) {
  const type = res.headers.get('content-type') || '';
  if (!type.includes('json')) return res;
  let j;
  try {
    j = await res.clone().json();
  } catch  {
    return res;
  }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return res;
  const refusal = res.status >= 400 || j.success === false;
  if (!refusal && !('staff_message' in j)) return res;
  let out = refusal ? withReason(j, lang) : j;
  let isStaff = false;
  try {
    isStaff = typeof staff === 'function' ? await staff() : staff;
  } catch  {
    isStaff = false;
  }
  if (!isStaff && 'staff_message' in out) {
    out = {
      ...out
    };
    delete out.staff_message;
  }
  if (out === j) return res;
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  return new Response(JSON.stringify(out), {
    status: res.status,
    headers
  });
}
/** Obsluha (aktivní admin) nebo server (service role) — podle hlavičky Authorization; chyba ověření = zákazník. */ async function staffCaller(req) {
  try {
    return await isTrustedCaller(req);
  } catch  {
    return false;
  }
}
/** Obal `Deno.serve`: `fallback` = kód pro neošetřenou výjimku (výchozí internal_error); `staff` = vlastní ověření obsluhy. */ export async function withReasons(req, handler, o = {}) {
  let probe = null;
  try {
    probe = req.method === 'POST' ? req.clone() : null;
  } catch  {
    probe = null;
  }
  const isStaff = ()=>(o.staff || staffCaller)(req);
  let res;
  try {
    res = await handler(req);
  } catch (e) {
    console.error(`[${o.source || 'edge'}] unhandled:`, e?.message);
    const code = o.fallback || 'internal_error';
    const r = explain(code, await requestLang(probe));
    let st = false;
    try {
      st = await isStaff();
    } catch  {
      st = false;
    }
    return new Response(JSON.stringify({
      success: false,
      error: code,
      code,
      message: r.message,
      ...st ? {
        staff_message: r.staff_message
      } : {}
    }), {
      status: 500,
      headers: {
        ...o.cors || {},
        'Content-Type': 'application/json'
      }
    });
  }
  if (!(res.headers.get('content-type') || '').includes('json')) return res;
  try {
    return await reasonResponse(res, await requestLang(probe), isStaff);
  } catch  {
    return res;
  }
}
