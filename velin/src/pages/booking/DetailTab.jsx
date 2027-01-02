import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import Card from '../../components/ui/Card'
import { LoadError } from '../../components/ui/States'
import { czk, dateText, dateTimeText } from '../../lib/format'
import { InfoRow } from './BookingUIHelpers'
import { CANCEL_SOURCE_LABELS } from './bookingConstants'
import BookingSummary from './BookingSummary'
import Timeline from './BookingTimeline'
import { SOSSection, DoorCodesSection, DatesAndPaymentSection } from './DetailTabSections'
import { useBranchGateCode } from '../../lib/branchGate'
import KioskReturnInfo from './KioskReturnInfo'
import TempCodesList from './TempCodesList'
import { effBranch } from '../../lib/bookingBranch'
import { fetchDocsGate } from '../../lib/docsGate'
import { isGearBooking, bookingGateBranchId, gearDocsGate } from '../../lib/bookingKind'
import { GearDetailCard } from './GearBookingParts'
import MotoGearExtras from './MotoGearExtras'

// Stav motorky pro zobrazení + naplánovaný servis z otevřených záznamů maintenance_log.
// „V servisu“ = motorka tam opravdu je (plán sám stav nemění).
function motoStatusDisplay(status, openLogs) {
  const base = { active: 'Aktivní', maintenance: 'V servisu', unavailable: 'Dočasně vyřazena', retired: 'Trvale vyřazena' }[status] || status
  if (!Array.isArray(openLogs)) return base
  const today = new Date().toLocaleDateString('sv-SE')
  const futurePlan = openLogs.find(l => l.status === 'pending' && l.service_date && l.service_date.slice(0, 10) > today)
  const planLbl = futurePlan ? `servis naplánován od ${dateText(futurePlan.service_date)}` : null
  if (status === 'active' && planLbl) return `Aktivní · ${planLbl}`
  return base
}

function loadDoorCodes(bookingId, setDoorCodes, setError) {
  return supabase.from('branch_door_codes').select('*')
    .eq('booking_id', bookingId).order('code_type').order('created_at', { ascending: false })
    .then(({ data, error }) => { if (data) setDoorCodes(data); setError(error || null) }, setError)
}

