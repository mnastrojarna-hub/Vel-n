// ===== _tests/crypto_keys_test.ts =====
// Krypto K-2: odvození adres z veřejného klíče (vektory BIP-84) a kontrola adres všech 6 mincí (síť, kontrolní součet).
// Spuštění: deno test -A --no-check supabase/functions/_tests/crypto_keys_test.ts (potřebuje esm.sh)
import { deriveAddress, deriveRange, normalizeXpub } from '../_shared/crypto/derive.ts'
import { maskAddress, validateAddress } from '../_shared/crypto/address-validate.ts'

const eq = (a: unknown, b: unknown, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`) }

// BIP-84 testovací mnemonika „abandon … about“, účet m/84'/0'/0'
const ZPUB = 'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs'

Deno.test('derive: BIP-84 vektory m/0/0 a m/0/1', () => {
  const n = normalizeXpub(ZPUB)
  eq(n.prefix, 'zpub')
  eq(deriveRange('btc', n.xpub, 'p2wpkh', 0, 2).map((r) => r.address),
    ['bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', 'bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g'])
  eq(deriveAddress('btc', ZPUB, 'p2wpkh', 1), 'bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g', 'zpub přímo')
})

Deno.test('derive: LTC / DGB = stejný klíč, prefix sítě; odvozené adresy projdou kontrolou', () => {
  const x = normalizeXpub(ZPUB).xpub
  eq(deriveAddress('ltc', x, 'p2wpkh', 0), 'ltc1qcr8te4kr609gcawutmrza0j4xv80jy8z4nqduv')
  eq(deriveAddress('dgb', x, 'p2wpkh', 0), 'dgb1qcr8te4kr609gcawutmrza0j4xv80jy8zx573uj')
  for (const a of ['btc', 'ltc', 'dgb'] as const) for (const t of ['p2wpkh', 'p2pkh'] as const) {
    const addr = deriveAddress(a, x, t, 3)
    eq(validateAddress(a, addr).ok, true, `${a} ${t} ${addr}`)
  }
})

Deno.test('derive: neplatný klíč / rozsah', () => {
  for (const bad of ['', 'xpub123', ZPUB.slice(0, -1) + 'x', 'tpubD6NzVbkrYhZ4XgiXtGrdW5XDAPFCL9h7we1vwNCpn8tGbBcgfVYjXyhWo4E1xkh56hjod1RhGjxbaTLV3X4FyWuejifB9jusQ46QzG87VKp']) {
    let thrown = false
    try { normalizeXpub(bad) } catch { thrown = true }
    eq(thrown, true, 'bad xpub ' + bad.slice(0, 8))
  }
  let thrown = false
  try { deriveRange('btc', ZPUB, 'p2wpkh', 0, 1001) } catch { thrown = true }
  eq(thrown, true, 'max 1000')
})

Deno.test('address: platné adresy všech mincí', () => {
  const okCases: Array<[string, string, string?]> = [
    ['btc', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'],
    ['btc', 'BC1QCR8TE4KR609GCAWUTMRZA0J4XV80JY8Z306FYU', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'],
    ['btc', 'bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297'],
    ['btc', '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2'],
    ['btc', '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy'],
    ['ltc', 'ltc1qcr8te4kr609gcawutmrza0j4xv80jy8z4nqduv'],
    ['ltc', 'LcoRfRoCWHwidgBwnQjpvee9eZSYkqKJ7c'],
    ['dgb', 'DNiZwUS1j3bwusgPLrk6CPjzKUoZuYsVYq'],
    ['usdt_trc20', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'],
    ['usdt_erc20', '0xdAC17F958D2ee523a2206206994597C13D831ec7'],
    ['usdc_erc20', '  0xdac17f958d2ee523a2206206994597c13d831ec7 ', '0xdAC17F958D2ee523a2206206994597C13D831ec7'],
  ]
  for (const [a, s, norm] of okCases) eq(validateAddress(a, s), { ok: true, address: norm ?? s }, `${a} ${s}`)
})

Deno.test('address: záměna mince / sítě, překlep, prázdné', () => {
  const bad: Array<[string, string, string]> = [
    ['ltc', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', 'wrong_network'],     // BTC adresa pro LTC
    ['btc', 'ltc1qcr8te4kr609gcawutmrza0j4xv80jy8z4nqduv', 'wrong_network'],
    ['usdc_erc20', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', 'wrong_network'],      // Tron pro Ethereum
    ['usdt_trc20', '0xdAC17F958D2ee523a2206206994597C13D831ec7', 'wrong_network'],
    ['btc', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyv', 'bad_checksum'],
    ['btc', '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN3', 'bad_checksum'],
    ['usdt_trc20', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u', 'bad_checksum'],
    ['usdt_erc20', '0xdAC17F958D2ee523a2206206994597C13D831Ec7', 'bad_checksum'],   // pokažená EIP-55 velikost písmen
    ['btc', '', 'empty'],
    ['doge', '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2', 'unknown_asset'],
  ]
  for (const [a, s, err] of bad) eq(validateAddress(a, s), { ok: false, error: err }, `${a} ${s}`)
  eq(maskAddress('bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu').includes('…'), true, 'mask')
})
