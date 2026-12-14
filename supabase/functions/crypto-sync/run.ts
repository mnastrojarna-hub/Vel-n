// ===== crypto-sync/run.ts =====
// Jeden běh synchronizace (popis v index.ts) + zpracování jednoho požadavku (akce process).
// Bez SQL krypta (crypto_sync_begin chybí) → { skipped:'sql_missing' }, nic se neděje.
import { ASSETS, type AssetCode, isAsset } from '../_shared/crypto/assets.ts'
import { type ConfirmCtx, processReady, type Outcome } from '../_shared/crypto/confirm.ts'
import type { Transfer, Verify } from '../_shared/crypto/net.ts'
import { notifyCryptoReview, notifySync, type OpsEnv } from '../_shared/crypto/ops.ts'
import { esploraVerify } from '../_shared/crypto/provider-esplora.ts'
import { evmVerify } from '../_shared/crypto/provider-evm.ts'
import { fetchRates } from '../_shared/crypto/rates.ts'
import { numStr } from '../_shared/crypto/math.ts'
import { cryptoSqlMissing } from '../_shared/crypto/request.ts'
import { type ScanCtx, scanAddressMode, scanStatic } from './scan.ts'
import { refillPool } from './wallet.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>

export const BUDGET_MS = 40_000
export const RATES_EVERY_MS = 4 * 60_000
/** nad tuto částku se převod před potvrzením ověří druhým zdrojem (K1 §8) */
export const VERIFY_ABOVE_CZK = 20_000

export const REQ_COLS = 'id, kind, booking_id, order_id, chg, srv, change_kind, asset, match_mode, address, amount_czk, rate_czk, ' +
  'amount_crypto, min_confirmations, status, reason, received_crypto, confirmations, txids, result, created_at, expires_at, ' +
  'watch_until, detected_at, paid_at, last_checked_at, language'

const msg = (e: unknown) => String((e as Error)?.message || e).slice(0, 200)

export async function loadRequest(sb: Sb, id: string): Promise<Row | null> {
  const { data } = await sb.from('crypto_payment_requests').select(REQ_COLS).eq('id', id).maybeSingle()
  return (data || null) as Row | null
}

/** Druhý nezávislý zdroj pro převody požadavku (jen BTC / Ethereum mají druhý zdroj; jinak 'none'). */
async function verifyRequest(sb: Sb, r: Row): Promise<Verify> {
  if (!isAsset(r.asset)) return 'none'
  const a = ASSETS[r.asset as AssetCode]
  const { data } = await sb.from('crypto_transactions').select('txid, idx, address, from_address, amount, block_height, confirmations')
    .eq('request_id', r.id).eq('status', 'matched')
  let res: Verify = 'none'
  for (const t of (data || []) as Row[]) {
    const tr: Transfer = { txid: String(t.txid), idx: Number(t.idx) || 0, address: String(t.address), from: (t.from_address as string) ?? null,
      amount: String(t.amount), height: t.block_height == null ? null : Number(t.block_height), time: null, conf: Number(t.confirmations) || 0 }
    // částka v DB je numeric(30,8) → stejný zápis jako u poskytovatele (bez koncových nul, bez exponentu)
    tr.amount = typeof t.amount === 'number' ? numStr(t.amount) : trimNum(String(t.amount))
    const v = a.chain === 'utxo' ? await esploraVerify(a.code, tr, Number(r.min_confirmations) || 1)
      : a.chain === 'evm' ? await evmVerify(tr, a.contract!, Number(r.min_confirmations) || 1) : 'none'
    if (v === 'mismatch') return 'mismatch'
    if (v === 'unavailable') res = 'unavailable'
    else if (v === 'ok' && res === 'none') res = 'ok'
  }
  return res
}
export const trimNum = (s: string) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s)

/** Potvrdit připravený požadavek (velké částky nejdřív druhým zdrojem). null = zatím nezpracováno. */
export async function confirmReady(c: ConfirmCtx, id: string): Promise<Outcome | null> {
  const r = await loadRequest(c.sb, id)
  if (!r || r.status !== 'detected') return null
  if ((Number(r.amount_czk) || 0) > VERIFY_ABOVE_CZK) {
    const v = await verifyRequest(c.sb, r).catch(() => 'unavailable' as Verify)
    if (v === 'unavailable') return null // zkusit při dalším běhu
    if (v === 'mismatch') {
      await c.sb.rpc('crypto_finish_request', { p_id: id, p_status: 'review', p_reason: 'source_mismatch', p_followup: null,
        p_result: { state: 'review', note: 'druhý zdroj převod nepotvrdil' } })
      await notifyCryptoReview(c.env, r, 'druhý zdroj platbu nepotvrdil',
        'Převod nad 20 000 Kč druhý nezávislý zdroj dat nepotvrdil (jiná částka, adresa nebo neúspěšná transakce). Ověřte platbu v peněžence a rozhodněte ručně.')
      return { status: 'review', reason: 'source_mismatch' }
    }
  }
  return await processReady(c, r)
}

