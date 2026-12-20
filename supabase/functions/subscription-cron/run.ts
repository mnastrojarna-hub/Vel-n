// ===== subscription-cron/run.ts — jeden běh zpracování událostí (P13 C4, R1 nález 23) =====
// Bezpečné volat kdykoli a souběžně (hned po platbě z webhooku, každých pár minut z rozdělovače, hodinový tick):
//  • ZABRÁNÍ události: podmíněný zápis `data.claimed_at/claimed_by` (porovnej-a-nastav přes PostgREST) — událost
//    zpracuje jen jeden běh; zábor starší 10 min (pád běhu) propadá a událost se zkusí znovu → nic se neztratí;
//  • dávky po 100 podle id, dokud je čas (45 s) — víc než 40 čekajících událostí nečeká hodiny; události odložené
//    (`defer`) nebo po chybě mají `next_try_at` (odstup 5 min / 2, 4, 8, 16 min) a neblokují ostatní;
//  • hotová událost se uzavírá HNED (ne až na konci běhu) → pád uprostřed nic nezopakuje; e-maily nesou klíč
//    idempotence události (ctx.ts) a značku `data.mailed`.
// Po 5 neúspěších upozornění obsluze a uzavření (událost zůstává v historii i s chybou).
import { loadSub, rpc, subLog } from '../_shared/subscription/core.ts';
import { adminNotice } from '../_shared/subscription/mail.ts';
import { loadCfg, makeCtx } from './ctx.ts';
import { dispatch } from './dispatch.ts';
import { sweepOrderSessions } from '../_shared/subscription/order-sessions.ts';
export const MAX_ATTEMPTS = 5;
const PAGE = 100;
const STALE_MS = 10 * 60e3;
const strip = (d)=>{
  const { claimed_at: _a, claimed_by: _b, ...rest } = d;
  return rest;
};
/** Zabere událost pro tento běh; null = zabral ji (nebo uzavřel) jiný běh. */ export async function claimEvent(sb, e, runId, nowMs) {
  const d = e.data || {};
  const data = {
    ...d,
    claimed_at: new Date(nowMs).toISOString(),
    claimed_by: runId
  };
  try {
    let q = sb.from('subscription_events').update({
      data
    }).eq('id', e.id).is('processed_at', null);
    q = d.claimed_at ? q.eq('data->>claimed_at', String(d.claimed_at)) : q.is('data->>claimed_at', null);
    const { data: rows, error } = await q.select('id');
    return !error && Array.isArray(rows) && rows.length === 1 ? data : null;
  } catch  {
    return null;
  }
}
/** Uvolní zábor (odklad / chyba) a zapíše, kdy zkusit znovu. Čte čerstvá data (značky e-mailů zapsané během zpracování). */ async function release(sb, id, runId, nextTryMs) {
  try {
    const { data } = await sb.from('subscription_events').select('data').eq('id', id).maybeSingle();
    const d = strip(data?.data || {});
    await sb.from('subscription_events').update({
      data: {
        ...d,
        next_try_at: new Date(nextTryMs).toISOString()
      }
    }).eq('id', id).eq('data->>claimed_by', runId).is('processed_at', null);
  } catch  {}
}
export async function runCron(sb, stripe, o = {}) {
  const now = o.now ?? (()=>Date.now());
  const started = now(), budget = o.budgetMs ?? 45_000;
  const runId = o.runId ?? crypto.randomUUID();
  const cfg = await loadCfg(sb);
  const handle = o.handle ?? (async (s, st, sub, c, e)=>await dispatch(await makeCtx(s, st, sub, c, e, runId), e));
  const out = [];
  let processed = 0, lastId = 0, more = false;
  outer: for(;;){
    const { data: page, error } = await sb.from('subscription_events').select('id, subscription_id, booking_id, type, data, created_at, dedupe_key').eq('notify', true).is('processed_at', null).gt('id', lastId).order('id', {
      ascending: true
    }).limit(PAGE);
    if (error) return {
      success: false,
      error: error.message,
      processed,
      events: out
    };
    const rows = page || [];
    if (!rows.length) break;
    for (const e of rows){
      if (now() - started > budget) {
        more = true;
        break outer;
      }
      const id = Number(e.id);
      lastId = id;
      const d = e.data || {};
      const t = now();
      if (d.next_try_at && Date.parse(String(d.next_try_at)) > t) continue; // odklad / odstup po chybě
      if (d.claimed_at && t - Date.parse(String(d.claimed_at)) < STALE_MS) continue; // právě ji zpracovává jiný běh
      const claimed = await claimEvent(sb, e, runId, t);
      if (!claimed) continue;
      const ev = {
        ...e,
        data: claimed
      };
      const tries = Number(d.attempts || 0);
      let res;
      try {
        const sub = await loadSub(sb, String(e.subscription_id));
        res = sub ? await handle(sb, stripe, sub, cfg, ev) : 'ok';
      } catch (err) {
        res = {
          error: err.message || 'error'
        };
      }
      if (res === 'ok') {
        await rpc(sb, 'subscription_events_mark', {
          p_ids: [
            id
          ],
          p_error: null
        });
        processed++;
      } else if (res === 'defer') {
        await release(sb, id, runId, now() + 5 * 60e3);
      } else if (tries + 1 >= MAX_ATTEMPTS) {
        await rpc(sb, 'subscription_events_mark', {
          p_ids: [
            id
          ],
          p_error: res.error
        });
        await rpc(sb, 'subscription_events_mark', {
          p_ids: [
            id
          ],
          p_error: null
        });
        processed++;
        await adminNotice('Událost předplatného se nepodařilo zpracovat — vyřešte ručně', [
          [
            'Událost',
            `${String(e.type)} #${id}`
          ],
          [
            'Předplatné',
            String(e.subscription_id || '')
          ],
          [
            'Chyba',
            res.error
          ],
          [
            'Co dál',
            'Velín → Předplatné → detail: e-mail / krok lze poslat znovu'
          ]
        ]);
      } else {
        await release(sb, id, runId, now() + Math.min(60, 2 ** (tries + 1)) * 60e3);
        await rpc(sb, 'subscription_events_mark', {
          p_ids: [
            id
          ],
          p_error: res.error
        });
      }
      out.push({
        id,
        type: e.type,
        result: typeof res === 'string' ? res : res.error
      });
    }
    if (rows.length < PAGE) break;
  }
  // úklid: otevřené platební stránky Stripe zrušených objednávek předplatného (FK3) — jen když zbyl čas
  let swept = 0;
  if (!more && now() - started < budget) {
    try {
      swept = await sweepOrderSessions(sb, stripe, {
        nowMs: now()
      });
    } catch  {}
  }
  if (out.length || swept) await subLog(sb, 'cron_run', 'ok', {
    run: runId,
    events: out.slice(0, 200),
    more,
    swept
  });
  return {
    success: true,
    processed,
    events: out,
    more
  };
}
