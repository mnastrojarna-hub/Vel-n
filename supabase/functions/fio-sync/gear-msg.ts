// ===== fio-sync/gear-msg.ts =====
// Zpráva do appky po zaplacení výpůjčky JEN výbavy převodem (booking_kind = 'gear',
// DESIGN-GEAR §3.4, 2026-10-23) v jazyce zákazníka (8 jazyků, tykání). Jazyk = bookings.language
// → detect_customer_language (webhook-receiver/customer-lang.ts); neznámý → čeština.
// Motorková zpráva fio-sync zůstává beze změny (česky).
import { normalizeCustomerLang, resolveBookingLanguage } from '../webhook-receiver/customer-lang.ts'

// deno-lint-ignore no-explicit-any
type Sb = any

const LOCALE: Record<string, string> = {
  cs: 'cs-CZ', en: 'en-GB', de: 'de-DE', es: 'es-ES', fr: 'fr-FR', nl: 'nl-NL', pl: 'pl-PL', uk: 'uk-UA',
}

// {n} = číslo rezervace, {p} = termín. Text vede DO appky (majitel 2026-12-03: appka je hlavní
// kanál, e-mail pojistka) — názvy míst = popisky appky (navReservations / invoices / contracts).
const MSG: Record<string, string> = {
  cs: 'Tvoje výpůjčka výbavy #{n} ({p}) je zaplacená a potvrzená. Najdeš ji v záložce Rezervace; doklad a smlouvu v Profilu → Faktury a vyúčtování a Dokumenty a smlouvy. Kopii ti posíláme i e-mailem.',
  en: 'Your gear rental #{n} ({p}) is paid and confirmed. You will find it under Reservations; the receipt and the contract are in Profile → Invoices and Documents & contracts. We are also sending you a copy by e-mail.',
  de: 'Deine Ausrüstungsmiete #{n} ({p}) ist bezahlt und bestätigt. Du findest sie unter Reservierungen; Beleg und Vertrag im Profil → Rechnungen und Dokumente & Verträge. Eine Kopie schicken wir dir auch per E-Mail.',
  es: 'Tu alquiler de equipamiento #{n} ({p}) está pagado y confirmado. Lo encontrarás en Reservas; el justificante y el contrato, en Perfil → Facturas y Documentos y contratos. También te enviamos una copia por correo electrónico.',
  fr: 'Ta location d’équipement #{n} ({p}) est payée et confirmée. Tu la trouveras dans Réservations ; le justificatif et le contrat dans Profil → Factures et Documents et contrats. Nous t’en envoyons aussi une copie par e-mail.',
  nl: 'Je huur van uitrusting #{n} ({p}) is betaald en bevestigd. Je vindt hem onder Reserveringen; het betalingsbewijs en het contract onder Profiel → Facturen en Documenten en contracten. Een kopie sturen we je ook per e-mail.',
  pl: 'Twoje wypożyczenie odzieży #{n} ({p}) jest opłacone i potwierdzone. Znajdziesz je w zakładce Rezerwacje; dokument i umowę w Profilu → Faktury oraz Dokumenty i umowy. Kopię wysyłamy Ci też e-mailem.',
  uk: 'Твою оренду спорядження #{n} ({p}) оплачено й підтверджено. Знайдеш її у вкладці Бронювання; документ про оплату й договір — у Профілі → Рахунки та розрахунки і Документи та договори. Копію надсилаємо тобі також електронною поштою.',
}

/** Kalendářní datum rezervace (uložené jako půlnoc UTC) v místním formátu jazyka. */
export function gearMsgDate(v: unknown, lang: string): string {
  const d = String(v || '').slice(0, 10)
  const t = Date.parse(d + 'T00:00:00Z')
  if (!Number.isFinite(t)) return ''
  return new Date(t).toLocaleDateString(LOCALE[lang] || LOCALE.cs, { timeZone: 'UTC' })
}

/** Text zprávy (čistá funkce — testy). */
export function gearPaidMessage(lang: unknown, bookingId: string, start: unknown, end: unknown): string {
  const L = normalizeCustomerLang(lang) ?? 'cs'
  const n = String(bookingId || '').slice(-8).toUpperCase()
  const p = `${gearMsgDate(start, L)} – ${gearMsgDate(end, L)}`
  return (MSG[L] || MSG.cs).replace('{n}', n).replace('{p}', p)
}

/** Jazyk z rezervace (nikdy nehází) → text zprávy. */
export async function gearPaidMessageFor(sb: Sb, bookingId: string, start: unknown, end: unknown): Promise<string> {
  const lang = await resolveBookingLanguage(sb, bookingId).catch(() => undefined)
  return gearPaidMessage(lang, bookingId, start, end)
}