/** Akce process: přepočet + potvrzení jednoho požadavku (po ručním spárování / „přesto přijmout“). */
export async function processOne(sb: Sb, env: OpsEnv, id: string): Promise<Row> {
  const { data, error } = await sb.rpc('_crypto_recalc_request', { p_id: id })
  if (error) return { success: false, error: cryptoSqlMissing(error) ? 'crypto_unavailable' : 'recalc_failed' }
  const d = (data || {}) as Row
  if (d.error) return { success: false, error: String(d.error) }
  if (d.ready !== true) return { success: true, request_id: id, status: d.status, reason: d.reason ?? null, processed: false }
  const out = await confirmReady({ sb, env }, id)
  return { success: true, request_id: id, processed: !!out, status: out?.status ?? d.status, reason: out?.reason ?? null, note: out?.note ?? null }
}

async function refreshRates(sb: Sb, wallets: Row[], errors: string[], warnings: string[]): Promise<number> {
  const enabled = wallets.filter((w) => w.enabled === true).map((w) => String(w.asset))
  if (!enabled.length) return 0
  const { data } = await sb.from('crypto_rates').select('asset, fetched_at').in('asset', enabled)
  const fresh = new Map(((data || []) as Row[]).map((r) => [String(r.asset), Date.parse(String(r.fetched_at))]))
  if (enabled.every((a) => Date.now() - (fresh.get(a) ?? 0) < RATES_EVERY_MS)) return 0
  const res = await fetchRates()
  warnings.push(...res.warnings)
  if (!res.rows.length) { errors.push('kurzy: ' + (res.errors.join('; ') || 'žádná data')); return 0 }
  const { data: n, error } = await sb.rpc('crypto_upsert_rates', { p_rates: res.rows })
  if (error) errors.push('kurzy: ' + error.message)
  return Number(n) || 0
}

export async function runSync(sb: Sb, env: OpsEnv, now = () => Date.now()): Promise<{ status: number; body: Row }> {
  const { data: begin, error: bErr } = await sb.rpc('crypto_sync_begin', { p_lease_seconds: 120 })
  if (bErr) {
    if (cryptoSqlMissing(bErr)) return { status: 200, body: { success: true, skipped: 'sql_missing' } }
    return { status: 500, body: { success: false, error: 'sync_begin_failed' } }
  }
  if ((begin as Row | null)?.acquired !== true) return { status: 200, body: { success: true, skipped: 'locked' } }
  const started = now()
  const errors: string[] = [], warnings: string[] = []
  const c: ScanCtx = { sb, deadline: started + BUDGET_MS, errors, ready: new Set(), cursors: ((begin as Row).cursors || {}) as Row,
    newCursors: {}, stats: { addresses: 0, static: 0, transfers: 0 }, now }
  const out: Row = { success: true }
  try {
    const { data: wallets } = await sb.from('crypto_wallets').select('asset, enabled, mode, xpub, address, addr_type, min_confirmations')
    const ws = (wallets || []) as Row[]
    out.rates = await refreshRates(sb, ws, errors, warnings).catch((e) => { errors.push('kurzy: ' + msg(e)); return 0 })
    let filled = 0
    for (const w of ws.filter((x) => x.enabled === true && x.mode === 'xpub')) {
      try { filled += await refillPool(sb, w) } catch (e) { errors.push(msg(e)) }
    }
    out.addresses_added = filled
    const { data: reqs, error: rErr } = await sb.from('crypto_payment_requests').select(REQ_COLS)
      .in('status', ['pending', 'detected', 'expired', 'cancelled', 'review']).gt('watch_until', new Date(started).toISOString())
      .order('created_at').limit(500)
    if (rErr) throw new Error('requests: ' + rErr.message)
    const watched = ((reqs || []) as Row[]).filter((r) => r.status !== 'review' || r.reason === 'underpaid')
    await scanAddressMode(c, watched)
    await scanStatic(c, watched, ws)
    // zachycené dřív (přechodná chyba potvrzení) → zkusit znovu
    for (const r of watched) if (r.status === 'detected' && (Number(r.confirmations) || 0) >= (Number(r.min_confirmations) || 1)) {
      const { data: rc } = await sb.rpc('_crypto_recalc_request', { p_id: r.id })
      if ((rc as Row | null)?.ready === true) c.ready.add(String(r.id))
    }
    const results: Row[] = []
    for (const id of c.ready) {
      if (now() > c.deadline + 10_000) break
      try {
        const o = await confirmReady({ sb, env, now }, id)
        if (o) results.push({ request_id: id, status: o.status, reason: o.reason ?? null })
      } catch (e) { errors.push('potvrzení: ' + msg(e)) }
    }
    Object.assign(out, { stats: c.stats, confirmed: results, warnings })
  } catch (e) { errors.push(msg(e)) }

  const { data: end } = await sb.rpc('crypto_sync_end', { p_ok: errors.length === 0, p_error: errors.join(' | ').slice(0, 500) || null,
    p_cursors: c.newCursors })
  const e = (end || {}) as Row
  if (e.alert === true) await notifySync(env, 'failing', { error: errors.join(' | '), failures: Number(e.failures) || 0 })
  if (e.recovered === true) await notifySync(env, 'recovered', {})
  if (e.rates_alert === true) await notifySync(env, 'rates', { stale: (e.stale_assets as string[]) || [] })
  if (errors.length) {
    try { await sb.from('debug_log').insert({ source: 'crypto-sync', action: 'sync', component: 'crypto', status: 'error', error_message: errors.join(' | ').slice(0, 1000) }) } catch { /* ignore */ }
  }
  return { status: 200, body: { ...out, errors, ms: now() - started } }
}
