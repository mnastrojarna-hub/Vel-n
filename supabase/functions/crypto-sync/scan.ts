// ===== crypto-sync/scan.ts =====
// Stažení převodů ze zdrojů dat a zápis do DB (crypto_record_transfer — párování a přepočet dělá SQL).
//   režim adres (xpub, jen BTC/LTC/DGB)   1 dotaz na adresu požadavku. OTEVŘENÉ (pending / detected) se ptají VŽDY
//                                         (od nejdéle nekontrolované, dokud stačí čas běhu); ostatní sledované
//                                         (expired / cancelled / review-nedoplatek, do watch_until) jednou za 30 min,
//                                         nejvýš MAX_OTHER adres za běh
//   pevná adresa (režim částek)            1 dotaz na adresu za běh (stránkuje se do nejstaršího sledovaného požadavku);
//                                         Ethereum od kurzoru bloků (bez kurzoru od nejstaršího požadavku − 10 min),
//                                         Tron od nejstaršího sledovaného požadavku − 10 min
// Po ÚSPĚŠNÉM dotazu na adresu se zavolá crypto_retire_unseen: nepotvrzený převod, který zdroj hodinu neukázal
// (nahrazen vyšším poplatkem / vypadl), a log Etherea zmizelý po reorganizaci se vyřadí (H1).
// Chyba jednoho zdroje nesmí shodit ostatní mince: zapíše se do errors a běh pokračuje.
import { ASSETS, isAsset } from '../_shared/crypto/assets.ts';
import { esploraTransfers } from '../_shared/crypto/provider-esplora.ts';
import { BLOCK_SECONDS, evmScan } from '../_shared/crypto/provider-evm.ts';
import { tronTransfers } from '../_shared/crypto/provider-tron.ts';
import { cryptoSqlMissing } from '../_shared/crypto/request.ts';
/** Nejvýš tolik NEotevřených (jen sledovaných) adres za běh; otevřené omezuje jen čas běhu. */ export const MAX_OTHER = 25;
export const RECHECK_MS = 30 * 60_000;
const FLOOR_BACK_MS = 10 * 60_000;
const nowOf = (c)=>c.now ? c.now() : Date.now();
const msg = (e)=>String(e?.message || e).slice(0, 200);
const iso = (ms)=>new Date(ms).toISOString();
async function record(c, asset, t) {
  const { data, error } = await c.sb.rpc('crypto_record_transfer', {
    p_asset: asset,
    p_txid: t.txid,
    p_idx: t.idx,
    p_address: t.address,
    p_from: t.from,
    p_amount: t.amount,
    p_height: t.height,
    p_time: t.time,
    p_conf: t.conf
  });
  if (error) throw new Error('crypto_record_transfer: ' + error.message);
  c.stats.transfers++;
  const d = data || {};
  if (d.ready === true && d.request_id) c.ready.add(String(d.request_id));
}
async function recordAll(c, asset, list) {
  for (const t of list)await record(c, asset, t);
}
/** H1: převody, které zdroj při úspěšném dotazu už neukázal. Bez SQL d2 (RPC chybí) nedělá nic. */ async function retire(c, asset, address, scanStarted, from, to) {
  try {
    const { data, error } = await c.sb.rpc('crypto_retire_unseen', {
      p_asset: asset,
      p_address: address,
      p_scan_started: iso(scanStarted),
      p_from_height: from ?? null,
      p_to_height: to ?? null
    });
    if (error) {
      if (!cryptoSqlMissing(error)) c.errors.push(`${asset}: vyřazení zmizelých převodů — ${error.message}`);
      return;
    }
    const d = data || {};
    c.stats.dropped = (c.stats.dropped || 0) + (Number(d.dropped) || 0);
    for (const r of Array.isArray(d.requests) ? d.requests : [])if (r.ready === true && r.request_id) c.ready.add(String(r.request_id));
  } catch (e) {
    c.errors.push(`${asset}: vyřazení zmizelých převodů — ${msg(e)}`);
  }
}
async function touch(c, group) {
  await c.sb.from('crypto_payment_requests').update({
    last_checked_at: iso(nowOf(c))
  }).in('id', group.map((r)=>r.id));
}
const isOpen = (r)=>r.status === 'pending' || r.status === 'detected';
const checkedAt = (r)=>Date.parse(String(r.last_checked_at || 0)) || 0;
const floorOf = (group, now)=>Math.min(...group.map((r)=>Date.parse(String(r.created_at)) || now)) - FLOOR_BACK_MS;
/**
 * Výběr adres režimu adres pro tento běh. Otevřené požadavky VŠECHNY (zachycené první, pak od nejdéle
 * nekontrolované — při nedostatku času se tak vystřídají), ostatní jednou za 30 min a nejvýš MAX_OTHER.
 */ export function pickAddressRequests(reqs, now) {
  const due = reqs.filter((r)=>r.match_mode === 'address' && isAsset(r.asset) && ASSETS[r.asset].chain === 'utxo' && (isOpen(r) || !r.last_checked_at || now - checkedAt(r) >= RECHECK_MS));
  const rank = (r)=>r.status === 'detected' ? 0 : r.status === 'pending' ? 1 : 2;
  due.sort((a, b)=>rank(a) - rank(b) || checkedAt(a) - checkedAt(b));
  const groups = new Map();
  let other = 0;
  for (const r of due){
    const k = `${r.asset}|${r.address}`;
    if (!groups.has(k)) {
      if (!isOpen(r)) {
        if (other >= MAX_OTHER) continue;
        other++;
      }
      groups.set(k, []);
    }
    groups.get(k).push(r);
  }
  return [
    ...groups.values()
  ];
}
export async function scanAddressMode(c, reqs) {
  const groups = pickAddressRequests(reqs, nowOf(c));
  for(let i = 0; i < groups.length; i++){
    if (nowOf(c) > c.deadline) {
      c.stats.skipped = (c.stats.skipped || 0) + groups.length - i;
      break;
    }
    const group = groups[i];
    const asset = group[0].asset;
    const address = String(group[0].address);
    const started = nowOf(c);
    try {
      await recordAll(c, asset, await esploraTransfers(asset, address, {
        tips: c.tips,
        floorMs: floorOf(group, started)
      }));
      c.stats.addresses++;
      await retire(c, asset, address, started);
      await touch(c, group);
    } catch (e) {
      c.errors.push(`${asset}: ${msg(e)}`);
    }
  }
}
/** Kurzor Etherea pro pevnou adresu (klíč mince + adresy, ať změna adresy nezačne od starého bloku). */ export const cursorKey = (asset, address)=>`${asset}:${address.toLowerCase()}`;
/** Pevné adresy (režim částek) — jeden dotaz na adresu. */ export async function scanStatic(c, reqs, wallets) {
  const groups = new Map();
  for (const r of reqs){
    if (r.match_mode !== 'amount' || !isAsset(r.asset)) continue;
    const k = `${r.asset}|${String(r.address).toLowerCase()}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  // Ethereum: pevná adresa bez sledovaných požadavků → kurzor zahodit (příště od nejstaršího požadavku − 10 min)
  for (const w of wallets){
    if (!isAsset(w.asset) || ASSETS[w.asset].chain !== 'evm' || !w.address) continue;
    const key = cursorKey(w.asset, String(w.address));
    if (!groups.has(`${w.asset}|${String(w.address).toLowerCase()}`) && c.cursors[key] != null) c.newCursors[key] = null;
  }
  // otevřené skupiny první — při nedostatku času nesmí čekající platba uvíznout za starými
  const ordered = [
    ...groups.values()
  ].sort((a, b)=>Number(b.some(isOpen)) - Number(a.some(isOpen)));
  for (const group of ordered){
    if (nowOf(c) > c.deadline) {
      c.stats.skipped = (c.stats.skipped || 0) + 1;
      continue;
    }
    const asset = group[0].asset;
    const address = String(group[0].address);
    const minConf = Math.max(...group.map((r)=>Number(r.min_confirmations) || 1));
    const started = nowOf(c);
    const floor = floorOf(group, started);
    try {
      const a = ASSETS[asset];
      if (a.chain === 'utxo') {
        await recordAll(c, asset, await esploraTransfers(asset, address, {
          tips: c.tips,
          floorMs: floor
        }));
        await retire(c, asset, address, started);
      } else if (a.chain === 'tron') {
        await recordAll(c, asset, await tronTransfers(address, floor, minConf));
      } else {
        const key = cursorKey(asset, address);
        const cur = c.newCursors[key] ?? c.cursors[key];
        const back = Math.ceil((started - floor) / 1000 / BLOCK_SECONDS);
        const res = await evmScan(a.contract, address, typeof cur === 'number' ? cur : null, minConf, undefined, back);
        await recordAll(c, asset, res.transfers);
        c.newCursors[key] = res.next;
        // znovu prohledané bloky (ještě bez dostatku potvrzení): log, který v nich už není, zmizel při reorganizaci
        if (res.to >= res.from) await retire(c, asset, address, started, res.from, res.to);
      }
      c.stats.static++;
      await touch(c, group);
    } catch (e) {
      c.errors.push(`${asset}: ${msg(e)}`);
    }
  }
}
