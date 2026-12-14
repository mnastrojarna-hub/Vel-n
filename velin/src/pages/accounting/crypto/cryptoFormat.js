// Finance → Krypto: registr mincí (jen zobrazení — zdroj pravdy pro server je edge _shared/crypto/assets.ts),
// popisky stavů a důvodů (1:1 s crypto_payment_requests / crypto_refunds), formátování a kontrola tvaru adres.
// Adresy a veřejné klíče se NIKDY nelogují; veřejný klíč se zobrazuje jen zkráceně (maskKey).

export const ASSETS = {
  btc: { sym: 'BTC', name: 'Bitcoin', net: 'Bitcoin', tx: 'https://mempool.space/tx/', addr: 'https://mempool.space/address/', xpub: true },
  ltc: { sym: 'LTC', name: 'Litecoin', net: 'Litecoin', tx: 'https://litecoinspace.org/tx/', addr: 'https://litecoinspace.org/address/', xpub: true },
  dgb: { sym: 'DGB', name: 'DigiByte', net: 'DigiByte', tx: 'https://digiexplorer.info/tx/', addr: 'https://digiexplorer.info/address/', xpub: true },
  usdt_trc20: { sym: 'USDT', name: 'USDT (Tron)', net: 'Tron (TRC-20)', tx: 'https://tronscan.org/#/transaction/', addr: 'https://tronscan.org/#/address/' },
  usdt_erc20: { sym: 'USDT', name: 'USDT (Ethereum)', net: 'Ethereum (ERC-20)', tx: 'https://etherscan.io/tx/', addr: 'https://etherscan.io/address/' },
  usdc_erc20: { sym: 'USDC', name: 'USDC (Ethereum)', net: 'Ethereum (ERC-20)', tx: 'https://etherscan.io/tx/', addr: 'https://etherscan.io/address/' },
}
export const assetOf = (a) => ASSETS[a] || { sym: String(a || '').toUpperCase(), name: String(a || '—'), net: '—', tx: '', addr: '' }
export const txUrl = (asset, txid) => (txid && assetOf(asset).tx ? assetOf(asset).tx + encodeURIComponent(txid) : null)
export const addrUrl = (asset, a) => (a && assetOf(asset).addr ? assetOf(asset).addr + encodeURIComponent(a) : null)

const GREEN = { color: '#1a8a18', bg: '#dcfce7' }
const AMBER = { color: '#b45309', bg: '#fef3c7' }
const RED = { color: '#dc2626', bg: '#fee2e2' }
const GREY = { color: '#1a2e22', bg: '#f3f4f6' }
const BLUE = { color: '#2563eb', bg: '#dbeafe' }

export const REQ_STATUS = {
  pending: { label: 'Čeká na platbu', ...BLUE },
  detected: { label: 'Zachyceno — čeká na potvrzení sítě', ...AMBER },
  paid: { label: 'Zaplaceno', ...GREEN },
  expired: { label: 'Vypršelo', ...GREY },
  cancelled: { label: 'Zrušeno', ...GREY },
  review: { label: 'K vyřešení', ...RED },
  failed: { label: 'Nešlo připsat — vrátit', ...RED },
}
export const reqStatusOf = (s) => REQ_STATUS[s] || { label: s || '—', ...GREY }
export const REQ_FILTERS = [['open', 'Čekající'], ['paid', 'Zaplacené'], ['todo', 'K vyřešení'], ['closed', 'Vypršelé / zrušené'], ['all', 'Vše']]
export const REQ_FILTER_STATUSES = { open: ['pending', 'detected'], paid: ['paid'], todo: ['review', 'failed'], closed: ['expired', 'cancelled'], all: null }

// Stav převodu (crypto_transactions.status)
export const TX_STATUS = { new: 'nový', matched: 'spárováno', unmatched: 'nespárováno', ignored: 'ignorováno', dropped: 'zmizel ze sítě (nahrazen / nepotvrzen)' }
export const txStatusText = (s) => TX_STATUS[s] || s || '—'

export const KIND = { booking: 'Rezervace', surcharge: 'Doplatek', shop_order: 'E-shop / poukaz', booking_change: 'Úprava rezervace' }

