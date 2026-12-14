// ===== crypto-sync/wallet.ts =====
// Zásoba přijímacích adres z VEŘEJNÉHO klíče (režim xpub, jen BTC/LTC/DGB): adresy m/0/i se odvodí tady
// (_shared/crypto/derive.ts) a uloží RPC crypto_fill_addresses (jiná adresa na existujícím indexu = chyba odvození
// → SQL nic nezapíše). Klíč ani adresy se nelogují.
//   refillPool     volných < POOL_MIN → odvodit dalších POOL_BATCH (běh synchronizace)
//   walletFill     akce Velínu „Vytvořit adresy“: doplní zásobu (vč. indexu 0 pro ověření) a vrátí prvních 5
//   derivePreview  akce Velínu: prvních 5 adres z vloženého klíče — nic neukládá (majitel je porovná s peněženkou)
import { isAsset, type AssetCode } from '../_shared/crypto/assets.ts'
import { type AddrType, deriveRange, normalizeXpub } from '../_shared/crypto/derive.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>

export const POOL_MIN = 50
export const POOL_BATCH = 200

const addrType = (v: unknown): AddrType => (v === 'p2pkh' ? 'p2pkh' : 'p2wpkh')

/** Stav zásoby (prázdné p_rows = jen dotaz). */
async function probe(sb: Sb, asset: string): Promise<{ ok: true; free: number; maxIdx: number | null } | { ok: false; error: string }> {
  const { data, error } = await sb.rpc('crypto_fill_addresses', { p_asset: asset, p_rows: [] })
  if (error) return { ok: false, error: 'fill_failed' }
  const d = (data || {}) as Row
  if (d.success !== true) return { ok: false, error: String(d.error || 'fill_failed') }
  return { ok: true, free: Number(d.free) || 0, maxIdx: d.max_idx == null ? null : Number(d.max_idx) }
}

async function fill(sb: Sb, asset: AssetCode, xpub: string, type: AddrType, from: number, count: number): Promise<Row> {
  let rows: Array<{ idx: number; address: string }>
  try { rows = deriveRange(asset, normalizeXpub(xpub).xpub, type, from, count) } catch { return { success: false, error: 'bad_xpub' } }
  const { data, error } = await sb.rpc('crypto_fill_addresses', { p_asset: asset, p_rows: rows })
  if (error) return { success: false, error: 'fill_failed' }
  return (data || { success: false, error: 'fill_failed' }) as Row
}

/** Běh synchronizace: doplnit zásobu, když dochází. Vrací počet nově vložených (0 = nebylo třeba). */
export async function refillPool(sb: Sb, w: Row): Promise<number> {
  if (!isAsset(w.asset) || w.mode !== 'xpub' || !w.xpub) return 0
  const st = await probe(sb, w.asset)
  if (!st.ok) throw new Error(`${w.asset}: zásoba adres — ${st.error}`)
  if (st.free >= POOL_MIN) return 0
  const r = await fill(sb, w.asset, String(w.xpub), addrType(w.addr_type), st.maxIdx == null ? 0 : st.maxIdx + 1, POOL_BATCH)
  if (r.success !== true) throw new Error(`${w.asset}: zásoba adres — ${String(r.error || 'fill_failed')}`)
  return Number(r.inserted) || 0
}

/** Velín „Vytvořit adresy“ (po uložení veřejného klíče): zásoba + prvních 5 adres k porovnání s peněženkou. */
export async function walletFill(sb: Sb, asset: unknown): Promise<Row> {
  if (!isAsset(asset)) return { success: false, error: 'bad_asset' }
  const { data: w, error } = await sb.from('crypto_wallets').select('asset, mode, xpub, addr_type').eq('asset', asset).maybeSingle()
  if (error) return { success: false, error: 'crypto_unavailable' }
  if (!w || w.mode !== 'xpub' || !w.xpub) return { success: false, error: 'not_xpub' }
  const st = await probe(sb, asset)
  if (!st.ok) return { success: false, error: st.error }
  let inserted = 0
  if (st.maxIdx == null || st.free < POOL_BATCH) {
    const r = await fill(sb, asset, String(w.xpub), addrType(w.addr_type), st.maxIdx == null ? 0 : st.maxIdx + 1, POOL_BATCH)
    if (r.success !== true) return { success: false, error: String(r.error || 'fill_failed') }
    inserted = Number(r.inserted) || 0
  }
  const { data: first } = await sb.from('crypto_addresses').select('idx, address').eq('asset', asset).order('idx').limit(5)
  return { success: true, asset, inserted, addresses: first || [] }
}

/** Velín: náhled prvních 5 adres (z vloženého klíče, jinak z uloženého). Nic neukládá. */
export async function derivePreview(sb: Sb, body: Row): Promise<Row> {
  const asset = body.asset
  if (!isAsset(asset) || !['btc', 'ltc', 'dgb'].includes(asset)) return { success: false, error: 'bad_asset' }
  let xpub = typeof body.xpub === 'string' ? body.xpub.trim() : ''
  let type = addrType(body.addr_type)
  if (!xpub) {
    const { data: w } = await sb.from('crypto_wallets').select('xpub, addr_type').eq('asset', asset).maybeSingle()
    if (!w?.xpub) return { success: false, error: 'no_xpub' }
    xpub = String(w.xpub)
    if (body.addr_type == null) type = addrType(w.addr_type)
  }
  try {
    const n = normalizeXpub(xpub)
    return { success: true, asset, prefix: n.prefix, addr_type: type, addresses: deriveRange(asset, n.xpub, type, 0, 5) }
  } catch { return { success: false, error: 'bad_xpub' } }
}
