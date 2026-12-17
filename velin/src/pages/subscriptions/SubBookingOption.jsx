import { useState, useEffect } from 'react'
import { customerSubscriptions, applyToBooking, createSubBooking, rpcMissing, CREATE_BOOKING_RPC } from './subscriptionApi'
import { useSubscriptionState } from './subscriptionProbe'
import { errText, OVERRIDABLE, ruleLabel, extraDaysText, fmtKc, fmtDate } from './subscriptionFormat'
import { MANUAL_PAYMENT_METHODS } from '../booking/bookingConstants'

// Nová rezervace ve Velínu (P3 §3, P13 C3): u předplatitele volba „Čerpat z předplatného“.
// S druhou vlnou SQL ji zakládá jedno volání admin_create_subscription_booking (žádný mezistav „čekající nezaplacená“,
// žádný e-mail o nezaplacené rezervaci); pravidla tarifu lze VĚDOMĚ přebít s povinnou poznámkou — dostupnost motorky
// a stav předplatného přebít nejde. Placené přistavení: server rezervaci nezaloží, dokud obsluha nepotvrdí, že zákazník
// poplatek zaplatil (`p_fields.delivery_paid` + způsob úhrady) — potvrzení se nabídne až po takové odpovědi. Chybí-li RPC, použije se dosavadní cesta (rezervace pending/unpaid →
// apply_subscription_to_booking) a přebití se nenabízí. Bez SQL / bez aktivního předplatného se nic nezobrazí.
export default function SubBookingOption({ customer, value, onChange, opts = null, onOpts = null }) {
  const { available } = useSubscriptionState()
  const [sub, setSub] = useState(null)
  useEffect(() => {
    setSub(null); onChange(false)
    if (!available || !customer?.id) return undefined
    let on = true
    customerSubscriptions(customer.id).then(r => {
      if (on && r.ok) setSub((r.data || []).find(s => s.status === 'active') || null)
    })
    return () => { on = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available, customer?.id])
  if (!sub) return null
  const canOverride = !!onOpts && !rpcMissing(CREATE_BOOKING_RPC)
  const o = opts || { override: false, note: '' }
  return (
    <div className="mt-4 p-3 rounded-lg" style={{ background: '#f5f3ff', border: '1px solid #a78bfa' }}>
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={value} onChange={e => onChange(e.target.checked)} style={{ width: 16, height: 16, accentColor: '#7c3aed' }} />
        <div>
          <div className="text-sm font-bold" style={{ color: '#0f1a14' }}>Čerpat z předplatného {sub.plan_name} ({sub.number})</div>
          <div className="text-sm" style={{ color: '#1a2e22' }}>
            {value ? `Nájem a výbava 0 Kč — zdarma v rámci předplatného (tarif ${sub.plan_name}). Platí se jen přistavení / odvoz sazbou tarifu${sub.delivery_km_rate != null ? ` (${sub.delivery_km_rate} Kč/km)` : ''} a dny navíc nad limit tarifu${sub.max_rental_days ? ` (${sub.max_rental_days} dní)` : ''}. Server ověří pravidla tarifu (pauza, délka, pobočka, platnost) a rezervaci rovnou potvrdí.` : 'Zákazník má aktivní předplatné — zaškrtnutím bude nájem a výbava zdarma v rámci předplatného.'}
          </div>
        </div>
      </label>
      {value && canOverride && (
        <div className="mt-2 pt-2" style={{ borderTop: '1px solid #ddd6fe' }}>
          <label className="flex items-start gap-2 text-sm font-bold cursor-pointer" style={{ color: '#b45309' }}>
            <input type="checkbox" checked={!!o.override} onChange={e => onOpts({ ...o, override: e.target.checked })} style={{ marginTop: 3 }} />
            <span>Vědomě přebít pravidla tarifu (pauza, délka, počet, pobočka, platnost) — dostupnost motorky se kontroluje vždy</span>
          </label>
          {o.override && (
            <div className="mt-2">
              <label className="block text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Důvod přebití (povinný, zapíše se do časové osy)</label>
              <input value={o.note || ''} onChange={e => onOpts({ ...o, note: e.target.value })} maxLength={500}
                className="w-full rounded-btn text-sm outline-none" style={{ padding: '8px 12px', background: '#fff', border: '1px solid #d4e8e0' }} />
            </div>
          )}
        </div>
      )}
      {value && onOpts && o.deliveryDue != null && (
        <div className="mt-2 pt-2" data-sub-delivery-paid style={{ borderTop: '1px solid #ddd6fe' }}>
          <label className="flex items-start gap-2 text-sm font-bold cursor-pointer" style={{ color: '#0f1a14' }}>
            <input type="checkbox" checked={!!o.deliveryPaid} onChange={e => onOpts({ ...o, deliveryPaid: e.target.checked })} style={{ marginTop: 3 }} />
            <span>Zákazník poplatek za přistavení {fmtKc(o.deliveryDue)} ZAPLATIL — rezervaci rovnou potvrdit (bez potvrzení se nezaloží)</span>
          </label>
          {o.deliveryPaid && (
            <div className="mt-2">
              <label className="block text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Jak zaplatil</label>
              <select value={o.deliveryMethod || 'cash'} onChange={e => onOpts({ ...o, deliveryMethod: e.target.value })}
                className="w-full rounded-btn text-sm outline-none" style={{ padding: '8px 12px', background: '#fff', border: '1px solid #d4e8e0' }}>
                {MANUAL_PAYMENT_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Dosavadní cesta: po vložení rezervace (pending / unpaid) ji převede na výpůjčku z předplatného; při zamítnutí vrací text chyby. */
export async function applySubscriptionToNewBooking(bookingId) {
  const r = await applyToBooking(bookingId)
  return r.ok ? { ok: true, data: r.data } : { ok: false, text: errText(r) }
}

/**
 * Nová cesta (P13 C3): jedno volání serveru. Vrací
 *  { ok:true, bookingId, overridden: [text…], total, conditionalUntil } · { ok:false, text, canOverride, deliveryDue } ·
 *  { missing:true } (RPC není → dosavadní cesta). Při odmítnutí server nic neuložil (`saved:false`).
 *  `deliveryPaid` + `paymentMethod` = obsluha potvrdila, že zákazník poplatek za přistavení zaplatil.
 */
export async function createSubscriptionBooking({ userId, motoId, start, end, pickupTime, notes, override, note, deliveryPaid = false, paymentMethod = 'cash' }) {
  if (override && !String(note || '').trim()) return { ok: false, text: 'Při přebití pravidel tarifu je poznámka (důvod) povinná.' }
  const r = await createSubBooking({
    user: userId, moto: motoId, start, end, override, note: String(note || '').trim(),
    fields: { pickup_time: pickupTime || null, notes: notes || null, ...(deliveryPaid ? { delivery_paid: true, payment_method: paymentMethod || 'cash' } : {}) },
  })
  if (r.missing) return { missing: true }
  if (!r.ok) {
    if (r.code === 'delivery_payment_required') {
      return { ok: false, deliveryDue: Number(r.data?.amount) || 0, text: errText(r) + ' Pokud ho zákazník zaplatil, potvrďte to níže u volby předplatného a rezervaci založte znovu.' }
    }
    const can = !override && OVERRIDABLE.includes(r.code)
    return { ok: false, canOverride: can, text: errText(r) + (can ? ' Pravidlo tarifu můžete vědomě přebít — zaškrtněte „Vědomě přebít pravidla tarifu“ a doplňte důvod.' : '') }
  }
  const ov = Array.isArray(r.data?.overridden) ? r.data.overridden : []
  return {
    ok: true, bookingId: r.data?.booking_id || null, overridden: ov.map(ruleLabel), total: Number(r.data?.total) || 0,
    // výpůjčka přesahuje zaplacené období → platí jen při obnovení předplatného
    conditionalUntil: r.data?.conditional === true ? fmtDate(r.data?.conditional_until) : null,
    extraDays: extraDaysText(r.data?.extra_days, r.data?.extra_waived),   // dny nad limit tarifu (při přebití prominuté)
  }
}
