// ===== _shared/crypto/provider-evm.ts =====
// USDT / USDC na Ethereu: JSON-RPC eth_blockNumber + eth_getLogs (událost Transfer oficiálního kontraktu,
// třetí téma = naše adresa) po dávkách ≤ 500 bloků od kurzoru v crypto_sync_state.cursors (K3 §1).
// Kurzor se drží tak, aby se bloky bez dostatku potvrzení prohledaly znovu (počet potvrzení se aktualizuje;
// log, který po reorganizaci z těchto bloků zmizí, vyřadí SQL crypto_retire_unseen podle vráceného rozsahu from–to).
// Bez kurzoru se začíná `startBack` bloků zpět (volající: od nejstaršího sledovaného požadavku − 10 min).
// Převod nese čas bloku (kvůli hlídce „převod není starší než požadavek“).
// Uzly: volitelný secret ETH_RPC_URL → veřejný publicnode → záloha. Ověření druhým zdrojem = shoda DVOU RŮZNÝCH uzlů.
import { getJson, hostOf, unitsToDecimal } from './net.ts';
export const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export const BATCH_BLOCKS = 500;
export const MAX_BATCHES = 5;
/** První běh bez kurzoru a bez údaje od volajícího: kolik bloků zpět (≈ 1 h). */ export const START_BACK = 300;
/** Nejvýš tolik bloků zpět (≈ 7 dní) — delší historii dohledá obsluha podle ID transakce. */ export const MAX_BACK = 50_400;
export const BLOCK_SECONDS = 12;
export function evmRpcUrls() {
  const own = (Deno.env.get('ETH_RPC_URL') || '').trim();
  const pub = [
    'https://ethereum-rpc.publicnode.com',
    'https://eth.drpc.org'
  ];
  return own ? [
    own,
    ...pub
  ] : pub;
}
let rpcId = 0;
export async function evmRpc(url, method, params) {
  const j = await getJson(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: ++rpcId,
      method,
      params
    })
  });
  if (!j || j.error || j.result === undefined) throw new Error(`rpc ${method}: ${j?.error?.message || 'no result'} (${hostOf(url)})`);
  return j.result;
}
const hex = (n)=>'0x' + Math.max(0, Math.floor(n)).toString(16);
export const topicFor = (addr)=>'0x' + '0'.repeat(24) + addr.toLowerCase().replace(/^0x/, '');
const addrFromTopic = (t)=>t && t.length >= 42 ? '0x' + t.slice(-40) : null;
/** Rozbor logů Transfer → převody na `address` z kontraktu `contract`. */ export function parseLogs(logs, contract, address, tip, dec = 6) {
  if (!Array.isArray(logs)) return [];
  const want = topicFor(address);
  const out = [];
  for (const l of logs){
    if (!l || l.removed) continue;
    if (String(l.address || '').toLowerCase() !== contract.toLowerCase()) continue;
    const tp = l.topics || [];
    if (String(tp[0] || '').toLowerCase() !== TRANSFER_TOPIC || String(tp[2] || '').toLowerCase() !== want) continue;
    const value = BigInt(l.data && l.data !== '0x' ? l.data : '0x0');
    if (value <= 0n || !l.transactionHash) continue;
    const height = l.blockNumber ? parseInt(l.blockNumber, 16) : null;
    out.push({
      txid: l.transactionHash.toLowerCase(),
      idx: l.logIndex ? parseInt(l.logIndex, 16) : 0,
      address,
      from: addrFromTopic(tp[1]),
      amount: unitsToDecimal(value, dec),
      height,
      time: null,
      conf: height != null ? Math.max(tip - height + 1, 1) : 0
    });
  }
  return out;
}
/** Doplní čas bloku (nejvýš 20 různých bloků za volání; chyba = čas zůstane prázdný a rozhodne první spatření). */ async function withTimes(url, list) {
  const heights = [
    ...new Set(list.map((t)=>t.height).filter((h)=>h != null))
  ].slice(0, 20);
  const times = new Map();
  await Promise.all(heights.map(async (h)=>{
    try {
      const b = await evmRpc(url, 'eth_getBlockByNumber', [
        hex(h),
        false
      ]);
      const ts = b?.timestamp ? parseInt(b.timestamp, 16) : NaN;
      if (Number.isFinite(ts) && ts > 0) times.set(h, new Date(ts * 1000).toISOString());
    } catch  {}
  }));
  for (const t of list)if (t.height != null && times.has(t.height)) t.time = times.get(t.height);
}
/** Prohledá bloky od kurzoru; vrátí převody, prohledaný rozsah a další kurzor (první blok příštího běhu). */ export async function evmScan(contract, address, cursor, minConf, urls = evmRpcUrls(), startBack = START_BACK) {
  let last = null;
  for (const url of urls){
    try {
      const tip = parseInt(await evmRpc(url, 'eth_blockNumber', []), 16);
      if (!Number.isFinite(tip) || tip <= 0) throw new Error('bad_tip');
      const first = cursor != null && cursor > 0 ? Math.min(cursor, tip) : Math.max(tip - Math.min(Math.max(startBack, START_BACK), MAX_BACK), 1);
      let from = first;
      const transfers = [];
      let scannedTo = from - 1;
      for(let b = 0; b < MAX_BATCHES && scannedTo < tip; b++){
        const to = Math.min(from + BATCH_BLOCKS - 1, tip);
        const logs = await evmRpc(url, 'eth_getLogs', [
          {
            address: contract,
            fromBlock: hex(from),
            toBlock: hex(to),
            topics: [
              TRANSFER_TOPIC,
              null,
              topicFor(address)
            ]
          }
        ]);
        transfers.push(...parseLogs(logs, contract, address, tip));
        scannedTo = to;
        from = to + 1;
      }
      await withTimes(url, transfers);
      // bloky s méně než minConf potvrzeními projít znovu (aktualizace potvrzení)
      const next = Math.min(scannedTo + 1, tip - Math.max(minConf, 1) + 1);
      return {
        transfers,
        tip,
        next: Math.max(next, 1),
        from: first,
        to: scannedTo
      };
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error('evm_unavailable');
}
/** Jedna transakce podle ID → převody tokenu `contract` na adresu `address` (akce Velínu „dohledat převod“). */ export async function evmTxTransfers(txid, contract, address, urls = evmRpcUrls()) {
  let last = null;
  for (const url of urls){
    try {
      const rc = await evmRpc(url, 'eth_getTransactionReceipt', [
        txid
      ]);
      if (!rc || rc.status !== '0x1') return [];
      const tip = parseInt(await evmRpc(url, 'eth_blockNumber', []), 16);
      const out = parseLogs(rc.logs || [], contract, address, tip);
      await withTimes(url, out);
      return out;
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error('evm_unavailable');
}
async function verifyOn(url, t, contract, minConf) {
  try {
    const rc = await evmRpc(url, 'eth_getTransactionReceipt', [
      t.txid
    ]);
    if (!rc) return 'unavailable';
    if (rc.status !== '0x1') return 'mismatch';
    const tip = parseInt(await evmRpc(url, 'eth_blockNumber', []), 16);
    const found = parseLogs(rc.logs || [], contract, t.address, tip).find((x)=>x.idx === t.idx);
    if (!found || found.amount !== t.amount) return 'mismatch';
    return found.conf >= minConf ? 'ok' : 'unavailable';
  } catch  {
    return 'unavailable';
  }
}
/** Ověření: stav 1 a tentýž log Transfer musí potvrdit DVA RŮZNÉ uzly (nikdy ten samý dvakrát). */ export async function evmVerify(t, contract, minConf, urls = evmRpcUrls()) {
  const distinct = [
    ...new Set(urls)
  ];
  if (distinct.length < 2) return 'none';
  const res = await Promise.all(distinct.map((u)=>verifyOn(u, t, contract, minConf)));
  if (res.includes('mismatch')) return 'mismatch';
  return res.filter((v)=>v === 'ok').length >= 2 ? 'ok' : 'unavailable';
}