export default function DetailTab({ booking, set, error, saving, actions, onAction, navigate, promoUsage, voucherUsed, onModify, onReload }) {
  const [sosIncidents, setSosIncidents] = useState([])
  const [bookingExtras, setBookingExtras] = useState([])
  const [cancellation, setCancellation] = useState(null)
  const [doorCodes, setDoorCodes] = useState([])
  const [codesError, setCodesError] = useState(null)
  const [partsError, setPartsError] = useState(null)   // SOS, výbava a poplatky, slevy, storno
  const [bookingDiscounts, setBookingDiscounts] = useState([])
  const [motoOpenLogs, setMotoOpenLogs] = useState(null)
  // Brána dokladů (backend get_docs_gate_checklist) — jen když už má rezervace ODESLANÝ kód:
  // odeslané kódy platí dál (rozhodnutí majitele 2026-10-10), obsluha ale musí vidět neúplné doklady.
  const [docsGate, setDocsGate] = useState(null)
  const anyCodeSent = doorCodes.some(c => c.is_active && c.sent_to_customer)
  // Kód schránky s klíčem od vjezdové brány AKTUÁLNÍ pobočky motorky (branch_gate_access; null = pobočka bez brány).
  // Přistavení na adresu kód brány nedostává (stejné pravidlo jako SQL _booking_gate_code) → neukazovat ani ve Velínu.
  // Výpůjčka výbavy (bez motorky): pobočka rezervace (bookings.branch_id).
  const gear = isGearBooking(booking)
  const branchGateCode = useBranchGateCode(bookingGateBranchId(booking))
  const isDelivery = booking?.pickup_method === 'delivery' || !!String(booking?.pickup_address || '').trim()
  const gateCode = isDelivery ? null : branchGateCode

  function loadParts() {
    if (!booking?.id) return
    setPartsError(null)
    const into = (set) => [({ data, error }) => { if (error) setPartsError(error); else if (data) set(data) }, setPartsError]
    supabase.from('sos_incidents').select('id,type,title,status,severity,created_at,resolved_at,description,damage_severity,customer_fault,replacement_booking_id,original_booking_id,replacement_status,replacement_data,moto_id,original_moto_id,replacement_moto_id,customer_decision,latitude,longitude,address')
      .or(`booking_id.eq.${booking.id},original_booking_id.eq.${booking.id},replacement_booking_id.eq.${booking.id}`)
      .order('created_at', { ascending: false })
      .then(...into(setSosIncidents))
    supabase.from('booking_extras').select('*, extras_catalog(name, price_per_day)')
      .eq('booking_id', booking.id)
      .then(...into(setBookingExtras))
    supabase.from('booking_discounts').select('*')
      .eq('booking_id', booking.id).order('created_at')
      .then(...into(setBookingDiscounts))
    if (booking.status === 'cancelled') {
      supabase.from('booking_cancellations').select('*')
        .eq('booking_id', booking.id).limit(1).maybeSingle()
        .then(...into(setCancellation))
    }
  }
  useEffect(loadParts, [booking?.id])   // eslint-disable-line react-hooks/exhaustive-deps

  // Přístupové kódy VŽDY aktuální (2026-10-05, zadání majitele): načíst při otevření i po změně motorky a průběžně
  // přes realtime — dřív se načetly jen jednou a po změně motorky / přesunu / uvolnění kódu Velín ukazoval starý stav.
  // Kanál je vázaný JEN na booking.id — se stejným názvem znovu založený kanál (dřív i při změně moto_id) realtime
  // zastavil; změna motorky se řeší samostatným načtením níže.
  useEffect(() => {
    if (!booking?.id) return
    const channel = supabase.channel(`booking-door-codes-${booking.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'branch_door_codes', filter: `booking_id=eq.${booking.id}` },
        () => loadDoorCodes(booking.id, setDoorCodes, setCodesError))
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [booking?.id])
  useEffect(() => {
    if (booking?.id) loadDoorCodes(booking.id, setDoorCodes, setCodesError)
  }, [booking?.id, booking?.moto_id])
  useEffect(() => {
    if (!booking?.id || !anyCodeSent) { setDocsGate(null); return }
    let alive = true
    // výbava: jen doklad totožnosti + 18+ (backendová brána u NULL motorky jinak chce i ŘP)
    fetchDocsGate({ bookingId: booking.id }).then(g => { if (alive) setDocsGate(gear ? gearDocsGate(g) : g) })
    return () => { alive = false }
  }, [booking?.id, booking?.moto_id, anyCodeSent, gear])

  useEffect(() => {
    const mid = booking?.motorcycles?.id
    if (!mid) { setMotoOpenLogs(null); return }
    supabase.from('maintenance_log').select('id, status, service_date')
      .eq('moto_id', mid).is('completed_date', null).in('status', ['pending', 'in_service'])
      .order('service_date', { ascending: true })
      .then(({ data }) => setMotoOpenLogs(data || []), () => setMotoOpenLogs(null))
  }, [booking?.motorcycles?.id])

  // Jednotný, DEDUPLIKOVANÝ seznam slev: stejný kód bývá zapsaný v booking_discounts
  // I v promo_code_usage (např. Slevomat) — zobrazí se jen jednou. Fallback na
  // bookings.discount_code jen když neexistuje žádný strukturovaný záznam.
  const discountRows = (() => {
    const rows = []
    const seen = new Set()
    const norm = c => String(c || '').trim().toUpperCase()
    for (const d of bookingDiscounts) {
      seen.add(norm(d.code))
      rows.push({
        key: `bd-${d.id}`,
        label: d.kind === 'voucher' ? 'Dárkový poukaz' : (d.discount_type === 'percent' ? `Slevový kód (${d.value} %)` : 'Slevový kód'),
        value: `${d.code} → -${czk(d.amount || 0)}`,
      })
    }
    for (const pu of (promoUsage || [])) {
      const pc = pu.promo_codes
      if (!pc?.code || seen.has(norm(pc.code))) continue
      seen.add(norm(pc.code))
      const applied = Number(pu.discount_applied || 0)
      rows.push({
        key: `pu-${pu.id}`,
        label: pc.type === 'percent' ? `Slevový kód (${pc.value} %)` : `Slevový kód (${pc.value} Kč)`,
        value: applied > 0 ? `${pc.code} → -${czk(applied)}` : pc.code,
      })
    }
    if (voucherUsed?.code && !seen.has(norm(voucherUsed.code))) {
      seen.add(norm(voucherUsed.code))
      rows.push({ key: 'voucher', label: 'Dárkový poukaz', value: `${voucherUsed.code} — ${Number(voucherUsed.amount).toLocaleString('cs-CZ')} ${voucherUsed.currency}` })
    }
    if (rows.length === 0 && booking.discount_code) {
      rows.push({ key: 'code', label: 'Slevový kód', value: booking.discount_code })
    }
    if (booking.loyalty_discount_amount > 0) {
      rows.push({ key: 'loyalty', label: `★ Věrnostní sleva${booking.loyalty_percent ? ` ${booking.loyalty_percent} %` : ''} (jen app)`, value: `-${czk(booking.loyalty_discount_amount)}` })
    }
    if (booking.late_pickup_discount_amount > 0) {
      rows.push({ key: 'late-pickup', label: '🌗 Sleva 50 % na 1. den (pozdní vyzvednutí)', value: `-${czk(booking.late_pickup_discount_amount)}` })
    }
    return rows
  })()

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {(codesError || partsError) && (
        <div className="md:col-span-2">
          <LoadError error={codesError} onRetry={() => loadDoorCodes(booking.id, setDoorCodes, setCodesError)} what="přístupové kódy" />
          <LoadError error={partsError} onRetry={loadParts} what="SOS, poplatky a slevy rezervace" />
        </div>
      )}
      <Card>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Zákazník</h3>
          {booking.profiles?.id && (
            <button onClick={() => navigate(`/zakaznici/${booking.profiles.id}`)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px]" style={{ color: '#2563eb', background: 'none', border: 'none' }}>→ Detail zákazníka</button>
          )}
        </div>
        <InfoRow label="Jméno" value={booking.profiles?.full_name} />
        <InfoRow label="E-mail" value={booking.profiles?.email} />
        <InfoRow label="Telefon" value={booking.profiles?.phone} />
        <InfoRow label="Město" value={booking.profiles?.city} />
      </Card>

      {gear ? <GearDetailCard booking={booking} /> : <Card>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Motorka</h3>
          {booking.motorcycles?.id && (
            <button onClick={() => navigate(`/flotila/${booking.motorcycles.id}`)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px]" style={{ color: '#2563eb', background: 'none', border: 'none' }}>→ Detail motorky</button>
          )}
        </div>
        <InfoRow label="Model" value={booking.motorcycles?.model} />
        <InfoRow label="SPZ" value={booking.motorcycles?.spz} />
        <InfoRow label="Stav" value={motoStatusDisplay(booking.motorcycles?.status, motoOpenLogs)} />
        {/* Pobočka rezervace (bookings.branch_id = kde zákazník převzal), u NULL pobočka motorky */}
        <InfoRow label="Pobočka" value={effBranch(booking)?.name} />
      </Card>}
      {!gear && <MotoGearExtras booking={booking} onSaved={onReload} />}

      <SOSSection booking={booking} sosIncidents={sosIncidents} navigate={navigate} />

      {(discountRows.length > 0 || booking.discount_amount > 0) && (
        <Card className="md:col-span-2">
          <h3 className="text-sm font-extrabold uppercase tracking-wide mb-4" style={{ color: '#b45309' }}>Uplatněné slevy a kódy</h3>
          <div className="p-4 rounded-lg" style={{ background: '#fffbeb', border: '1px solid #fde68a' }}>
            {/* 3 sloupce až od 1280 px — při 1024–1279 dlouhý popisek slevy (pozdní vyzvednutí) přetékal sloupec */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
              {discountRows.map(r => (
                <div key={r.key} className="min-w-0">
                  <InfoRow label={r.label} value={r.value} />
                </div>
              ))}
              {booking.discount_amount > 0 && discountRows.length !== 1 && (
                <InfoRow label="Sleva celkem" value={`-${czk(booking.discount_amount)}`} />
              )}
            </div>
          </div>
        </Card>
      )}

      {doorCodes.length > 0 && <DoorCodesSection doorCodes={doorCodes} booking={booking} gateCode={gateCode} docsGate={docsGate} extra={<TempCodesList booking={booking} />} />}

      <DatesAndPaymentSection booking={booking} bookingExtras={bookingExtras} sosIncidents={sosIncidents} onModify={onModify} error={error} actions={actions} onAction={onAction} />

      {booking.status === 'cancelled' && (
        <Card className="md:col-span-2">
          <h3 className="text-sm font-extrabold uppercase tracking-wide mb-4" style={{ color: '#dc2626' }}>Informace o zrušení</h3>
          <div className="p-4 rounded-lg" style={{ background: '#fef2f2', border: '1px solid #fecaca' }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InfoRow label="Zdroj" value={CANCEL_SOURCE_LABELS[booking.cancelled_by_source] || booking.cancelled_by_source || '—'} />
              <InfoRow label="Kdy" value={dateTimeText(booking.cancelled_at)} />
              <div className="sm:col-span-2"><InfoRow label="Důvod" value={booking.cancellation_reason || '—'} /></div>
              <InfoRow label="E-mail odeslán" value={booking.cancellation_notified ? 'Ano' : 'Ne'} />
              {cancellation && (
                <InfoRow label="Vráceno" value={Number(cancellation.refund_amount) > 0
                  ? `${czk(cancellation.refund_amount)}${cancellation.refund_percent != null ? ` (${cancellation.refund_percent} %)` : ''}`
                  : 'Bez vratky'} />
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Vrácení na kiosku samoobslužné pobočky (booking_kiosk_returns, 2026-10-06) — bez řádku se nezobrazí */}
      <KioskReturnInfo booking={booking} hasLockerCode={doorCodes.some(c => c.code_type === 'accessories' && c.is_active)} />

      <Card className="md:col-span-2">
        <h3 className="text-sm font-extrabold uppercase tracking-wide mb-4" style={{ color: '#1a2e22' }}>Doplňující informace</h3>
        <BookingSummary booking={booking} bookingExtras={bookingExtras} />
      </Card>

      <Card className="md:col-span-2">
        <h3 className="text-sm font-extrabold uppercase tracking-wide mb-4" style={{ color: '#1a2e22' }}>Časová osa</h3>
        <Timeline booking={booking} />
      </Card>
    </div>
  )
}
