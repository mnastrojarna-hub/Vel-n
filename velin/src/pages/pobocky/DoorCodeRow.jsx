import { Link } from 'react-router-dom'
import { isGearBooking } from '../../lib/bookingKind'
import { kioskReleaseGate, LATE_PICKUP_KIOSK_CHIP, fmtPragueDateTime, SELF_SERVICE_BRANCH_TYPE } from '../../lib/latePickup'
import { dateText } from '../../lib/format'
import { Btn, HintChip } from '../BranchRpiUi'
import { OWN_GEAR_REASON } from './useDoorCodeActions'

const RESEND = 'Uvolní všechny zadržené kódy rezervace (kromě držených výměnou motorky) a hned je pošle zákazníkovi: zpráva v aplikaci, SMS / WhatsApp a e-mail. Při neúplných dokladech se nejdřív zeptá, jestli jste je ověřili osobně.'
const pill = (bg, color) => ({ padding: '2px 8px', background: bg, color })
const Pill = ({ bg, color, title, children }) => <span title={title} className="inline-block rounded-btn text-[11px] font-bold" style={pill(bg, color)}>{children}</span>

/** Jeden kód rezervace (motorka / šatna) se stavem a tlačítky. */
export default function DoorCodeRow({ code, inactive, selfService, onDeactivate, onActivate, onResend, canActivate = true }) {
  const moto = code.code_type === 'motorcycle'
  const booking = code.bookings
  const gearLocker = !moto && isGearBooking(booking)
  // Předávací protokol hlídá jen jednotka samoobslužné pobočky; u výpůjčky jen výbavy stojí na kódu šatny
  const awaitsProtocol = selfService && (moto || gearLocker) && !inactive && booking && 'handover_protocol_filled_at' in booking
    && booking.handover_protocol_filled_at == null && ['reserved', 'active'].includes(booking.status)
  const releaseAt = inactive ? null : kioskReleaseGate(booking, selfService ? SELF_SERVICE_BRANCH_TYPE : null)
  return (
    <div className="flex items-center gap-x-2 gap-y-1.5 text-sm rounded-lg flex-wrap"
      style={{ padding: '6px 10px', background: inactive ? '#f3f4f6' : moto ? '#f1faf7' : '#eff6ff', border: `1px solid ${inactive ? '#e5e7eb' : moto ? '#d4e8e0' : '#bfdbfe'}`, opacity: inactive ? 0.75 : 1 }}>
      <span className="inline-block rounded-btn text-[11px] font-extrabold uppercase text-center" style={{ ...pill(moto ? '#dcfce7' : '#dbeafe', moto ? '#1a8a18' : '#2563eb'), minWidth: 72 }}>{moto ? 'Motorka' : 'Šatna'}</span>
      <span className="font-mono font-extrabold text-base" style={{ color: '#0f1a14', letterSpacing: 3 }}>{code.door_code}</span>
      <Link to={`/rezervace/${code.booking_id}`} className="font-bold hover:underline" style={{ color: '#0f1a14' }}>{booking?.profiles?.full_name || `Rezervace #${String(code.booking_id).slice(-8).toUpperCase()}`}</Link>
      <span style={{ color: '#4a6357' }}>{code.motorcycles ? `${code.motorcycles.model} (${code.motorcycles.spz || '?'})` : gearLocker ? 'Jen výbava' : ''}</span>
      {booking?.start_date && <span className="text-[13px]" style={{ color: '#4a6357' }}>{dateText(booking.start_date)} – {dateText(booking.end_date)}</span>}
      {code.withheld_reason && <Pill bg="#fef3c7" color="#b45309">Zadržen: {code.withheld_reason === OWN_GEAR_REASON ? 'Bez zapůjčené výbavy' : code.withheld_reason}</Pill>}
      {!code.sent_to_customer && !inactive && <Pill bg="#fee2e2" color="#dc2626">Neodesláno</Pill>}
      {code.sent_to_customer && <Pill bg="#dcfce7" color="#1a8a18">Odesláno</Pill>}
      {releaseAt && <HintChip tone="amber" title={`Rezervace má slevu za vyzvednutí od 12:00 — kód šatny i motorky jednotka přijme až ${fmtPragueDateTime(releaseAt)}. Dřív ukáže zákazníkovi výzvu k úpravě času vyzvednutí.`}>{LATE_PICKUP_KIOSK_CHIP}</HintChip>}
      {awaitsProtocol && <HintChip tone="blue" title={gearLocker ? 'Zákazník ještě nepodepsal předávací protokol výbavy — po zavření šatny potvrdí na displeji velikosti a podepíše.' : 'Zákazník ještě nepodepsal předávací protokol. Kóje motorky se otevře až po podpisu na displeji pobočky (po zavření šatny, u vlastní výbavy hned po zadání kódu motorky).'}>📝 Čeká na protokol</HintChip>}
      <span className="ml-auto flex gap-1">
        {!inactive && onResend && !code.sent_to_customer && <Btn small tone="blue" title={RESEND} onClick={() => onResend(code)}>Odeslat</Btn>}
        {!inactive && onDeactivate && <Btn small tone="red" onClick={() => onDeactivate(code)}>Deaktivovat</Btn>}
        {inactive && onActivate && canActivate && <Btn small tone="green" onClick={() => onActivate(code)}>Aktivovat</Btn>}
      </span>
    </div>
  )
}
