// Dobropis zákazníkovi e-mailem (edge send-invoice-email, dopis v credit-note.ts; doklad v příloze).
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import { edgeErr } from '../messages/edgeErr'

/** → null = odešlo, 'dup' = týž doklad na tuhle adresu odešel před chvílí; chyba se vyhodí s větou pro obsluhu. */
export async function sendCreditNote(invoiceId, email) {
  const { data, error } = await debugAction('functions.send-invoice-email', 'ShopOrderDetail', () =>
    supabase.functions.invoke('send-invoice-email', { body: { invoice_id: invoiceId, customer_email: email } }), { invoice_id: invoiceId })
  if (error || data?.success === false || data?.error) throw new Error(await edgeErr(error || data, 'E-mail se nepodařilo odeslat.'))
  return data?.deduped ? 'dup' : null
}
