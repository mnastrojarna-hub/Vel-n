// E-mail zákazníkovi „vratka odeslána“ (šablona crypto_refund_sent z migrace 20261214b4; send-email ji přeloží
// do jazyka zákazníka). Selhání mailu vratku neruší — Velín jen ukáže upozornění.
import { supabase } from '../../../lib/supabase'
import { assetOf, rawCrypto, shortId, txUrl } from './cryptoFormat'
import { staffErr } from '../../../lib/staffError'

async function customerOf(refund) {
  try {
    if (refund.booking_id) {
      const { data } = await supabase.from('bookings').select('user_id, profiles(email)').eq('id', refund.booking_id).maybeSingle()
      return { email: data?.profiles?.email || null, customer_id: data?.user_id || null }
    }
    if (refund.order_id) {
      const { data } = await supabase.from('shop_orders').select('customer_id, customer_email').eq('id', refund.order_id).maybeSingle()
      return { email: data?.customer_email || null, customer_id: data?.customer_id || null }
    }
  } catch { /* bez e-mailu */ }
  return { email: null, customer_id: null }
}

/** Vrací { sent: boolean, error?: string }. */
export async function sendRefundSentMail(refund, txid) {
  const c = await customerOf(refund)
  if (!c.email) return { sent: false, error: 'Zákazník nemá uložený e-mail.' }
  const a = assetOf(refund.asset)
  const target = refund.booking_id ? `rezervaci #${shortId(refund.booking_id)}` : `objednávce #${shortId(refund.order_id)}`
  const body = {
    to: c.email, customer_id: c.customer_id, booking_id: refund.booking_id || null, order_id: refund.order_id || null,
    template_slug: 'crypto_refund_sent',
    template_vars: {
      lead: `Vrácení platby k ${target}.`, asset_name: a.name, network: a.net, address: refund.address || '',
      amount_crypto: `${rawCrypto(refund.amount_crypto)} ${a.sym}`, txid, explorer_url: txUrl(refund.asset, txid) || '',
    },
  }
  try {
    const res = await supabase.functions.invoke('send-email', { body })
    if (res?.error || (res?.data && res.data.success === false)) return { sent: false, error: staffErr(res?.error?.message || res?.data, 'Odeslání selhalo') }
    return { sent: true }
  } catch (e) { return { sent: false, error: e.message || String(e) } }
}
