// ===== _shared/crypto/texts.ts =====
// Texty e-mailů o platbě kryptoměnou v 8 jazycích (cs, en, de, es — tady; fr, nl, pl, uk — texts-b.ts).
// Šablony crypto_payment / crypto_refund_address / crypto_refund_sent v email_templates jsou česky a překládá
// je send-email; proměnné ({{lead}}, {{deadline}}…) se sem dosazují UŽ v jazyce zákazníka. Záložní HTML
// (když šablona chybí / je vypnutá) skládá mail.ts z těchto textů. Vykání jako v bankovních mailech.
import { CRYPTO_TEXTS_B } from './texts-b.ts'

export const CRYPTO_LANGS = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'] as const
export type CryptoLang = typeof CRYPTO_LANGS[number]
export type TargetKind = 'booking' | 'surcharge' | 'shop_order' | 'booking_change'

export interface CryptoTexts {
  target: Record<TargetKind, (n: string) => string>
  /** {{lead}} platebního mailu: „Jan Novák, děkujeme — rezervace #AB12CD34.“ (target = 1. pád, i do předmětu) */
  lead: (name: string, target: string) => string
  title: (asset: string) => string
  subject: (target: string, asset: string) => string
  send: (network: string) => string
  amount: string
  address: string
  /** {{deadline}}: do kdy platí kurz */
  deadline: (when: string) => string
  status: (url: string) => string
  warn: (asset: string, network: string) => string
  refundSubject: (asset: string) => string
  refundTitle: string
  refundLead: (name: string) => string
  refundBody: (amount: string, network: string) => string
  refundButton: string
  refundNote: (days: string) => string
  sentSubject: (asset: string) => string
  sentTitle: string
  sentBody: (address: string, amount: string, network: string) => string
  txid: string
  /** {{deadline}} mailu o vratce („30 dnů“) */
  days: (n: number) => string
  /** dovětek storno e-mailu u platby kryptoměnou */
  cancelNote: (days: number, url: string | null) => string
}

