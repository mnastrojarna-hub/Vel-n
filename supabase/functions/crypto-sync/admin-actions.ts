// ===== crypto-sync/admin-actions.ts =====
// Akce Velínu (Finance → Krypto) nad platbami. Rozhodnutí obsluhy jde přes admin RPC POD JWT VOLAJÍCÍHO (is_admin +
// auth.uid do auditu) a hned potom ho dokončí stejná rutina jako automatika (processOne):
//   pair        {tx_id, request_id, accept?, note?}            ruční spárování převodu s požadavkem. Převod v JINÉ minci
//               → {error:'asset_mismatch', tx_asset, request_asset, credit_amount, value_czk, confirm_with} — nic se nezapíše
//   pair_cross  {tx_id, request_id, confirm:true, accept?, note?}  totéž s výslovným potvrzením přepočtu z jiné mince
//   resolve     {request_id, decision, note?} decision = accept | retry (jakýkoli důvod kontroly i stav failed) |
//               to_review (zachycená platba → obsluze) | refund (→ vratka + e-mail o adrese) | dismiss | followup_done
//               (pole se jmenuje `decision`: `action` je název akce edge — dřívější {action:'resolve', action:…}
//               nešlo v JSON vůbec poslat)
//   fetch_tx    {asset, txid}                 dohledat převod podle ID transakce u zdroje dat a zapsat ho (když ho
//               běžná synchronizace minula); páruje stejné SQL jako automatika
// Vratky (refund_*) → refund-admin.ts. Chyby mají stabilní kódy (other_request_has_money, request_conflict, no_money,
// refund_exists, not_allowed, …) — nikdy syrová chyba databáze.
import { ASSETS, type AssetCode, isAsset } from '../_shared/crypto/assets.ts'
import type { Transfer } from '../_shared/crypto/net.ts'
import { esploraTxTransfers } from '../_shared/crypto/provider-esplora.ts'
import { evmTxTransfers } from '../_shared/crypto/provider-evm.ts'
import { tronTransfers } from '../_shared/crypto/provider-tron.ts'
import { mailRefundAddress } from '../_shared/crypto/refund.ts'
import { cryptoSqlMissing } from '../_shared/crypto/request.ts'
import { type AdminCtx, callerRpc, isUuid, note, ok, refundRow, type Result } from './admin-util.ts'
import { processOne } from './run.ts'
import { refundAction } from './refund-admin.ts'

export type { AdminCtx } from './admin-util.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>

const TXID = /^(0x)?[0-9a-fA-F]{64}$/

/** Převody transakce `txid` na NAŠE adresy mince (pevná adresa, nebo všechny adresy odvozené z veřejného klíče). */
async function txTransfers(sb: Sb, asset: AssetCode, txid: string): Promise<Transfer[]> {
  const a = ASSETS[asset]
  const { data: w } = await sb.from('crypto_wallets').select('mode, address, min_confirmations').eq('asset', asset).maybeSingle()
  if (!w) throw new Error('wallet_missing')
  let mine: string[] = []
  if (w.mode === 'static') mine = w.address ? [String(w.address)] : []
  else {
    const { data } = await sb.from('crypto_addresses').select('address').eq('asset', asset).limit(5000)
    mine = ((data || []) as Row[]).map((r) => String(r.address))
  }
  if (!mine.length) throw new Error('wallet_missing')
  if (a.chain === 'utxo') return await esploraTxTransfers(asset, txid.replace(/^0x/i, '').toLowerCase(), mine)
  if (a.chain === 'evm') return await evmTxTransfers('0x' + txid.replace(/^0x/i, '').toLowerCase(), a.contract!, mine[0])
  // Tron: zdroj neumí dotaz na jednu transakci s převody tokenu → poslední převody adresy (60 dní) a filtr podle ID
  const id = txid.replace(/^0x/i, '').toLowerCase()
  return (await tronTransfers(mine[0], Date.now() - 60 * 86400_000, Number(w.min_confirmations) || 1)).filter((t) => t.txid.toLowerCase() === id)
}

