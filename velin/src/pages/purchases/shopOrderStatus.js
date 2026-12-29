// Změna stavu objednávky e-shopu a to, co k ní patří (faktura, e-mail o odeslání, zásoby produktů).
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'

const STAMP = { confirmed: 'confirmed_at', shipped: 'shipped_at', delivered: 'delivered_at', cancelled: 'cancelled_at' }

/** Zápis stavu → faktura → e-mail zákazníkovi (jen „Odesláno“) → odečet produktů („Doručeno“). Chyba zápisu stavu = výjimka. */
export async function changeOrderStatus(order, status, items) {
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

  if (status === 'delivered') {
    for (const item of items.filter(i => i.product_id)) {
      const { data: product } = await supabase.from('products').select('stock_quantity').eq('id', item.product_id).single()
      if (product) await supabase.from('products').update({ stock_quantity: Math.max(0, (product.stock_quantity || 0) - (item.quantity || 1)) }).eq('id', item.product_id)
    }
  }
}

export async function changeOrderPayment(order, payment_status) {
  const result = await debugAction('shopOrder.updatePayment', 'ShopOrderDetail', () => supabase.from('shop_orders').update({ payment_status }).eq('id', order.id), { payment_status })
  if (result?.error) throw result.error
}
