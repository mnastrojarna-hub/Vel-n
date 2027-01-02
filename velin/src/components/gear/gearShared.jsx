// MotoGo24 — Velín → Flotila → Půjčení výbavy: sdílené konstanty a výpočty.
// Ceník = `gear_rental_prices` (1. den / 2.–7. den / od 8. dne, lib/gearPricing.js), nastavení = `app_settings.gear_rental` (migrace
// 20261022_gear_rental.sql) + `gear_stock_check` (20261023a, viz gearSettingsApi.js).
// Výpůjčky jsou od 20261023a rezervace (bookings.booking_kind='gear'); `gear_rentals` +
// `shop_orders` (RENTAL_STATUS/PAYMENT níže) už jen pro starší e-shopové objednávky.
import { supabase } from '../../lib/supabase'
import { plural } from '../../lib/format'
import { hasTiers, priceRowTotal } from '../../lib/gearPricing'

export const KEY_RE = /^[a-z][a-z0-9_]{1,39}$/
export const SETTINGS_KEY = 'gear_rental'
export const DEFAULT_SETTINGS = { enabled: true, max_days: 30, max_ahead_days: 400 }
export const LANGS = ['en', 'de', 'es', 'fr', 'nl', 'pl', 'uk']

export const RENTAL_STATUS = {
  reserved: { label: 'Rezervováno', color: '#7c3aed', bg: '#ede9fe' },
  picked_up: { label: 'Vydáno', color: '#2563eb', bg: '#dbeafe' },
  returned: { label: 'Vráceno', color: '#1a8a18', bg: '#dcfce7' },
  cancelled: { label: 'Zrušeno', color: '#dc2626', bg: '#fee2e2' },
}

export const PAYMENT = {
  pending: { label: 'Nezaplaceno', color: '#dc2626', bg: '#fee2e2' },
  paid: { label: 'Zaplaceno', color: '#1a8a18', bg: '#dcfce7' },
  refunded: { label: 'Vráceno', color: '#1a2e22', bg: '#f3f4f6' },
  failed: { label: 'Selhalo', color: '#dc2626', bg: '#fee2e2' },
}

export const INPUT = {
  padding: '7px 10px', background: '#f1faf7', border: '1px solid #d4e8e0',
  color: '#0f1a14', borderRadius: 8, fontSize: 14, outline: 'none',
}

export const daysText = (n) => plural(n, 'den', 'dny', 'dní')

// Dnešek v Praze (stejně jako server: now() AT TIME ZONE 'Europe/Prague').
export function pragueToday() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' })
}

// "M, L ,xl,, L" → ['M','L','xl'] (bez prázdných a duplicit, pořadí zachováno)
export function parseSizes(text) {
  const out = []
  String(text || '').split(',').map(s => s.trim()).filter(Boolean).forEach(s => { if (!out.includes(s)) out.push(s) })
  return out
}

// Stejné pravidlo jako DB `_gear_rental_quote`: použije se komplet, se kterým vyjde výbava za daný počet dní
// nejlevněji — i když mu kus chybí (strop kompletem; `missing` = kusy, které jdou přidat bez příplatku).
// Dřívější ceník (bez sloupců stupňovaných cen): jen celý komplet, cena × dny.
export function quote(prices, itemKeys, days = 1) {
  const items = prices.filter(p => p.kind === 'item' && itemKeys.includes(p.key))
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.key.localeCompare(b.key))
  const sum = list => list.reduce((acc, p) => acc + priceRowTotal(p, days), 0)
  const partial = hasTiers(prices)
  let best = { total: sum(items), set: null }
  prices.filter(p => p.kind === 'set' && p.is_active)
    .sort((a, b) => (b.includes?.length || 0) - (a.includes?.length || 0)
      || Number(a.price_per_day) - Number(b.price_per_day) || a.key.localeCompare(b.key))
    .forEach(s => {
      const inc = s.includes || []
      if (!(partial ? inc.some(k => itemKeys.includes(k)) : inc.every(k => itemKeys.includes(k)))) return
      const total = priceRowTotal(s, days) + sum(items.filter(i => !inc.includes(i.key)))
      if (total < best.total) best = { total, set: s }
    })
  const inc = best.set?.includes || []
  const line = p => ({ key: p.key, kind: p.kind, label: p.label, total: priceRowTotal(p, days) })
  return {
    total: best.total, missing: inc.filter(k => !itemKeys.includes(k)),
    lines: [...(best.set ? [line(best.set)] : []), ...items.filter(i => !inc.includes(i.key)).map(line)],
  }
}

// Součet cen kusů kompletu za daný počet dní (porovnání „vyplatí se komplet?“)
export function itemsSum(prices, keys, days = 1) {
  return (keys || []).reduce((acc, k) => acc + priceRowTotal(prices.find(p => p.kind === 'item' && p.key === k), days), 0)
}

/** Kolik komplet `s` (řádek ceníku nebo rozepsaný formulář) ušetří za 1 / 7 / 30 dní proti kusům zvlášť. */
export function setSavings(prices, s) {
  const list = [1, 7, 30].map(days => ({ days, sum: itemsSum(prices, s.includes, days), save: itemsSum(prices, s.includes, days) - priceRowTotal(s, days) }))
  return { list, useful: list.some(x => x.save > 0) }
}

// admin_audit_log: JEN sloupce admin_id, action, entity_type, entity_id (uuid), old_data, new_data
// (žádný `details`). Klíč ceníku je text → jde do new_data/old_data, entity_id jen u uuid.
export async function audit(action, entityType, entityId, oldData, newData) {
  try {
    const { data: { user } } = await supabase.auth.getUser()
    await supabase.from('admin_audit_log').insert({
      admin_id: user?.id, action, entity_type: entityType, entity_id: entityId || null,
      old_data: oldData || null, new_data: newData || null,
    })
  } catch { /* audit nesmí shodit akci */ }
}

export function Pill({ label, color, bg }) {
  return (
    <span className="inline-block rounded-btn text-xs font-extrabold tracking-wide uppercase whitespace-nowrap"
      style={{ padding: '3px 8px', color, background: bg }}>
      {label}
    </span>
  )
}
