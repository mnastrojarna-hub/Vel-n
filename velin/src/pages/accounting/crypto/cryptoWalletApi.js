// Finance → Krypto → Peněženky (jen superadmin; hlídá to i server). Kontrakt SQL 20261214b3 + d5, edge
// crypto-sync/wallet.ts. Veřejný klíč ani adresa peněženky se z tohoto modulu ven nedostanou celé (maskKey),
// nikdy se nelogují a odpověď uložení se vrací BEZ adresy.
// Od zpevnění (d5) čte tabulku crypto_wallets jen superadmin — ostatní správci dostanou prázdný výsledek; seznam
// proto jde přednostně přes RPC admin_crypto_wallets (cryptoHardening.loadWalletsAny).
import { supabase } from '../../../lib/supabase'
import { cryptoEdge, edgeActionUnknown, noteEdgeUnknown, rpc, rpcAction, safe } from './cryptoCore'
import { maskKey } from './cryptoFormat'

/** Přímé čtení tabulky — jen pro databázi bez RPC admin_crypto_wallets (před zpevněním). */
export async function loadWallets() {
  const r = await safe(() => supabase.from('crypto_wallets').select('asset, enabled, mode, xpub, address, addr_type, min_confirmations, sort_order, verified_at, updated_at').order('sort_order'))
  if (!r.ok) return r
  // klíč / adresu dál posíláme jen zkráceně — celé hodnoty se v prohlížeči nikde nedrží
  return { ok: true, rows: (r.data || []).map(({ xpub, address, ...w }) => ({ ...w, key_masked: maskKey(w.mode === 'xpub' ? xpub : address), has_key: !!(w.mode === 'xpub' ? xpub : address) })) }
}
export async function loadFirstAddresses(asset) {
  const r = await safe(() => supabase.from('crypto_addresses').select('idx, address').eq('asset', asset).lt('idx', 5).order('idx'))
  return r.ok ? { ok: true, rows: r.data || [] } : r
}
/** Celá pevná adresa jen na vyžádání v kroku ověření (porovnání s peněženkou) — nikde se neukládá. */
export async function loadStaticAddress(asset) {
  const r = await rpc('admin_crypto_wallets')
  if (r.ok && Array.isArray(r.data)) return r.data.find(w => w.asset === asset)?.address || null
  if (!r.missing) return null
  const d = await safe(() => supabase.from('crypto_wallets').select('address').eq('asset', asset).maybeSingle())
  return d.ok ? (d.data && d.data.address) || null : null
}

/**
 * Uložení peněženky. Nejdřív edge (akce wallet_save: kontrola klíče / adresy VČETNĚ kontrolního součtu adres
 * Etherea — ten databáze neumí); přímé RPC jen když edge akci nezná. Odpověď: key_changed (server poslal e-mail
 * o změně sám), enable_after (čekací doba), warning 'no_checksum'. Adresa z odpovědi se dál nepředává.
 */
export async function saveWallet({ asset, mode, xpub, address, addrType, minConf }) {
  const strip = (r) => {
    if (!r.data || typeof r.data !== 'object' || !('address' in r.data)) return r
    const rest = { ...r.data }
    delete rest.address
    return { ...r, data: rest }
  }
  if (!edgeActionUnknown('wallet_save')) {
    const body = { action: 'wallet_save', asset, mode, addr_type: addrType || 'p2wpkh' }
    if (mode === 'xpub') body.xpub = xpub || ''
    else body.address = address || ''
    if (minConf != null) body.min_confirmations = minConf
    const r = await cryptoEdge(body)
    if (!r.missing) return strip({ ...r, viaEdge: true })
    noteEdgeUnknown('wallet_save')
  }
  return strip(await rpcAction('wallet_save', 'admin_crypto_wallet_save',
    { p_asset: asset, p_mode: mode, p_xpub: xpub || null, p_address: address || null, p_addr_type: addrType || 'p2wpkh', p_min_conf: minConf ?? null },
    { asset, mode, addr_type: addrType, min_conf: minConf ?? null }))
}
export const verifyWallet = (asset) => rpcAction('wallet_verify', 'admin_crypto_wallet_verify', { p_asset: asset })
export const enableWallet = (asset, on) => rpcAction('wallet_enable', 'admin_crypto_wallet_enable', { p_asset: asset, p_on: !!on })
/** Odvození zásoby adres z uloženého klíče (edge). Starší / jiná verze edge může akci znát jako `derive`. */
export async function fillAddresses(asset) {
  const a = await cryptoEdge({ action: 'wallet_fill', asset })
  if (a.ok || !a.missing) return a
  return cryptoEdge({ action: 'derive', asset })
}
