// Druhy a stavy dokladů — jediný popisník pro Finance → Přehled, Faktury a náhled dokladu.
export const INVOICE_TYPES = {
  advance: { label: 'Zálohová (ZF)', short: 'ZF', color: '#2563eb', bg: '#dbeafe' },
  proforma: { label: 'Zálohová (ZF)', short: 'ZF', color: '#2563eb', bg: '#dbeafe' },
  payment_receipt: { label: 'Doklad k platbě (DP)', short: 'DP', color: '#0e7490', bg: '#cffafe' },
  final: { label: 'Konečná (KF)', short: 'KF', color: '#1a8a18', bg: '#dcfce7' },
  credit_note: { label: 'Dobropis (DB)', short: 'DB', color: '#dc2626', bg: '#fee2e2' },
  issued: { label: 'Vystavená (FV)', short: 'FV', color: '#1a2e22', bg: '#f3f4f6' },
  received: { label: 'Přijatá', short: 'FP', color: '#1a2e22', bg: '#f3f4f6' },
  shop_proforma: { label: 'E-shop zálohová', short: 'E-shop ZF', color: '#7c3aed', bg: '#ede9fe' },
  shop_final: { label: 'E-shop konečná', short: 'E-shop KF', color: '#059669', bg: '#d1fae5' },
}
export const INVOICE_STATUS = {
  draft: { label: 'Koncept', color: '#1a2e22', bg: '#f3f4f6' },
  issued: { label: 'Vystavená', color: '#b45309', bg: '#fef3c7' },
  sent: { label: 'Odeslaná', color: '#2563eb', bg: '#dbeafe' },
  paid: { label: 'Zaplacená', color: '#1a8a18', bg: '#dcfce7' },
  overdue: { label: 'Po splatnosti', color: '#dc2626', bg: '#fee2e2' },
  cancelled: { label: 'Stornovaná', color: '#dc2626', bg: '#fee2e2' },
  refunded: { label: 'Vrácená', color: '#1a2e22', bg: '#f3f4f6' },
}
export const invoiceType = (t) => INVOICE_TYPES[t] || { label: t || 'Neznámý druh', short: t || '—', color: '#1a2e22', bg: '#f3f4f6' }
export const invoiceStatus = (s) => INVOICE_STATUS[s] || { label: s || '—', color: '#1a2e22', bg: '#f3f4f6' }

/** Zákazník na dokladu: jméno zamražené při vystavení, jinak dnešní profil. */
export const invoiceCustomerName = (i) => i?.customer_snapshot?.name || i?.profiles?.full_name || '—'

export const TYPE_OPTIONS = ['advance', 'payment_receipt', 'final', 'credit_note', 'issued', 'shop_proforma', 'shop_final']
  .map(value => ({ value, label: INVOICE_TYPES[value].label }))
export const STATUS_OPTIONS = ['issued', 'paid', 'cancelled', 'refunded'].map(value => ({ value, label: INVOICE_STATUS[value].label }))
