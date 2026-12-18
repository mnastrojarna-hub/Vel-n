// ===== crypto-sync/run.ts =====
// Jeden běh synchronizace (popis v index.ts) + zpracování jednoho požadavku (akce process).
// Bez SQL krypta (crypto_sync_begin chybí) → { skipped:'sql_missing' }, nic se neděje.
// Časy: zámek běhu 300 s; dotazy na síť nejdéle SCAN_BUDGET_MS, potvrzování nejdéle do HARD_MS od začátku.
// Sledované požadavky: OTEVŘENÉ (pending / detected) vždy všechny; ostatní (do watch_until) po dávkách od nejdéle
// nekontrolovaného — dlouhý ocas prošlých požadavků tak nikdy nevytlačí čekající platbu (H2).
import { ASSETS, isAsset } from '../_shared/crypto/assets.ts';
import { processReady } from '../_shared/crypto/confirm.ts';
import { notifyCryptoReview, notifySync } from '../_shared/crypto/ops.ts';
import { notifyClaimed, notifyExpiredRefundLinks, notifyRateWarnings, REVIEW_TEXT } from '../_shared/crypto/ops-claim.ts';
import { esploraVerify } from '../_shared/crypto/provider-esplora.ts';
import { evmVerify } from '../_shared/crypto/provider-evm.ts';
import { fetchRates } from '../_shared/crypto/rates.ts';
import { numStr } from '../_shared/crypto/math.ts';
import { cryptoSqlMissing } from '../_shared/crypto/request.ts';
import { scanAddressMode, scanStatic } from './scan.ts';
import { refillPool } from './wallet.ts';
export const LEASE_SECONDS = 300;
export const SCAN_BUDGET_MS = 40_000;
/** tvrdý strop běhu — po něm se už nic nového nezačíná (zbytek příští minutu) */ export const HARD_MS = 100_000;
export const RATES_EVERY_MS = 4 * 60_000;
/** nad tuto částku se převod před potvrzením ověří druhým zdrojem (K1 §8) */ export const VERIFY_ABOVE_CZK = 20_000;
/** jak dlouho čekat na nedostupný druhý zdroj, než platbu dostane obsluha (H9) */ export const VERIFY_WAIT_MS = 60 * 60_000;
export const OPEN_LIMIT = 1000;
export const OTHER_LIMIT = 300;
export const REQ_COLS = 'id, kind, booking_id, order_id, chg, srv, change_kind, asset, match_mode, address, amount_czk, rate_czk, ' + 'amount_crypto, min_confirmations, status, reason, received_crypto, confirmations, txids, result, created_at, expires_at, ' + 'watch_until, detected_at, paid_at, last_checked_at, language';
const msg = (e)=>String(e?.message || e).slice(0, 200);
const nowOf = (c)=>c.now ? c.now() : Date.now();
export async function loadRequest(sb, id) {
  const { data } = await sb.from('crypto_payment_requests').select(REQ_COLS).eq('id', id).maybeSingle();
  return data || null;
}
/** Dva nezávislé zdroje pro převody požadavku (jen BTC / Ethereum je mají; jinak 'none'). */ async function verifyRequest(sb, r, tips) {
  if (!isAsset(r.asset)) return 'none';
  const { data } = await sb.from('crypto_transactions').select('asset, txid, idx, address, from_address, amount, block_height, confirmations').eq('request_id', r.id).eq('status', 'matched');
  let res = 'none';
  for (const t of data || []){
    // převod spárovaný obsluhou z JINÉ mince se ověřuje ve své síti
    const a = ASSETS[isAsset(t.asset) ? t.asset : r.asset];
    const tr = {
      txid: String(t.txid),
      idx: Number(t.idx) || 0,
      address: String(t.address),
      from: t.from_address ?? null,
      amount: String(t.amount),
      height: t.block_height == null ? null : Number(t.block_height),
      time: null,
      conf: Number(t.confirmations) || 0
    };
    // částka v DB je numeric(30,8) → stejný zápis jako u poskytovatele (bez koncových nul, bez exponentu)
    tr.amount = typeof t.amount === 'number' ? numStr(t.amount) : trimNum(String(t.amount));
    const v = a.chain === 'utxo' ? await esploraVerify(a.code, tr, Number(r.min_confirmations) || 1, tips) : a.chain === 'evm' ? await evmVerify(tr, a.contract, Number(r.min_confirmations) || 1) : 'none';
    if (v === 'mismatch') return 'mismatch';
    if (v === 'unavailable') res = 'unavailable';
    else if (v === 'ok' && res === 'none') res = 'ok';
  }
  return res;
}
export const trimNum = (s)=>s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
async function toReview(c, r, reason, note, title, text) {
  await c.sb.rpc('crypto_finish_request', {
    p_id: r.id,
    p_status: 'review',
    p_reason: reason,
    p_followup: null,
    p_result: {
      state: 'review',
      note,
      ops_mail: true
    }
  });
  await notifyCryptoReview(c.env, r, title, text);
  return {
    status: 'review',
    reason
  };
}
/** Potvrdit připravený požadavek (velké částky nejdřív druhým zdrojem). null = zatím nezpracováno. */ export async function confirmReady(c, id, tips) {
  const r = await loadRequest(c.sb, id);
  if (!r || r.status !== 'detected') return null;
  const res = r.result || {};
  // obsluha platbu výslovně přijala (ověřila ji ve své peněžence) → druhý zdroj se už nevyžaduje
  if ((Number(r.amount_czk) || 0) > VERIFY_ABOVE_CZK && res.staff_accepted !== true) {
    const v = await verifyRequest(c.sb, r, tips).catch(()=>'unavailable');
    if (v === 'unavailable') {
      // H9: hodinu po zachycení (nebo po „Zpracovat znovu“) bez druhého zdroje → rozhodne obsluha, ne nekonečné čekání
      const since = Math.max(Date.parse(String(r.detected_at || '')) || 0, Date.parse(String(res.retry_since || '')) || 0);
      if (since > 0 && nowOf(c) - since > VERIFY_WAIT_MS) {
        const t = REVIEW_TEXT.source_unavailable;
        return await toReview(c, r, 'source_unavailable', 'druhý zdroj je přes hodinu nedostupný', t.title, t.text);
      }
      return null // zkusit při dalším běhu
      ;
    }
    if (v === 'mismatch') {
      return await toReview(c, r, 'source_mismatch', 'druhý zdroj převod nepotvrdil', 'druhý zdroj platbu nepotvrdil', 'Převod nad 20 000 Kč druhý nezávislý zdroj dat nepotvrdil (jiná částka, adresa nebo neúspěšná transakce). Ověřte platbu v peněžence a rozhodněte ručně.');
    }
  }
  return await processReady(c, r);
}
/** Akce process: přepočet + potvrzení jednoho požadavku (po ručním spárování / „přesto přijmout“). */ export async function processOne(sb, env, id) {
  const { data, error } = await sb.rpc('_crypto_recalc_request', {
    p_id: id
  });
  if (error) return {
    success: false,
    error: cryptoSqlMissing(error) ? 'crypto_unavailable' : 'recalc_failed'
  };
  const d = data || {};
  if (d.error) return {
    success: false,
    error: String(d.error)
  };
  let out = null;
  if (d.ready === true) out = await confirmReady({
    sb,
    env
  }, id);
  await notifyClaimed(sb, env) // přepočet mohl požadavek předat obsluze (nedoplatek, pozdní platba)
  ;
  if (d.ready !== true) return {
    success: true,
    request_id: id,
    status: d.status,
    reason: d.reason ?? null,
    processed: false
  };
  return {
    success: true,
    request_id: id,
    processed: !!out,
    status: out?.status ?? d.status,
    reason: out?.reason ?? null,
    note: out?.note ?? null
  };
}
/** Kurzy jen pro ZAPNUTÉ mince; zdroj po chybě chvíli nevoláme (stav v cursors._rates). */ async function refreshRates(sb, env, wallets, c, errors, warnings, now) {
  const enabled = wallets.filter((w)=>w.enabled === true && isAsset(w.asset)).map((w)=>w.asset);
  if (!enabled.length) return 0;
  const { data } = await sb.from('crypto_rates').select('asset, fetched_at').in('asset', enabled);
  const fresh = new Map((data || []).map((r)=>[
      String(r.asset),
      Date.parse(String(r.fetched_at))
    ]));
  if (enabled.every((a)=>now - (fresh.get(a) ?? 0) < RATES_EVERY_MS)) return 0;
  const res = await fetchRates(enabled, c.cursors._rates || {}, now);
  c.newCursors._rates = res.backoff;
  warnings.push(...res.warnings, ...res.rejected);
  let stored = 0;
  if (res.rows.length) {
    const { data: n, error } = await sb.rpc('crypto_upsert_rates', {
      p_rates: res.rows
    });
    if (error) errors.push('kurzy: ' + error.message);
    stored = Number(n) || 0;
  } else if (!res.rejected.length) errors.push('kurzy: ' + (res.errors.join('; ') || 'žádná data'));
  // kurz, který zdroje daly, ale neuložil se (rozcházejí se / mimo pásmo / skok proti poslednímu kurzu) → obsluha
  const notStored = res.rows.length - stored;
  if (res.rejected.length || notStored > 0) {
    await notifyRateWarnings(sb, env, [
      ...res.rejected,
      ...notStored > 0 ? [
        `${notStored} kurz(ů) databáze nepřevzala (jediný zdroj nebo skok proti poslednímu kurzu)`
      ] : []
    ]);
  }
  return stored;
}
/** Sledované požadavky pro běh: otevřené všechny, ostatní po dávkách od nejdéle nekontrolovaného. */ async function loadWatched(sb, startedIso) {
  const open = await sb.from('crypto_payment_requests').select(REQ_COLS).in('status', [
    'pending',
    'detected'
  ]).order('last_checked_at', {
    ascending: true,
    nullsFirst: true
  }).limit(OPEN_LIMIT);
  if (open.error) throw new Error('requests: ' + open.error.message);
  const other = await sb.from('crypto_payment_requests').select(REQ_COLS).in('status', [
    'expired',
    'cancelled',
    'review'
  ]).gt('watch_until', startedIso).order('last_checked_at', {
    ascending: true,
    nullsFirst: true
  }).limit(OTHER_LIMIT);
  if (other.error) throw new Error('requests: ' + other.error.message);
  return [
    ...open.data || [],
    ...(other.data || []).filter((r)=>r.status !== 'review' || r.reason === 'underpaid')
  ];
}
export async function runSync(sb, env, now = ()=>Date.now()) {
  const { data: begin, error: bErr } = await sb.rpc('crypto_sync_begin', {
    p_lease_seconds: LEASE_SECONDS
  });
  if (bErr) {
    if (cryptoSqlMissing(bErr)) return {
      status: 200,
      body: {
        success: true,
        skipped: 'sql_missing'
      }
    };
    return {
      status: 500,
      body: {
        success: false,
        error: 'sync_begin_failed'
      }
    };
  }
  if (begin?.acquired !== true) return {
    status: 200,
    body: {
      success: true,
      skipped: 'locked'
    }
  };
  const started = now();
  const errors = [], warnings = [];
  const tips = new Map();
  const c = {
    sb,
    deadline: started + SCAN_BUDGET_MS,
    errors,
    ready: new Set(),
    cursors: begin.cursors || {},
    newCursors: {},
    stats: {
      addresses: 0,
      static: 0,
      transfers: 0
    },
    now,
    tips
  };
  const out = {
    success: true
  };
  try {
    const { data: wallets } = await sb.from('crypto_wallets').select('asset, enabled, mode, xpub, address, addr_type, min_confirmations');
    const ws = wallets || [];
    out.rates = await refreshRates(sb, env, ws, c, errors, warnings, started).catch((e)=>{
      errors.push('kurzy: ' + msg(e));
      return 0;
    });
    let filled = 0;
    for (const w of ws.filter((x)=>x.enabled === true && x.mode === 'xpub')){
      try {
        filled += await refillPool(sb, w);
      } catch (e) {
        errors.push(msg(e));
      }
    }
    out.addresses_added = filled;
    const watched = await loadWatched(sb, new Date(started).toISOString());
    await scanAddressMode(c, watched);
    await scanStatic(c, watched, ws);
    // zachycené dřív (přechodná chyba potvrzení) → zkusit znovu
    for (const r of watched)if (r.status === 'detected' && (Number(r.confirmations) || 0) >= (Number(r.min_confirmations) || 1)) {
      if (now() > started + HARD_MS) break;
      const { data: rc } = await sb.rpc('_crypto_recalc_request', {
        p_id: r.id
      });
      if (rc?.ready === true) c.ready.add(String(r.id));
    }
    const results = [];
    let left = 0;
    for (const id of c.ready){
      if (now() > started + HARD_MS) {
        left++;
        continue;
      }
      try {
        const o = await confirmReady({
          sb,
          env,
          now
        }, id, tips);
        if (o) results.push({
          request_id: id,
          status: o.status,
          reason: o.reason ?? null
        });
      } catch (e) {
        errors.push('potvrzení: ' + msg(e));
      }
    }
    Object.assign(out, {
      stats: c.stats,
      confirmed: results,
      warnings,
      ...left ? {
        confirm_left: left
      } : {}
    });
    out.notified = await notifyClaimed(sb, env);
    const links = await notifyExpiredRefundLinks(sb, env) // vratky s vypršelým odkazem (SQL 20261215b1; bez něj 0)
    ;
    if (links) out.refund_links_expired = links;
  } catch (e) {
    errors.push(msg(e));
  }
  const { data: end } = await sb.rpc('crypto_sync_end', {
    p_ok: errors.length === 0,
    p_error: errors.join(' | ').slice(0, 500) || null,
    p_cursors: c.newCursors
  });
  const e = end || {};
  if (e.alert === true) await notifySync(env, 'failing', {
    error: errors.join(' | '),
    failures: Number(e.failures) || 0
  });
  if (e.recovered === true) await notifySync(env, 'recovered', {});
  if (e.rates_alert === true) await notifySync(env, 'rates', {
    stale: e.stale_assets || []
  });
  if (errors.length) {
    try {
      await sb.from('debug_log').insert({
        source: 'crypto-sync',
        action: 'sync',
        component: 'crypto',
        status: 'error',
        error_message: errors.join(' | ').slice(0, 1000)
      });
    } catch  {}
  }
  return {
    status: 200,
    body: {
      ...out,
      errors,
      ms: now() - started
    }
  };
}
