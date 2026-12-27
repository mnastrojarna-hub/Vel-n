// ===== _shared/crypto/assets.ts =====
// Registr mincí pro platby kryptoměnou (K1 §2) — JEDINÝ zdroj pravdy pro edge funkce (crypto-payment,
// crypto-sync, process-payment, generate-invoice). Přidání mince = řádek tady + v SQL CHECK crypto_wallets.
// Kontrakty tokenů jsou pevné (uznává se jen přenos z oficiálního kontraktu — falešné tokeny se ignorují).
// Žádné adresy ani veřejné klíče peněženek sem NEPATŘÍ (ty zadává majitel ve Velínu → crypto_wallets).
export const USDT_TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
export const USDT_ETH = '0xdAC17F958D2ee523a2206206994597C13D831ec7';
export const USDC_ETH = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
export const ASSETS = {
  btc: {
    code: 'btc',
    name: 'Bitcoin',
    symbol: 'BTC',
    network: 'Bitcoin',
    chain: 'utxo',
    decimals: 6,
    chainDecimals: 8,
    hrp: 'bc',
    p2pkh: 0x00,
    p2sh: [
      0x05
    ],
    uriScheme: 'bitcoin',
    esplora: [
      'https://mempool.space/api',
      'https://blockstream.info/api'
    ],
    explorerTx: 'https://mempool.space/tx/',
    coingeckoId: 'bitcoin',
    coinpaprikaId: 'btc-bitcoin'
  },
  ltc: {
    code: 'ltc',
    name: 'Litecoin',
    symbol: 'LTC',
    network: 'Litecoin',
    chain: 'utxo',
    decimals: 5,
    chainDecimals: 8,
    hrp: 'ltc',
    p2pkh: 0x30,
    p2sh: [
      0x32
    ],
    uriScheme: 'litecoin',
    esplora: [
      'https://litecoinspace.org/api'
    ],
    blockbook: [
      'https://litecoin.atomicwallet.io',
      'https://blockbook.ltc.zelcore.io'
    ],
    explorerTx: 'https://litecoinspace.org/tx/',
    coingeckoId: 'litecoin',
    coinpaprikaId: 'ltc-litecoin'
  },
  dgb: {
    code: 'dgb',
    name: 'DigiByte',
    symbol: 'DGB',
    network: 'DigiByte',
    chain: 'utxo',
    decimals: 2,
    chainDecimals: 8,
    hrp: 'dgb',
    p2pkh: 0x1e,
    p2sh: [
      0x3f
    ],
    uriScheme: 'digibyte',
    esplora: [
      'https://digiexplorer.info/api'
    ],
    explorerTx: 'https://digiexplorer.info/tx/',
    coingeckoId: 'digibyte',
    coinpaprikaId: 'dgb-digibyte'
  },
  usdt_trc20: {
    code: 'usdt_trc20',
    name: 'Tether USDT',
    symbol: 'USDT',
    network: 'TRON (TRC-20)',
    chain: 'tron',
    decimals: 2,
    chainDecimals: 6,
    contract: USDT_TRON,
    explorerTx: 'https://tronscan.org/#/transaction/',
    coingeckoId: 'tether',
    coinpaprikaId: 'usdt-tether'
  },
  usdt_erc20: {
    code: 'usdt_erc20',
    name: 'Tether USDT',
    symbol: 'USDT',
    network: 'Ethereum (ERC-20)',
    chain: 'evm',
    decimals: 2,
    chainDecimals: 6,
    contract: USDT_ETH,
    explorerTx: 'https://etherscan.io/tx/',
    coingeckoId: 'tether',
    coinpaprikaId: 'usdt-tether'
  },
  usdc_erc20: {
    code: 'usdc_erc20',
    name: 'USD Coin USDC',
    symbol: 'USDC',
    network: 'Ethereum (ERC-20)',
    chain: 'evm',
    decimals: 2,
    chainDecimals: 6,
    contract: USDC_ETH,
    explorerTx: 'https://etherscan.io/tx/',
    coingeckoId: 'usd-coin',
    coinpaprikaId: 'usdc-usd-coin'
  }
};
export const ASSET_CODES = Object.keys(ASSETS);
export const isAsset = (v)=>typeof v === 'string' && ASSET_CODES.includes(v);
export const assetOf = (v)=>isAsset(v) ? ASSETS[v] : null;
/** Veřejné údaje mince pro web / appku / Velín (bez adres). */ export const assetPublic = (a)=>({
    asset: a.code,
    name: a.name,
    symbol: a.symbol,
    network: a.network,
    chain: a.chain,
    decimals: a.decimals,
    token: a.chain !== 'utxo',
    uri_scheme: a.uriScheme ?? null
  });
/** Odkaz na transakci v prohlížeči sítě. */ export const explorerUrl = (asset, txid)=>ASSETS[asset].explorerTx + encodeURIComponent(txid);
/** Odkaz na platbu (`bitcoin:<adresa>?amount=<částka>`) — jen UTXO; tokeny = jen adresa (null). */ export function payUri(asset, address, amount) {
  const a = ASSETS[asset];
  if (a.chain !== 'utxo' || !a.uriScheme) return null;
  return `${a.uriScheme}:${address}?amount=${typeof amount === 'number' ? amount.toFixed(a.decimals) : amount}`;
}
