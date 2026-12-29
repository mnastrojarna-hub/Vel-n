// Změna stavu objednávky e-shopu a to, co k ní patří (faktura, e-mail o odeslání).
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'

const STAMP = { confirmed: 'confirmed_at', shipped: 'shipped_at', delivered: 'delivered_at', cancelled: 'cancelled_at' }

/** Zápis stavu → faktura → e-mail zákazníkovi (jen „Odesláno“). Chyba zápisu stavu = výjimka. */
export async function changeOrderStatus(order, status) {
  const patch = { status, ...(STAMP[status] ? { [STAMP[status]]: new Date().toISOString() } : {}) }
  const result = await debugAction('shopOrder.updateStatus', 'ShopOrderDetail', () => supabase.from('shop_orders').update(patch).eq('id', order.id), patch)
  if (result?.error) throw result.error

  if (status === 'shipped' || status === 'delivered') {
    try {
      // konečná faktura — e-mail si ji dohledá, případně vystaví sám
      await supabase.functions.invoke('generate-invoice', { body: { type: 'shop_final', order_id: order.id, send_email: false } }).catch(() => {})
      if (status === 'shipped' && order.customer_email) {
        await supabase.functions.invoke('send-booking-email', {
          body: {
            type: 'shop_order_shipped', order_id: order.id, order_number: order.order_number,
            customer_email: order.customer_email, customer_name: order.customer_name || '',
            total_price: order.total, shipping_cost: order.shipping_cost, tracking_number: order.tracking_number || '',
            source: order.customer_id ? 'app' : 'web',
          },
        }).catch(e => console.warn('[shop_order_shipped email]', e))
      }
    } catch (e) { console.warn('[Final invoice]', e) }
  }
  // Zásoby se tu NEodečítají: kusy odečte databáze už při vzniku objednávky (create_web_shop_order / create_shop_order).
  // Dřív je „Doručeno“ odečetlo podruhé.
}

export async function changeOrderPayment(order, payment_status) {
  const result = await debugAction('shopOrder.updatePayment', 'ShopOrderDetail', () => supabase.from('shop_orders').update({ payment_status }).eq('id', order.id), { payment_status })
  if (result?.error) throw result.error
}
