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

// ── Výměna motorky rozdělením: část ceny přešla do navazující rezervace (SQL 20261215b6) ─────────────────────────
// Tabulka změn u části se starou motorkou ukáže nižší cenu; bez vysvětlení to vypadá jako vratka. Payload:
// swap_split, swap_moved_amount (Kč, už naformátované volajícím), swap_new_motorcycle. Bez částky vrací ''.
export const SWAP_MOVED_MARK = '<!--mg-swap-moved-->'
const SWAP: Record<string, Txt> = {
  cs: (x, m) => `Cena této rezervace je nižší, protože zbytek pronájmu je teď veden v navazující rezervaci s novou motorkou${m ? ` <strong>${m}</strong>` : ''} — část ceny <strong>${x}</strong> přešla tam. Nejde o vratku, nic se nevrací ani nedoplácí navíc.`,
  en: (x, m) => `The price of this booking is lower because the rest of the rental now runs under the follow-up booking with the new motorcycle${m ? ` <strong>${m}</strong>` : ''} — <strong>${x}</strong> of the price moved there. This is not a refund; nothing is returned or charged on top.`,
  de: (x, m) => `Der Preis dieser Buchung ist niedriger, weil der Rest der Miete jetzt in der Anschlussbuchung mit dem neuen Motorrad${m ? ` <strong>${m}</strong>` : ''} geführt wird — <strong>${x}</strong> des Preises wurden dorthin übertragen. Das ist keine Erstattung; es wird nichts zurückgezahlt und nichts zusätzlich berechnet.`,
  nl: (x, m) => `De prijs van deze boeking is lager omdat de rest van de huur nu onder de aansluitende boeking met de nieuwe motor${m ? ` <strong>${m}</strong>` : ''} valt — <strong>${x}</strong> van de prijs is daarheen verplaatst. Dit is geen terugbetaling; er wordt niets teruggestort en niets extra berekend.`,
  es: (x, m) => `El precio de esta reserva es menor porque el resto del alquiler pasa a la reserva de continuación con la nueva moto${m ? ` <strong>${m}</strong>` : ''}: <strong>${x}</strong> del precio se ha trasladado allí. No es un reembolso; no se devuelve ni se cobra nada adicional.`,
  fr: (x, m) => `Le prix de cette réservation est plus bas, car le reste de la location est désormais géré dans la réservation suivante avec la nouvelle moto${m ? ` <strong>${m}</strong>` : ''} — <strong>${x}</strong> du prix y ont été transférés. Il ne s'agit pas d'un remboursement ; rien n'est remboursé ni facturé en plus.`,
  pl: (x, m) => `Cena tej rezerwacji jest niższa, ponieważ pozostała część najmu jest teraz prowadzona w kolejnej rezerwacji z nowym motocyklem${m ? ` <strong>${m}</strong>` : ''} — <strong>${x}</strong> ceny przeszło tam. To nie jest zwrot; nic nie jest zwracane ani dodatkowo naliczane.`,
  uk: (x, m) => `Ціна цього бронювання нижча, бо решта оренди тепер ведеться в наступному бронюванні з новим мотоциклом${m ? ` <strong>${m}</strong>` : ''} — <strong>${x}</strong> ціни перейшло туди. Це не повернення коштів; нічого не повертається і додатково не стягується.`,
}
/** Věta „část ceny přešla do navazující rezervace, nejde o vratku“; '' bez příznaku nebo bez částky. */
export function swapMovedNote(lang: string, v: { swap_split?: unknown; swap_moved_amount?: unknown; swap_new_motorcycle?: unknown }): string {
  if (!v || !isReturnMoved(v.swap_split)) return ''
  const x = esc(String(v.swap_moved_amount ?? '').trim())
  if (!x || /^0([.,]0+)?(\s|$)/.test(x)) return ''
  return SWAP_MOVED_MARK + (SWAP[lang] || SWAP.cs)(x, esc(String(v.swap_new_motorcycle ?? '').trim()))
}