export const REASON = {
  underpaid: 'Přišlo méně, než se čekalo (nad toleranci) — počkejte na doplatek, nebo přijměte nižší částku.',
  double_payment: 'Zákazník zaplatil dva požadavky téhož cíle — jednu platbu vraťte.',
  duplicate: 'Cíl už byl zaplacený (duplicitní platba) — vraťte ji.',
  late_cancelled: 'Platba přišla po zrušení rezervace a termín už není volný — vraťte ji.',
  change_failed: 'Zaplacenou úpravu už nešlo provést — rezervace je beze změny, vraťte doplatek.',
  target_closed: 'Rezervace nebo objednávka je zrušená / ukončená — vraťte platbu, nebo rozhodněte ručně.',
  second_source: 'Platba nad 20 000 Kč — druhý zdroj dat ji nepotvrdil, zkontrolujte ji v prohlížeči sítě.',
  source_mismatch: 'Platba nad 20 000 Kč — druhý nezávislý zdroj dat ukazuje něco jiného. Zkontrolujte ji v prohlížeči sítě a ve své peněžence; pak ji přijměte, nebo vraťte.',
  source_unavailable: 'Platbu nad 20 000 Kč nejde ověřit druhým zdrojem (je přes hodinu nedostupný). Ověřte ji ve své peněžence a přijměte ji, nebo počkejte a dejte „Zpracovat znovu“.',
  late_rate: 'Pozdní platba — přišla víc než hodinu po lhůtě a dnešním kurzem má nižší hodnotu, než kolik stojí cíl. Přijměte ji, nebo vraťte.',
  late_rate_unknown: 'Pozdní platba — přišla víc než hodinu po lhůtě a dnešní kurz mince není k dispozici, takže ji nešlo ocenit. Zkuste „Zpracovat znovu“, nebo ji přijměte / vraťte.',
  late_started: 'Pozdní platba — termín rezervace už začal, sama se neobnovila. Domluvte se se zákazníkem a platbu přijměte, nebo vraťte.',
  amount_changed: 'Cena se od založení platby změnila — zkontrolujte rozdíl (viz poznámka) a platbu přijměte, nebo vraťte.',
  confirm_failed: 'Platba přišla, ale potvrzení rezervace / objednávky selhalo — zkuste „Zpracovat znovu“; když to nepomůže, platbu vraťte.',
  bad_target: 'Platbu nejde přiřadit (neznámý druh požadavku) — vraťte ji, nebo se ozvěte vývoji.',
  refunded: 'Založena vratka celé platby.',
  manual: 'Platba se sama nedokončila — předáno obsluze k rozhodnutí.',
}
/** Neznámý důvod (novější server) → obecná věta s kódem, ať obsluha ví, že má rozhodnout. */
export const reasonText = (r) => (r ? REASON[r] || `Platbu nešlo potvrdit automaticky (důvod: ${r}) — přijměte ji, zpracujte znovu, nebo vraťte.` : '')

export const REFUND_STATUS = {
  awaiting_address: { label: 'Čeká na adresu od zákazníka', ...AMBER },
  ready: { label: 'Připraveno k odeslání', ...RED },
  sent: { label: 'Odesláno', ...GREEN },
  cancelled: { label: 'Zrušeno', ...GREY },
}
export const refundStatusOf = (s) => REFUND_STATUS[s] || { label: s || '—', ...GREY }

/** Částka v minci: čárka, bez zbytečných nul (max 8 míst). */
export function fmtCrypto(amount, asset) {
  const n = Number(amount)
  if (!Number.isFinite(n)) return '—'
  const s = n.toLocaleString('cs-CZ', { minimumFractionDigits: 0, maximumFractionDigits: 8 })
  return asset ? `${s} ${assetOf(asset).sym}` : s
}
/** Částka pro peněženku (tečka, bez mezer) — tlačítko Kopírovat. */
export function rawCrypto(amount) {
  const n = Number(amount)
  return Number.isFinite(n) ? n.toFixed(8).replace(/\.?0+$/, '') : ''
}
export const fmtCzk = (n) => (Number.isFinite(Number(n)) ? `${Number(n).toLocaleString('cs-CZ', { maximumFractionDigits: 2 })} Kč` : '—')
export const fmtRate = (n) => (Number(n) > 0 ? `${Number(n).toLocaleString('cs-CZ', { maximumFractionDigits: Number(n) < 100 ? 4 : 0 })} Kč` : '—')
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—')
export function fmtAgo(d, now = Date.now()) {
  if (!d) return '—'
  const min = Math.round((now - Date.parse(d)) / 60000)
  if (min < 1) return 'právě teď'
  if (min < 60) return `před ${min} min`
  const h = Math.round(min / 60)
  return h < 48 ? `před ${h} h` : `před ${Math.round(h / 24)} dny`
}
export const shortId = (id) => (id ? String(id).slice(-8).toUpperCase() : '—')
export const shortTx = (t) => (t && t.length > 20 ? `${t.slice(0, 10)}…${t.slice(-8)}` : t || '—')
/** Veřejný klíč / adresa peněženky jen zkráceně (prvních a posledních 8 znaků). */
export const maskKey = (k) => (k ? (k.length > 20 ? `${k.slice(0, 8)}…${k.slice(-8)}` : k) : '')

// Kontrola TVARU adresy pro vratku podle mince (kontrolní součty ověřuje server / zákaznická stránka).
const B58 = '[1-9A-HJ-NP-Za-km-z]'
const ADDR_RE = {
  btc: new RegExp(`^(bc1[02-9ac-hj-np-z]{11,71}|[13]${B58}{25,34})$`),
  ltc: new RegExp(`^(ltc1[02-9ac-hj-np-z]{11,71}|[LM3]${B58}{26,33})$`),
  dgb: new RegExp(`^(dgb1[02-9ac-hj-np-z]{11,71}|[DS]${B58}{25,34})$`),
  usdt_trc20: new RegExp(`^T${B58}{33}$`),
  usdt_erc20: /^0x[0-9a-fA-F]{40}$/,
  usdc_erc20: /^0x[0-9a-fA-F]{40}$/,
}
export function addressShapeOk(asset, address) {
  const a = String(address || '').trim()
  const re = ADDR_RE[asset]
  return !!a && (re ? re.test(a) : /^[A-Za-z0-9]{25,100}$/.test(a))
}
/** ID transakce: 64 šestnáctkových znaků (Ethereum s 0x) — stejné pravidlo jako server. */
export const txidShapeOk = (t) => /^(0x)?[0-9a-fA-F]{64}$/.test(String(t || '').trim())

// Chybové kódy serveru → věty pro obsluhu (co se stalo a co dál) jsou v cryptoErrors.js.
export { ERRORS, errorText } from './cryptoErrors'
