// ===== _shared/crypto/address-validate.ts =====
// Kontrola adresy pro VRATKU (zákazník ji zadá dvakrát; K1 §7) a pevné adresy peněženky:
//   UTXO (BTC/LTC/DGB): bech32 v0 (20/32 B) / bech32m v1+ s prefixem mince, nebo base58check P2PKH / P2SH
//                       s verzním bajtem mince (záměna mince = chyba),
//   Tron: base58check, 21 B, první bajt 0x41 (34 znaků, začíná „T“),
//   Ethereum: 0x + 40 hex; smíšená velikost písmen → kontrolní součet EIP-55; adresa jen malými / velkými písmeny
//             kontrolní součet NEMÁ → projde s upozorněním `warning: 'no_checksum'` (překlep nejde poznat).
// LTC / DGB: stará verze P2SH 0x05 („3…“) se NEpřijímá — na pohled je to adresa Bitcoinu; platí „M…“ / „S…“ / bech32.
// sameAddress = porovnání adresy od zdroje dat s naší (bech32 a 0x bez ohledu na velikost písmen).
import { bech32, bech32m } from 'https://esm.sh/@scure/base@1.1.7'
import { keccak_256 } from 'https://esm.sh/@noble/hashes@1.4.0/sha3'
import { ASSETS, type AssetCode, isAsset } from './assets.ts'
import { b58check } from './derive.ts'

export type AddrCheck = { ok: true; address: string; warning?: 'no_checksum' }
  | { ok: false; error: 'empty' | 'bad_format' | 'wrong_network' | 'bad_checksum' | 'unknown_asset' }

const enc = new TextEncoder()

/** EIP-55: velká písmena tam, kde je odpovídající nibble keccak256(lowercase) ≥ 8. */
export function eip55(addr: string): string {
  const lower = addr.toLowerCase().replace(/^0x/, '')
  const h = keccak_256(enc.encode(lower))
  let out = '0x'
  for (let i = 0; i < 40; i++) {
    const nib = (h[i >> 1] >> (i % 2 === 0 ? 4 : 0)) & 0x0f
    out += nib >= 8 ? lower[i].toUpperCase() : lower[i]
  }
  return out
}

function checkUtxo(asset: AssetCode, s: string): AddrCheck {
  const a = ASSETS[asset]
  const low = s.toLowerCase()
  // bech32 je celé malými (nebo celé velkými) písmeny; base58 adresy mají smíšenou velikost
  if ((s === low || s === s.toUpperCase()) && /^[a-z]{1,10}1[02-9ac-hj-np-z]{6,}$/.test(low)) {
    const hrp = low.slice(0, low.lastIndexOf('1'))
    if (hrp !== a.hrp) return { ok: false, error: Object.values(ASSETS).some((x) => x.hrp === hrp) ? 'wrong_network' : 'bad_format' }
    for (const codec of [bech32, bech32m]) {
      try {
        const d = codec.decode(low as `${string}1${string}`, 90)
        const ver = d.words[0]
        const prog = codec.fromWords(d.words.slice(1))
        if (ver > 16 || prog.length < 2 || prog.length > 40) continue
        if (ver === 0 && codec !== bech32) continue
        if (ver !== 0 && codec !== bech32m) continue
        if (ver === 0 && prog.length !== 20 && prog.length !== 32) continue
        return { ok: true, address: low }
      } catch { /* další kodek */ }
    }
    return { ok: false, error: 'bad_checksum' }
  }
  let raw: Uint8Array
  try { raw = b58check.decode(s) } catch { return { ok: false, error: /^[1-9A-HJ-NP-Za-km-z]{25,40}$/.test(s) ? 'bad_checksum' : 'bad_format' } }
  if (raw.length !== 21) return { ok: false, error: 'bad_format' }
  if (raw[0] === a.p2pkh || (a.p2sh || []).includes(raw[0])) return { ok: true, address: s }
  return { ok: false, error: 'wrong_network' }
}

function checkTron(s: string): AddrCheck {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s)) return { ok: false, error: /^0x/i.test(s) || /^[a-z]+1/.test(s) ? 'wrong_network' : 'bad_format' }
  let raw: Uint8Array
  try { raw = b58check.decode(s) } catch { return { ok: false, error: 'bad_checksum' } }
  if (raw.length !== 21 || raw[0] !== 0x41) return { ok: false, error: 'bad_format' }
  return { ok: true, address: s }
}

function checkEvm(s: string): AddrCheck {
  if (!/^0x[0-9a-fA-F]{40}$/.test(s)) return { ok: false, error: /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s) || /^[a-z]+1/i.test(s) ? 'wrong_network' : 'bad_format' }
  const body = s.slice(2)
  const mixed = body !== body.toLowerCase() && body !== body.toUpperCase()
  if (mixed && eip55(s) !== s) return { ok: false, error: 'bad_checksum' }
  return mixed ? { ok: true, address: s } : { ok: true, address: eip55(s), warning: 'no_checksum' }
}

/** Ověří adresu pro danou minci; vrací normalizovanou adresu (bech32 malými písmeny, Ethereum s EIP-55). */
export function validateAddress(asset: unknown, input: unknown): AddrCheck {
  if (!isAsset(asset)) return { ok: false, error: 'unknown_asset' }
  const s = String(input ?? '').trim()
  if (!s) return { ok: false, error: 'empty' }
  if (s.length > 100 || /\s/.test(s)) return { ok: false, error: 'bad_format' }
  const chain = ASSETS[asset].chain
  if (chain === 'utxo') return checkUtxo(asset, s)
  if (chain === 'tron') return checkTron(s)
  return checkEvm(s)
}

/** Zamaskovaná adresa pro zobrazení („bc1qcr…06fyu“). */
export const maskAddress = (a: string | null | undefined) => {
  const s = String(a || '')
  return s.length > 14 ? s.slice(0, 6) + '…' + s.slice(-5) : s
}

/** Kanonický tvar pro POROVNÁNÍ adres (ne pro zobrazení): 0x a bech32 malými písmeny, base58 beze změny. */
export function addrKey(a: string | null | undefined): string {
  const s = String(a || '').trim()
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return s.toLowerCase()
  if (/^(bc|ltc|dgb)1[0-9a-z]+$/i.test(s) && (s === s.toLowerCase() || s === s.toUpperCase())) return s.toLowerCase()
  return s
}
export const sameAddress = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && addrKey(a) === addrKey(b)
