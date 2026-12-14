// ===== _shared/crypto/mail-notice.ts =====
// E-mail zákazníkovi při KAŽDÉM nastavení / změně adresy pro vrácení platby (M15): kdo zná odkaz z e-mailu, může
// adresu změnit — zákazník se to proto vždy dozví a má čas zasáhnout dřív, než obsluha peníze odešle.
// Adresa jen zkráceně (celou zná ten, kdo ji zadal). Texty v 8 jazycích; kontakt z údajů firmy (app_settings).
// Volá edge crypto-sync (akce refund_addr_notice) — spouští ji SQL _crypto_refund_address přes pg_net.
import { maskAddress } from './address-validate.ts'
import { ASSETS, type AssetCode, isAsset } from './assets.ts'
import { fmtCrypto } from './math.ts'
import { refundUrl } from './links.ts'
import type { MailEnv } from './mail.ts'
import type { CryptoLang } from './texts.ts'

type Texts = {
  subject: (asset: string) => string
  title: (first: boolean) => string
  body: (amount: string, masked: string, byStaff: boolean) => string
  alarm: (contact: string) => string
  change: (url: string) => string
}

export const NOTICE_TEXTS: Record<CryptoLang, Texts> = {
  cs: {
    subject: (a) => `Adresa pro vrácení platby byla nastavena (${a})`,
    title: (f) => (f ? 'Adresa pro vrácení platby je nastavena' : 'Adresa pro vrácení platby byla ZMĚNĚNA'),
    body: (amt, m, s) => `Vrácení <strong>${amt}</strong> pošleme na adresu <strong>${m}</strong> (${s ? 'adresu zadala naše obsluha' : 'adresa byla zadána přes odkaz z našeho e-mailu'}).`,
    alarm: (c) => `Pokud jste adresu nezadali vy nebo s ní nesouhlasíte, ozvěte se nám prosím hned: ${c}. Platbu v blockchainu nejde vzít zpět.`,
    change: (u) => `Do odeslání můžete adresu změnit <a href="${u}">zde</a>.`,
  },
  en: {
    subject: (a) => `Refund address has been set (${a})`,
    title: (f) => (f ? 'Your refund address is set' : 'Your refund address was CHANGED'),
    body: (amt, m, s) => `We will send the refund of <strong>${amt}</strong> to the address <strong>${m}</strong> (${s ? 'entered by our staff' : 'entered via the link from our e-mail'}).`,
    alarm: (c) => `If you did not enter this address or do not agree with it, please contact us right away: ${c}. A blockchain payment cannot be reversed.`,
    change: (u) => `You can change the address <a href="${u}">here</a> until the refund is sent.`,
  },
  de: {
    subject: (a) => `Adresse für die Rückzahlung wurde festgelegt (${a})`,
    title: (f) => (f ? 'Ihre Rückzahlungsadresse ist festgelegt' : 'Ihre Rückzahlungsadresse wurde GEÄNDERT'),
    body: (amt, m, s) => `Die Rückzahlung von <strong>${amt}</strong> senden wir an die Adresse <strong>${m}</strong> (${s ? 'von unserem Team eingegeben' : 'über den Link aus unserer E-Mail eingegeben'}).`,
    alarm: (c) => `Falls Sie diese Adresse nicht eingegeben haben oder nicht einverstanden sind, melden Sie sich bitte sofort: ${c}. Eine Blockchain-Zahlung kann nicht rückgängig gemacht werden.`,
    change: (u) => `Bis zum Versand können Sie die Adresse <a href="${u}">hier</a> ändern.`,
  },
  es: {
    subject: (a) => `Se ha establecido la dirección de reembolso (${a})`,
    title: (f) => (f ? 'Su dirección de reembolso está establecida' : 'Su dirección de reembolso ha sido CAMBIADA'),
    body: (amt, m, s) => `Enviaremos el reembolso de <strong>${amt}</strong> a la dirección <strong>${m}</strong> (${s ? 'introducida por nuestro personal' : 'introducida mediante el enlace de nuestro correo'}).`,
    alarm: (c) => `Si usted no introdujo esta dirección o no está de acuerdo, contáctenos de inmediato: ${c}. Un pago en blockchain no se puede revertir.`,
    change: (u) => `Puede cambiar la dirección <a href="${u}">aquí</a> hasta que se envíe el reembolso.`,
  },
  fr: {
    subject: (a) => `L'adresse de remboursement a été définie (${a})`,
    title: (f) => (f ? 'Votre adresse de remboursement est définie' : 'Votre adresse de remboursement a été MODIFIÉE'),
    body: (amt, m, s) => `Nous enverrons le remboursement de <strong>${amt}</strong> à l'adresse <strong>${m}</strong> (${s ? 'saisie par notre équipe' : 'saisie via le lien de notre e-mail'}).`,
    alarm: (c) => `Si vous n'avez pas saisi cette adresse ou n'êtes pas d'accord, contactez-nous immédiatement : ${c}. Un paiement blockchain est irréversible.`,
    change: (u) => `Vous pouvez modifier l'adresse <a href="${u}">ici</a> jusqu'à l'envoi du remboursement.`,
  },
  nl: {
    subject: (a) => `Adres voor terugbetaling is ingesteld (${a})`,
    title: (f) => (f ? 'Uw terugbetalingsadres is ingesteld' : 'Uw terugbetalingsadres is GEWIJZIGD'),
    body: (amt, m, s) => `We sturen de terugbetaling van <strong>${amt}</strong> naar het adres <strong>${m}</strong> (${s ? 'ingevoerd door onze medewerkers' : 'ingevoerd via de link uit onze e-mail'}).`,
    alarm: (c) => `Heeft u dit adres niet ingevoerd of bent u het er niet mee eens, neem dan direct contact op: ${c}. Een blockchainbetaling kan niet worden teruggedraaid.`,
    change: (u) => `U kunt het adres <a href="${u}">hier</a> wijzigen tot de terugbetaling is verzonden.`,
  },
  pl: {
    subject: (a) => `Adres do zwrotu płatności został ustawiony (${a})`,
    title: (f) => (f ? 'Adres do zwrotu płatności jest ustawiony' : 'Adres do zwrotu płatności został ZMIENIONY'),
    body: (amt, m, s) => `Zwrot <strong>${amt}</strong> wyślemy na adres <strong>${m}</strong> (${s ? 'adres wprowadziła nasza obsługa' : 'adres wprowadzono przez link z naszego e-maila'}).`,
    alarm: (c) => `Jeśli to nie Państwo wprowadzili ten adres lub się z nim nie zgadzają, prosimy o natychmiastowy kontakt: ${c}. Płatności w blockchainie nie da się cofnąć.`,
    change: (u) => `Do momentu wysyłki adres można zmienić <a href="${u}">tutaj</a>.`,
  },
  uk: {
    subject: (a) => `Адресу для повернення платежу встановлено (${a})`,
    title: (f) => (f ? 'Адресу для повернення платежу встановлено' : 'Адресу для повернення платежу ЗМІНЕНО'),
    body: (amt, m, s) => `Повернення <strong>${amt}</strong> ми надішлемо на адресу <strong>${m}</strong> (${s ? 'адресу ввів наш персонал' : 'адресу введено через посилання з нашого листа'}).`,
    alarm: (c) => `Якщо ви не вводили цю адресу або не згодні з нею, негайно зв'яжіться з нами: ${c}. Платіж у блокчейні неможливо скасувати.`,
    change: (u) => `До відправлення адресу можна змінити <a href="${u}">тут</a>.`,
  },
}

