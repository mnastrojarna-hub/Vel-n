// ===== send-invoice-email/credit-note.ts =====
// Průvodní dopis k dobropisu (majitel 2026-12-29: „u vrácení peněz by se zákazníkovi měl poslat dopis s dobropisem“).
// Dobropis dřív odcházel s textem konečné faktury a zápornou částkou. Posílá ho JEN obsluha z Velína (E-shop → objednávka,
// Finance → Faktury); storno rezervace má vlastní e-mail (send-cancellation-email).
import { helloPhrase, signOff, type Lang } from './i18n.ts'

export interface CreditNoteMail { number: string; amount: string; order?: string | null; card: boolean }
type T = (v: { n: string; a: string; o: string }) => string
const TEXT: Record<Lang, { subject: string; forOrder: (o: string) => string; card: T; other: T; bank: string; attached: string; bye: string }> = {
  cs: { subject: 'Vrácení peněz — dobropis č. ', forOrder: (o) => ` za objednávku <strong>${o}</strong>`,
    card: ({ a, o }) => `vrátili jsme vám <strong>${a} Kč</strong>${o} na kartu, kterou jste platili.`,
    other: ({ a, o }) => `posíláme vám dobropis k vrácené platbě <strong>${a} Kč</strong>${o}.`,
    bank: 'Peníze uvidíte na účtu obvykle do 5–10 pracovních dnů, záleží na vaší bance.',
    attached: 'Dobropis č. <strong>#</strong> najdete v příloze. Kdyby bylo cokoli nejasné, napište nám nebo zavolejte.', bye: 'S pozdravem,' },
  en: { subject: 'Refund — credit note No. ', forOrder: (o) => ` for order <strong>${o}</strong>`,
    card: ({ a, o }) => `we have refunded <strong>CZK ${a}</strong>${o} to the card you paid with.`,
    other: ({ a, o }) => `please find attached the credit note for your refund of <strong>CZK ${a}</strong>${o}.`,
    bank: 'The money usually appears in your account within 5–10 business days, depending on your bank.',
    attached: 'Credit note No. <strong>#</strong> is attached. If anything is unclear, please write to us or call.', bye: 'Best regards,' },
  de: { subject: 'Rückerstattung — Gutschrift Nr. ', forOrder: (o) => ` für die Bestellung <strong>${o}</strong>`,
    card: ({ a, o }) => `wir haben Ihnen <strong>${a} CZK</strong>${o} auf die Karte zurückerstattet, mit der Sie bezahlt haben.`,
    other: ({ a, o }) => `anbei erhalten Sie die Gutschrift zu Ihrer Rückerstattung von <strong>${a} CZK</strong>${o}.`,
    bank: 'Das Geld ist in der Regel innerhalb von 5–10 Werktagen auf Ihrem Konto, je nach Bank.',
    attached: 'Die Gutschrift Nr. <strong>#</strong> finden Sie im Anhang. Bei Fragen schreiben Sie uns oder rufen Sie an.', bye: 'Mit freundlichen Grüßen,' },
  nl: { subject: 'Terugbetaling — creditnota nr. ', forOrder: (o) => ` voor bestelling <strong>${o}</strong>`,
    card: ({ a, o }) => `we hebben <strong>${a} CZK</strong>${o} terugbetaald op de kaart waarmee je hebt betaald.`,
    other: ({ a, o }) => `in de bijlage vind je de creditnota bij je terugbetaling van <strong>${a} CZK</strong>${o}.`,
    bank: 'Het geld staat meestal binnen 5–10 werkdagen op je rekening, afhankelijk van je bank.',
    attached: 'Creditnota nr. <strong>#</strong> vind je in de bijlage. Heb je vragen? Schrijf ons of bel.', bye: 'Met vriendelijke groet,' },
  es: { subject: 'Reembolso — nota de crédito nº ', forOrder: (o) => ` del pedido <strong>${o}</strong>`,
    card: ({ a, o }) => `te hemos devuelto <strong>${a} CZK</strong>${o} a la tarjeta con la que pagaste.`,
    other: ({ a, o }) => `adjuntamos la nota de crédito de tu reembolso de <strong>${a} CZK</strong>${o}.`,
    bank: 'El dinero suele aparecer en tu cuenta en 5–10 días laborables, según tu banco.',
    attached: 'La nota de crédito nº <strong>#</strong> está adjunta. Si tienes alguna duda, escríbenos o llámanos.', bye: 'Saludos cordiales,' },
  fr: { subject: 'Remboursement — avoir n° ', forOrder: (o) => ` pour la commande <strong>${o}</strong>`,
    card: ({ a, o }) => `nous vous avons remboursé <strong>${a} CZK</strong>${o} sur la carte utilisée pour le paiement.`,
    other: ({ a, o }) => `veuillez trouver ci-joint l'avoir relatif à votre remboursement de <strong>${a} CZK</strong>${o}.`,
    bank: 'La somme apparaît généralement sur votre compte sous 5 à 10 jours ouvrés, selon votre banque.',
    attached: "L'avoir n° <strong>#</strong> est en pièce jointe. Pour toute question, écrivez-nous ou appelez-nous.", bye: 'Cordialement,' },
  pl: { subject: 'Zwrot pieniędzy — faktura korygująca nr ', forOrder: (o) => ` za zamówienie <strong>${o}</strong>`,
    card: ({ a, o }) => `zwróciliśmy Państwu <strong>${a} CZK</strong>${o} na kartę, którą dokonano płatności.`,
    other: ({ a, o }) => `w załączniku przesyłamy fakturę korygującą do zwrotu <strong>${a} CZK</strong>${o}.`,
    bank: 'Pieniądze pojawią się na koncie zwykle w ciągu 5–10 dni roboczych, zależnie od banku.',
    attached: 'Faktura korygująca nr <strong>#</strong> jest w załączniku. W razie pytań prosimy o wiadomość lub telefon.', bye: 'Pozdrawiamy,' },
  uk: { subject: 'Повернення коштів — кредит-нота № ', forOrder: (o) => ` за замовлення <strong>${o}</strong>`,
    card: ({ a, o }) => `ми повернули вам <strong>${a} CZK</strong>${o} на картку, якою ви платили.`,
    other: ({ a, o }) => `надсилаємо вам кредит-ноту до повернення <strong>${a} CZK</strong>${o}.`,
    bank: 'Гроші зазвичай надходять на рахунок протягом 5–10 робочих днів, залежно від банку.',
    attached: 'Кредит-нота № <strong>#</strong> у вкладенні. Якщо щось незрозуміло, напишіть або зателефонуйте нам.', bye: 'З повагою,' },
}

export function creditNoteMail(lang: Lang, m: CreditNoteMail): { subject: string; body: string } {
  const t = TEXT[lang] || TEXT.cs
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
  const v = { n: esc(m.number), a: m.amount, o: m.order ? t.forOrder(esc(m.order)) : '' }
  return {
    subject: `${t.subject}${m.number} — MOTO GO 24`,
    body: `<p>${helloPhrase(lang)}</p><p>${(m.card ? t.card : t.other)(v)}${m.card ? ` ${t.bank}` : ''}</p>`
      + `<p>${t.attached.replace('#', v.n)}</p><p>${t.bye}<br>${signOff(lang)}</p>`,
  }
}
