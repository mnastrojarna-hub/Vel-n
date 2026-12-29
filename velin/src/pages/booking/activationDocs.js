// Doklady před ručním „Probíhá“: stejný výsledek jako štítek v seznamu, profil a vydání kódů — verdikt serveru pro tuhle
// rezervaci (get_docs_gate_checklist). Jen upozornění s důvodem, obsluha rozhodne (pravidlo aktivace se nemění).
import { fetchDocsGate } from '../../lib/docsGate'
import { isGearBooking } from '../../lib/bookingKind'
import { gearActivationDocsOk } from './gearBookingActions'

/** null = v pořádku, jinak otázka pro obsluhu. */
export async function activationDocsQuestion(booking) {
  if (isGearBooking(booking)) {
    return (await gearActivationDocsOk(booking.id)) ? null
      : 'POZOR: Zákazník nemá doklad totožnosti (OP líc + rub nebo pas) nebo mu není 18 let! Opravdu chcete výpůjčku aktivovat?'
  }
  const gate = await fetchDocsGate({ bookingId: booking.id })
  if (gate?.child || gate?.ok === true) return null
  const why = !gate ? 'Doklady zákazníka se nepodařilo ověřit.'
    : `Zákazník nemá doklady v pořádku: ${(gate.missing || []).join('; ') || gate.reason || 'doklady neúplné'}.`
  return `POZOR: ${why}\nOpravdu chcete aktivovat rezervaci bez dokladů?`
}
