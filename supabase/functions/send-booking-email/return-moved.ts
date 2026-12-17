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

// ── Výměna motorky s doplatkem, který NEBYL zaplacen (výměnu zapsala obsluha bez platby; záznam výměny nemá payment_ref) ──
// Mail nesmí znít, jako by doplatek byl uhrazen: říká částku, že zbývá uhradit, a jak (obsluha / na pobočce).
export const SWAP_UNPAID_MARK = '<!--mg-swap-unpaid-->'
const UNPAID: Record<string, (x: string) => string> = {
  cs: (x) => `Doplatek za výměnu motorky <strong>${x}</strong> zatím <strong>není uhrazen</strong>. Zbývá ho zaplatit — domluvíte se s obsluhou, nebo ho uhradíte na pobočce při převzetí motorky. Doklad o platbě dostanete až po zaplacení.`,
  en: (x) => `The surcharge for the motorcycle swap, <strong>${x}</strong>, has <strong>not been paid yet</strong>. It is still due — arrange payment with our staff or pay at the branch when you pick up the motorcycle. You will receive the payment receipt once it is paid.`,
  de: (x) => `Der Aufpreis für den Motorradtausch, <strong>${x}</strong>, ist <strong>noch nicht bezahlt</strong>. Er ist noch zu zahlen — vereinbaren Sie die Zahlung mit unserem Team oder zahlen Sie in der Filiale bei der Übernahme des Motorrads. Den Zahlungsbeleg erhalten Sie erst nach der Zahlung.`,
  es: (x) => `El suplemento por el cambio de moto, <strong>${x}</strong>, <strong>aún no está pagado</strong>. Queda por pagar: acuérdalo con nuestro personal o págalo en la sucursal al recoger la moto. Recibirás el justificante de pago una vez pagado.`,
  fr: (x) => `Le supplément pour le changement de moto, <strong>${x}</strong>, <strong>n'est pas encore payé</strong>. Il reste à régler — convenez du paiement avec notre équipe ou payez à la succursale lors de la prise en charge de la moto. Vous recevrez le justificatif de paiement après le règlement.`,
  nl: (x) => `De toeslag voor de motorwissel, <strong>${x}</strong>, is <strong>nog niet betaald</strong>. Dit bedrag staat nog open — spreek de betaling af met ons team of betaal bij het filiaal bij het ophalen van de motor. Het betaalbewijs ontvang je pas na betaling.`,
  pl: (x) => `Dopłata za wymianę motocykla, <strong>${x}</strong>, <strong>nie została jeszcze opłacona</strong>. Pozostaje do zapłaty — uzgodnij płatność z obsługą albo zapłać w oddziale przy odbiorze motocykla. Potwierdzenie płatności otrzymasz dopiero po zapłacie.`,
  uk: (x) => `Доплату за заміну мотоцикла, <strong>${x}</strong>, <strong>ще не сплачено</strong>. Її потрібно сплатити — домовтеся з персоналом або сплатіть у філії під час отримання мотоцикла. Підтвердження оплати ви отримаєте лише після сплати.`,
}
/** Věta o nezaplaceném doplatku výměny (se značkou); `amount` = už naformátovaná částka s měnou. */
export function swapUnpaidNote(lang: string, amount: string): string {
  return SWAP_UNPAID_MARK + (UNPAID[lang] || UNPAID.cs)(esc(String(amount || '').trim()))
}
export const SWAP_UNPAID_LANGS = Object.keys(UNPAID)
/** Částka s měnou: „1 200“ → „1 200 Kč“ (už označenou měnu nechá být). */
export const swapUnpaidAmount = (v: unknown) => { const t = String(v ?? '').trim(); return !t || /Kč|CZK/i.test(t) ? t : `${t} Kč` }