const A: Record<'cs' | 'en' | 'de' | 'es', CryptoTexts> = {
  cs: {
    target: { booking: (n) => `rezervace #${n}`, surcharge: (n) => `doplatek rezervace #${n}`, shop_order: (n) => `objednávka ${n}`, booking_change: (n) => `úprava rezervace #${n}` },
    lead: (name, t) => `${name ? name + ', d' : 'D'}ěkujeme — ${t}.`,
    title: (a) => `Platba kryptoměnou — ${a}`,
    subject: (t, a) => `Platební údaje — ${t} (${a})`,
    send: (n) => `Pošlete prosím přesně uvedenou částku na adresu níže (síť <strong>${n}</strong>).`,
    amount: 'Částka', address: 'Adresa',
    deadline: (w) => `Kurz platí do ${w}. Později prosím neposílejte — vytvořte novou platbu.`,
    status: (u) => `Stav platby uvidíte na <a href="${u}">této stránce</a>. Potvrzení s dokladem pošleme e-mailem, jakmile síť platbu potvrdí.`,
    warn: (a, n) => `Posílejte jen ${a} v síti ${n} — platba jinou mincí nebo sítí se nemusí dát připsat.`,
    refundSubject: (a) => `Vrácení platby — zadejte prosím adresu (${a})`,
    refundTitle: 'Vrácení platby v kryptoměně',
    refundLead: (name) => `${name ? name + ', v' : 'V'}aše platba bude vrácena.`,
    refundBody: (amt, n) => `Vrátíme vám <strong>${amt}</strong> (stejná mince a síť ${n} jako vaše platba, přepočet kurzem původní platby; poplatek sítě platíme my).`,
    refundButton: 'Zadat adresu pro vrácení',
    refundNote: (d) => `Peníze odešleme do ${d} dnů od zadání adresy. Adresu zkontrolujte — platba v blockchainu nejde vzít zpět.`,
    sentSubject: (a) => `Vrácení platby odesláno (${a})`,
    sentTitle: 'Vrácení platby odesláno',
    sentBody: (ad, amt, n) => `Na adresu <strong style="word-break:break-all">${ad}</strong> jsme odeslali <strong>${amt}</strong> (síť ${n}).`,
    txid: 'ID transakce',
    days: (n) => `${n} dnů`,
    cancelNote: (d, u) => `Částku vrátíme v kryptoměně (stejná mince, kurz původní platby) do ${d} dnů.` + (u ? ` Adresu pro vrácení zadejte <a href="${u}">zde</a>.` : ' Odkaz pro zadání adresy pošleme e-mailem.'),
  },
  en: {
    target: { booking: (n) => `booking #${n}`, surcharge: (n) => `additional payment for booking #${n}`, shop_order: (n) => `order ${n}`, booking_change: (n) => `change of booking #${n}` },
    lead: (name, t) => `${name ? name + ', t' : 'T'}hank you — ${t}.`,
    title: (a) => `Cryptocurrency payment — ${a}`,
    subject: (t, a) => `Payment details — ${t} (${a})`,
    send: (n) => `Please send exactly the amount below to the address below (network <strong>${n}</strong>).`,
    amount: 'Amount', address: 'Address',
    deadline: (w) => `The rate is valid until ${w}. Please do not send later — create a new payment instead.`,
    status: (u) => `You can follow the payment on <a href="${u}">this page</a>. We will email the confirmation with the receipt once the network confirms the payment.`,
    warn: (a, n) => `Send only ${a} on the ${n} network — a payment in another coin or network may not be credited.`,
    refundSubject: (a) => `Refund — please enter your address (${a})`,
    refundTitle: 'Cryptocurrency refund',
    refundLead: (name) => `${name ? name + ', y' : 'Y'}our payment will be refunded.`,
    refundBody: (amt, n) => `We will send you <strong>${amt}</strong> (same coin and ${n} network as your payment, converted at the rate of the original payment; we pay the network fee).`,
    refundButton: 'Enter refund address',
    refundNote: (d) => `We will send the money within ${d} days of receiving the address. Please double-check it — a blockchain payment cannot be reversed.`,
    sentSubject: (a) => `Refund sent (${a})`,
    sentTitle: 'Refund sent',
    sentBody: (ad, amt, n) => `We have sent <strong>${amt}</strong> (network ${n}) to <strong style="word-break:break-all">${ad}</strong>.`,
    txid: 'Transaction ID',
    days: (n) => `${n} days`,
    cancelNote: (d, u) => `The amount will be refunded in cryptocurrency (same coin, rate of the original payment) within ${d} days.` + (u ? ` Please enter your refund address <a href="${u}">here</a>.` : ' We will email you a link to enter your address.'),
  },
  de: {
    target: { booking: (n) => `Buchung #${n}`, surcharge: (n) => `Nachzahlung zur Buchung #${n}`, shop_order: (n) => `Bestellung ${n}`, booking_change: (n) => `Änderung der Buchung #${n}` },
    lead: (name, t) => `${name ? name + ', v' : 'V'}ielen Dank — ${t}.`,
    title: (a) => `Zahlung mit Kryptowährung — ${a}`,
    subject: (t, a) => `Zahlungsdaten — ${t} (${a})`,
    send: (n) => `Bitte senden Sie genau den angegebenen Betrag an die Adresse unten (Netzwerk <strong>${n}</strong>).`,
    amount: 'Betrag', address: 'Adresse',
    deadline: (w) => `Der Kurs gilt bis ${w}. Bitte danach nicht mehr senden — erstellen Sie eine neue Zahlung.`,
    status: (u) => `Den Zahlungsstatus sehen Sie auf <a href="${u}">dieser Seite</a>. Die Bestätigung mit Beleg senden wir per E-Mail, sobald das Netzwerk die Zahlung bestätigt.`,
    warn: (a, n) => `Senden Sie nur ${a} im Netzwerk ${n} — eine Zahlung in einer anderen Münze oder einem anderen Netzwerk kann ggf. nicht gutgeschrieben werden.`,
    refundSubject: (a) => `Rückerstattung — bitte Adresse angeben (${a})`,
    refundTitle: 'Rückerstattung in Kryptowährung',
    refundLead: (name) => `${name ? name + ', i' : 'I'}hre Zahlung wird erstattet.`,
    refundBody: (amt, n) => `Wir senden Ihnen <strong>${amt}</strong> zurück (gleiche Münze und Netzwerk ${n} wie Ihre Zahlung, Umrechnung zum Kurs der ursprünglichen Zahlung; die Netzwerkgebühr zahlen wir).`,
    refundButton: 'Adresse für die Rückerstattung angeben',
    refundNote: (d) => `Wir senden das Geld innerhalb von ${d} Tagen nach Angabe der Adresse. Bitte prüfen Sie sie — eine Blockchain-Zahlung lässt sich nicht rückgängig machen.`,
    sentSubject: (a) => `Rückerstattung gesendet (${a})`,
    sentTitle: 'Rückerstattung gesendet',
    sentBody: (ad, amt, n) => `An die Adresse <strong style="word-break:break-all">${ad}</strong> haben wir <strong>${amt}</strong> gesendet (Netzwerk ${n}).`,
    txid: 'Transaktions-ID',
    days: (n) => `${n} Tagen`,
    cancelNote: (d, u) => `Der Betrag wird in Kryptowährung (gleiche Münze, Kurs der ursprünglichen Zahlung) innerhalb von ${d} Tagen erstattet.` + (u ? ` Die Adresse für die Rückerstattung geben Sie <a href="${u}">hier</a> an.` : ' Den Link zur Angabe der Adresse senden wir per E-Mail.'),
  },
  es: {
    target: { booking: (n) => `reserva #${n}`, surcharge: (n) => `pago adicional de la reserva #${n}`, shop_order: (n) => `pedido ${n}`, booking_change: (n) => `cambio de la reserva #${n}` },
    lead: (name, t) => `${name ? name + ', g' : 'G'}racias — ${t}.`,
    title: (a) => `Pago con criptomoneda — ${a}`,
    subject: (t, a) => `Datos de pago — ${t} (${a})`,
    send: (n) => `Envía exactamente el importe indicado a la dirección de abajo (red <strong>${n}</strong>).`,
    amount: 'Importe', address: 'Dirección',
    deadline: (w) => `El tipo de cambio es válido hasta ${w}. No envíes después — crea un pago nuevo.`,
    status: (u) => `Puedes ver el estado del pago en <a href="${u}">esta página</a>. Te enviaremos la confirmación con el justificante cuando la red confirme el pago.`,
    warn: (a, n) => `Envía solo ${a} en la red ${n} — un pago en otra moneda o red puede no acreditarse.`,
    refundSubject: (a) => `Devolución — indica tu dirección (${a})`,
    refundTitle: 'Devolución en criptomoneda',
    refundLead: (name) => `${name ? name + ', t' : 'T'}u pago será devuelto.`,
    refundBody: (amt, n) => `Te devolveremos <strong>${amt}</strong> (misma moneda y red ${n} que tu pago, al tipo de cambio del pago original; la comisión de red la pagamos nosotros).`,
    refundButton: 'Indicar dirección para la devolución',
    refundNote: (d) => `Enviaremos el dinero en un plazo de ${d} días desde que indiques la dirección. Revísala bien: un pago en blockchain no se puede revertir.`,
    sentSubject: (a) => `Devolución enviada (${a})`,
    sentTitle: 'Devolución enviada',
    sentBody: (ad, amt, n) => `Hemos enviado <strong>${amt}</strong> (red ${n}) a la dirección <strong style="word-break:break-all">${ad}</strong>.`,
    txid: 'ID de la transacción',
    days: (n) => `${n} días`,
    cancelNote: (d, u) => `Devolveremos el importe en criptomoneda (misma moneda, tipo de cambio del pago original) en un plazo de ${d} días.` + (u ? ` Indica la dirección para la devolución <a href="${u}">aquí</a>.` : ' Te enviaremos por e-mail un enlace para indicar la dirección.'),
  },
}

export const CRYPTO_TEXTS: Record<CryptoLang, CryptoTexts> = { ...A, ...CRYPTO_TEXTS_B }

export function cryptoLang(...cands: unknown[]): CryptoLang {
  for (const c of cands) {
    const s = String(c ?? '').trim().toLowerCase().slice(0, 2)
    if ((CRYPTO_LANGS as readonly string[]).includes(s)) return s as CryptoLang
  }
  return 'cs'
}

const LOCALE: Record<CryptoLang, string> = { cs: 'cs-CZ', en: 'en-GB', de: 'de-DE', es: 'es-ES', fr: 'fr-FR', nl: 'nl-NL', pl: 'pl-PL', uk: 'uk-UA' }

/** „14. 12. 2026 17:05“ v pražském čase a zvyklostech jazyka. */
export function whenLabel(lang: CryptoLang, iso: string | null | undefined): string {
  const d = new Date(String(iso || ''))
  if (!Number.isFinite(d.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(LOCALE[lang], { timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false }).format(d)
  } catch { return d.toISOString().slice(0, 16).replace('T', ' ') }
}
