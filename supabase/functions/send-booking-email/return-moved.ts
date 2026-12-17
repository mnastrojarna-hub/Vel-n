// ===== send-booking-email/return-moved.ts =====
// Výměna motorky rozdělením (běžná i u předplatného, SQL 20261215b2 / a09) přesune sjednaný odvoz na navazující
// rezervaci s novou motorkou. Mail „rezervace upravena“ k části se starou motorkou pak v tabulce ukáže jen
// „vrácení na pobočce“ a původní adresu — tahle věta doplní, že odvoz platí dál u nové motorky.
// Payload plní trg_send_booking_modified_email (SQL 20261215b4): return_moved, return_moved_address,
// return_moved_motorcycle. Bez `return_moved` vrací '' (chování beze změny).
export const RETURN_MOVED_MARK = '<!--mg-return-moved-->'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

type Txt = (addr: string, moto: string) => string
const NOTE: Record<string, Txt> = {
  cs: (a, m) => `Tuto motorku vracíte na pobočce. Sjednaný odvoz motorky${a ? ` z adresy <strong>${a}</strong>` : ''} platí dál — vztahuje se teď na navazující rezervaci s novou motorkou${m ? ` <strong>${m}</strong>` : ''}. Poplatek za odvoz se podruhé neúčtuje.`,
  en: (a, m) => `You return this motorcycle at the branch. The agreed collection of the motorcycle${a ? ` from <strong>${a}</strong>` : ''} still applies — it now belongs to the follow-up booking with the new motorcycle${m ? ` <strong>${m}</strong>` : ''}. The collection fee is not charged again.`,
  de: (a, m) => `Dieses Motorrad geben Sie in der Filiale zurück. Die vereinbarte Abholung des Motorrads${a ? ` an der Adresse <strong>${a}</strong>` : ''} gilt weiterhin — sie gehört jetzt zur Anschlussbuchung mit dem neuen Motorrad${m ? ` <strong>${m}</strong>` : ''}. Die Abholgebühr wird nicht erneut berechnet.`,
  nl: (a, m) => `Deze motor lever je in bij het filiaal. Het afgesproken ophalen van de motor${a ? ` op het adres <strong>${a}</strong>` : ''} blijft geldig — het hoort nu bij de aansluitende boeking met de nieuwe motor${m ? ` <strong>${m}</strong>` : ''}. De ophaalkosten worden niet opnieuw berekend.`,
  es: (a, m) => `Esta moto se devuelve en la sucursal. La recogida acordada de la moto${a ? ` en la dirección <strong>${a}</strong>` : ''} sigue vigente: ahora corresponde a la reserva de continuación con la nueva moto${m ? ` <strong>${m}</strong>` : ''}. La tarifa de recogida no se cobra de nuevo.`,
  fr: (a, m) => `Vous rendez cette moto à la succursale. L'enlèvement convenu de la moto${a ? ` à l'adresse <strong>${a}</strong>` : ''} reste valable — il concerne désormais la réservation suivante avec la nouvelle moto${m ? ` <strong>${m}</strong>` : ''}. Les frais d'enlèvement ne sont pas facturés une seconde fois.`,
  pl: (a, m) => `Ten motocykl zwracasz w oddziale. Uzgodniony odbiór motocykla${a ? ` spod adresu <strong>${a}</strong>` : ''} nadal obowiązuje — dotyczy teraz kolejnej rezerwacji z nowym motocyklem${m ? ` <strong>${m}</strong>` : ''}. Opłata za odbiór nie jest naliczana ponownie.`,
  uk: (a, m) => `Цей мотоцикл ви повертаєте у філії. Узгоджене забирання мотоцикла${a ? ` за адресою <strong>${a}</strong>` : ''} залишається чинним — тепер воно стосується наступного бронювання з новим мотоциклом${m ? ` <strong>${m}</strong>` : ''}. Плата за забирання повторно не стягується.`,
}

/** Je v payloadu / proměnných příznak přesunutého odvozu? (true / 'true') */
export function isReturnMoved(v: unknown): boolean {
  return v === true || String(v ?? '').trim().toLowerCase() === 'true'
}

/** Věta „sjednaný odvoz platí dál u nové motorky“ se značkou pro detekci; '' když se odvoz nepřesouval. */
export function returnMovedNote(lang: string, v: { return_moved?: unknown; return_moved_address?: unknown; return_moved_motorcycle?: unknown }): string {
  if (!v || !isReturnMoved(v.return_moved)) return ''
  const a = esc(String(v.return_moved_address ?? '').trim()), m = esc(String(v.return_moved_motorcycle ?? '').trim())
  return RETURN_MOVED_MARK + (NOTE[lang] || NOTE.cs)(a, m)
}

export const RETURN_MOVED_LANGS = Object.keys(NOTE)
