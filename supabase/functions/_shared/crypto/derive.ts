// ===== _shared/crypto/derive.ts =====
// Odvození přijímacích adres z VEŘEJNÉHO klíče účtu (xpub/zpub/Ltub; K1 §2 režim A; ypub/Mtub = nepodporovaný typ):
// adresa i = veřejný klíč m/0/i (externí řetězec, bez tvrzení) → HASH160 → bech32 P2WPKH (witness v0)
// nebo base58check P2PKH. Soukromé klíče systém nikdy nevidí; z veřejného klíče peníze odeslat nelze.
// Klíč ani adresy se NIKDY nelogují. Vektory BIP-84 ověřuje _tests/crypto_derive_test.ts.
import { HDKey } from 'https://esm.sh/@scure/bip32@1.4.0'
import { bech32, createBase58check } from 'https://esm.sh/@scure/base@1.1.7'
import { sha256 } from 'https://esm.sh/@noble/hashes@1.4.0/sha256'
import { ripemd160 } from 'https://esm.sh/@noble/hashes@1.4.0/ripemd160'
import { ASSETS, type AssetCode } from './assets.ts'

export const b58check = createBase58check(sha256)

/** Verzní bajty rozšířených veřejných klíčů (mainnet), které přijímáme. */
const VERSIONS: Record<string, number> = {
  xpub: 0x0488b21e, zpub: 0x04b24746, // Bitcoin (a peněženky, které je používají pro LTC/DGB)
  Ltub: 0x019da462, // Litecoin
}
/** ypub / Mtub = účet s adresami „3…“ / „M…“ (BIP-49, P2SH-P2WPKH) — ty systém odvodit neumí → srozumitelná chyba. */
const UNSUPPORTED = [0x049d7cb2, 0x01b26ef6]
const XPUB = 0x0488b21e

export type AddrType = 'p2wpkh' | 'p2pkh'

/** Normalizace na `xpub…` (přepis verzních bajtů); neplatný klíč → Error('bad_xpub'). */
export function normalizeXpub(input: string): { xpub: string; prefix: string } {
  const s = String(input || '').trim()
  let raw: Uint8Array
  try { raw = b58check.decode(s) } catch { throw new Error('bad_xpub') }
  if (raw.length !== 78) throw new Error('bad_xpub')
  const ver = ((raw[0] << 24) >>> 0) + (raw[1] << 16) + (raw[2] << 8) + raw[3]
  if (UNSUPPORTED.includes(ver)) throw new Error('xpub_type_unsupported')
  const prefix = Object.keys(VERSIONS).find((k) => VERSIONS[k] === ver)
  if (!prefix) throw new Error('bad_xpub')
  // veřejný klíč musí být komprimovaný bod (02/03) — soukromý klíč (00…) odmítnout
  if (raw[45] !== 0x02 && raw[45] !== 0x03) throw new Error('bad_xpub')
  const out = new Uint8Array(raw)
  out[0] = (XPUB >>> 24) & 0xff; out[1] = (XPUB >>> 16) & 0xff; out[2] = (XPUB >>> 8) & 0xff; out[3] = XPUB & 0xff
  return { xpub: b58check.encode(out), prefix }
}

export const hash160 = (b: Uint8Array) => ripemd160(sha256(b))

/** Adresa z veřejného klíče (33 B) pro danou minci a typ. */
export function pubkeyToAddress(asset: AssetCode, pub: Uint8Array, type: AddrType): string {
  const a = ASSETS[asset]
  if (a.chain !== 'utxo' || !a.hrp || a.p2pkh == null) throw new Error('not_utxo')
  const h = hash160(pub)
  if (type === 'p2pkh') return b58check.encode(Uint8Array.from([a.p2pkh, ...h]))
  return bech32.encode(a.hrp, [0, ...bech32.toWords(h)])
}

/** Rodič m/0 jednou → rychlé odvození celé řady. */
function external(xpubAny: string): HDKey {
  const { xpub } = normalizeXpub(xpubAny)
  return HDKey.fromExtendedKey(xpub).deriveChild(0)
}

/** Adresa m/0/idx. */
export function deriveAddress(asset: AssetCode, xpub: string, type: AddrType, idx: number): string {
  return deriveRange(asset, xpub, type, idx, 1)[0].address
}

/** Řada adres m/0/from … m/0/(from+count−1). */
export function deriveRange(asset: AssetCode, xpub: string, type: AddrType, from: number, count: number): Array<{ idx: number; address: string }> {
  if (!Number.isInteger(from) || from < 0 || !Number.isInteger(count) || count < 0 || count > 1000) throw new Error('bad_range')
  const ext = external(xpub)
  const out: Array<{ idx: number; address: string }> = []
  for (let i = from; i < from + count; i++) {
    const pub = ext.deriveChild(i).publicKey
    if (!pub) throw new Error('derive_failed')
    out.push({ idx: i, address: pubkeyToAddress(asset, pub, type) })
  }
  return out
}