async function fetchTx(a: AdminCtx, body: Row): Promise<Result> {
  const txid = typeof body.txid === 'string' ? body.txid.trim() : ''
  if (!isAsset(body.asset) || !TXID.test(txid)) return ok({ success: false, error: 'bad_input' })
  let list: Transfer[]
  try { list = await txTransfers(a.sb, body.asset, txid) } catch (e) {
    const m = (e as Error).message
    return ok({ success: false, error: m === 'wallet_missing' ? 'wallet_missing' : 'source_unavailable' })
  }
  if (!list.length) return ok({ success: false, error: 'tx_not_found' })   // transakce neexistuje, nebo nic neposílá na naši adresu
  const out: Row[] = []
  const ready = new Set<string>()
  for (const t of list) {
    const { data, error } = await a.sb.rpc('crypto_record_transfer', { p_asset: body.asset, p_txid: t.txid, p_idx: t.idx, p_address: t.address,
      p_from: t.from, p_amount: t.amount, p_height: t.height, p_time: t.time, p_conf: t.conf })
    if (error) return ok({ success: false, error: cryptoSqlMissing(error) ? 'crypto_unavailable' : 'record_failed' })
    const d = (data || {}) as Row
    if (d.ready === true && d.request_id) ready.add(String(d.request_id))
    out.push({ txid: t.txid, idx: t.idx, amount: t.amount, confirmations: t.conf, tx_id: d.tx_id ?? null, matched: !!d.request_id,
      request_id: d.request_id ?? null, status: d.status ?? null })   // status = stav požadavku (spárováno) / převodu (nespárováno)
  }
  const processed: Row[] = []
  for (const id of ready) processed.push(await processOne(a.sb, a.env, id))
  return ok({ success: true, found: out.length, transfers: out, processed })
}

export async function adminAction(a: AdminCtx, action: string, body: Row): Promise<Result | null> {
  if (action === 'pair' || action === 'pair_cross') {
    const txId = Number(body.tx_id)
    if (!Number.isInteger(txId) || txId <= 0 || !isUuid(body.request_id)) return ok({ success: false, error: 'bad_input' })
    const r = action === 'pair'
      ? await callerRpc(a, 'admin_crypto_pair_transaction', { p_tx_id: txId, p_request_id: body.request_id, p_accept: body.accept === true, p_note: note(body.note) })
      : await callerRpc(a, 'admin_crypto_pair_cross', { p_tx_id: txId, p_request_id: body.request_id, p_confirm: body.confirm === true,
        p_accept: body.accept === true, p_note: note(body.note) })
    if (r.success !== true) return ok(r)
    return ok({ ...r, processed: r.ready === true ? await processOne(a.sb, a.env, body.request_id) : null })
  }
  if (action === 'resolve') {
    const decision = typeof body.decision === 'string' ? body.decision : null
    if (!isUuid(body.request_id) || !decision) return ok({ success: false, error: 'bad_input' })
    const r = await callerRpc(a, 'admin_crypto_resolve_request', { p_request_id: body.request_id, p_action: decision, p_note: note(body.note) })
    if (r.success !== true) return ok(r)
    if (decision === 'accept' || decision === 'retry') {
      return ok({ ...r, processed: r.ready === true ? await processOne(a.sb, a.env, body.request_id) : null })
    }
    if (decision === 'refund' && isUuid(r.refund_id)) {
      // e-mail o adrese posílá server sám (SQL → akce refund_mail); tady jen když se ho zařadit nepodařilo
      if (r.mail_queued === true) return ok({ ...r, mailed: true })
      const f = await refundRow(a.sb, r.refund_id)
      return ok({ ...r, mailed: f ? await mailRefundAddress(a.sb, f, null, a.env) : false })
    }
    return ok(r)
  }
  if (action === 'fetch_tx') return await fetchTx(a, body)
  return await refundAction(a, action, body)
}
