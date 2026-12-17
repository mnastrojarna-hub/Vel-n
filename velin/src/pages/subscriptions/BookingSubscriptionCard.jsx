import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { getSubscription } from './subscriptionApi'
import { conflictLabel, extraDaysText, fmtKc, fmtDT, statusOf } from './subscriptionFormat'
import { SubscriptionTag } from './subscriptionBookings'
import { Pill } from '../accounting/crypto/cryptoUi'

// Detail rezervace: výpůjčka z předplatného (štítek, tarif, běžná cena pro informaci, dny navíc, výstraha kolize)
// a stav předání s přistavením ze samoobslužné pobočky (P9b: předvyplněno na kiosku → podpis ve Velínu).
// Bez sloupců předplatného (SQL nenasazené) nevykreslí nic.
const box = (border, bg) => ({ border: `2px solid ${border}`, background: bg, borderRadius: 12, padding: 12, fontSize: 13, color: '#1a2e22' })

export default function BookingSubscriptionCard({ booking }) {
  const [sub, setSub] = useState(null)
  useEffect(() => {
    let on = true
    if (booking?.subscription_id) getSubscription(booking.subscription_id).then(r => { if (on && r.ok) setSub(r.data) })
    return () => { on = false }
  }, [booking?.subscription_id])

  const prefilled = booking?.handover_prefilled_at && !booking?.handover_protocol_filled_at
  const missingSig = booking?.status === 'active' && booking?.handover_prefilled_at && !booking?.handover_protocol_filled_at
  if (!booking?.subscription_id && !booking?.handover_prefilled_at && booking?.delivery_km_rate == null) return null

  return (
    <div className="space-y-2 mb-4">
      {booking.subscription_id && (
        <div style={box('#7c3aed', '#f5f3ff')}>
          <div className="flex flex-wrap items-center gap-2">
            <SubscriptionTag b={{ ...booking, _sub: sub }} className="text-xs font-extrabold px-2 py-0.5 rounded-btn" />
            {sub && <Link to={`/predplatne?id=${sub.id}`} className="font-extrabold" style={{ color: '#2563eb' }}>{sub.number} ↗</Link>}
            {sub && <Pill s={statusOf(sub.status)} />}
            <span>Hrazeno předplatným — nájem a výbava 0 Kč{Number(booking.total_price) > 0 ? `, doplaceno ${fmtKc(booking.total_price)} (doprava / dny navíc)` : ''}.</span>
          </div>
          <div className="mt-1" style={{ color: '#475569' }}>
            Běžná cena (jen pro informaci): <strong>{fmtKc(booking.subscription_list_price)}</strong>
            {Number(booking.subscription_extra_days) > 0 && <> · nad limit tarifu: <strong>{extraDaysText(booking.subscription_extra_days, booking.subscription_extra_waived)}</strong> (zaplaceno {fmtKc(booking.subscription_extra_paid)})</>}
            {booking.subscription_pause_counts && <> · <span style={{ color: '#b45309' }}>pozdní změna / storno — pauza běží</span></>}
            {booking.delivery_km_rate != null && <> · doprava {booking.delivery_km_rate} Kč/km</>}
          </div>
          {booking.subscription_conflict && (
            <div className="mt-2 font-bold" style={{ color: '#b91c1c' }}>
              ⚠ {conflictLabel(booking.subscription_conflict)} — zákazník dostal e-mail s volbami (přesunout · zrušit · za běžnou cenu). Úpravu lze provést tlačítkem Upravit.
            </div>
          )}
        </div>
      )}
      {!booking.subscription_id && booking.delivery_km_rate != null && (
        <div style={box('#a78bfa', '#faf5ff')}>Doprava se slevou předplatitele: <strong>{booking.delivery_km_rate} Kč/km</strong>{booking.delivery_base_fee != null ? ` · základ ${fmtKc(booking.delivery_base_fee)}` : ''} (jen po ČR; sazba platí i při pozdější změně místa).</div>
      )}
      {prefilled && !missingSig && (
        <div style={box('#2563eb', '#eff6ff')}>
          <strong>Předvyplněno na kiosku</strong> {fmtDT(booking.handover_prefilled_at)} — čeká na podpis zákazníka. Předávací protokol otevřete při předání
          (Odjezdy a návraty → Odbavit, nebo Doklady → elektronický protokol); zákazník nadiktuje kód motorky a podepíše se. Podpisem se rezervace aktivuje.
        </div>
      )}
      {missingSig && (
        <div style={box('#dc2626', '#fee2e2')}>
          <strong>Chybí podpis protokolu</strong> — rezervaci aktivovala noční pojistka bez podpisu zákazníka (předvyplněno na kiosku {fmtDT(booking.handover_prefilled_at)}). Doplňte podpis protokolu dodatečně.
        </div>
      )}
    </div>
  )
}
