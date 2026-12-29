// ===== mkt-admin/conv.ts =====
// Zaplacená rezervace z reklamy na Facebooku / Instagramu → Meta (Conversions API).
// Části (body.part):
//   pixel   najde měřicí kód webu (jen čte) — zkouška spojení z Velínu i pro pracovníka
//   send    odešle JEDNU událost „Purchase“; jen server (pracovník, úloha measure) a jen když je hlášení
//           zapnuté ve Velínu (mkt_settings.ads.meta_conversions.enabled, výchozí vypnuto, mění jen majitel)
// Posílá se: klik na reklamu (fbclid) s časem kliku, částka, čas, číslo rezervace a typ prohlížeče (bez něj
// Meta hlášení z webu nepřijme). Žádné jméno, e-mail ani telefon. Klik web ukládá jen se souhlasem
// s marketingovými cookies. Token Meta se nikdy nevrací ani nezapisuje do protokolu.
import { apiError, call, env } from '../_shared/mkt/core.ts';
import { graph } from '../_shared/mkt/net.ts';
import { clean, get, list, row, str } from './mediaLib.ts';
const SITE = 'https://www.motogo24.cz/';
const digits = (v)=>/^\d{5,30}$/.test(str(v)) ? str(v) : '';
/** Měřicí kód webu: zadaný ve Velínu (ads.meta_conversions.pixel_id), jinak ten z reklamních účtů tokenu, který naposledy něco přijal. */ export async function findPixel(s, token) {
  const fixed = digits(row(s.ads.meta_conversions).pixel_id);
  if (fixed) return {
    id: fixed,
    error: ''
  };
  const accs = await get(s, 'me/adaccounts?limit=50&fields=account_id', token);
  if (!accs.ok) return {
    id: '',
    error: accs.error
  };
  let best = '', when = '';
  for (const a of list(accs.data.data).slice(0, 10)){
    const r = await get(s, `act_${str(a.account_id)}/adspixels?limit=50&fields=id,last_fired_time`, token);
    for (const p of r.ok ? list(r.data.data) : []){
      const t = str(p.last_fired_time);
      if (digits(p.id) && (!best || t > when)) {
        best = str(p.id);
        when = t;
      }
    }
  }
  return {
    id: best,
    error: best ? '' : 'U reklamního účtu není žádný měřicí kód webu.'
  };
}
export async function metaConversion(s, body, service) {
  const token = env('MKT_META_TOKEN');
  if (!token) return {
    success: true,
    ok: false,
    missing: true,
    error: 'Chybí token Facebooku (Supabase → Edge Functions → Secrets → MKT_META_TOKEN).'
  };
  const part = str(body.part);
  if (part === 'pixel') {
    const p = await findPixel(s, token);
    return {
      success: true,
      ok: Boolean(p.id),
      found: Boolean(p.id),
      error: p.error,
      ...service ? {
        pixel_id: p.id
      } : {}
    };
  }
  if (part !== 'send') return {
    success: false,
    error: 'unknown_part'
  };
  if (!service) return {
    success: false,
    error: 'forbidden'
  };
  if (row(s.ads.meta_conversions).enabled !== true) return {
    success: true,
    ok: false,
    off: true,
    error: 'Hlášení Facebooku je ve Velínu vypnuté.'
  };
  const e = row(body.event), pixel = digits(body.pixel_id);
  const id = str(e.booking_id), fbclid = str(e.fbclid), ua = str(e.ua).slice(0, 300);
  const clicked = Date.parse(str(e.clicked_at)), value = Math.round(Number(e.value) * 100) / 100, at = Math.floor(Number(e.event_time));
  const now = Math.floor(Date.now() / 1000);
  if (!pixel || !/^[0-9a-f-]{36}$/i.test(id) || !/^[A-Za-z0-9_-]{20,400}$/.test(fbclid) || !ua || !Number.isFinite(clicked) || !(value > 0) || !(at > now - 7 * 86400 && at <= now + 300)) return {
    success: false,
    error: 'invalid_event'
  };
  const data = [
    {
      event_name: 'Purchase',
      event_time: at,
      event_id: id,
      action_source: 'website',
      event_source_url: SITE,
      user_data: {
        fbc: `fb.1.${clicked}.${fbclid}`,
        client_user_agent: ua
      },
      custom_data: {
        currency: 'CZK',
        value,
        order_id: id
      }
    }
  ];
  const r = await call(graph(s, `${pixel}/events`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      data,
      access_token: token
    })
  });
  const got = Number(r.data.events_received) || 0;
  return r.ok && got > 0 ? {
    success: true,
    ok: true,
    received: got,
    trace: str(r.data.fbtrace_id).slice(0, 60)
  } : {
    success: true,
    ok: false,
    error: clean(apiError(r))
  };
}
