// Akce nad dokladem pro Finance → Faktury a náhled dokladu (vystavování a účetní logika je v lib/invoiceUtils.js, tady se nemění).
import { supabase } from '../../lib/supabase'
import { debugAction, debugLog, debugError } from '../../lib/debugLog'
import { logAdminAudit } from '../../lib/bulkActions'
import { staffErr } from '../../lib/staffError'
import { must } from './financeUi'

/** Podoba dokladu z načtených dat (loadInvoiceData) — stejné údaje pro náhled, tisk i uložené PDF. */
export async function invoiceHtml(d) {
  const [{ invoiceCustomer }, { generateInvoiceHtml }] = await Promise.all([import('../../lib/invoiceUtils'), import('../../lib/invoiceTemplate')])
  return generateInvoiceHtml({
    type: d.type, number: d.number, issue_date: d.issue_date, due_date: d.due_date, duzp: d.issue_date, items: d.items || [],
    subtotal: d.subtotal, tax_amount: d.tax_amount, total: d.total, notes: d.notes, variable_symbol: d.variable_symbol || d.number,
    customer: invoiceCustomer(d), cardInfo: d.cardInfo, stripe_payment_intent_id: d.stripe_payment_intent_id, paymentMethodLabel: d.paymentMethodLabel,
    payment_method: d.payment_method, transaction_ref: d.transaction_ref, voucher_codes: d.voucher_codes, voucherValidUntil: d.voucherValidUntil,
    door_codes: d.door_codes, paid_date: d.paid_date, booking_id: d.booking_id, bookings: d.bookings,
    supplier: d.supplier, // vystavitel dokladu (issuer_snapshot) — starý doklad se nesmí přepsat dnešním provozovatelem
  })
}
async function htmlOf(id) {
  const { loadInvoiceData } = await import('../../lib/invoiceUtils')
  return invoiceHtml(await loadInvoiceData(id))
}

/** Tisk / uložení do PDF přes okno tisku. */
export async function printInvoice(inv) {
  debugLog('FinanceInvoices', 'print', { invoiceId: inv.id })
  const { printInvoiceHtml } = await import('../../lib/invoiceUtils')
  printInvoiceHtml(await htmlOf(inv.id))
}

/** Stáhne doklad jako soubor (PDF; když se nepovede převod, aspoň stránku HTML). */
export async function downloadInvoice(inv) {
  const { htmlToPdfBlob } = await import('../../lib/htmlToPdf')
  const name = `faktura_${inv.number || 'doc'}`
  const blob = await htmlToPdfBlob(await htmlOf(inv.id), { filename: `${name}.pdf` })
  const url = URL.createObjectURL(blob), a = document.createElement('a')
  a.href = url; a.download = `${name}.${blob.type === 'application/pdf' ? 'pdf' : 'html'}`; a.click()
  URL.revokeObjectURL(url)
}

/** Pošle doklad zákazníkovi šablonou podle druhu dokladu; PDF se předtím uloží, aby šlo do přílohy. Chybu vyhodí. */
export async function sendInvoice(inv) {
  const { renderAndStoreInvoicePdf } = await import('../../lib/invoiceUtils')
  try { await renderAndStoreInvoicePdf(inv.id) } catch (e) { debugError('FinanceInvoices', 'renderPdf', e) }
  const { data, error } = await debugAction('functions.send-invoice-email', 'FinanceInvoices', () =>
    supabase.functions.invoke('send-invoice-email', { body: { invoice_id: inv.id } }))
  if (error) throw error
  if (data?.success === false || data?.error) throw new Error(staffErr(data, 'Odeslání selhalo'))
}

export async function cancelInvoice(inv) {
  await must(supabase.from('invoices').update({ status: 'cancelled' }).eq('id', inv.id))
  await logAdminAudit('invoice_cancelled', { invoice_id: inv.id, number: inv.number })
}

/** Akce nad více doklady po jednom → [doklady, kde se nepovedla, s textem chyby]. */
export async function eachInvoice(rows, fn) {
  const failed = []
  for (const r of rows) {
    try { await fn(r) } catch (e) { debugError('FinanceInvoices', fn.name || 'bulk', e); failed.push(`${r.number || r.id}: ${staffErr(e, 'neznámá chyba')}`) }
  }
  return failed
}