export type AddrNotice = {
  lang: CryptoLang; email: string; asset: AssetCode; amountCrypto: string | number; address: string; token: string | null
  first: boolean; byStaff: boolean; contact: string; bookingId?: string | null; orderId?: string | null; env: MailEnv
}

/** Pošle upozornění; nikdy nevyhodí. */
export async function sendRefundAddrNotice(a: AddrNotice): Promise<boolean> {
  if (!a.email || !isAsset(a.asset)) return false
  const t = NOTICE_TEXTS[a.lang] || NOTICE_TEXTS.en, d = ASSETS[a.asset]
  const amt = fmtCrypto(a.amountCrypto, d.decimals, d.symbol, a.lang)
  const p = (s: string, st = 'color:#374151;font-size:14px') => `<p style="margin:0 0 14px;${st}">${s}</p>`
  const html = `<h2 style="margin:0 0 6px;font-size:20px;color:#0f1a14">${t.title(a.first)}</h2>` +
    p(t.body(amt, maskAddress(a.address), a.byStaff)) +
    p(t.alarm(a.contact), 'padding:12px 14px;background:#fef2f2;border-radius:10px;color:#b91c1c;font-weight:700;font-size:13px') +
    (a.token ? p(t.change(refundUrl(a.lang, a.token)), 'color:#6b7280;font-size:12px') : '')
  try {
    const r = await fetch(a.env.url + '/functions/v1/send-email', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + a.env.key, apikey: a.env.key },
      body: JSON.stringify({ to: a.email, language: a.lang, subject: t.subject(d.name), raw_html: html,
        ...(a.orderId ? { order_id: a.orderId } : { booking_id: a.bookingId ?? undefined }) }),
    })
    try { await r.body?.cancel() } catch { /* ignore */ }
    return r.ok
  } catch (e) { console.warn('[crypto-mail] addr notice failed:', (e as Error).message); return false }
}
