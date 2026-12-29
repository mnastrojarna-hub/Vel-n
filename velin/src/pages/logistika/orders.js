// Objednávky dodavatelům — stavy, číslo, e-mail, příjem na sklad. Jediné místo, kde se objednávka přijímá.
import { supabase } from '../../lib/supabase'
import { logAdminAudit } from '../../lib/bulkActions'
import { debugAction } from '../../lib/debugLog'
import { plural } from '../../lib/format'
import { staffErr } from '../../lib/staffError'

export const ORDER_SELECT = '*, suppliers(name, contact_email, email)'
export const ORDER_STATUS = {
  draft: { label: 'Koncept', color: '#b45309', bg: '#fef3c7' }, pending_approval: { label: 'Ke schválení', color: '#b45309', bg: '#fef3c7' },
  approved: { label: 'Schváleno', color: '#b45309', bg: '#fef3c7' }, ordered: { label: 'Odesláno', color: '#2563eb', bg: '#dbeafe' },
  received: { label: 'Přijato', color: '#1a8a18', bg: '#dcfce7' }, cancelled: { label: 'Zrušeno', color: '#dc2626', bg: '#fee2e2' },
}
const CLOSED = ['received', 'cancelled']
export const isOpenOrder = (o) => !CLOSED.includes(o?.status)
/** Číslo objednávky: výbava ho má na začátku poznámky (PO-…), ostatní se značí začátkem id. */
export const orderNo = (o) => o?.order_number || /^PO-[\w-]+/.exec(o?.notes || '')?.[0] || `#${String(o?.id || '').slice(0, 8)}`
/** E-mail dodavatele; starší záznamy ho mají jen ve sloupci email. */
export const supplierEmail = (s) => s?.contact_email || s?.email || ''
export const kusu = (n) => plural(n, 'kus', 'kusy', 'kusů')

export async function loadOrders(ids) {
  const { data, error } = await supabase.from('purchase_orders').select(ORDER_SELECT).in('id', ids)
  if (error) throw error
  return data || []
}
export async function loadOrderItems(ids) {
  const { data, error } = await supabase.from('purchase_order_items').select('*, inventory(name, sku)').in('order_id', ids)
  if (error) throw error
  return data || []
}
/** Kolik kusů příjem přičte (řádky bez skladové položky nepřičítají nic). */
export const piecesOf = (items) => items.reduce((s, i) => s + (i.inventory_id ? Number(i.quantity) || 0 : 0), 0)

// Přičtení na sklad: zapíše se jen tehdy, když se počet od přečtení nezměnil (souběžný výdej by se jinak ztratil)
async function addStock(inventoryId, qty) {
  for (let i = 0; i < 5; i++) {
    const { data: inv, error } = await supabase.from('inventory').select('stock').eq('id', inventoryId).single()
    if (error || !inv) return false
    const q = supabase.from('inventory').update({ stock: (inv.stock || 0) + qty }).eq('id', inventoryId)
    const { data, error: e } = await (inv.stock == null ? q.is('stock', null) : q.eq('stock', inv.stock)).select('id')
    if (e) return false
    if (data?.length) return true
  }
  return false
}

/**
 * Příjem objednávky — stejný z detailu i hromadně. Nejdřív se objednávka označí jako přijatá (jen když přijatá ani zrušená
 * není), teprve pak se přičtou kusy: druhé klepnutí nebo druhá obrazovka už nepřičte nic.
 * → { ok, pieces, failed:[text] } | { already:true } | { error }
 */
export async function receiveOrder(order) {
  let items, readable
  try {
    items = (await loadOrderItems([order.id])).filter(i => i.inventory_id && i.quantity)
    const ids = [...new Set(items.map(i => i.inventory_id))]
    if (ids.length) {
      const { data, error } = await supabase.from('inventory').select('id').in('id', ids)
      if (error) throw error
      readable = new Set((data || []).map(r => r.id))
      if (ids.some(id => !readable.has(id))) return { error: 'Ke skladovým položkám objednávky nemáte přístup — přijmout ji musí správce. Nic se nezměnilo.' }
    }
  } catch (e) { return { error: 'Položky objednávky se nepodařilo načíst, nic se nezměnilo: ' + staffErr(e) } }

  const { data: claimed, error } = await debugAction('purchaseOrder.markReceived', 'receiveOrder', () =>
    supabase.from('purchase_orders').update({ status: 'received' }).eq('id', order.id).not('status', 'in', `(${CLOSED.join(',')})`).select('id')
  , { order_id: order.id })
  if (error) return { error: 'Objednávku se nepodařilo označit jako přijatou, na sklad se nic nepřičetlo: ' + staffErr(error) }
  if (!claimed?.length) return { already: true }

  let pieces = 0
  const failed = []
  for (const it of items) {
    if (await addStock(it.inventory_id, it.quantity)) pieces += it.quantity
    else failed.push(`${it.inventory?.name || it.inventory?.sku || 'položka'}: ${it.quantity} ks`)
  }
  return { ok: true, pieces, failed }
}

/** Hromadná změna stavu — přijatých a zrušených se nedotkne (znovuotevření by dovolilo přijmout je podruhé). → { count } | { error } */
export async function setOpenOrders(ids, patch, audit) {
  const { data, error } = await supabase.from('purchase_orders').update(patch).in('id', ids).not('status', 'in', `(${CLOSED.join(',')})`).select('id')
  if (error) return { error: staffErr(error) }
  const done = (data || []).map(r => r.id)
  if (done.length) await logAdminAudit(audit, { count: done.length, patch, ids: done })
  return { count: done.length }
}

async function invokeEmail(body) {
  const { data, error } = await debugAction('order.sendEmail', 'OrdersTab', () => supabase.functions.invoke('send-order-email', { body }), { order_id: body.order_id })
  if (error) throw error
  if (data?.error) throw new Error(data.error)
}

/** E-mail dodavateli s položkami uložené objednávky. */
export async function sendOrderEmail(order, email = supplierEmail(order.suppliers)) {
  if (!email) throw new Error('Dodavatel nemá vyplněný e-mail — doplňte ho v záložce Dodavatelé.')
  const items = (await loadOrderItems([order.id])).map(it => ({ name: it.inventory?.name || 'Neznámá položka', sku: it.inventory?.sku || '', quantity: it.quantity, unit_price: it.unit_price }))
  if (!items.length) throw new Error('Objednávka nemá žádné položky — není co odeslat.')
  await invokeEmail({ supplier_email: email, supplier_name: order.suppliers?.name, items, notes: order.notes, order_id: order.id, order_number: orderNo(order) })
}

/** Založí objednávku (koncept) s položkami [{ inventory_id, quantity, unit_price }]. */
export async function createOrder({ supplier_id, notes, items }) {
  const total = items.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.unit_price) || 0), 0)
  const payload = { supplier_id, notes, status: 'draft', total_amount: total }
  const { data: order, error } = await debugAction('purchaseOrder.create', 'createOrder', () => supabase.from('purchase_orders').insert(payload).select().single(), payload)
  if (error) throw error
  if (items.length) {
    const { error: e } = await supabase.from('purchase_order_items').insert(items.map(it => ({ order_id: order.id, inventory_id: it.inventory_id, quantity: Number(it.quantity), unit_price: Number(it.unit_price) })))
    if (e) throw e
  }
  return order
}
