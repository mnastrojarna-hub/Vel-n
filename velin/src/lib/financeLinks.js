// Odkazy do záložek Financí (Finance.jsx čte ?tab=…, záložka Krypto navíc ?view=…) — jediné místo, kde se
// adresy skládají, ať všechny odkazy „viz Finance → Krypto“ vedou stejně.
export const FINANCE_TAB_PARAM = 'tab'
export const CRYPTO_VIEWS = ['requests', 'review', 'refunds', 'wallets']

/** /finance?tab=<název záložky> (název přesně jako na tlačítku: „Banka“, „Krypto“…). */
export const financeLink = (tab) => `/finance?${FINANCE_TAB_PARAM}=${encodeURIComponent(tab)}`

/** Finance → Krypto; view = 'requests' | 'review' | 'refunds' | 'wallets' (nepovinné). */
export const cryptoLink = (view) => financeLink('Krypto') + (CRYPTO_VIEWS.includes(view) ? `&view=${view}` : '')
export const bankLink = () => financeLink('Banka')
