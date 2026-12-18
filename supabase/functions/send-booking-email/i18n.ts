// =============================================================================
// i18n modul pro customer comms emaily (send-booking-email, send-cancellation-email, ...)
// =============================================================================
// Pokrývá 7 jazyků: cs, en, de, nl, es, fr, pl
//
// Použití:
//   import { renderEmail, type Lang } from '../_shared/i18n.ts'
//   const { subject, body } = renderEmail('booking_reserved', 'en', vars)
//
// Detekce jazyka v edge fn:
//   - payload.language (přímo poslán)
//   - NEBO RPC detect_customer_language(user_id, booking_id, order_id) → 'cs' default
//
// Velin admin kopie do info@motogo24.cz se vždy renderuje s 'cs' (Etapa 5.2c).
//
// DB override:
//   email_templates.subject_translations + body_translations (jsonb {"en": "..."})
//   pokud existuje pro daný (slug, lang), použije se DB, jinak hardcoded fallback níže.
// =============================================================================

import { renderGateCodesBox } from './branch-gate.ts'
import { docsReasonInfo } from './docs-reason.ts'
// Oprava i3 (2026-11-07): vratka úpravy bez dobropisu → „dokončuje obsluha“ (refund_state 'deferred').
import { modifiedRefundDeferredNote } from './modified-refund.ts'
import { returnMovedNote, swapMovedNote } from './return-moved.ts'

export type Lang = 'cs' | 'en' | 'de' | 'nl' | 'es' | 'fr' | 'pl' | 'uk'
export const SUPPORTED_LANGS: Lang[] = ['cs', 'en', 'de', 'nl', 'es', 'fr', 'pl', 'uk']
export const DEFAULT_LANG: Lang = 'cs'

/**
 * Je vratka kladná? Částka do šablon přichází UŽ NAFORMÁTOVANÁ
 * (`Number(x).toLocaleString('cs-CZ')`), takže od 1 000 Kč obsahuje
 * nezlomitelnou mezeru U+00A0 jako oddělovač tisíců. Prosté
 * `Number("1 000")` proto vrací NaN a `NaN > 0` je false — e-mail pak
 * u KAŽDÉ vratky od 1 000 Kč tvrdil „nárok na vrácení nevzniká".
 */
export function refundIsPositive(v: unknown): boolean {
  if (v === null || v === undefined || v === '') return false
  if (typeof v === 'number') return v > 0
  const n = Number(String(v).replace(/[\s\u00A0\u202F]/g, '').replace(',', '.'))
  return Number.isFinite(n) && n > 0
}

export function normalizeLang(lang: string | null | undefined): Lang {
  if (!lang) return DEFAULT_LANG
  const l = lang.toLowerCase().trim().slice(0, 2)
  return (SUPPORTED_LANGS as string[]).includes(l) ? (l as Lang) : DEFAULT_LANG
}

// Vars: substituce v subject + body, formát {{key}}
export type Vars = Record<string, string>

export function substitute(template: string, vars: Vars): string {
  if (!template) return ''
  let out = template
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{{${k}}}`, v ?? '')
  }
  return out.replace(/\{\{[^}]+\}\}/g, '')
}

// =============================================================================
// SHARED HTML SNIPPETS (per-language) — používané ve více šablonách
// =============================================================================

// "Tým MotoGo24" / "MOTO GO 24 Team" / atd. — signature
const SIGN: Record<Lang, string> = {
  cs: 'Tým MotoGo24',
  en: 'MOTO GO 24 Team',
  de: 'Ihr MOTO GO 24 Team',
  nl: 'MOTO GO 24 Team',
  es: 'Equipo MOTO GO 24',
  fr: 'Équipe MOTO GO 24',
  pl: 'Zespół MOTO GO 24',
  uk: 'Команда MOTO GO 24',
}
const HELLO: Record<Lang, string> = {
  cs: 'Dobrý den,',
  en: 'Hello,',
  de: 'Guten Tag,',
  nl: 'Goedendag,',
  es: 'Hola,',
  fr: 'Bonjour,',
  pl: 'Dzień dobry,',
  uk: 'Доброго дня,',
}

// =============================================================================
// PER-TEMPLATE PER-LANG SUBJECTS
// =============================================================================

type SubjectFn = (v: Vars) => string

const SUBJECTS: Record<string, Record<Lang, SubjectFn>> = {
  booking_reserved: {
    cs: v => `Vaše rezervace č. ${v.booking_number} motocyklu u MotoGo24 je potvrzena`,
    en: v => `Your motorcycle booking #${v.booking_number} at MOTO GO 24 is confirmed`,
    de: v => `Ihre Motorradbuchung Nr. ${v.booking_number} bei MOTO GO 24 ist bestätigt`,
    nl: v => `Je motorboeking nr. ${v.booking_number} bij MOTO GO 24 is bevestigd`,
    es: v => `Tu reserva de moto nº ${v.booking_number} en MOTO GO 24 está confirmada`,
    fr: v => `Votre réservation moto n° ${v.booking_number} chez MOTO GO 24 est confirmée`,
    pl: v => `Twoja rezerwacja motocykla nr ${v.booking_number} w MOTO GO 24 została potwierdzona`,
    uk: v => `Ваше бронювання мотоцикла № ${v.booking_number} у MOTO GO 24 підтверджено`,
  },
  booking_completed: {
    cs: () => 'Děkujeme za využití služeb MotoGo24',
    en: () => 'Thank you for choosing MOTO GO 24',
    de: () => 'Vielen Dank, dass Sie MOTO GO 24 gewählt haben',
    nl: () => 'Bedankt voor je keuze voor MOTO GO 24',
    es: () => 'Gracias por elegir MOTO GO 24',
    fr: () => 'Merci d\'avoir choisi MOTO GO 24',
    pl: () => 'Dziękujemy za wybór MOTO GO 24',
    uk: () => 'Дякуємо, що обрали MOTO GO 24',
  },
  booking_modified: {
    cs: v => {
      const pd = Number((v.price_difference || '0').toString().replace(/\s/g, '').replace(',', '.')) || 0
      if (pd > 0) return `Úprava rezervace č. ${v.booking_number} — doplatek ${v.price_difference} Kč — MOTO GO 24`
      if (pd < 0) return `Úprava rezervace č. ${v.booking_number} — vrácení platby — MOTO GO 24`
      return `Změna rezervace č. ${v.booking_number} — MOTO GO 24`
    },
    en: v => {
      const pd = Number((v.price_difference || '0').toString().replace(/\s/g, '').replace(',', '.')) || 0
      if (pd > 0) return `Booking #${v.booking_number} updated — additional payment ${v.price_difference} CZK — MOTO GO 24`
      if (pd < 0) return `Booking #${v.booking_number} updated — refund issued — MOTO GO 24`
      return `Booking #${v.booking_number} changed — MOTO GO 24`
    },
    de: v => {
      const pd = Number((v.price_difference || '0').toString().replace(/\s/g, '').replace(',', '.')) || 0
      if (pd > 0) return `Buchung Nr. ${v.booking_number} geändert — Nachzahlung ${v.price_difference} CZK — MOTO GO 24`
      if (pd < 0) return `Buchung Nr. ${v.booking_number} geändert — Rückerstattung — MOTO GO 24`
      return `Buchung Nr. ${v.booking_number} aktualisiert — MOTO GO 24`
    },
    nl: v => {
      const pd = Number((v.price_difference || '0').toString().replace(/\s/g, '').replace(',', '.')) || 0
      if (pd > 0) return `Boeking nr. ${v.booking_number} aangepast — bijbetaling ${v.price_difference} CZK — MOTO GO 24`
      if (pd < 0) return `Boeking nr. ${v.booking_number} aangepast — terugbetaling — MOTO GO 24`
      return `Boeking nr. ${v.booking_number} gewijzigd — MOTO GO 24`
    },
    es: v => {
      const pd = Number((v.price_difference || '0').toString().replace(/\s/g, '').replace(',', '.')) || 0
      if (pd > 0) return `Reserva nº ${v.booking_number} modificada — pago adicional ${v.price_difference} CZK — MOTO GO 24`
      if (pd < 0) return `Reserva nº ${v.booking_number} modificada — reembolso emitido — MOTO GO 24`
      return `Reserva nº ${v.booking_number} cambiada — MOTO GO 24`
    },
    fr: v => {
      const pd = Number((v.price_difference || '0').toString().replace(/\s/g, '').replace(',', '.')) || 0
      if (pd > 0) return `Réservation n° ${v.booking_number} modifiée — supplément ${v.price_difference} CZK — MOTO GO 24`
      if (pd < 0) return `Réservation n° ${v.booking_number} modifiée — remboursement émis — MOTO GO 24`
      return `Réservation n° ${v.booking_number} modifiée — MOTO GO 24`
    },
    pl: v => {
      const pd = Number((v.price_difference || '0').toString().replace(/\s/g, '').replace(',', '.')) || 0
      if (pd > 0) return `Rezerwacja nr ${v.booking_number} zmieniona — dopłata ${v.price_difference} CZK — MOTO GO 24`
      if (pd < 0) return `Rezerwacja nr ${v.booking_number} zmieniona — zwrot — MOTO GO 24`
      return `Rezerwacja nr ${v.booking_number} zmieniona — MOTO GO 24`
    },
    uk: v => {
      const pd = Number((v.price_difference || '0').toString().replace(/\s/g, '').replace(',', '.')) || 0
      if (pd > 0) return `Бронювання № ${v.booking_number} змінено — доплата ${v.price_difference} CZK — MOTO GO 24`
      if (pd < 0) return `Бронювання № ${v.booking_number} змінено — оформлено повернення — MOTO GO 24`
      return `Бронювання № ${v.booking_number} змінено — MOTO GO 24`
    },
  },
  booking_cancelled: {
    cs: v => `Vaše rezervace č. ${v.booking_number} motocyklu u MotoGo24 byla úspěšně stornována`,
    en: v => `Your motorcycle booking #${v.booking_number} at MOTO GO 24 has been cancelled`,
    de: v => `Ihre Motorradbuchung Nr. ${v.booking_number} bei MOTO GO 24 wurde storniert`,
    nl: v => `Je motorboeking nr. ${v.booking_number} bij MOTO GO 24 is geannuleerd`,
    es: v => `Tu reserva de moto nº ${v.booking_number} en MOTO GO 24 ha sido cancelada`,
    fr: v => `Votre réservation moto n° ${v.booking_number} chez MOTO GO 24 a été annulée`,
    pl: v => `Twoja rezerwacja motocykla nr ${v.booking_number} w MOTO GO 24 została anulowana`,
    uk: v => `Ваше бронювання мотоцикла № ${v.booking_number} у MOTO GO 24 скасовано`,
  },
  booking_abandoned: {
    cs: v => `Dokončete svou rezervaci č. ${v.booking_number} motocyklu u MotoGo24`,
    en: v => `Finish your motorcycle booking #${v.booking_number} at MOTO GO 24`,
    de: v => `Schließen Sie Ihre Motorradbuchung Nr. ${v.booking_number} bei MOTO GO 24 ab`,
    nl: v => `Maak je motorboeking nr. ${v.booking_number} bij MOTO GO 24 af`,
    es: v => `Finaliza tu reserva de moto nº ${v.booking_number} en MOTO GO 24`,
    fr: v => `Finalisez votre réservation moto n° ${v.booking_number} chez MOTO GO 24`,
    pl: v => `Dokończ swoją rezerwację motocykla nr ${v.booking_number} w MOTO GO 24`,
    uk: v => `Завершіть бронювання мотоцикла № ${v.booking_number} у MOTO GO 24`,
  },
  booking_abandoned_full: {
    cs: v => `Dokončete rezervaci č. ${v.booking_number} — chybí platba a doklady`,
    en: v => `Finish booking #${v.booking_number} — payment & documents pending`,
    de: v => `Buchung Nr. ${v.booking_number} abschließen — Zahlung & Dokumente fehlen`,
    nl: v => `Boeking nr. ${v.booking_number} afmaken — betaling & documenten ontbreken`,
    es: v => `Finaliza la reserva nº ${v.booking_number} — falta pago y documentos`,
    fr: v => `Terminez la réservation n° ${v.booking_number} — paiement et documents manquants`,
    pl: v => `Dokończ rezerwację nr ${v.booking_number} — brak płatności i dokumentów`,
    uk: v => `Завершіть бронювання № ${v.booking_number} — бракує оплати та документів`,
  },
  booking_missing_docs: {
    cs: v => `Nahrajte doklady k rezervaci č. ${v.booking_number} — MotoGo24`,
    en: v => `Upload documents for booking #${v.booking_number} — MOTO GO 24`,
    de: v => `Dokumente zur Buchung Nr. ${v.booking_number} hochladen — MOTO GO 24`,
    nl: v => `Upload documenten voor boeking nr. ${v.booking_number} — MOTO GO 24`,
    es: v => `Sube los documentos para la reserva nº ${v.booking_number} — MOTO GO 24`,
    fr: v => `Téléchargez vos documents pour la réservation n° ${v.booking_number} — MOTO GO 24`,
    pl: v => `Prześlij dokumenty do rezerwacji nr ${v.booking_number} — MOTO GO 24`,
    uk: v => `Надішліть документи до бронювання № ${v.booking_number} — MOTO GO 24`,
  },
  invoice_payment_receipt: {
    cs: v => `Platba přijata — rezervace č. ${v.booking_number}, nahrajte doklady — MotoGo24`,
    en: v => `Payment received — booking #${v.booking_number}, please upload your documents — MOTO GO 24`,
    de: v => `Zahlung erhalten — Buchung Nr. ${v.booking_number}, bitte Dokumente hochladen — MOTO GO 24`,
    nl: v => `Betaling ontvangen — boeking nr. ${v.booking_number}, upload je documenten — MOTO GO 24`,
    es: v => `Pago recibido — reserva nº ${v.booking_number}, sube tus documentos — MOTO GO 24`,
    fr: v => `Paiement reçu — réservation n° ${v.booking_number}, téléchargez vos documents — MOTO GO 24`,
    pl: v => `Płatność otrzymana — rezerwacja nr ${v.booking_number}, prześlij dokumenty — MOTO GO 24`,
    uk: v => `Оплату отримано — бронювання № ${v.booking_number}, завантажте документи — MOTO GO 24`,
  },
  voucher_purchased: {
    cs: () => 'Váš dárkový poukaz od MotoGo24',
    en: () => 'Your gift voucher from MOTO GO 24',
    de: () => 'Ihr Geschenkgutschein von MOTO GO 24',
    nl: () => 'Je cadeaubon van MOTO GO 24',
    es: () => 'Tu cheque regalo de MOTO GO 24',
    fr: () => 'Votre bon cadeau MOTO GO 24',
    pl: () => 'Twój voucher prezentowy od MOTO GO 24',
    uk: () => 'Ваш подарунковий сертифікат від MOTO GO 24',
  },
  sos_incident: {
    cs: () => 'SOS — MotoGo24 je na cestě',
    en: () => 'SOS — MOTO GO 24 is on the way',
    de: () => 'SOS — MOTO GO 24 ist unterwegs',
    nl: () => 'SOS — MOTO GO 24 is onderweg',
    es: () => 'SOS — MOTO GO 24 está en camino',
    fr: () => 'SOS — MOTO GO 24 arrive',
    pl: () => 'SOS — MOTO GO 24 już jedzie',
    uk: () => 'SOS — MOTO GO 24 вже їде',
  },
  door_codes: {
    cs: v => `Přístupové kódy k pobočce — rezervace č. ${v.booking_number}`,
    en: v => `Branch access codes — booking #${v.booking_number}`,
    de: v => `Filial-Zugangscodes — Buchung Nr. ${v.booking_number}`,
    nl: v => `Toegangscodes filiaal — boeking nr. ${v.booking_number}`,
    es: v => `Códigos de acceso de sucursal — reserva nº ${v.booking_number}`,
    fr: v => `Codes d'accès succursale — réservation n° ${v.booking_number}`,
    pl: v => `Kody dostępu do oddziału — rezerwacja nr ${v.booking_number}`,
    uk: v => `Коди доступу до філії — бронювання № ${v.booking_number}`,
  },
  shop_order_confirmed: {
    cs: v => `Objednávka č. ${v.order_number} přijata — MOTO GO 24`,
    en: v => `Order #${v.order_number} received — MOTO GO 24`,
    de: v => `Bestellung Nr. ${v.order_number} eingegangen — MOTO GO 24`,
    nl: v => `Bestelling nr. ${v.order_number} ontvangen — MOTO GO 24`,
    es: v => `Pedido nº ${v.order_number} recibido — MOTO GO 24`,
    fr: v => `Commande n° ${v.order_number} reçue — MOTO GO 24`,
    pl: v => `Zamówienie nr ${v.order_number} przyjęte — MOTO GO 24`,
    uk: v => `Замовлення № ${v.order_number} прийнято — MOTO GO 24`,
  },
  shop_order_shipped: {
    cs: v => `Objednávka č. ${v.order_number} odeslána — MOTO GO 24`,
    en: v => `Order #${v.order_number} shipped — MOTO GO 24`,
    de: v => `Bestellung Nr. ${v.order_number} versandt — MOTO GO 24`,
    nl: v => `Bestelling nr. ${v.order_number} verzonden — MOTO GO 24`,
    es: v => `Pedido nº ${v.order_number} enviado — MOTO GO 24`,
    fr: v => `Commande n° ${v.order_number} expédiée — MOTO GO 24`,
    pl: v => `Zamówienie nr ${v.order_number} wysłane — MOTO GO 24`,
    uk: v => `Замовлення № ${v.order_number} відправлено — MOTO GO 24`,
  },
}

// =============================================================================
// PER-TEMPLATE PER-LANG BODY HTML
// =============================================================================
// Helpery pro tabulku diff v booking_modified (per-jazyk popisky sloupců)

const DIFF_LABELS: Record<Lang, { uda: string; old: string; new: string; moto: string; from: string; to: string; pickup: string; ret: string; total: string }> = {
  cs: { uda: 'Údaj',     old: 'Původní',   new: 'Nové',     moto: 'Motorka',     from: 'Začátek',  to: 'Konec',  pickup: 'Místo převzetí', ret: 'Místo vrácení',   total: 'Celková cena' },
  en: { uda: 'Field',    old: 'Original',  new: 'New',      moto: 'Motorcycle',  from: 'Start',    to: 'End',    pickup: 'Pickup',         ret: 'Return',           total: 'Total price'  },
  de: { uda: 'Feld',     old: 'Original',  new: 'Neu',      moto: 'Motorrad',    from: 'Beginn',   to: 'Ende',   pickup: 'Abholort',       ret: 'Rückgabeort',      total: 'Gesamtpreis'  },
  nl: { uda: 'Veld',     old: 'Origineel', new: 'Nieuw',    moto: 'Motorfiets',  from: 'Begin',    to: 'Einde',  pickup: 'Ophaalpunt',     ret: 'Retourpunt',       total: 'Totaalprijs'  },
  es: { uda: 'Campo',    old: 'Original',  new: 'Nuevo',    moto: 'Motocicleta', from: 'Inicio',   to: 'Fin',    pickup: 'Recogida',       ret: 'Devolución',       total: 'Precio total' },
  fr: { uda: 'Champ',    old: 'Original',  new: 'Nouveau',  moto: 'Moto',        from: 'Début',    to: 'Fin',    pickup: 'Retrait',        ret: 'Retour',           total: 'Prix total'   },
  pl: { uda: 'Pole',     old: 'Pierwotne', new: 'Nowe',     moto: 'Motocykl',    from: 'Początek', to: 'Koniec', pickup: 'Odbiór',         ret: 'Zwrot',            total: 'Cena całkowita' },
  uk: { uda: 'Поле',     old: 'Було',      new: 'Стало',    moto: 'Мотоцикл',    from: 'Початок',  to: 'Кінець', pickup: 'Отримання',      ret: 'Повернення',       total: 'Загальна ціна' },
}

// =============================================================================
// Door codes / docs-required block (rendered into vars.door_codes_block)
// =============================================================================
// Vykresluje se v indexu (send-booking-email/index.ts). Když má rezervace
// uvolněné přístupové kódy → renderDoorCodesReleasedBlock. Když má ale kódy
// zadržené (chybí doklady) nebo žádné kódy ještě neexistují, ale rezervace je
// reserved/active a check_booking_docs_status hlásí chybějící doklady →
// renderDocsRequiredBlock vrátí výzvu k nahrání + zmínku o osobním ověření.
// Šablony (booking_reserved atd.) zůstávají netknuté — pouze placeholder
// `${v.door_codes_block || ''}` dostává nový obsah.

// „gear" = kód ŠATNY (dostane ho jen rezervace, která má v šatně co vyzvednout —
// vlastní výbava bez doplňků kód šatny nemá; řádek se pak vůbec nevykreslí a
// patička je v jednotném čísle `validOne` — jako in-app zpráva door_codes_moto_only).
const DOOR_CODES_BLOCK_LABELS: Record<Lang, { title: string; moto: string; gear: string; valid: string; validOne: string }> = {
  cs: { title: 'Přístupové kódy k pobočce',     moto: 'Kód k motorce',         gear: 'Kód šatny',              valid: 'Kódy jsou platné po dobu trvání pronájmu.',      validOne: 'Kód je platný po dobu trvání pronájmu.' },
  en: { title: 'Branch access codes',            moto: 'Motorcycle code',       gear: 'Locker room code',       valid: 'Codes are valid for the rental period.',         validOne: 'The code is valid for the rental period.' },
  de: { title: 'Filial-Zugangscodes',            moto: 'Code zum Motorrad',     gear: 'Code zur Umkleide',      valid: 'Die Codes gelten für die Dauer der Buchung.',    validOne: 'Der Code gilt für die Dauer der Buchung.' },
  nl: { title: 'Toegangscodes filiaal',          moto: 'Motorcode',             gear: 'Kleedkamercode',         valid: 'De codes zijn geldig tijdens de huurperiode.',   validOne: 'De code is geldig tijdens de huurperiode.' },
  es: { title: 'Códigos de acceso de sucursal',  moto: 'Código de la moto',     gear: 'Código del vestuario',   valid: 'Los códigos son válidos durante el alquiler.',   validOne: 'El código es válido durante el alquiler.' },
  fr: { title: 'Codes d\'accès succursale',      moto: 'Code de la moto',       gear: 'Code du vestiaire',      valid: 'Les codes sont valables pendant la location.',   validOne: 'Le code est valable pendant la location.' },
  pl: { title: 'Kody dostępu do oddziału',       moto: 'Kod do motocykla',      gear: 'Kod do szatni',          valid: 'Kody są ważne przez czas trwania wypożyczenia.', validOne: 'Kod jest ważny przez czas trwania wypożyczenia.' },
  uk: { title: 'Коди доступу до філії',          moto: 'Код до мотоцикла',      gear: 'Код до роздягальні',     valid: 'Коди дійсні протягом усього строку оренди.',      validOne: 'Код дійсний протягом усього строку оренди.' },
}

// Výdej až od 12:00 (2026-10-01h): rezervace se slevou za vyzvednutí od 12:00
// na samoobslužné pobočce — kódy platí až od 12:00 dne začátku (`_kiosk_release_at`).
// {datum} = den začátku (Praha) ve formátu jazyka.
const DOOR_CODES_RELEASE_NOTE: Record<Lang, string> = {
  cs: 'Rezervace má slevu za vyzvednutí od 12:00 — kódy na pobočce začnou platit {datum} ve 12:00. Potřebujete motorku dřív? Upravte čas vyzvednutí v rezervaci (sleva zanikne, rozdíl doplatíte).',
  en: 'Your booking has the discount for pickup from 12:00 — the codes at the branch will start working on {datum} at 12:00. Need the motorcycle earlier? Change the pickup time in your booking (the discount will be cancelled and you will pay the difference).',
  de: 'Ihre Buchung hat den Rabatt für die Abholung ab 12:00 Uhr — die Codes an der Filiale gelten ab {datum} um 12:00 Uhr. Brauchen Sie das Motorrad früher? Ändern Sie die Abholzeit in Ihrer Buchung (der Rabatt entfällt, die Differenz zahlen Sie nach).',
  nl: 'Uw reservering heeft de korting voor ophalen vanaf 12:00 — de codes bij het filiaal gaan op {datum} om 12:00 werken. Heeft u de motor eerder nodig? Wijzig de ophaaltijd in uw reservering (de korting vervalt, u betaalt het verschil bij).',
  es: 'Su reserva tiene el descuento por recogida a partir de las 12:00: los códigos de la sucursal empezarán a funcionar el {datum} a las 12:00. ¿Necesita la moto antes? Cambie la hora de recogida en su reserva (el descuento se anulará y pagará la diferencia).',
  fr: 'Votre réservation bénéficie de la remise pour un retrait à partir de 12:00 — les codes de la succursale fonctionneront à partir du {datum} à 12:00. Besoin de la moto plus tôt ? Modifiez l\'heure de retrait dans votre réservation (la remise sera annulée et vous paierez la différence).',
  pl: 'Rezerwacja ma zniżkę za odbiór od 12:00 — kody w oddziale zaczną działać {datum} o 12:00. Potrzebujesz motocykl wcześniej? Zmień godzinę odbioru w rezerwacji (zniżka przepadnie, dopłacisz różnicę).',
  uk: 'Бронювання має знижку за отримання від 12:00 — коди у філії почнуть діяти {datum} о 12:00. Потрібен мотоцикл раніше? Змініть час отримання в бронюванні (знижка скасується, різницю доплатите).',
}
const DATE_LOCALE: Record<Lang, string> = { cs: 'cs-CZ', en: 'en-GB', de: 'de-DE', nl: 'nl-NL', es: 'es-ES', fr: 'fr-FR', pl: 'pl-PL', uk: 'uk-UA' }

/** Věta „kódy začnou platit {datum} ve 12:00“ pro rezervaci se slevou za vyzvednutí od 12:00 ('' bez releaseAt). */
export function doorCodesReleaseNote(lang: Lang, releaseAt: string | null | undefined): string {
  const d = releaseAt ? new Date(releaseAt) : null
  if (!d || Number.isNaN(d.getTime())) return ''
  let datum = ''
  try {
    datum = new Intl.DateTimeFormat(DATE_LOCALE[lang] || 'cs-CZ', { timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', year: 'numeric' }).format(d)
  } catch { datum = d.toISOString().slice(0, 10) }
  return (DOOR_CODES_RELEASE_NOTE[lang] || DOOR_CODES_RELEASE_NOTE.cs).replace('{datum}', datum)
}

// Pobočka s bránou (Velké Němčice, 2026-10-04): `gate` = kód schránky s klíčem od
// brány → pořadí brána → šatna (dveře č. `lockerDoor`) → motorka (branch-gate.ts).
// Bez `gate` výstup 1:1 jako dřív.
export function renderDoorCodesReleasedBlock(lang: Lang, moto: string, gear: string, releaseAt: string | null = null, gate = '', lockerDoor: number | null = null): string {
  const t = DOOR_CODES_BLOCK_LABELS[lang] || DOOR_CODES_BLOCK_LABELS.cs
  const line = (label: string, code: string) =>
    `<p style="margin:4px 0;font-size:14px;font-weight:700;font-family:'Courier New',monospace;color:#0c4a6e">${label}: <span style="font-size:18px;letter-spacing:3px;color:#0369a1">${code}</span></p>`
  const note = doorCodesReleaseNote(lang, releaseAt)
  if (gate) return renderGateCodesBox(lang, t, line, note, gate, gear, moto, lockerDoor)
  return `
<div style="background:#e0f2fe;border-radius:12px;padding:16px 20px;margin:20px 0;border:1px solid #7dd3fc">
  <h3 style="margin:0 0 12px 0;color:#0c4a6e;font-size:15px">${t.title}</h3>
  ${line(t.moto, moto || '—')}${gear ? `
  ${line(t.gear, gear)}` : ''}
  <p style="margin:8px 0 0 0;font-size:12px;color:#075985">${gear ? t.valid : t.validOne}</p>${note ? `
  <p style="margin:8px 0 0 0;font-size:13px;font-weight:600;color:#92400e">${note}</p>` : ''}
</div>`
}

const DOCS_REQUIRED_BLOCK_LABELS: Record<Lang, { title: string; intro: string; cta: string; inPerson: string }> = {
  cs: {
    title:    'Doklady ještě chybí — přístupové kódy zatím nemůžeme vydat',
    intro:    'Pro automatické zaslání přístupových kódů k pobočce potřebujeme platný občanský průkaz – líc i rub (nebo cestovní pas) a řidičský průkaz – líc i rub. Sken přes mobil zabere přibližně 30 vteřin.',
    cta:      'Nahrát doklady',
    inPerson: 'Na samoobslužné pobočce je nahrání dokladů předem nezbytné — bez jejich ověření kódy nevydáme a na pobočku se nedostanete. Na obslužné pobočce vás o nahrání také žádáme; pokud doklady nenahrajete, zkontrolujeme je při převzetí na místě.',
  },
  en: {
    title:    'Documents are still missing — we can\'t release access codes yet',
    intro:    'To automatically issue your branch access codes, we need a valid ID card – front and back (or a passport) and a driver\'s license – front and back. Scanning via your phone takes about 30 seconds.',
    cta:      'Upload documents',
    inPerson: 'At the self-service branch, uploading the documents in advance is essential — without verification we will not issue the codes and you will not be able to get into the branch. At the staffed branch we also ask you to upload them; if you don\'t upload the documents, we will check them at handover on site.',
  },
  de: {
    title:    'Dokumente fehlen noch — Zugangscodes können wir noch nicht freigeben',
    intro:    'Für die automatische Zustellung der Filial-Zugangscodes benötigen wir einen gültigen Personalausweis – Vorder- und Rückseite (oder Reisepass) und einen Führerschein – Vorder- und Rückseite. Der Handy-Scan dauert ca. 30 Sekunden.',
    cta:      'Dokumente hochladen',
    inPerson: 'In der Selbstbedienungsfiliale ist das vorherige Hochladen der Dokumente unbedingt erforderlich — ohne deren Prüfung geben wir keine Codes aus und Sie erhalten keinen Zutritt zur Filiale. In der bedienten Filiale bitten wir Sie ebenfalls um das Hochladen; falls Sie die Dokumente nicht hochladen, prüfen wir sie bei der Übergabe vor Ort.',
  },
  nl: {
    title:    'Documenten ontbreken nog — toegangscodes kunnen nog niet worden vrijgegeven',
    intro:    'Voor het automatisch versturen van de toegangscodes voor het filiaal hebben we een geldig identiteitsbewijs – voor- en achterkant (of paspoort) en een rijbewijs – voor- en achterkant nodig. De scan via je mobiel duurt ongeveer 30 seconden.',
    cta:      'Documenten uploaden',
    inPerson: 'Bij de zelfbedieningsvestiging is het vooraf uploaden van de documenten noodzakelijk — zonder controle geven we geen codes uit en kom je de vestiging niet binnen. Bij de bemande vestiging vragen we je ook om ze te uploaden; upload je de documenten niet, dan controleren we ze bij de overdracht ter plaatse.',
  },
  es: {
    title:    'Faltan los documentos — todavía no podemos emitir los códigos de acceso',
    intro:    'Para enviarte automáticamente los códigos de acceso a la sucursal, necesitamos un documento de identidad válido – anverso y reverso (o pasaporte) y un permiso de conducir – anverso y reverso. Escanearlos con el móvil tarda unos 30 segundos.',
    cta:      'Subir documentos',
    inPerson: 'En la sucursal de autoservicio subir los documentos por adelantado es imprescindible — sin su verificación no emitiremos los códigos y no podrás entrar en la sucursal. En la sucursal con personal también te pedimos que los subas; si no subes los documentos, los comprobaremos en el lugar en el momento de la entrega.',
  },
  fr: {
    title:    'Documents encore manquants — nous ne pouvons pas encore délivrer les codes d\'accès',
    intro:    'Pour envoyer automatiquement les codes d\'accès à la succursale, nous avons besoin d\'une pièce d\'identité valide – recto et verso (ou passeport) et d\'un permis de conduire – recto et verso. Le scan depuis votre téléphone prend environ 30 secondes.',
    cta:      'Téléverser les documents',
    inPerson: 'À l\'agence en libre-service, le téléversement préalable des documents est indispensable — sans leur vérification, nous ne délivrerons pas les codes et vous ne pourrez pas entrer dans l\'agence. À l\'agence avec personnel, nous vous demandons également de les téléverser ; si vous ne téléversez pas les documents, nous les vérifierons sur place lors de la remise.',
  },
  pl: {
    title:    'Brakuje jeszcze dokumentów — nie możemy jeszcze wydać kodów dostępu',
    intro:    'Aby automatycznie wysłać kody dostępu do oddziału, potrzebujemy ważnego dowodu osobistego – przód i tył (lub paszportu) oraz prawa jazdy – przód i tył. Skan przez telefon zajmuje około 30 sekund.',
    cta:      'Prześlij dokumenty',
    inPerson: 'W oddziale samoobsługowym przesłanie dokumentów z wyprzedzeniem jest niezbędne — bez ich weryfikacji nie wydamy kodów i nie dostaniesz się do oddziału. W oddziale z obsługą również prosimy o przesłanie dokumentów; jeśli ich nie prześlesz, sprawdzimy je przy odbiorze na miejscu.',
  },
  uk: {
    title:    'Ще бракує документів — поки не можемо видати коди доступу',
    intro:    'Щоб автоматично надіслати коди доступу до філії, нам потрібен чинний документ, що посвідчує особу, – лицьовий і зворотний бік (або паспорт) і посвідчення водія – лицьовий і зворотний бік. Сканування телефоном займає близько 30 секунд.',
    cta:      'Надіслати документи',
    inPerson: 'У філії самообслуговування завантажити документи заздалегідь необхідно — без їх перевірки ми не видамо коди, і ви не потрапите до філії. У філії з персоналом ми також просимо завантажити документи; якщо ви їх не завантажите, ми перевіримо їх під час видачі на місці.',
  },
}

// `reason` (C11, 2026-10-10) = konkrétní důvod zadržení (docs-reason.ts): řádek
// „Důvod: …“; věk / skupina ŘP / propadlý ŘP navíc kontakt s telefonem a — když
// jiný důvod není — jiný nadpis a tlačítko „Zkontrolovat doklady“. Bez reason
// výstup 1:1 jako dřív.
export function renderDocsRequiredBlock(lang: Lang, docsUrl: string, reason = ''): string {
  const t = DOCS_REQUIRED_BLOCK_LABELS[lang] || DOCS_REQUIRED_BLOCK_LABELS.cs
  const r = docsReasonInfo(lang, reason)
  const onlyBlocker = r.blocker && !r.docs
  const p = (m: string, size: number, txt: string) =>
    `<p style="margin:${m};font-size:${size}px;color:#7c2d12;line-height:1.5">${txt}</p>`
  const cta = docsUrl
    ? `<div style="text-align:center;margin:14px 0 4px"><a href="${docsUrl}" style="display:inline-block;background:#74FB71;color:#1a2e22;padding:12px 24px;border-radius:25px;text-decoration:none;font-weight:800;font-size:14px">${onlyBlocker ? r.ctaCheck : t.cta}</a></div>`
    : ''
  return `
<div style="background:#fff7ed;border-radius:12px;padding:16px 20px;margin:20px 0;border:1px solid #fdba74">
  <h3 style="margin:0 0 8px 0;color:#9a3412;font-size:15px">${onlyBlocker ? r.title : t.title}</h3>${r.line ? `
  ${p('6px 0', 13, `<strong>${r.label}:</strong> ${r.line}`)}` : ''}${onlyBlocker ? '' : `
  ${p('6px 0', 13, t.intro)}`}${r.blocker ? `
  ${p('6px 0', 13, r.alt)}` : ''}${cta}${onlyBlocker ? '' : `
  ${p('10px 0 0 0', 12, t.inPerson)}`}
</div>`
}

function renderDiffRow(label: string, oldVal: string, newVal: string): string {
  if (!oldVal && !newVal) return ''
  const changed = !!oldVal && !!newVal && oldVal !== newVal
  return `<tr>
    <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#6b7280;font-size:12px">${label}</td>
    <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:${changed ? '#9ca3af' : '#0f1a14'};${changed ? 'text-decoration:line-through' : ''};font-size:13px">${oldVal || '—'}</td>
    <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:${changed ? '#16a34a' : '#0f1a14'};font-weight:${changed ? '700' : '400'};font-size:13px">${newVal || '—'}</td>
  </tr>`
}

// Blok „Upravit / zrušit rezervaci“ v potvrzení rezervace (booking_reserved) — všechny jazyky.
// Odkaz na motogo24.cz přepíše index.ts (localizeBodyLinks) pro cizí jazyky na motogo24.com.
const MANAGE_BOOKING: Record<Lang, { title: string; text: string; cta: string }> = {
  cs: { title: 'Potřebujete změnit termín, motorku nebo místo přistavení?', text: 'Rezervaci si můžete kdykoliv upravit nebo zrušit on-line — výpočet doplatku/refundu uvidíte hned.', cta: 'Upravit / zrušit rezervaci →' },
  en: { title: 'Need to change the dates, the motorcycle or the delivery place?', text: 'You can change or cancel your booking online at any time — you will see any extra payment or refund straight away.', cta: 'Change / cancel booking →' },
  de: { title: 'Möchten Sie Termin, Motorrad oder Lieferort ändern?', text: 'Sie können Ihre Buchung jederzeit online ändern oder stornieren — eine Nachzahlung bzw. Erstattung sehen Sie sofort.', cta: 'Buchung ändern / stornieren →' },
  nl: { title: 'Wil je de datum, de motor of de afleverplek wijzigen?', text: 'Je kunt je boeking op elk moment online wijzigen of annuleren — een bijbetaling of terugbetaling zie je meteen.', cta: 'Boeking wijzigen / annuleren →' },
  es: { title: '¿Necesitas cambiar las fechas, la moto o el lugar de entrega?', text: 'Puedes modificar o cancelar tu reserva online en cualquier momento; verás al instante el pago adicional o el reembolso.', cta: 'Modificar / cancelar reserva →' },
  fr: { title: 'Besoin de changer les dates, la moto ou le lieu de livraison ?', text: 'Vous pouvez modifier ou annuler votre réservation en ligne à tout moment — le supplément ou le remboursement s\'affiche immédiatement.', cta: 'Modifier / annuler la réservation →' },
  pl: { title: 'Chcesz zmienić termin, motocykl lub miejsce podstawienia?', text: 'Rezerwację możesz w każdej chwili zmienić lub anulować online — dopłatę lub zwrot zobaczysz od razu.', cta: 'Zmień / anuluj rezerwację →' },
  uk: { title: 'Потрібно змінити дати, мотоцикл або місце доставки?', text: 'Бронювання можна будь-коли змінити або скасувати онлайн — доплату чи повернення коштів побачите одразу.', cta: 'Змінити / скасувати бронювання →' },
}
function manageBookingBlock(lang: Lang, v: Vars): string {
  const t = MANAGE_BOOKING[lang]
  return `<div style="background:#f0faf5;border:1px solid #d4e8e0;border-left:4px solid #74fb71;border-radius:8px;padding:14px 16px;margin:18px 0">
<p style="margin:0 0 8px;font-weight:700;color:#0d6e0d">${t.title}</p>
<p style="margin:0 0 10px;font-size:13px;color:#1a2e22">${t.text}</p>
<a href="https://motogo24.cz/upravit-rezervaci?id=${v.booking_id || ''}" style="display:inline-block;background:#74FB71;color:#0b0b0b;font-weight:700;text-decoration:none;padding:10px 22px;border-radius:22px;font-size:13px">${t.cta}</a>
</div>
`
}

const BODIES: Record<string, Record<Lang, (v: Vars) => string>> = {
  // -------- booking_reserved --------
  booking_reserved: {
    cs: v => `<p>${HELLO.cs}</p>
<p>děkujeme za vaši důvěru a za rezervaci č. <strong>${v.booking_number}</strong> motocyklu u MotoGo24.</p>
<p>Vaše rezervace byla úspěšně přijata a uhrazena.</p>
<p>Kompletní přehled rezervovaných služeb a výbavy naleznete v přiložené Nájemní smlouvě a zálohové faktuře.</p>
${v.door_codes_block || ''}
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Informace k převzetí motocyklu</h3>
<p>Prosíme, pro bezproblémové převzetí si připravte:</p>
<ul><li>platný doklad totožnosti (který jste uvedli v rezervačním formuláři),</li><li>platný řidičský průkaz.</li></ul>
<p>Doklady (občanský průkaz nebo cestovní pas a řidičský průkaz) prosím nahrajte předem v aplikaci nebo na webu — přístupové kódy vám pošleme až po jejich ověření. Na samoobslužné pobočce je nahrání dokladů předem nezbytné: bez ověřených dokladů kódy nevydáme a na pobočku se nedostanete; motorku i výbavu si převezmete sami pomocí kódů a Předávací protokol podepíšete na dotykovém displeji. Na obslužné pobočce vás o nahrání dokladů předem také žádáme — pokud je nenahrajete, zkontrolujeme je při převzetí na místě, kde vám předáme motorku i výbavu a společně podepíšeme Předávací protokol.</p>
<p>Aplikaci MotoGo24 stáhnete zdarma pro Android na <a href="https://play.google.com/store/apps/details?id=com.motogo24.app" style="color:#2563eb">Google Play</a> i pro iPhone v <a href="https://apps.apple.com/cz/app/id6806045151" style="color:#2563eb">App Store</a>.</p>
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Vrácení motorky</h3>
<p>Tankovat při vrácení nemusíte (plná nádrž není potřeba) — jen ať nesvítí kontrolka rezervy. Umytou motorku vracejte jen na samoobslužné pobočce ve Velkých Němčicích; na obslužné pobočce v Mezné (i při vrácení na jiném sjednaném místě) ji mýt nemusíte.</p>
${manageBookingBlock('cs', v)}<p>${SIGN.cs}</p>`,
    en: v => `<p>${HELLO.en}</p>
<p>thank you for your trust and your booking <strong>#${v.booking_number}</strong> at MOTO GO 24.</p>
<p>Your booking has been successfully received and paid.</p>
<p>You'll find the full overview of booked services and gear in the attached Rental Agreement and Proforma Invoice.</p>
${v.door_codes_block || ''}
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Pickup information</h3>
<p>For a smooth pickup, please bring:</p>
<ul><li>a valid ID document (the one you provided in the booking form),</li><li>a valid driver's license.</li></ul>
<p>Please upload your documents (ID card or passport and driving licence) in advance in the app or on the website — we will send you the access codes only after they have been verified. At the self-service branch, uploading the documents in advance is essential: without verified documents we will not issue the codes and you will not be able to get into the branch; you take over the motorcycle and gear yourself using the codes and sign the Handover Protocol on the touch display. At the staffed branch we also ask you to upload the documents in advance — if you don't, we will check them at handover on site, where we hand over the motorcycle and gear and sign the Handover Protocol together.</p>
<p>Get the free MotoGo24 app on <a href="https://play.google.com/store/apps/details?id=com.motogo24.app" style="color:#2563eb">Google Play</a> (Android) or the <a href="https://apps.apple.com/cz/app/id6806045151" style="color:#2563eb">App Store</a> (iPhone).</p>
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Returning the motorcycle</h3>
<p>You don't need to refuel when returning the motorcycle (a full tank is not needed) — just make sure the fuel reserve light is off. It only has to be returned washed at the self-service branch in Velké Němčice; at the staffed branch in Mezná (and when returning at another agreed place) you don't need to wash it.</p>
${manageBookingBlock('en', v)}<p>${SIGN.en}</p>`,
    de: v => `<p>${HELLO.de}</p>
<p>vielen Dank für Ihr Vertrauen und Ihre Buchung Nr. <strong>${v.booking_number}</strong> bei MOTO GO 24.</p>
<p>Ihre Buchung wurde erfolgreich angenommen und bezahlt.</p>
<p>Eine vollständige Übersicht der gebuchten Leistungen und Ausrüstung finden Sie im beigefügten Mietvertrag und in der Vorausrechnung.</p>
${v.door_codes_block || ''}
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Informationen zur Abholung</h3>
<p>Bitte bringen Sie für eine reibungslose Übergabe mit:</p>
<ul><li>einen gültigen Personalausweis (den Sie im Buchungsformular angegeben haben),</li><li>einen gültigen Führerschein.</li></ul>
<p>Bitte laden Sie Ihre Dokumente (Personalausweis oder Reisepass und Führerschein) vorab in der App oder auf der Website hoch — die Zugangscodes senden wir Ihnen erst nach deren Prüfung. In der Selbstbedienungsfiliale ist das vorherige Hochladen der Dokumente unbedingt erforderlich: Ohne geprüfte Dokumente geben wir keine Codes aus und Sie erhalten keinen Zutritt zur Filiale; Motorrad und Ausrüstung übernehmen Sie selbst mithilfe der Codes und unterschreiben das Übergabeprotokoll am Touch-Display. In der bedienten Filiale bitten wir Sie ebenfalls, die Dokumente vorab hochzuladen — falls Sie das nicht tun, prüfen wir sie bei der Übergabe vor Ort, wo wir Ihnen Motorrad und Ausrüstung übergeben und gemeinsam das Übergabeprotokoll unterschreiben.</p>
<p>Die kostenlose MotoGo24-App erhalten Sie bei <a href="https://play.google.com/store/apps/details?id=com.motogo24.app" style="color:#2563eb">Google Play</a> (Android) und im <a href="https://apps.apple.com/cz/app/id6806045151" style="color:#2563eb">App Store</a> (iPhone).</p>
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Rückgabe des Motorrads</h3>
<p>Sie müssen das Motorrad bei der Rückgabe nicht betanken (Volltanken ist nicht nötig) — achten Sie nur darauf, dass die Reserveleuchte nicht leuchtet. Gewaschen zurückgeben müssen Sie es nur in der Selbstbedienungsfiliale Velké Němčice; in der Filiale mit Personal in Mezná (und bei Rückgabe an einem anderen vereinbarten Ort) müssen Sie es nicht waschen.</p>
${manageBookingBlock('de', v)}<p>${SIGN.de}</p>`,
    nl: v => `<p>${HELLO.nl}</p>
<p>bedankt voor je vertrouwen en je boeking nr. <strong>${v.booking_number}</strong> bij MOTO GO 24.</p>
<p>Je boeking is succesvol ontvangen en betaald.</p>
<p>Een volledig overzicht van geboekte diensten en uitrusting vind je in de bijgevoegde Huurovereenkomst en proforma factuur.</p>
${v.door_codes_block || ''}
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Ophalen — informatie</h3>
<p>Voor een soepele overdracht graag meenemen:</p>
<ul><li>een geldig identiteitsbewijs (dat je in het boekingsformulier hebt opgegeven),</li><li>een geldig rijbewijs.</li></ul>
<p>Upload je documenten (identiteitskaart of paspoort en rijbewijs) alsjeblieft vooraf in de app of op de website — de toegangscodes sturen we je pas na controle ervan. Bij de zelfbedieningsvestiging is het vooraf uploaden van de documenten noodzakelijk: zonder gecontroleerde documenten geven we geen codes uit en kom je de vestiging niet binnen; de motor en de uitrusting neem je zelf over met behulp van de codes en het Overdrachtsprotocol onderteken je op het touchscreen. Bij de bemande vestiging vragen we je ook om de documenten vooraf te uploaden — doe je dat niet, dan controleren we ze bij de overdracht ter plaatse, waar we je de motor en de uitrusting overhandigen en samen het Overdrachtsprotocol ondertekenen.</p>
<p>De gratis MotoGo24-app download je via <a href="https://play.google.com/store/apps/details?id=com.motogo24.app" style="color:#2563eb">Google Play</a> (Android) en de <a href="https://apps.apple.com/cz/app/id6806045151" style="color:#2563eb">App Store</a> (iPhone).</p>
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Motor terugbrengen</h3>
<p>Tanken bij het terugbrengen hoeft niet (een volle tank is niet nodig) — zorg alleen dat het reservelampje niet brandt. Gewassen inleveren hoeft alleen bij de zelfbedieningsvestiging in Velké Němčice; bij de bemande vestiging in Mezná (en bij teruggave op een andere afgesproken plek) hoef je de motor niet te wassen.</p>
${manageBookingBlock('nl', v)}<p>${SIGN.nl}</p>`,
    es: v => `<p>${HELLO.es}</p>
<p>gracias por tu confianza y por tu reserva nº <strong>${v.booking_number}</strong> en MOTO GO 24.</p>
<p>Tu reserva ha sido recibida y pagada con éxito.</p>
<p>Encontrarás el resumen completo de los servicios y el equipo reservados en el Contrato de Alquiler y la factura proforma adjuntos.</p>
${v.door_codes_block || ''}
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Información de recogida</h3>
<p>Para una recogida sin problemas, trae por favor:</p>
<ul><li>un documento de identidad válido (el que indicaste en el formulario),</li><li>un permiso de conducir válido.</li></ul>
<p>Por favor, sube los documentos (DNI o pasaporte y permiso de conducir) por adelantado en la aplicación o en la web — los códigos de acceso te los enviaremos solo después de verificarlos. En la sucursal de autoservicio subir los documentos por adelantado es imprescindible: sin documentos verificados no emitiremos los códigos y no podrás entrar en la sucursal; recogerás tú mismo la moto y el equipo con los códigos y firmarás el Acta de Entrega en la pantalla táctil. En la sucursal con personal también te pedimos que subas los documentos por adelantado — si no los subes, los comprobaremos en el lugar en el momento de la entrega, donde te entregaremos la moto y el equipo y firmaremos juntos el Acta de Entrega.</p>
<p>Descarga gratis la app MotoGo24 en <a href="https://play.google.com/store/apps/details?id=com.motogo24.app" style="color:#2563eb">Google Play</a> (Android) o en el <a href="https://apps.apple.com/cz/app/id6806045151" style="color:#2563eb">App Store</a> (iPhone).</p>
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Devolución de la moto</h3>
<p>Al devolver la moto no tienes que repostar (no hace falta el depósito de combustible lleno); solo procura que no esté encendido el testigo de reserva. Solo en la sucursal de autoservicio de Velké Němčice hay que devolverla lavada; en la sucursal con personal de Mezná (y si la devuelves en otro lugar acordado) no tienes que lavarla.</p>
${manageBookingBlock('es', v)}<p>${SIGN.es}</p>`,
    fr: v => `<p>${HELLO.fr}</p>
<p>merci de votre confiance et de votre réservation n° <strong>${v.booking_number}</strong> chez MOTO GO 24.</p>
<p>Votre réservation a bien été reçue et payée.</p>
<p>Vous trouverez l'aperçu complet des services et de l'équipement réservés dans le Contrat de location et la facture proforma joints.</p>
${v.door_codes_block || ''}
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Informations de retrait</h3>
<p>Pour un retrait sans souci, veuillez apporter :</p>
<ul><li>une pièce d'identité valide (celle indiquée dans le formulaire),</li><li>un permis de conduire valide.</li></ul>
<p>Veuillez téléverser vos documents (carte d'identité ou passeport et permis de conduire) à l'avance dans l'application ou sur le site web — nous vous enverrons les codes d'accès uniquement après leur vérification. À l'agence en libre-service, le téléversement préalable des documents est indispensable : sans documents vérifiés, nous ne délivrerons pas les codes et vous ne pourrez pas entrer dans l'agence ; vous prendrez en charge la moto et l'équipement vous-même à l'aide des codes et signerez le procès-verbal de remise sur l'écran tactile. À l'agence avec personnel, nous vous demandons également de téléverser les documents à l'avance — si vous ne le faites pas, nous les vérifierons sur place lors de la remise, où nous vous remettrons la moto et l'équipement et signerons ensemble le procès-verbal de remise.</p>
<p>Téléchargez gratuitement l'appli MotoGo24 sur <a href="https://play.google.com/store/apps/details?id=com.motogo24.app" style="color:#2563eb">Google Play</a> (Android) ou sur l'<a href="https://apps.apple.com/cz/app/id6806045151" style="color:#2563eb">App Store</a> (iPhone).</p>
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Restitution de la moto</h3>
<p>Au retour, vous n'avez pas à faire le plein (un réservoir plein n'est pas nécessaire) — veillez seulement à ce que le voyant de réserve ne soit pas allumé. La moto ne doit être rendue lavée qu'à l'agence en libre-service de Velké Němčice ; à l'agence avec personnel de Mezná (et en cas de restitution dans un autre lieu convenu), vous n'avez pas à la laver.</p>
${manageBookingBlock('fr', v)}<p>${SIGN.fr}</p>`,
    pl: v => `<p>${HELLO.pl}</p>
<p>dziękujemy za zaufanie i rezerwację nr <strong>${v.booking_number}</strong> w MOTO GO 24.</p>
<p>Twoja rezerwacja została pomyślnie przyjęta i opłacona.</p>
<p>Pełny wykaz zarezerwowanych usług i wyposażenia znajdziesz w załączonej Umowie najmu oraz fakturze proforma.</p>
${v.door_codes_block || ''}
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Informacje dotyczące odbioru</h3>
<p>Aby odbiór przebiegł sprawnie, prosimy o:</p>
<ul><li>ważny dokument tożsamości (wskazany w formularzu rezerwacji),</li><li>ważne prawo jazdy.</li></ul>
<p>Dokumenty (dowód osobisty lub paszport oraz prawo jazdy) prześlij proszę z wyprzedzeniem w aplikacji lub na stronie internetowej — kody dostępu wyślemy ci dopiero po ich weryfikacji. W oddziale samoobsługowym przesłanie dokumentów z wyprzedzeniem jest niezbędne: bez zweryfikowanych dokumentów nie wydamy kodów i nie dostaniesz się do oddziału; motocykl i wyposażenie odbierzesz samodzielnie za pomocą kodów, a protokół zdawczo-odbiorczy podpiszesz na ekranie dotykowym. W oddziale z obsługą również prosimy o przesłanie dokumentów z wyprzedzeniem — jeśli ich nie prześlesz, sprawdzimy je przy odbiorze na miejscu, gdzie przekażemy ci motocykl i wyposażenie oraz wspólnie podpiszemy protokół zdawczo-odbiorczy.</p>
<p>Aplikację MotoGo24 pobierzesz bezpłatnie z <a href="https://play.google.com/store/apps/details?id=com.motogo24.app" style="color:#2563eb">Google Play</a> (Android) i z <a href="https://apps.apple.com/cz/app/id6806045151" style="color:#2563eb">App Store</a> (iPhone).</p>
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Zwrot motocykla</h3>
<p>Przy zwrocie nie musisz tankować (pełny bak nie jest potrzebny) — zadbaj tylko o to, żeby nie świeciła się kontrolka rezerwy. Umyty motocykl oddajesz tylko w oddziale samoobsługowym Velké Němčice; w oddziale z obsługą Mezná (i przy zwrocie w innym uzgodnionym miejscu) nie musisz go myć.</p>
${manageBookingBlock('pl', v)}<p>${SIGN.pl}</p>`,
    uk: v => `<p>${HELLO.uk}</p>
<p>дякуємо за довіру та бронювання № <strong>${v.booking_number}</strong> у MOTO GO 24.</p>
<p>Ваше бронювання успішно прийнято й оплачено.</p>
<p>Повний перелік заброньованих послуг і спорядження знайдете в доданому договорі оренди та рахунку-проформі.</p>
${v.door_codes_block || ''}
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Інформація щодо отримання</h3>
<p>Щоб видача пройшла швидко, підготуйте, будь ласка:</p>
<ul><li>чинний документ, що посвідчує особу (той, який ви вказали у формі бронювання),</li><li>чинне посвідчення водія.</li></ul>
<p>Документи (ID-картку або паспорт та посвідчення водія) завантажте, будь ласка, заздалегідь у додатку або на сайті — коди доступу ми надішлемо вам лише після їх перевірки. У філії самообслуговування завантажити документи заздалегідь необхідно: без перевірених документів ми не видамо коди, і ви не потрапите до філії; мотоцикл і спорядження ви отримаєте самостійно за допомогою кодів, а акт приймання-передачі підпишете на сенсорному дисплеї. У філії з персоналом ми також просимо вас завантажити документи заздалегідь — якщо ви їх не завантажите, ми перевіримо їх під час видачі на місці, де передамо вам мотоцикл і спорядження та разом підпишемо акт приймання-передачі.</p>
<p>Безкоштовний застосунок MotoGo24 завантажте з <a href="https://play.google.com/store/apps/details?id=com.motogo24.app" style="color:#2563eb">Google Play</a> (Android) або з <a href="https://apps.apple.com/cz/app/id6806045151" style="color:#2563eb">App Store</a> (iPhone).</p>
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">Повернення мотоцикла</h3>
<p>Заправляти мотоцикл при поверненні не потрібно (повний бак не потрібен) — лише стежте, щоб не світився індикатор резерву палива. Вимитим його потрібно повернути лише у філії самообслуговування у Velké Němčice; у філії з персоналом у Mezná (і при поверненні в іншому погодженому місці) мити його не потрібно.</p>
${manageBookingBlock('uk', v)}<p>${SIGN.uk}</p>`,
  },

  // -------- booking_completed (poděkování + slevový kód) --------
  booking_completed: {
    cs: v => `<p>${HELLO.cs}</p>
<p>děkujeme, že jste využili služeb MotoGo24.</p>
<p>Protože je pro nás zpětná vazba velmi důležitá, budeme rádi, pokud nám zanecháte recenzi na <a href="${v.google_review_url || '#'}" style="display:inline-block;background:#74FB71;color:#0a1f15;font-size:12px;font-weight:700;text-decoration:none;padding:6px 14px;border-radius:14px;margin:0 4px">Google</a>.</p>
${v.discount_code ? `<div style="background:#dcfce7;border-radius:12px;padding:16px;margin:20px 0;border:1px solid #86efac"><p style="margin:0;font-size:14px;color:#166534">Jako malé poděkování za poskytnutou důvěru přikládáme slevový kód <strong>200 Kč</strong> na vaši příští rezervaci: <strong style="font-family:monospace;font-size:16px;letter-spacing:2px">${v.discount_code}</strong></p></div>` : ''}
<p>V příloze naleznete konečnou fakturu za vaši rezervaci.</p>
<p>Těšíme se na vás při dalším dobrodružství!</p>
<p>S pozdravem,<br>${SIGN.cs}</p>`,
    en: v => `<p>${HELLO.en}</p>
<p>thank you for choosing MOTO GO 24.</p>
<p>Your feedback matters a lot to us — please leave a review on <a href="${v.google_review_url || '#'}" style="display:inline-block;background:#74FB71;color:#0a1f15;font-size:12px;font-weight:700;text-decoration:none;padding:6px 14px;border-radius:14px;margin:0 4px">Google</a>.</p>
${v.discount_code ? `<div style="background:#dcfce7;border-radius:12px;padding:16px;margin:20px 0;border:1px solid #86efac"><p style="margin:0;font-size:14px;color:#166534">As a thank-you, we're including a <strong>200 CZK discount code</strong> for your next booking: <strong style="font-family:monospace;font-size:16px;letter-spacing:2px">${v.discount_code}</strong></p></div>` : ''}
<p>You'll find the final invoice for your booking attached.</p>
<p>We look forward to your next adventure with us!</p>
<p>Best regards,<br>${SIGN.en}</p>`,
    de: v => `<p>${HELLO.de}</p>
<p>vielen Dank, dass Sie MOTO GO 24 gewählt haben.</p>
<p>Ihr Feedback ist uns sehr wichtig — bitte hinterlassen Sie eine Bewertung auf <a href="${v.google_review_url || '#'}" style="display:inline-block;background:#74FB71;color:#0a1f15;font-size:12px;font-weight:700;text-decoration:none;padding:6px 14px;border-radius:14px;margin:0 4px">Google</a>.</p>
${v.discount_code ? `<div style="background:#dcfce7;border-radius:12px;padding:16px;margin:20px 0;border:1px solid #86efac"><p style="margin:0;font-size:14px;color:#166534">Als Dankeschön legen wir Ihnen einen <strong>Rabattcode von 200 CZK</strong> für Ihre nächste Buchung bei: <strong style="font-family:monospace;font-size:16px;letter-spacing:2px">${v.discount_code}</strong></p></div>` : ''}
<p>Im Anhang finden Sie die Endrechnung zu Ihrer Buchung.</p>
<p>Wir freuen uns auf Ihr nächstes Abenteuer mit uns!</p>
<p>Mit freundlichen Grüßen,<br>${SIGN.de}</p>`,
    nl: v => `<p>${HELLO.nl}</p>
<p>bedankt dat je voor MOTO GO 24 hebt gekozen.</p>
<p>Jouw feedback is belangrijk — laat een review achter op <a href="${v.google_review_url || '#'}" style="display:inline-block;background:#74FB71;color:#0a1f15;font-size:12px;font-weight:700;text-decoration:none;padding:6px 14px;border-radius:14px;margin:0 4px">Google</a>.</p>
${v.discount_code ? `<div style="background:#dcfce7;border-radius:12px;padding:16px;margin:20px 0;border:1px solid #86efac"><p style="margin:0;font-size:14px;color:#166534">Als bedankje sluiten we een <strong>kortingscode van 200 CZK</strong> bij voor je volgende boeking: <strong style="font-family:monospace;font-size:16px;letter-spacing:2px">${v.discount_code}</strong></p></div>` : ''}
<p>De eindfactuur voor je boeking vind je in de bijlage.</p>
<p>Tot je volgende avontuur met ons!</p>
<p>Met vriendelijke groet,<br>${SIGN.nl}</p>`,
    es: v => `<p>${HELLO.es}</p>
<p>gracias por elegir MOTO GO 24.</p>
<p>Tu opinión es muy importante para nosotros — por favor déjanos una reseña en <a href="${v.google_review_url || '#'}" style="display:inline-block;background:#74FB71;color:#0a1f15;font-size:12px;font-weight:700;text-decoration:none;padding:6px 14px;border-radius:14px;margin:0 4px">Google</a>.</p>
${v.discount_code ? `<div style="background:#dcfce7;border-radius:12px;padding:16px;margin:20px 0;border:1px solid #86efac"><p style="margin:0;font-size:14px;color:#166534">Como agradecimiento, te regalamos un <strong>código de descuento de 200 CZK</strong> para tu próxima reserva: <strong style="font-family:monospace;font-size:16px;letter-spacing:2px">${v.discount_code}</strong></p></div>` : ''}
<p>Adjuntamos la factura final de tu reserva.</p>
<p>¡Esperamos tu próxima aventura con nosotros!</p>
<p>Saludos cordiales,<br>${SIGN.es}</p>`,
    fr: v => `<p>${HELLO.fr}</p>
<p>merci d'avoir choisi MOTO GO 24.</p>
<p>Votre avis compte beaucoup — laissez-nous un avis sur <a href="${v.google_review_url || '#'}" style="display:inline-block;background:#74FB71;color:#0a1f15;font-size:12px;font-weight:700;text-decoration:none;padding:6px 14px;border-radius:14px;margin:0 4px">Google</a>.</p>
${v.discount_code ? `<div style="background:#dcfce7;border-radius:12px;padding:16px;margin:20px 0;border:1px solid #86efac"><p style="margin:0;font-size:14px;color:#166534">En remerciement, nous joignons un <strong>code de réduction de 200 CZK</strong> pour votre prochaine réservation : <strong style="font-family:monospace;font-size:16px;letter-spacing:2px">${v.discount_code}</strong></p></div>` : ''}
<p>Vous trouverez la facture finale de votre réservation en pièce jointe.</p>
<p>Nous nous réjouissons de votre prochaine aventure avec nous !</p>
<p>Cordialement,<br>${SIGN.fr}</p>`,
    pl: v => `<p>${HELLO.pl}</p>
<p>dziękujemy za wybór MOTO GO 24.</p>
<p>Twoja opinia jest dla nas bardzo ważna — zostaw recenzję na <a href="${v.google_review_url || '#'}" style="display:inline-block;background:#74FB71;color:#0a1f15;font-size:12px;font-weight:700;text-decoration:none;padding:6px 14px;border-radius:14px;margin:0 4px">Google</a>.</p>
${v.discount_code ? `<div style="background:#dcfce7;border-radius:12px;padding:16px;margin:20px 0;border:1px solid #86efac"><p style="margin:0;font-size:14px;color:#166534">W ramach podziękowania dołączamy <strong>kod rabatowy 200 CZK</strong> na Twoją kolejną rezerwację: <strong style="font-family:monospace;font-size:16px;letter-spacing:2px">${v.discount_code}</strong></p></div>` : ''}
<p>W załączeniu znajdziesz fakturę końcową za Twoją rezerwację.</p>
<p>Czekamy na kolejną przygodę razem!</p>
<p>Pozdrawiamy,<br>${SIGN.pl}</p>`,
    uk: v => `<p>${HELLO.uk}</p>
<p>дякуємо, що обрали MOTO GO 24.</p>
<p>Ваш відгук для нас дуже важливий — залиште його на <a href="${v.google_review_url || '#'}" style="display:inline-block;background:#74FB71;color:#0a1f15;font-size:12px;font-weight:700;text-decoration:none;padding:6px 14px;border-radius:14px;margin:0 4px">Google</a>.</p>
${v.discount_code ? `<div style="background:#dcfce7;border-radius:12px;padding:16px;margin:20px 0;border:1px solid #86efac"><p style="margin:0;font-size:14px;color:#166534">На знак подяки додаємо <strong>знижковий код на 200 CZK</strong> для вашого наступного бронювання: <strong style="font-family:monospace;font-size:16px;letter-spacing:2px">${v.discount_code}</strong></p></div>` : ''}
<p>У вкладенні знайдете остаточний рахунок за ваше бронювання.</p>
<p>Чекаємо на наступну пригоду разом!</p>
<p>З повагою,<br>${SIGN.uk}</p>`,
  },

  // -------- booking_modified (s diff tabulkou per-jazyk) --------
  booking_modified: {
    cs: v => renderModifiedBody('cs', v),
    en: v => renderModifiedBody('en', v),
    de: v => renderModifiedBody('de', v),
    nl: v => renderModifiedBody('nl', v),
    es: v => renderModifiedBody('es', v),
    fr: v => renderModifiedBody('fr', v),
    pl: v => renderModifiedBody('pl', v),
    uk: v => renderModifiedBody('uk', v),
  },

  // -------- booking_abandoned (web nedokončená rezervace, jen platba chybí) --------
  booking_abandoned: {
    cs: v => `<p>${HELLO.cs}</p>
<p>velice vám děkujeme za váš zájem o naši motopůjčovnu.</p>
<p>Vypadá to, že jste nedokončili svou rezervaci č. <strong>${v.booking_number}</strong> motocyklu.</p>
<p>Pro snadné dokončení rezervace stačí kliknout na následující odkaz:</p>
${v.resume_link ? `<div style="text-align:center;margin:24px 0"><a href="${v.resume_link}" style="background:#74FB71;color:#1a2e22;padding:14px 28px;border-radius:25px;text-decoration:none;font-weight:800;font-size:15px;display:inline-block">Dokončit rezervaci</a></div>` : ''}
<p style="color:#dc2626;font-weight:700;font-style:italic">Pozor: odkaz je platný pouze ${v.hold_span || '4 hodiny'}. Po uplynutí této doby se motocykl uvolní pro další zákazníky.</p>
<p>Děkujeme a těšíme se na vás.</p>
<p>${SIGN.cs}</p>`,
    en: v => `<p>${HELLO.en}</p>
<p>thank you for your interest in our motorcycle rental.</p>
<p>It looks like you didn't complete your booking <strong>#${v.booking_number}</strong>.</p>
<p>To finish, just click the link below:</p>
${v.resume_link ? `<div style="text-align:center;margin:24px 0"><a href="${v.resume_link}" style="background:#74FB71;color:#1a2e22;padding:14px 28px;border-radius:25px;text-decoration:none;font-weight:800;font-size:15px;display:inline-block">Finish booking</a></div>` : ''}
<p style="color:#dc2626;font-weight:700;font-style:italic">Heads up: the link is valid for ${v.hold_span || '4 hours'}. After that, the motorcycle is released to other customers.</p>
<p>We look forward to seeing you.</p>
<p>${SIGN.en}</p>`,
    de: v => `<p>${HELLO.de}</p>
<p>vielen Dank für Ihr Interesse an unserer Motorradvermietung.</p>
<p>Es sieht aus, als hätten Sie Ihre Buchung Nr. <strong>${v.booking_number}</strong> nicht abgeschlossen.</p>
<p>Klicken Sie einfach auf den folgenden Link, um sie abzuschließen:</p>
${v.resume_link ? `<div style="text-align:center;margin:24px 0"><a href="${v.resume_link}" style="background:#74FB71;color:#1a2e22;padding:14px 28px;border-radius:25px;text-decoration:none;font-weight:800;font-size:15px;display:inline-block">Buchung abschließen</a></div>` : ''}
<p style="color:#dc2626;font-weight:700;font-style:italic">Achtung: Der Link ist nur ${v.hold_span || '4 Stunden'} gültig. Danach wird das Motorrad für andere Kunden freigegeben.</p>
<p>Wir freuen uns auf Sie.</p>
<p>${SIGN.de}</p>`,
    nl: v => `<p>${HELLO.nl}</p>
<p>bedankt voor je interesse in onze motorverhuur.</p>
<p>Het lijkt erop dat je je boeking nr. <strong>${v.booking_number}</strong> niet hebt afgerond.</p>
<p>Klik op de link hieronder om af te ronden:</p>
${v.resume_link ? `<div style="text-align:center;margin:24px 0"><a href="${v.resume_link}" style="background:#74FB71;color:#1a2e22;padding:14px 28px;border-radius:25px;text-decoration:none;font-weight:800;font-size:15px;display:inline-block">Boeking afronden</a></div>` : ''}
<p style="color:#dc2626;font-weight:700;font-style:italic">Let op: de link is ${v.hold_span || '4 uur'} geldig. Daarna wordt de motor vrijgegeven voor andere klanten.</p>
<p>Tot ziens.</p>
<p>${SIGN.nl}</p>`,
    es: v => `<p>${HELLO.es}</p>
<p>gracias por tu interés en nuestro alquiler de motos.</p>
<p>Parece que no completaste tu reserva nº <strong>${v.booking_number}</strong>.</p>
<p>Para terminarla basta con hacer clic en el siguiente enlace:</p>
${v.resume_link ? `<div style="text-align:center;margin:24px 0"><a href="${v.resume_link}" style="background:#74FB71;color:#1a2e22;padding:14px 28px;border-radius:25px;text-decoration:none;font-weight:800;font-size:15px;display:inline-block">Finalizar reserva</a></div>` : ''}
<p style="color:#dc2626;font-weight:700;font-style:italic">Atención: el enlace es válido durante ${v.hold_span || '4 horas'}. Después la moto se libera para otros clientes.</p>
<p>¡Te esperamos!</p>
<p>${SIGN.es}</p>`,
    fr: v => `<p>${HELLO.fr}</p>
<p>merci pour votre intérêt pour notre location de motos.</p>
<p>Il semble que vous n'ayez pas finalisé votre réservation n° <strong>${v.booking_number}</strong>.</p>
<p>Pour la finaliser, cliquez simplement sur le lien ci-dessous :</p>
${v.resume_link ? `<div style="text-align:center;margin:24px 0"><a href="${v.resume_link}" style="background:#74FB71;color:#1a2e22;padding:14px 28px;border-radius:25px;text-decoration:none;font-weight:800;font-size:15px;display:inline-block">Finaliser la réservation</a></div>` : ''}
<p style="color:#dc2626;font-weight:700;font-style:italic">Attention : le lien est valable ${v.hold_span || '4 heures'}. Passé ce délai, la moto est libérée pour d'autres clients.</p>
<p>À très bientôt.</p>
<p>${SIGN.fr}</p>`,
    pl: v => `<p>${HELLO.pl}</p>
<p>dziękujemy za zainteresowanie naszą wypożyczalnią motocykli.</p>
<p>Wygląda na to, że nie dokończyłeś rezerwacji nr <strong>${v.booking_number}</strong>.</p>
<p>Aby ją sfinalizować, kliknij w poniższy link:</p>
${v.resume_link ? `<div style="text-align:center;margin:24px 0"><a href="${v.resume_link}" style="background:#74FB71;color:#1a2e22;padding:14px 28px;border-radius:25px;text-decoration:none;font-weight:800;font-size:15px;display:inline-block">Dokończ rezerwację</a></div>` : ''}
<p style="color:#dc2626;font-weight:700;font-style:italic">Uwaga: link jest ważny ${v.hold_span || '4 godziny'}. Po tym czasie motocykl wraca do dostępnej puli.</p>
<p>Czekamy na Ciebie.</p>
<p>${SIGN.pl}</p>`,
    uk: v => `<p>${HELLO.uk}</p>
<p>дякуємо за інтерес до нашого прокату мотоциклів.</p>
<p>Схоже, що бронювання № <strong>${v.booking_number}</strong> ви не завершили.</p>
<p>Щоб його завершити, натисніть посилання нижче:</p>
${v.resume_link ? `<div style="text-align:center;margin:24px 0"><a href="${v.resume_link}" style="background:#74FB71;color:#1a2e22;padding:14px 28px;border-radius:25px;text-decoration:none;font-weight:800;font-size:15px;display:inline-block">Завершити бронювання</a></div>` : ''}
<p style="color:#dc2626;font-weight:700;font-style:italic">Увага: посилання дійсне ${v.hold_span || '4 години'}. Після цього мотоцикл повертається у вільний доступ.</p>
<p>Чекаємо на вас.</p>
<p>${SIGN.uk}</p>`,
  },

  // -------- booking_abandoned_full (chybí platba i doklady) --------
  booking_abandoned_full: {
    cs: v => renderAbandonedFullBody('cs', v),
    en: v => renderAbandonedFullBody('en', v),
    de: v => renderAbandonedFullBody('de', v),
    nl: v => renderAbandonedFullBody('nl', v),
    es: v => renderAbandonedFullBody('es', v),
    fr: v => renderAbandonedFullBody('fr', v),
    pl: v => renderAbandonedFullBody('pl', v),
    uk: v => renderAbandonedFullBody('uk', v),
  },

  // -------- booking_missing_docs (paid, chybí doklady) --------
  booking_missing_docs: {
    cs: v => renderMissingDocsBody('cs', v),
    en: v => renderMissingDocsBody('en', v),
    de: v => renderMissingDocsBody('de', v),
    nl: v => renderMissingDocsBody('nl', v),
    es: v => renderMissingDocsBody('es', v),
    fr: v => renderMissingDocsBody('fr', v),
    pl: v => renderMissingDocsBody('pl', v),
    uk: v => renderMissingDocsBody('uk', v),
  },

  // -------- invoice_payment_receipt (platba přijata, doklady ještě chybí) --------
  // Fallback, když chybí DB šablona (web_)invoice_payment_receipt — dřív jen česky v index.ts.
  invoice_payment_receipt: {
    cs: v => renderPaymentReceiptBody('cs', v), en: v => renderPaymentReceiptBody('en', v),
    de: v => renderPaymentReceiptBody('de', v), nl: v => renderPaymentReceiptBody('nl', v),
    es: v => renderPaymentReceiptBody('es', v), fr: v => renderPaymentReceiptBody('fr', v),
    pl: v => renderPaymentReceiptBody('pl', v), uk: v => renderPaymentReceiptBody('uk', v),
  },

  // -------- voucher_purchased (dárkový poukaz) --------
  voucher_purchased: {
    cs: v => renderVoucherBody('cs', v),
    en: v => renderVoucherBody('en', v),
    de: v => renderVoucherBody('de', v),
    nl: v => renderVoucherBody('nl', v),
    es: v => renderVoucherBody('es', v),
    fr: v => renderVoucherBody('fr', v),
    pl: v => renderVoucherBody('pl', v),
    uk: v => renderVoucherBody('uk', v),
  },

  // -------- sos_incident (SOS hlášení) --------
  sos_incident: {
    cs: v => `<p>${HELLO.cs}</p>
<p>přijali jsme vaše SOS hlášení k rezervaci č. <strong>${v.booking_number}</strong>.</p>
<p><strong>Omlouváme se za nepříjemnosti a jsme na cestě.</strong></p>
<p>Náš tým se vám ozve v nejbližších minutách. Pokud potřebujete okamžitou pomoc, volejte na <a href="tel:+420774256271" style="color:#2563eb;font-weight:700">+420 774 256 271</a>.</p>
<p>${SIGN.cs}</p>`,
    en: v => `<p>${HELLO.en}</p>
<p>we have received your SOS report for booking <strong>#${v.booking_number}</strong>.</p>
<p><strong>We're sorry for the trouble and we're on our way.</strong></p>
<p>Our team will contact you within minutes. If you need immediate help, call <a href="tel:+420774256271" style="color:#2563eb;font-weight:700">+420 774 256 271</a>.</p>
<p>${SIGN.en}</p>`,
    de: v => `<p>${HELLO.de}</p>
<p>wir haben Ihre SOS-Meldung zur Buchung Nr. <strong>${v.booking_number}</strong> erhalten.</p>
<p><strong>Wir entschuldigen uns für die Unannehmlichkeiten und sind unterwegs.</strong></p>
<p>Unser Team meldet sich in Kürze. Brauchen Sie sofortige Hilfe, rufen Sie <a href="tel:+420774256271" style="color:#2563eb;font-weight:700">+420 774 256 271</a> an.</p>
<p>${SIGN.de}</p>`,
    nl: v => `<p>${HELLO.nl}</p>
<p>we hebben je SOS-melding voor boeking nr. <strong>${v.booking_number}</strong> ontvangen.</p>
<p><strong>Onze excuses voor het ongemak — we zijn onderweg.</strong></p>
<p>Ons team neemt binnen enkele minuten contact op. Onmiddellijke hulp nodig? Bel <a href="tel:+420774256271" style="color:#2563eb;font-weight:700">+420 774 256 271</a>.</p>
<p>${SIGN.nl}</p>`,
    es: v => `<p>${HELLO.es}</p>
<p>hemos recibido tu aviso SOS para la reserva nº <strong>${v.booking_number}</strong>.</p>
<p><strong>Lamentamos las molestias y vamos en camino.</strong></p>
<p>Nuestro equipo te contactará en breve. Si necesitas ayuda inmediata, llama al <a href="tel:+420774256271" style="color:#2563eb;font-weight:700">+420 774 256 271</a>.</p>
<p>${SIGN.es}</p>`,
    fr: v => `<p>${HELLO.fr}</p>
<p>nous avons reçu votre signalement SOS pour la réservation n° <strong>${v.booking_number}</strong>.</p>
<p><strong>Nous nous excusons pour la gêne et arrivons.</strong></p>
<p>Notre équipe vous contactera sous peu. Si vous avez besoin d'aide immédiate, appelez le <a href="tel:+420774256271" style="color:#2563eb;font-weight:700">+420 774 256 271</a>.</p>
<p>${SIGN.fr}</p>`,
    pl: v => `<p>${HELLO.pl}</p>
<p>odebraliśmy Twoje zgłoszenie SOS do rezerwacji nr <strong>${v.booking_number}</strong>.</p>
<p><strong>Przepraszamy za niedogodności — już jedziemy.</strong></p>
<p>Nasz zespół skontaktuje się w ciągu kilku minut. Jeśli potrzebujesz natychmiastowej pomocy, zadzwoń pod <a href="tel:+420774256271" style="color:#2563eb;font-weight:700">+420 774 256 271</a>.</p>
<p>${SIGN.pl}</p>`,
    uk: v => `<p>${HELLO.uk}</p>
<p>ми отримали ваш сигнал SOS до бронювання № <strong>${v.booking_number}</strong>.</p>
<p><strong>Перепрошуємо за незручності — ми вже їдемо.</strong></p>
<p>Наша команда зв’яжеться з вами за кілька хвилин. Якщо потрібна негайна допомога, телефонуйте <a href="tel:+420774256271" style="color:#2563eb;font-weight:700">+420 774 256 271</a>.</p>
<p>${SIGN.uk}</p>`,
  },

  // -------- door_codes (přístupové kódy) --------
  door_codes: {
    cs: v => `<p>${HELLO.cs}</p>
<p>k vaší rezervaci č. <strong>${v.booking_number}</strong> jsou nyní k dispozici přístupové kódy k pobočce.</p>
${v.door_codes_block || `<p style="color:#dc2626">Kódy se zobrazí po ověření dokladů.</p>`}
<p>Kódy najdete také v appce MotoGo24 v detailu rezervace a v sekci Zprávy.</p>
<p>Těšíme se na vás.</p>
<p>${SIGN.cs}</p>`,
    en: v => `<p>${HELLO.en}</p>
<p>access codes for booking <strong>#${v.booking_number}</strong> are now available.</p>
${v.door_codes_block || `<p style="color:#dc2626">Codes will be released after document verification.</p>`}
<p>You'll also find them in the MOTO GO 24 app under booking details and in Messages.</p>
<p>See you soon.</p>
<p>${SIGN.en}</p>`,
    de: v => `<p>${HELLO.de}</p>
<p>für Ihre Buchung Nr. <strong>${v.booking_number}</strong> sind nun die Zugangscodes zur Filiale verfügbar.</p>
${v.door_codes_block || `<p style="color:#dc2626">Die Codes werden nach Dokumentenprüfung freigegeben.</p>`}
<p>Sie finden sie auch in der MOTO GO 24 App in den Buchungsdetails und in Nachrichten.</p>
<p>Wir freuen uns auf Sie.</p>
<p>${SIGN.de}</p>`,
    nl: v => `<p>${HELLO.nl}</p>
<p>de toegangscodes voor boeking nr. <strong>${v.booking_number}</strong> zijn nu beschikbaar.</p>
${v.door_codes_block || `<p style="color:#dc2626">Codes worden vrijgegeven na controle van de documenten.</p>`}
<p>Je vindt ze ook in de MOTO GO 24 app onder boekingsdetails en in Berichten.</p>
<p>Tot snel.</p>
<p>${SIGN.nl}</p>`,
    es: v => `<p>${HELLO.es}</p>
<p>los códigos de acceso para la reserva nº <strong>${v.booking_number}</strong> ya están disponibles.</p>
${v.door_codes_block || `<p style="color:#dc2626">Los códigos se emitirán tras verificar los documentos.</p>`}
<p>También los encontrarás en la app MOTO GO 24 en el detalle de la reserva y en Mensajes.</p>
<p>¡Hasta pronto!</p>
<p>${SIGN.es}</p>`,
    fr: v => `<p>${HELLO.fr}</p>
<p>les codes d'accès pour la réservation n° <strong>${v.booking_number}</strong> sont désormais disponibles.</p>
${v.door_codes_block || `<p style="color:#dc2626">Les codes seront diffusés après vérification des documents.</p>`}
<p>Vous les retrouvez aussi dans l'app MOTO GO 24, dans les détails de la réservation et dans Messages.</p>
<p>À bientôt.</p>
<p>${SIGN.fr}</p>`,
    pl: v => `<p>${HELLO.pl}</p>
<p>kody dostępu do rezerwacji nr <strong>${v.booking_number}</strong> są już gotowe.</p>
${v.door_codes_block || `<p style="color:#dc2626">Kody zostaną udostępnione po weryfikacji dokumentów.</p>`}
<p>Znajdziesz je też w aplikacji MOTO GO 24 w szczegółach rezerwacji i w Wiadomościach.</p>
<p>Do zobaczenia.</p>
<p>${SIGN.pl}</p>`,
    uk: v => `<p>${HELLO.uk}</p>
<p>коди доступу до бронювання № <strong>${v.booking_number}</strong> уже готові.</p>
${v.door_codes_block || `<p style="color:#dc2626">Коди буде видано після перевірки документів.</p>`}
<p>Ви знайдете їх також у застосунку MOTO GO 24 — у деталях бронювання та в Повідомленнях.</p>
<p>До зустрічі.</p>
<p>${SIGN.uk}</p>`,
  },

  // -------- shop_order_confirmed (e-shop platba přijata) --------
  shop_order_confirmed: {
    cs: v => renderShopConfirmedBody('cs', v),
    en: v => renderShopConfirmedBody('en', v),
    de: v => renderShopConfirmedBody('de', v),
    nl: v => renderShopConfirmedBody('nl', v),
    es: v => renderShopConfirmedBody('es', v),
    fr: v => renderShopConfirmedBody('fr', v),
    pl: v => renderShopConfirmedBody('pl', v),
    uk: v => renderShopConfirmedBody('uk', v),
  },

  // -------- shop_order_shipped (e-shop odesláno + KF) --------
  shop_order_shipped: {
    cs: v => renderShopShippedBody('cs', v),
    en: v => renderShopShippedBody('en', v),
    de: v => renderShopShippedBody('de', v),
    nl: v => renderShopShippedBody('nl', v),
    es: v => renderShopShippedBody('es', v),
    fr: v => renderShopShippedBody('fr', v),
    pl: v => renderShopShippedBody('pl', v),
    uk: v => renderShopShippedBody('uk', v),
  },

  // -------- booking_cancelled (storno) --------
  booking_cancelled: {
    cs: v => `<p>${HELLO.cs}</p>
<p>vaše rezervace č. <strong>${v.booking_number}</strong> motocyklu byla úspěšně stornována.</p>
${refundIsPositive(v.refund_amount) ? `<p>Refund <strong>${v.refund_amount} Kč</strong> (${v.refund_percent || 0} %) byl zpracován a vrácen na původní platební kartu — peníze obvykle dorazí do 5–7 pracovních dnů. V příloze najdete dobropis.</p>` : '<p>Dle storno podmínek nárok na vrácení částky bohužel nevzniká.</p>'}
<p>${v.cancellation_reason ? `<strong>Důvod:</strong> ${v.cancellation_reason}</p><p>` : ''}Pokud je to omyl nebo si rezervaci chcete obnovit, kontaktujte nás na <a href="mailto:info@motogo24.cz" style="color:#2563eb">info@motogo24.cz</a>.</p>
<p>Děkujeme za pochopení.</p>
<p>${SIGN.cs}</p>`,
    en: v => `<p>${HELLO.en}</p>
<p>your booking <strong>#${v.booking_number}</strong> has been cancelled.</p>
${refundIsPositive(v.refund_amount) ? `<p>A refund of <strong>${v.refund_amount} CZK</strong> (${v.refund_percent || 0} %) has been processed back to your original payment card — funds typically arrive within 5–7 business days. The credit note is attached.</p>` : '<p>According to our cancellation policy, no refund is due.</p>'}
<p>${v.cancellation_reason ? `<strong>Reason:</strong> ${v.cancellation_reason}</p><p>` : ''}If this was a mistake or you wish to restore your booking, contact us at <a href="mailto:info@motogo24.cz" style="color:#2563eb">info@motogo24.cz</a>.</p>
<p>Thank you for understanding.</p>
<p>${SIGN.en}</p>`,
    de: v => `<p>${HELLO.de}</p>
<p>Ihre Buchung Nr. <strong>${v.booking_number}</strong> wurde storniert.</p>
${refundIsPositive(v.refund_amount) ? `<p>Eine Rückerstattung von <strong>${v.refund_amount} CZK</strong> (${v.refund_percent || 0} %) wurde auf Ihre ursprüngliche Zahlungskarte veranlasst — der Betrag erscheint in der Regel innerhalb von 5–7 Werktagen. Die Gutschrift finden Sie im Anhang.</p>` : '<p>Gemäß unseren Stornobedingungen besteht kein Anspruch auf Rückerstattung.</p>'}
<p>${v.cancellation_reason ? `<strong>Grund:</strong> ${v.cancellation_reason}</p><p>` : ''}War das ein Versehen oder möchten Sie die Buchung wiederherstellen, kontaktieren Sie uns unter <a href="mailto:info@motogo24.cz" style="color:#2563eb">info@motogo24.cz</a>.</p>
<p>Danke für Ihr Verständnis.</p>
<p>${SIGN.de}</p>`,
    nl: v => `<p>${HELLO.nl}</p>
<p>je boeking nr. <strong>${v.booking_number}</strong> is geannuleerd.</p>
${refundIsPositive(v.refund_amount) ? `<p>Een terugbetaling van <strong>${v.refund_amount} CZK</strong> (${v.refund_percent || 0} %) is teruggeboekt op je oorspronkelijke betaalkaart — het bedrag verschijnt doorgaans binnen 5–7 werkdagen. De creditnota vind je in de bijlage.</p>` : '<p>Volgens ons annuleringsbeleid is geen terugbetaling van toepassing.</p>'}
<p>${v.cancellation_reason ? `<strong>Reden:</strong> ${v.cancellation_reason}</p><p>` : ''}Was dit een vergissing of wil je je boeking herstellen, neem contact op via <a href="mailto:info@motogo24.cz" style="color:#2563eb">info@motogo24.cz</a>.</p>
<p>Bedankt voor je begrip.</p>
<p>${SIGN.nl}</p>`,
    es: v => `<p>${HELLO.es}</p>
<p>tu reserva nº <strong>${v.booking_number}</strong> ha sido cancelada.</p>
${refundIsPositive(v.refund_amount) ? `<p>Se ha procesado un reembolso de <strong>${v.refund_amount} CZK</strong> (${v.refund_percent || 0} %) a tu tarjeta original — el importe suele llegar en 5–7 días hábiles. La nota de crédito está adjunta.</p>` : '<p>Según nuestra política de cancelación, no procede reembolso.</p>'}
<p>${v.cancellation_reason ? `<strong>Motivo:</strong> ${v.cancellation_reason}</p><p>` : ''}Si fue un error o deseas restaurar tu reserva, contáctanos en <a href="mailto:info@motogo24.cz" style="color:#2563eb">info@motogo24.cz</a>.</p>
<p>Gracias por tu comprensión.</p>
<p>${SIGN.es}</p>`,
    fr: v => `<p>${HELLO.fr}</p>
<p>votre réservation n° <strong>${v.booking_number}</strong> a été annulée.</p>
${refundIsPositive(v.refund_amount) ? `<p>Un remboursement de <strong>${v.refund_amount} CZK</strong> (${v.refund_percent || 0} %) a été émis sur votre carte d'origine — la somme arrive généralement sous 5 à 7 jours ouvrés. L'avoir est joint.</p>` : '<p>Selon nos conditions d\'annulation, aucun remboursement n\'est applicable.</p>'}
<p>${v.cancellation_reason ? `<strong>Motif :</strong> ${v.cancellation_reason}</p><p>` : ''}En cas d'erreur ou si vous souhaitez rétablir la réservation, contactez-nous à <a href="mailto:info@motogo24.cz" style="color:#2563eb">info@motogo24.cz</a>.</p>
<p>Merci pour votre compréhension.</p>
<p>${SIGN.fr}</p>`,
    pl: v => `<p>${HELLO.pl}</p>
<p>Twoja rezerwacja nr <strong>${v.booking_number}</strong> została anulowana.</p>
${refundIsPositive(v.refund_amount) ? `<p>Zwrot w wysokości <strong>${v.refund_amount} CZK</strong> (${v.refund_percent || 0} %) został przekazany na pierwotną kartę płatniczą — środki zwykle pojawiają się w ciągu 5–7 dni roboczych. Notę kredytową znajdziesz w załączniku.</p>` : '<p>Zgodnie z polityką anulowania nie przysługuje zwrot.</p>'}
<p>${v.cancellation_reason ? `<strong>Powód:</strong> ${v.cancellation_reason}</p><p>` : ''}Jeśli to pomyłka lub chcesz przywrócić rezerwację, napisz na <a href="mailto:info@motogo24.cz" style="color:#2563eb">info@motogo24.cz</a>.</p>
<p>Dziękujemy za zrozumienie.</p>
<p>${SIGN.pl}</p>`,
    uk: v => `<p>${HELLO.uk}</p>
<p>ваше бронювання № <strong>${v.booking_number}</strong> скасовано.</p>
${refundIsPositive(v.refund_amount) ? `<p>Повернення <strong>${v.refund_amount} CZK</strong> (${v.refund_percent || 0} %) оброблено на вашу початкову платіжну картку — кошти зазвичай надходять протягом 5–7 робочих днів. Кредит-ноту знайдете у вкладенні.</p>` : '<p>Згідно з умовами скасування повернення коштів не передбачено.</p>'}
<p>${v.cancellation_reason ? `<strong>Причина:</strong> ${v.cancellation_reason}</p><p>` : ''}Якщо це помилка або ви хочете відновити бронювання, напишіть на <a href="mailto:info@motogo24.cz" style="color:#2563eb">info@motogo24.cz</a>.</p>
<p>Дякуємо за розуміння.</p>
<p>${SIGN.uk}</p>`,
  },
}

// =============================================================================
// HELPER body renderers — víc-jazyčné šablony s složitější strukturou
// =============================================================================

function renderAbandonedFullBody(lang: Lang, v: Vars): string {
  // State A: chybí platba i doklady. Dva CTA: pay_url + docs_url.
  const T: Record<Lang, { intro: string; needs: string[]; backText: string; warn: string; payCta: string; docsCta: string }> = {
    cs: { intro: `vidíme, že jste rozjeli rezervaci č. <strong>${v.booking_number}</strong> motocyklu <strong>${v.motorcycle}</strong> na <strong>${v.start_date} – ${v.end_date}</strong>, ale ještě jste ji nedokončili. Chybí dvě věci:`,
          needs: ['<strong>Zaplatit</strong> přes zabezpečenou Stripe bránu', '<strong>Nahrát doklady</strong> (občanka/pas + řidičák) — sken přes mobil díky Mindee OCR zabere 30 vteřin'],
          backText: 'Vraťte se prosím do rezervace a obojí dořešte — všechna vyplněná data jsou uložená.',
          warn: 'Bez platby a dokladů systém přístupový kód k motorce nevydá. Termín můžeme držet jen omezenou dobu.',
          payCta: 'Pokračovat k platbě', docsCta: 'Nahrát doklady' },
    en: { intro: `we noticed you started booking <strong>#${v.booking_number}</strong> for <strong>${v.motorcycle}</strong> on <strong>${v.start_date} – ${v.end_date}</strong> but haven't finished it. Two things are missing:`,
          needs: ['<strong>Pay</strong> via secure Stripe', '<strong>Upload documents</strong> (ID + driver\'s license) — Mindee OCR scan via mobile takes 30 seconds'],
          backText: 'Please return to your booking and finish — all entered data is saved.',
          warn: 'Without payment and documents the system won\'t issue access codes. We can only hold the slot for a limited time.',
          payCta: 'Continue to payment', docsCta: 'Upload documents' },
    de: { intro: `wir sehen, dass Sie die Buchung Nr. <strong>${v.booking_number}</strong> für <strong>${v.motorcycle}</strong> vom <strong>${v.start_date} – ${v.end_date}</strong> begonnen, aber nicht abgeschlossen haben. Es fehlen zwei Dinge:`,
          needs: ['<strong>Zahlung</strong> über das sichere Stripe-Gateway', '<strong>Dokumente hochladen</strong> (Ausweis + Führerschein) — Mindee-OCR-Scan per Handy in 30 Sekunden'],
          backText: 'Bitte kehren Sie zur Buchung zurück und erledigen Sie beides — alle Daten sind gespeichert.',
          warn: 'Ohne Zahlung und Dokumente gibt das System keinen Zugangscode aus. Wir können den Termin nur begrenzt halten.',
          payCta: 'Zur Zahlung', docsCta: 'Dokumente hochladen' },
    nl: { intro: `we zien dat je boeking nr. <strong>${v.booking_number}</strong> voor <strong>${v.motorcycle}</strong> op <strong>${v.start_date} – ${v.end_date}</strong> bent begonnen maar niet hebt afgerond. Er ontbreken twee dingen:`,
          needs: ['<strong>Betalen</strong> via beveiligde Stripe', '<strong>Documenten uploaden</strong> (ID + rijbewijs) — Mindee OCR-scan via mobiel duurt 30 seconden'],
          backText: 'Ga terug naar je boeking en handel beide af — alle ingevulde gegevens zijn bewaard.',
          warn: 'Zonder betaling en documenten geeft het systeem geen toegangscode af. We kunnen het tijdslot beperkt vasthouden.',
          payCta: 'Doorgaan naar betaling', docsCta: 'Documenten uploaden' },
    es: { intro: `vemos que comenzaste la reserva nº <strong>${v.booking_number}</strong> para <strong>${v.motorcycle}</strong> del <strong>${v.start_date} al ${v.end_date}</strong>, pero aún no la has finalizado. Faltan dos cosas:`,
          needs: ['<strong>Pagar</strong> a través de la pasarela segura Stripe', '<strong>Subir documentos</strong> (DNI/pasaporte + permiso de conducir) — escaneo Mindee OCR desde el móvil en 30 segundos'],
          backText: 'Vuelve a tu reserva y resuelve ambas cosas — todos los datos están guardados.',
          warn: 'Sin pago ni documentos el sistema no emite el código de acceso. Solo podemos mantener la franja un tiempo limitado.',
          payCta: 'Continuar al pago', docsCta: 'Subir documentos' },
    fr: { intro: `nous avons vu que vous avez commencé la réservation n° <strong>${v.booking_number}</strong> pour <strong>${v.motorcycle}</strong> du <strong>${v.start_date} au ${v.end_date}</strong> sans la terminer. Il manque deux choses :`,
          needs: ['<strong>Payer</strong> via la passerelle sécurisée Stripe', '<strong>Télécharger les documents</strong> (CNI/passeport + permis) — scan Mindee OCR depuis le mobile en 30 secondes'],
          backText: 'Revenez à votre réservation et terminez les deux étapes — toutes les données sont sauvegardées.',
          warn: 'Sans paiement ni documents, le système ne délivre pas de code d\'accès. Nous ne pouvons réserver le créneau que pour un temps limité.',
          payCta: 'Continuer le paiement', docsCta: 'Télécharger les documents' },
    pl: { intro: `widzimy, że rozpocząłeś rezerwację nr <strong>${v.booking_number}</strong> motocykla <strong>${v.motorcycle}</strong> na <strong>${v.start_date} – ${v.end_date}</strong>, ale jej nie dokończyłeś. Brakuje dwóch rzeczy:`,
          needs: ['<strong>Zapłacić</strong> przez bezpieczną bramkę Stripe', '<strong>Przesłać dokumenty</strong> (dowód + prawo jazdy) — skan Mindee OCR z telefonu trwa 30 sekund'],
          backText: 'Wróć do rezerwacji i dokończ obie rzeczy — wszystkie dane są zapisane.',
          warn: 'Bez płatności i dokumentów system nie wyda kodu dostępu. Termin możemy utrzymać tylko przez ograniczony czas.',
          payCta: 'Przejdź do płatności', docsCta: 'Prześlij dokumenty' },
    uk: { intro: `бачимо, що ви почали бронювання № <strong>${v.booking_number}</strong> мотоцикла <strong>${v.motorcycle}</strong> на <strong>${v.start_date} – ${v.end_date}</strong>, але не завершили його. Бракує двох речей:`,
          needs: ['<strong>Оплатити</strong> через захищений шлюз Stripe', '<strong>Надіслати документи</strong> (посвідчення особи + права) — сканування Mindee OCR з телефона триває 30 секунд'],
          backText: 'Поверніться до бронювання й завершіть обидва кроки — усі дані збережено.',
          warn: 'Без оплати та документів система не видасть код доступу. Термін можемо утримувати лише обмежений час.',
          payCta: 'Перейти до оплати', docsCta: 'Надіслати документи' },
  }
  const t = T[lang]
  return `<p>${HELLO[lang]}</p>
<p>${t.intro}</p>
<ol>${t.needs.map(n => `<li>${n}</li>`).join('')}</ol>
<p>${t.backText}</p>
<div style="text-align:center;margin:24px 0">
  ${v.pay_url ? `<a href="${v.pay_url}" style="display:inline-block;background:#74FB71;color:#1a2e22;padding:14px 22px;border-radius:25px;text-decoration:none;font-weight:800;font-size:14px;margin:4px">${t.payCta}</a>` : ''}
  ${v.docs_url ? `<a href="${v.docs_url}" style="display:inline-block;background:#1a2e22;color:#74FB71;padding:14px 22px;border-radius:25px;text-decoration:none;font-weight:800;font-size:14px;margin:4px">${t.docsCta}</a>` : ''}
</div>
<p style="color:#dc2626;font-weight:700;font-style:italic">${t.warn}</p>
<p>${SIGN[lang]}</p>`
}

function renderMissingDocsBody(lang: Lang, v: Vars): string {
  // State C: paid + chybí doklady. Jen docs CTA.
  const T: Record<Lang, { paid: string; ask: string; cta: string; warn: string }> = {
    cs: { paid: `vaše rezervace č. <strong>${v.booking_number}</strong> motocyklu <strong>${v.motorcycle}</strong> na <strong>${v.start_date} – ${v.end_date}</strong> je zaplacená — děkujeme!`,
          ask: 'Aby vám dorazil <strong>přístupový kód k motorce</strong>, ještě potřebujeme naskenovat doklady (občanku/pas + řidičák). Sken přes mobil díky Mindee OCR zabere 30 vteřin.',
          cta: 'Nahrát doklady', warn: 'Bez nahraných dokladů systém kódy nevydá — na samoobslužné pobočce se bez nich dovnitř nedostanete, na obslužné pobočce bychom je museli zkontrolovat až při převzetí na místě.' },
    en: { paid: `your booking <strong>#${v.booking_number}</strong> for <strong>${v.motorcycle}</strong> on <strong>${v.start_date} – ${v.end_date}</strong> is paid — thank you!`,
          ask: 'For us to release the <strong>access code</strong>, we still need a scan of your documents (ID/passport + driver\'s license). The Mindee OCR scan takes 30 seconds on mobile.',
          cta: 'Upload documents', warn: 'Without uploaded documents the system won\'t release codes — at the self-service branch you can\'t get in without them, and at the staffed branch we would have to check your documents at handover on site.' },
    de: { paid: `Ihre Buchung Nr. <strong>${v.booking_number}</strong> für <strong>${v.motorcycle}</strong> vom <strong>${v.start_date} – ${v.end_date}</strong> ist bezahlt — danke!`,
          ask: 'Damit wir den <strong>Zugangscode zum Motorrad</strong> freigeben können, benötigen wir noch einen Scan Ihrer Dokumente (Ausweis/Pass + Führerschein). Der Mindee-OCR-Scan dauert per Handy 30 Sekunden.',
          cta: 'Dokumente hochladen', warn: 'Ohne hochgeladene Dokumente gibt das System keine Codes frei — in der Selbstbedienungsfiliale kommen Sie ohne diese nicht hinein, in der bedienten Filiale müssten wir Ihre Dokumente erst bei der Übergabe vor Ort prüfen.' },
    nl: { paid: `je boeking nr. <strong>${v.booking_number}</strong> voor <strong>${v.motorcycle}</strong> van <strong>${v.start_date} – ${v.end_date}</strong> is betaald — bedankt!`,
          ask: 'Om de <strong>toegangscode voor de motor</strong> vrij te geven hebben we nog een scan van je documenten nodig (ID/paspoort + rijbewijs). De Mindee OCR-scan duurt 30 seconden op mobiel.',
          cta: 'Documenten uploaden', warn: 'Zonder geüploade documenten geeft het systeem geen codes vrij — op de zelfbedieningsvestiging kom je zonder deze codes niet binnen, op de bemande vestiging zouden we je documenten pas bij de overdracht ter plaatse moeten controleren.' },
    es: { paid: `tu reserva nº <strong>${v.booking_number}</strong> de <strong>${v.motorcycle}</strong> del <strong>${v.start_date} al ${v.end_date}</strong> está pagada — ¡gracias!`,
          ask: 'Para liberar el <strong>código de acceso a la moto</strong> aún necesitamos un escaneo de tus documentos (DNI/pasaporte + permiso). El escaneo Mindee OCR desde el móvil tarda 30 segundos.',
          cta: 'Subir documentos', warn: 'Sin documentos subidos el sistema no libera los códigos — en la sucursal de autoservicio no podrás entrar sin ellos y en la sucursal con personal tendríamos que revisarlos allí mismo, en el momento de la entrega.' },
    fr: { paid: `votre réservation n° <strong>${v.booking_number}</strong> pour <strong>${v.motorcycle}</strong> du <strong>${v.start_date} au ${v.end_date}</strong> est payée — merci !`,
          ask: 'Pour libérer le <strong>code d\'accès à la moto</strong>, nous avons encore besoin d\'un scan de vos documents (CNI/passeport + permis). Le scan Mindee OCR depuis le mobile prend 30 secondes.',
          cta: 'Télécharger les documents', warn: 'Sans documents téléchargés, le système ne libère pas les codes — à l\'agence en libre-service, vous ne pourrez pas entrer sans eux, et à l\'agence avec personnel, nous devrions les contrôler sur place, lors de la remise.' },
    pl: { paid: `Twoja rezerwacja nr <strong>${v.booking_number}</strong> motocykla <strong>${v.motorcycle}</strong> na <strong>${v.start_date} – ${v.end_date}</strong> jest opłacona — dziękujemy!`,
          ask: 'Aby zwolnić <strong>kod dostępu do motocykla</strong>, potrzebujemy jeszcze skanu dokumentów (dowód/paszport + prawo jazdy). Skan Mindee OCR z telefonu zajmie 30 sekund.',
          cta: 'Prześlij dokumenty', warn: 'Bez przesłanych dokumentów system nie zwolni kodów — w oddziale samoobsługowym bez nich nie dostaniesz się do środka, a w oddziale z obsługą musielibyśmy sprawdzić je dopiero przy odbiorze na miejscu.' },
    uk: { paid: `Ваше бронювання № <strong>${v.booking_number}</strong> мотоцикла <strong>${v.motorcycle}</strong> на <strong>${v.start_date} – ${v.end_date}</strong> оплачено — дякуємо!`,
          ask: 'Щоб видати <strong>код доступу до мотоцикла</strong>, нам ще потрібне сканування документів (посвідчення особи/паспорт + права). Сканування Mindee OCR з телефона займе 30 секунд.',
          cta: 'Надіслати документи', warn: 'Без надісланих документів система коди не видасть — у філії самообслуговування без них ви не потрапите всередину, а у філії з персоналом нам довелося б перевіряти їх лише під час отримання на місці.' },
  }
  const t = T[lang]
  return `<p>${HELLO[lang]}</p>
<p>${t.paid}</p>
<p>${t.ask}</p>
${v.docs_url ? `<div style="text-align:center;margin:24px 0"><a href="${v.docs_url}" style="display:inline-block;background:#74FB71;color:#1a2e22;padding:14px 28px;border-radius:25px;text-decoration:none;font-weight:800;font-size:15px">${t.cta}</a></div>` : ''}
<p>${t.warn}</p>
<p>${SIGN[lang]}</p>`
}

function renderPaymentReceiptBody(lang: Lang, v: Vars): string {
  const term = `<strong>${v.start_date} – ${v.end_date}</strong>`
  const T: Record<Lang, { paid: string; attached: string; next: string; cta: string }> = {
    cs: { paid: `vaše platba za rezervaci č. <strong>${v.booking_number}</strong> motocyklu <strong>${v.motorcycle}</strong> na ${term} byla úspěšně přijata — děkujeme!`,
          attached: `V příloze najdete <strong>zálohovou fakturu</strong> a <strong>doklad o přijaté platbě</strong> (celkem ${v.total_price}).`,
          next: 'Ještě jeden krok: doplňte prosím doklady (fotky občanky líc + rub nebo pasu a řidičáku líc + rub) — teprve pak vám pošleme <strong>nájemní smlouvu a přístupové kódy</strong> k pobočce (motorka, případně šatna).',
          cta: 'Doplnit údaje' },
    en: { paid: `your payment for booking <strong>#${v.booking_number}</strong> of the motorcycle <strong>${v.motorcycle}</strong> for ${term} has been received — thank you!`,
          attached: `Attached you will find the <strong>proforma invoice</strong> and the <strong>payment receipt</strong> (total ${v.total_price}).`,
          next: 'One more step: please add your documents (photos of the front and back of your ID card or passport and of your driving licence) — only then will we send you the <strong>rental agreement and the access codes</strong> for the branch (motorcycle and, if applicable, locker room).',
          cta: 'Add details' },
    de: { paid: `Ihre Zahlung für die Buchung Nr. <strong>${v.booking_number}</strong> des Motorrads <strong>${v.motorcycle}</strong> für ${term} ist erfolgreich eingegangen — vielen Dank!`,
          attached: `Im Anhang finden Sie die <strong>Vorausrechnung</strong> und den <strong>Zahlungsbeleg</strong> (insgesamt ${v.total_price}).`,
          next: 'Noch ein Schritt: Bitte ergänzen Sie Ihre Dokumente (Fotos der Vorder- und Rückseite von Personalausweis oder Reisepass und Führerschein) — erst dann senden wir Ihnen den <strong>Mietvertrag und die Zugangscodes</strong> zur Filiale (Motorrad, ggf. Umkleide).',
          cta: 'Angaben ergänzen' },
    nl: { paid: `je betaling voor boeking nr. <strong>${v.booking_number}</strong> van de motor <strong>${v.motorcycle}</strong> voor ${term} is ontvangen — bedankt!`,
          attached: `In de bijlage vind je de <strong>proforma factuur</strong> en het <strong>betalingsbewijs</strong> (totaal ${v.total_price}).`,
          next: 'Nog één stap: vul je documenten aan (foto\'s van de voor- en achterkant van je identiteitskaart of paspoort en van je rijbewijs) — pas daarna sturen we je de <strong>huurovereenkomst en de toegangscodes</strong> voor de vestiging (motor en eventueel kleedkamer).',
          cta: 'Gegevens aanvullen' },
    es: { paid: `hemos recibido tu pago de la reserva nº <strong>${v.booking_number}</strong> de la moto <strong>${v.motorcycle}</strong> para ${term}. ¡Gracias!`,
          attached: `Adjuntamos la <strong>factura proforma</strong> y el <strong>recibo de pago</strong> (total ${v.total_price}).`,
          next: 'Un paso más: completa tus documentos (fotos del anverso y reverso del DNI o pasaporte y del permiso de conducir); solo entonces te enviaremos el <strong>contrato de alquiler y los códigos de acceso</strong> a la sucursal (moto y, en su caso, vestuario).',
          cta: 'Completar datos' },
    fr: { paid: `votre paiement pour la réservation n° <strong>${v.booking_number}</strong> de la moto <strong>${v.motorcycle}</strong> pour ${term} a bien été reçu — merci !`,
          attached: `Vous trouverez en pièce jointe la <strong>facture proforma</strong> et le <strong>reçu de paiement</strong> (total ${v.total_price}).`,
          next: 'Encore une étape : complétez vos documents (photos recto verso de votre carte d\'identité ou passeport et de votre permis de conduire) — ce n\'est qu\'ensuite que nous vous enverrons le <strong>contrat de location et les codes d\'accès</strong> à la succursale (moto et, le cas échéant, vestiaire).',
          cta: 'Compléter les données' },
    pl: { paid: `Twoja płatność za rezerwację nr <strong>${v.booking_number}</strong> motocykla <strong>${v.motorcycle}</strong> na ${term} została przyjęta — dziękujemy!`,
          attached: `W załączniku znajdziesz <strong>fakturę proforma</strong> i <strong>potwierdzenie płatności</strong> (razem ${v.total_price}).`,
          next: 'Jeszcze jeden krok: uzupełnij proszę dokumenty (zdjęcia przodu i tyłu dowodu osobistego lub paszportu oraz prawa jazdy) — dopiero wtedy wyślemy ci <strong>umowę najmu i kody dostępu</strong> do oddziału (motocykl, ewentualnie szatnia).',
          cta: 'Uzupełnij dane' },
    uk: { paid: `вашу оплату за бронювання № <strong>${v.booking_number}</strong> мотоцикла <strong>${v.motorcycle}</strong> на ${term} успішно отримано — дякуємо!`,
          attached: `У вкладенні знайдете <strong>рахунок-проформу</strong> та <strong>підтвердження оплати</strong> (разом ${v.total_price}).`,
          next: 'Ще один крок: додайте, будь ласка, документи (фото лицьового та зворотного боку ID-картки або паспорта та посвідчення водія) — лише тоді ми надішлемо вам <strong>договір оренди та коди доступу</strong> до філії (мотоцикл, за потреби роздягальня).',
          cta: 'Доповнити дані' },
  }
  const t = T[lang]
  const cta = v.docs_url
    ? `<div style="text-align:center;margin:24px 0"><a href="${v.docs_url}" style="display:inline-block;background:#74FB71;color:#1a2e22;padding:14px 28px;border-radius:25px;text-decoration:none;font-weight:800;font-size:15px">${t.cta}</a></div>\n`
    : ''
  return `<p>${HELLO[lang]}</p>
<p>${t.paid}</p>
<p>${t.attached}</p>
<p>${t.next}</p>
${cta}<p>${SIGN[lang]}</p>`
}

function renderVoucherBody(lang: Lang, v: Vars): string {
  const T: Record<Lang, { intro: string; received: string; attached: string[]; printed: string; usageH: string; usage: string[]; close: string }> = {
    cs: { intro: 'děkujeme, že jste si pro svůj dárek vybrali právě MotoGo24.',
          received: `Vaši objednávku č. <strong>${v.order_number}</strong> jsme úspěšně přijali a platba byla zpracována.`,
          attached: ['dárkový poukaz,', 'doklad o přijetí platby za nákup dárkového poukazu.'],
          printed: 'Pokud jste si objednali tištěnou verzi poukazu, právě ji pro Vás připravujeme. V nejbližších dnech ji můžete očekávat ve své poštovní schránce.',
          usageH: 'Informace k uplatnění dárkového poukazu',
          usage: ['Dárkový poukaz má platnost 3 roky od data vystavení a je možné jej uplatnit na zapůjčení motocyklu dle vlastního výběru. Obdarovaný si jednoduše rezervuje termín jízdy předem podle aktuální dostupnosti motorek prostřednictvím formuláře na webových stránkách <a href="https://www.motogo24.cz" style="color:#2563eb">motogo24.cz</a>.',
                  'Při rezervaci zadá do kolonky Slevový kód jedinečný kód uvedený na dárkovém poukazu. Jeho hodnota se automaticky odečte z ceny zapůjčení již během rezervace. Pokud je výsledná částka vyšší než hodnota poukazu, rozdíl lze pohodlně uhradit online prostřednictvím platební brány.',
                  'Dárkové poukazy je možné kombinovat a uplatnit více kódů současně. Dárkový poukaz je nutné vyčerpat jednorázově v rámci jedné rezervace.',
                  'Doporučujeme rezervovat termín s dostatečným předstihem, zejména v hlavní sezóně.'],
          close: 'Děkujeme za důvěru a přejeme mnoho radosti z darovaného zážitku.' },
    en: { intro: 'thank you for choosing MOTO GO 24 for your gift.',
          received: `We have successfully received your order <strong>#${v.order_number}</strong> and the payment has been processed.`,
          attached: ['the gift voucher,', 'the receipt for the voucher purchase.'],
          printed: 'If you ordered a printed voucher, we\'re preparing it now. You can expect it in your mailbox within the next few days.',
          usageH: 'How to redeem the voucher',
          usage: ['The gift voucher is valid for 3 years from issue date and can be used for any motorcycle rental of your choice. The recipient simply books a date in advance based on current motorcycle availability via the form at <a href="https://www.motogo24.cz" style="color:#2563eb">motogo24.cz</a>.',
                  'During booking, enter the unique code from the voucher in the Discount Code field. The value is automatically deducted from the rental price during booking. If the total exceeds the voucher value, the difference can be paid online via the payment gateway.',
                  'Vouchers can be combined and multiple codes redeemed simultaneously. A voucher must be used in full within a single booking.',
                  'We recommend booking well in advance, especially during peak season.'],
          close: 'Thank you for your trust — we wish the recipient a great experience!' },
    de: { intro: 'vielen Dank, dass Sie für Ihr Geschenk MOTO GO 24 gewählt haben.',
          received: `Wir haben Ihre Bestellung Nr. <strong>${v.order_number}</strong> erhalten und die Zahlung wurde verarbeitet.`,
          attached: ['den Geschenkgutschein,', 'die Quittung für den Gutscheinkauf.'],
          printed: 'Falls Sie einen gedruckten Gutschein bestellt haben, bereiten wir ihn vor. Sie können ihn in den nächsten Tagen in Ihrem Briefkasten erwarten.',
          usageH: 'Einlösung des Gutscheins',
          usage: ['Der Geschenkgutschein ist 3 Jahre ab Ausstellungsdatum gültig und kann für eine Motorradmiete Ihrer Wahl verwendet werden. Der Beschenkte bucht einen Termin im Voraus über das Formular auf <a href="https://www.motogo24.cz" style="color:#2563eb">motogo24.cz</a>.',
                  'Bei der Buchung den einmaligen Code aus dem Gutschein im Feld Rabattcode eingeben. Der Wert wird automatisch vom Mietpreis abgezogen. Übersteigt der Endbetrag den Gutscheinwert, kann die Differenz online über das Zahlungsportal bezahlt werden.',
                  'Gutscheine können kombiniert und mehrere Codes gleichzeitig eingelöst werden. Ein Gutschein muss innerhalb einer Buchung vollständig aufgebraucht werden.',
                  'Wir empfehlen, den Termin rechtzeitig zu buchen, besonders in der Hochsaison.'],
          close: 'Danke für Ihr Vertrauen und viel Freude mit dem geschenkten Erlebnis.' },
    nl: { intro: 'bedankt dat je voor je cadeau MOTO GO 24 hebt gekozen.',
          received: `We hebben je bestelling nr. <strong>${v.order_number}</strong> ontvangen en de betaling is verwerkt.`,
          attached: ['de cadeaubon,', 'de kwitantie voor de aankoop.'],
          printed: 'Als je een gedrukte bon hebt besteld bereiden we hem voor. Verwacht hem binnenkort in je brievenbus.',
          usageH: 'Hoe de bon te gebruiken',
          usage: ['De cadeaubon is 3 jaar geldig vanaf uitgiftedatum en kan worden gebruikt voor elke motorhuur naar keuze. De ontvanger boekt eenvoudig een datum vooraf via het formulier op <a href="https://www.motogo24.cz" style="color:#2563eb">motogo24.cz</a>.',
                  'Voer bij het boeken de unieke code uit de bon in het veld Kortingscode in. De waarde wordt automatisch van de huurprijs afgetrokken. Bij een hoger totaal wordt het verschil online betaald.',
                  'Bonnen kunnen worden gecombineerd en meerdere codes tegelijk worden ingewisseld. Een bon moet binnen één boeking volledig worden besteed.',
                  'We adviseren om vroeg te boeken, vooral in het hoogseizoen.'],
          close: 'Bedankt voor je vertrouwen — veel plezier met het cadeau!' },
    es: { intro: 'gracias por elegir MOTO GO 24 para tu regalo.',
          received: `Hemos recibido tu pedido nº <strong>${v.order_number}</strong> y el pago se ha procesado.`,
          attached: ['el cheque regalo,', 'el recibo de la compra del cheque.'],
          printed: 'Si pediste el cheque impreso lo estamos preparando. Llegará a tu buzón en los próximos días.',
          usageH: 'Cómo canjear el cheque',
          usage: ['El cheque regalo es válido durante 3 años desde su emisión y puede usarse para alquilar cualquier motocicleta. El destinatario reserva una fecha por adelantado mediante el formulario en <a href="https://www.motogo24.cz" style="color:#2563eb">motogo24.cz</a>.',
                  'Al reservar, introduce el código único del cheque en el campo Código de descuento. El valor se descuenta automáticamente. Si el total supera el valor del cheque, la diferencia se paga online.',
                  'Los cheques se pueden combinar y canjear varios códigos a la vez. Un cheque debe utilizarse íntegramente en una única reserva.',
                  'Recomendamos reservar con antelación, sobre todo en temporada alta.'],
          close: '¡Gracias por tu confianza y mucha suerte con la experiencia regalada!' },
    fr: { intro: 'merci d\'avoir choisi MOTO GO 24 pour votre cadeau.',
          received: `Nous avons bien reçu votre commande n° <strong>${v.order_number}</strong> et le paiement est confirmé.`,
          attached: ['le bon cadeau,', 'le reçu de l\'achat.'],
          printed: 'Si vous avez commandé une version imprimée, nous la préparons. Vous la recevrez dans votre boîte aux lettres sous quelques jours.',
          usageH: 'Comment utiliser le bon',
          usage: ['Le bon cadeau est valable 3 ans à compter de la date d\'émission et peut être utilisé pour la location d\'une moto au choix. Le bénéficiaire réserve une date à l\'avance via le formulaire sur <a href="https://www.motogo24.cz" style="color:#2563eb">motogo24.cz</a>.',
                  'Lors de la réservation, saisissez le code unique du bon dans le champ Code de réduction. La valeur est automatiquement déduite. Si le total dépasse la valeur du bon, le complément est réglé en ligne.',
                  'Les bons peuvent être combinés et plusieurs codes utilisés simultanément. Un bon doit être utilisé entièrement dans une seule réservation.',
                  'Nous recommandons de réserver à l\'avance, surtout en haute saison.'],
          close: 'Merci de votre confiance et profitez bien de l\'expérience offerte !' },
    pl: { intro: 'dziękujemy, że na prezent wybrałeś MOTO GO 24.',
          received: `Otrzymaliśmy zamówienie nr <strong>${v.order_number}</strong>, a płatność została zaksięgowana.`,
          attached: ['voucher prezentowy,', 'potwierdzenie zakupu vouchera.'],
          printed: 'Jeśli zamówiłeś wersję drukowaną, przygotowujemy ją. Spodziewaj się jej w skrzynce w najbliższych dniach.',
          usageH: 'Jak wykorzystać voucher',
          usage: ['Voucher jest ważny 3 lata od daty wystawienia i można go wykorzystać na wynajem dowolnego motocykla. Obdarowany rezerwuje termin z wyprzedzeniem przez formularz na <a href="https://www.motogo24.cz" style="color:#2563eb">motogo24.cz</a>.',
                  'Podczas rezerwacji wpisz unikalny kod z vouchera w polu Kod rabatowy. Wartość zostanie automatycznie odjęta od ceny. Jeśli kwota przewyższa wartość vouchera, różnicę można dopłacić online.',
                  'Vouchery można łączyć i jednocześnie wymieniać kilka kodów. Voucher trzeba wykorzystać w całości w ramach jednej rezerwacji.',
                  'Polecamy rezerwować z wyprzedzeniem, zwłaszcza w wysokim sezonie.'],
          close: 'Dziękujemy za zaufanie i życzymy obdarowanemu wspaniałych wrażeń!' },
    uk: { intro: 'дякуємо, що обрали MOTO GO 24 як подарунок.',
          received: `Ми отримали замовлення № <strong>${v.order_number}</strong>, оплату зараховано.`,
          attached: ['подарунковий сертифікат,', 'підтвердження купівлі сертифіката.'],
          printed: 'Якщо ви замовили друковану версію, ми її готуємо. Найближчими днями чекайте на неї у поштовій скриньці.',
          usageH: 'Як скористатися сертифікатом',
          usage: ['Сертифікат дійсний 3 роки від дати видачі й діє на оренду будь-якого мотоцикла. Обдарований бронює термін заздалегідь через форму на <a href="https://www.motogo24.cz" style="color:#2563eb">motogo24.cz</a>.',
                  'Під час бронювання введіть унікальний код із сертифіката в поле «Знижковий код». Суму буде автоматично віднято від ціни. Якщо ціна перевищує номінал сертифіката, різницю можна доплатити онлайн.',
                  'Сертифікати можна поєднувати й використати кілька кодів одночасно. Сертифікат треба використати повністю в межах одного бронювання.',
                  'Радимо бронювати заздалегідь, особливо у високий сезон.'],
          close: 'Дякуємо за довіру й бажаємо обдарованому чудових вражень!' },
  }
  const t = T[lang]

  // Voucher codes inline — parse `v.voucher_code` jako comma-separated "MGABCDEF (200 Kč), MGGHIJKL (300 Kč)"
  // (formát z webhook-receiver/payment-confirmers.ts confirmShopPayment).
  const codeLabel: Record<Lang, string> = {
    cs: 'Kód poukazu', en: 'Voucher code', de: 'Gutscheincode', nl: 'Bon code',
    es: 'Código', fr: 'Code', pl: 'Kod vouchera', uk: 'Код сертифіката',
  }
  const validUntilLabel: Record<Lang, string> = {
    cs: 'Platnost do', en: 'Valid until', de: 'Gültig bis', nl: 'Geldig tot',
    es: 'Válido hasta', fr: 'Valable jusqu\'au', pl: 'Ważny do', uk: 'Дійсний до',
  }
  const codesRaw = (v.voucher_code || '').trim()
  let codesBlock = ''
  if (codesRaw) {
    const parts = codesRaw.split(/,\s*/).filter(Boolean)
    const cards = parts.map((p) => {
      // "MGABCDEF (200 Kč)" → code + amount
      const m = p.match(/^([A-Z0-9]+)\s*(?:\(([^)]+)\))?/)
      const code = m?.[1] || p
      const amount = m?.[2] || ''
      return `<div style="background:#dcfce7;border:2px dashed #74FB71;border-radius:12px;padding:18px 16px;margin:0 0 12px;text-align:center">
        <div style="font-size:10px;font-weight:700;color:#166534;letter-spacing:2px;text-transform:uppercase;margin-bottom:6px">${codeLabel[lang]}</div>
        <div style="font-size:24px;font-weight:900;font-family:'Courier New',monospace;letter-spacing:3px;color:#0a1f15">${code}</div>
        ${amount ? `<div style="font-size:16px;font-weight:800;color:#166534;margin-top:6px">${amount}</div>` : ''}
        ${v.voucher_expiry ? `<div style="font-size:11px;color:#166534;margin-top:6px">${validUntilLabel[lang]}: <strong>${v.voucher_expiry}</strong></div>` : ''}
      </div>`
    }).join('')
    codesBlock = `<div style="margin:20px 0">${cards}</div>`
  }

  const attachedH: Record<Lang, string> = {
    cs: 'V příloze tohoto e-mailu najdete:', en: 'You will find attached:', de: 'Im Anhang finden Sie:',
    nl: 'In de bijlage vind je:', es: 'Adjunto encontrarás:', fr: 'Vous trouverez en pièce jointe :',
    pl: 'W załączniku znajdziesz:', uk: 'У вкладенні ви знайдете:',
  }
  return `<p>${HELLO[lang]}</p>
<p>${t.intro}</p>
<p>${t.received}</p>
${codesBlock}
<p>${attachedH[lang]}</p>
<ul>${t.attached.map(a => `<li>${a}</li>`).join('')}</ul>
<p>${t.printed}</p>
<h3 style="color:#1a2e22;font-size:15px;margin-top:24px">${t.usageH}</h3>
${t.usage.map(p => `<p>${p}</p>`).join('')}
<p>${t.close}</p>
<p>${SIGN[lang]}</p>`
}

function renderShopConfirmedBody(lang: Lang, v: Vars): string {
  const T: Record<Lang, { intro: string; orderNum: string; total: string; ship: string; attached: string; followup: string; help: string; closing: string }> = {
    cs: { intro: 'děkujeme za vaši objednávku v e-shopu MotoGo24. Vaši platbu jsme úspěšně přijali.',
          orderNum: 'Číslo objednávky:', total: 'Celková cena:', ship: 'Doprava:',
          attached: 'V příloze najdete <strong>doklad o přijaté platbě</strong>.',
          followup: 'Jakmile vaši objednávku připravíme a předáme přepravci, pošleme vám e-mail s tracking číslem a finální fakturou.',
          help: 'Pokud máte jakýkoliv dotaz, jsme vám k dispozici.', closing: 'S pozdravem,' },
    en: { intro: 'thank you for your order at MOTO GO 24 e-shop. We have received your payment.',
          orderNum: 'Order number:', total: 'Total:', ship: 'Shipping:',
          attached: 'Attached you\'ll find the <strong>payment receipt</strong>.',
          followup: 'Once we ship your order, we\'ll send you an email with tracking number and the final invoice.',
          help: 'If you have any questions, we\'re here to help.', closing: 'Best regards,' },
    de: { intro: 'vielen Dank für Ihre Bestellung im MOTO GO 24 Shop. Ihre Zahlung ist eingegangen.',
          orderNum: 'Bestellnummer:', total: 'Gesamtpreis:', ship: 'Versand:',
          attached: 'Im Anhang finden Sie den <strong>Zahlungsbeleg</strong>.',
          followup: 'Sobald wir Ihre Bestellung versenden, erhalten Sie eine E-Mail mit Sendungsnummer und Endrechnung.',
          help: 'Bei Fragen sind wir für Sie da.', closing: 'Mit freundlichen Grüßen,' },
    nl: { intro: 'bedankt voor je bestelling bij MOTO GO 24. Je betaling is ontvangen.',
          orderNum: 'Bestelnummer:', total: 'Totaal:', ship: 'Verzending:',
          attached: 'In de bijlage vind je het <strong>betalingsbewijs</strong>.',
          followup: 'Zodra we je bestelling verzenden, ontvang je een e-mail met track & trace en de eindfactuur.',
          help: 'Heb je vragen? We helpen je graag.', closing: 'Met vriendelijke groet,' },
    es: { intro: 'gracias por tu pedido en la tienda MOTO GO 24. Hemos recibido tu pago.',
          orderNum: 'Nº de pedido:', total: 'Total:', ship: 'Envío:',
          attached: 'Adjuntamos el <strong>recibo de pago</strong>.',
          followup: 'Cuando enviemos tu pedido, te mandaremos un email con número de seguimiento y la factura final.',
          help: 'Si tienes preguntas, estamos para ayudarte.', closing: 'Saludos cordiales,' },
    fr: { intro: 'merci pour votre commande dans la boutique MOTO GO 24. Votre paiement est bien reçu.',
          orderNum: 'Numéro de commande :', total: 'Total :', ship: 'Livraison :',
          attached: 'Vous trouverez en pièce jointe le <strong>reçu de paiement</strong>.',
          followup: 'Dès l\'expédition, nous vous enverrons un e-mail avec le numéro de suivi et la facture finale.',
          help: 'Pour toute question, nous restons à votre disposition.', closing: 'Cordialement,' },
    pl: { intro: 'dziękujemy za zamówienie w sklepie MOTO GO 24. Twoja płatność została przyjęta.',
          orderNum: 'Numer zamówienia:', total: 'Suma:', ship: 'Dostawa:',
          attached: 'W załączniku znajdziesz <strong>potwierdzenie wpłaty</strong>.',
          followup: 'Po wysyłce otrzymasz e-mail z numerem przesyłki i fakturą końcową.',
          help: 'W razie pytań jesteśmy do dyspozycji.', closing: 'Pozdrawiamy,' },
    uk: { intro: 'дякуємо за замовлення в магазині MOTO GO 24. Вашу оплату прийнято.',
          orderNum: 'Номер замовлення:', total: 'Разом:', ship: 'Доставка:',
          attached: 'У вкладенні знайдете <strong>підтвердження оплати</strong>.',
          followup: 'Після відправлення ви отримаєте e-mail із номером посилки та остаточним рахунком.',
          help: 'Якщо виникнуть питання, ми до ваших послуг.', closing: 'З повагою,' },
  }
  const t = T[lang]
  return `<p>${HELLO[lang]}</p>
<p>${t.intro}</p>
<table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px">
  <tr><td style="padding:6px 0;color:#6b7280">${t.orderNum}</td><td style="padding:6px 0;font-weight:700;color:#0f1a14">${v.order_number}</td></tr>
  <tr><td style="padding:6px 0;color:#6b7280">${t.total}</td><td style="padding:6px 0;font-weight:700;color:#0f1a14">${v.total_price}</td></tr>
  ${v.shipping_cost ? `<tr><td style="padding:6px 0;color:#6b7280">${t.ship}</td><td style="padding:6px 0;color:#0f1a14">${v.shipping_cost}</td></tr>` : ''}
</table>
<p>${t.attached}</p>
<p>${t.followup}</p>
<p>${t.help}</p>
<p>${t.closing}<br>${SIGN[lang]}</p>`
}

function renderShopShippedBody(lang: Lang, v: Vars): string {
  const T: Record<Lang, { intro: string; trackNum: string; trackUrl: string; attached: string; thanks: string; closing: string }> = {
    cs: { intro: `vaše objednávka č. <strong>${v.order_number}</strong> byla odeslána a brzy dorazí k vám.`,
          trackNum: 'Číslo zásilky:', trackUrl: 'Sledování:',
          attached: 'V příloze najdete <strong>konečnou fakturu</strong> za tuto objednávku.',
          thanks: 'Děkujeme za nákup u MOTO GO 24 a věříme, že budete s nákupem spokojeni.', closing: 'S pozdravem,' },
    en: { intro: `your order <strong>#${v.order_number}</strong> has been shipped and will reach you soon.`,
          trackNum: 'Tracking number:', trackUrl: 'Track at:',
          attached: 'Attached you\'ll find the <strong>final invoice</strong> for this order.',
          thanks: 'Thank you for shopping at MOTO GO 24 — we hope you\'ll love your purchase.', closing: 'Best regards,' },
    de: { intro: `Ihre Bestellung Nr. <strong>${v.order_number}</strong> wurde versandt und erreicht Sie bald.`,
          trackNum: 'Sendungsnummer:', trackUrl: 'Verfolgen unter:',
          attached: 'Im Anhang finden Sie die <strong>Endrechnung</strong> zu dieser Bestellung.',
          thanks: 'Danke für Ihren Einkauf bei MOTO GO 24 — wir hoffen, Sie sind zufrieden.', closing: 'Mit freundlichen Grüßen,' },
    nl: { intro: `je bestelling nr. <strong>${v.order_number}</strong> is verzonden en komt binnenkort aan.`,
          trackNum: 'Trackingnummer:', trackUrl: 'Volgen op:',
          attached: 'In de bijlage vind je de <strong>eindfactuur</strong> voor deze bestelling.',
          thanks: 'Bedankt voor je aankoop bij MOTO GO 24 — we hopen dat je tevreden bent.', closing: 'Met vriendelijke groet,' },
    es: { intro: `tu pedido nº <strong>${v.order_number}</strong> ha sido enviado y llegará pronto.`,
          trackNum: 'Nº de seguimiento:', trackUrl: 'Sigue en:',
          attached: 'Adjuntamos la <strong>factura final</strong> de este pedido.',
          thanks: '¡Gracias por comprar en MOTO GO 24 — esperamos que disfrutes tu compra!', closing: 'Saludos cordiales,' },
    fr: { intro: `votre commande n° <strong>${v.order_number}</strong> a été expédiée et vous parviendra sous peu.`,
          trackNum: 'Numéro de suivi :', trackUrl: 'Suivi sur :',
          attached: 'Vous trouverez en pièce jointe la <strong>facture finale</strong> de cette commande.',
          thanks: 'Merci pour votre achat chez MOTO GO 24 — nous espérons qu\'il vous plaira.', closing: 'Cordialement,' },
    pl: { intro: `Twoje zamówienie nr <strong>${v.order_number}</strong> zostało wysłane i wkrótce dotrze.`,
          trackNum: 'Numer przesyłki:', trackUrl: 'Śledzenie:',
          attached: 'W załączniku znajdziesz <strong>fakturę końcową</strong> do tego zamówienia.',
          thanks: 'Dziękujemy za zakupy w MOTO GO 24 — mamy nadzieję, że będziesz zadowolony.', closing: 'Pozdrawiamy,' },
    uk: { intro: `Ваше замовлення № <strong>${v.order_number}</strong> відправлено й невдовзі надійде.`,
          trackNum: 'Номер посилки:', trackUrl: 'Відстеження:',
          attached: 'У вкладенні знайдете <strong>остаточний рахунок</strong> до цього замовлення.',
          thanks: 'Дякуємо за покупку в MOTO GO 24 — сподіваємося, ви будете задоволені.', closing: 'З повагою,' },
  }
  const t = T[lang]
  return `<p>${HELLO[lang]}</p>
<p>${t.intro}</p>
${v.tracking_number ? `<table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px">
  <tr><td style="padding:6px 0;color:#6b7280">${t.trackNum}</td><td style="padding:6px 0;font-weight:700;color:#0f1a14;font-family:monospace">${v.tracking_number}</td></tr>
  ${v.tracking_url ? `<tr><td style="padding:6px 0;color:#6b7280">${t.trackUrl}</td><td style="padding:6px 0"><a href="${v.tracking_url}" style="color:#2563eb">${v.tracking_url}</a></td></tr>` : ''}
</table>` : ''}
<p>${t.attached}</p>
<p>${t.thanks}</p>
<p>${t.closing}<br>${SIGN[lang]}</p>`
}

// DB hodnoty metod nejsou jednotné ('store'/'pickup'/'branch'/'rental'/'' =
// pobočka, jen 'delivery' = adresa) — zákazníkovi patří popisek, ne syrová hodnota.
const METHOD_LABELS: Record<Lang, { branch: string; delivery: string }> = {
  cs: { branch: 'Na pobočce', delivery: 'Přistavení na adresu' },
  en: { branch: 'At the branch', delivery: 'Delivery to address' },
  de: { branch: 'In der Filiale', delivery: 'Lieferung an Adresse' },
  nl: { branch: 'Bij het filiaal', delivery: 'Bezorging op adres' },
  es: { branch: 'En la sucursal', delivery: 'Entrega a domicilio' },
  fr: { branch: 'En agence', delivery: "Livraison à l'adresse" },
  pl: { branch: 'W oddziale', delivery: 'Dostawa na adres' },
  uk: { branch: 'У філії', delivery: 'Доставка на адресу' },
}

function renderModifiedBody(lang: Lang, v: Vars): string {
  const L = DIFF_LABELS[lang]
  const mLbl = (m?: string) => m ? (m === 'delivery' ? METHOD_LABELS[lang].delivery : METHOD_LABELS[lang].branch) : ''
  // pickup_time/return_time je text 'HH:MM' — pokud je vyplněný, přilepíme za adresu
  const pickupOrig = [mLbl(v.original_pickup_method), v.original_pickup_address, v.original_pickup_time ? '@' + v.original_pickup_time : ''].filter(Boolean).join(' — ')
  const pickupNew  = [mLbl(v.pickup_method), v.pickup_address, v.pickup_time ? '@' + v.pickup_time : ''].filter(Boolean).join(' — ')
  const returnOrig = [mLbl(v.original_return_method), v.original_return_address, v.original_return_time ? '@' + v.original_return_time : ''].filter(Boolean).join(' — ')
  const returnNew  = [mLbl(v.return_method), v.return_address, v.return_time ? '@' + v.return_time : ''].filter(Boolean).join(' — ')

  const pd = Number((v.price_difference || '0').toString().replace(/\s/g, '').replace(',', '.')) || 0

  const intros: Record<Lang, string> = {
    cs: `vaše rezervace č. <strong>${v.booking_number}</strong> byla upravena. Níže najdete kompletní přehled změn — původní hodnoty jsou přeškrtnuté, nové zvýrazněné zeleně.`,
    en: `your booking <strong>#${v.booking_number}</strong> has been updated. Below is the full overview of changes — original values are struck through, new ones are highlighted green.`,
    de: `Ihre Buchung Nr. <strong>${v.booking_number}</strong> wurde geändert. Unten finden Sie die vollständige Übersicht der Änderungen — Originalwerte sind durchgestrichen, neue grün hervorgehoben.`,
    nl: `je boeking nr. <strong>${v.booking_number}</strong> is bijgewerkt. Hieronder zie je het volledige overzicht — originele waarden zijn doorgestreept, nieuwe groen gemarkeerd.`,
    es: `tu reserva nº <strong>${v.booking_number}</strong> ha sido actualizada. A continuación el resumen completo de los cambios — los valores originales aparecen tachados y los nuevos resaltados en verde.`,
    fr: `votre réservation n° <strong>${v.booking_number}</strong> a été modifiée. Ci-dessous le récapitulatif complet — les valeurs originales sont barrées, les nouvelles surlignées en vert.`,
    pl: `Twoja rezerwacja nr <strong>${v.booking_number}</strong> została zmieniona. Poniżej pełne podsumowanie zmian — pierwotne wartości są przekreślone, nowe wyróżnione na zielono.`,
    uk: `Ваше бронювання № <strong>${v.booking_number}</strong> змінено. Нижче повний огляд змін — початкові значення закреслені, нові виділені зеленим.`,
  }
  // Vratka: cíl peněz dle způsobu platby — Stripe → zpět na kartu; bez Stripe
  // platby (QR/převod/hotově; v.refund_manual='true' nastavuje index.ts) →
  // PŘEVODEM NA ÚČET do 14 dnů.
  const refundManual = String(v.refund_manual || '') === 'true'
  const refundTail: Record<Lang, string> = refundManual
    ? {
        cs: 'Částku vrátíme převodem na váš účet do 14 dnů.',
        en: 'The amount will be returned by bank transfer to your account within 14 days.',
        de: 'Der Betrag wird innerhalb von 14 Tagen per Überweisung auf Ihr Konto zurückerstattet.',
        nl: 'Het bedrag wordt binnen 14 dagen per bankoverschrijving op je rekening teruggestort.',
        es: 'El importe se devolverá mediante transferencia bancaria a tu cuenta en un plazo de 14 días.',
        fr: 'La somme sera remboursée par virement sur votre compte sous 14 jours.',
        pl: 'Kwotę zwrócimy przelewem na Twoje konto w ciągu 14 dni.',
        uk: 'Суму повернемо банківським переказом на ваш рахунок протягом 14 днів.',
      }
    : {
        cs: 'Refund jde zpět na původní platební kartu.',
        en: 'The amount returns to your original card.',
        de: 'Betrag geht zurück auf Ihre ursprüngliche Karte.',
        nl: 'Bedrag terug op je oorspronkelijke kaart.',
        es: 'El importe vuelve a tu tarjeta original.',
        fr: 'La somme retourne sur votre carte d\'origine.',
        pl: 'Środki wracają na pierwotną kartę.',
        uk: 'Кошти повертаються на початкову картку.',
      }
  const priceMsgs: Record<Lang, { plus: string; minus: string }> = {
    cs: { plus: `K úpravě se vztahuje <strong>doplatek ${v.price_difference}</strong>. Po platbě dorazí doklad k přijaté platbě.`,                  minus: (v.refund_state === 'deferred' ? modifiedRefundDeferredNote('cs', v.price_difference) : `K úpravě se vztahuje <strong>vrácení ${v.price_difference}</strong> formou dobropisu, který najdete v příloze. ${refundTail.cs}`) },
    en: { plus: `An additional payment of <strong>${v.price_difference}</strong> applies. The payment receipt will follow after payment.`,    minus: (v.refund_state === 'deferred' ? modifiedRefundDeferredNote('en', v.price_difference) : `A refund of <strong>${v.price_difference}</strong> applies as a credit note (attached). ${refundTail.en}`) },
    de: { plus: `Es fällt eine Nachzahlung von <strong>${v.price_difference}</strong> an. Der Beleg folgt nach Zahlungseingang.`,           minus: (v.refund_state === 'deferred' ? modifiedRefundDeferredNote('de', v.price_difference) : `Eine Rückerstattung von <strong>${v.price_difference}</strong> wird als Gutschrift (Anhang) erstattet — ${refundTail.de}`) },
    nl: { plus: `Er volgt een bijbetaling van <strong>${v.price_difference}</strong>. Het betalingsbewijs komt na betaling.`,             minus: (v.refund_state === 'deferred' ? modifiedRefundDeferredNote('nl', v.price_difference) : `Een terugbetaling van <strong>${v.price_difference}</strong> wordt verwerkt als creditnota (bijlage) — ${refundTail.nl}`) },
    es: { plus: `Se aplica un pago adicional de <strong>${v.price_difference}</strong>. El comprobante llegará tras el pago.`,             minus: (v.refund_state === 'deferred' ? modifiedRefundDeferredNote('es', v.price_difference) : `Se aplica un reembolso de <strong>${v.price_difference}</strong> mediante nota de crédito (adjunta) — ${refundTail.es}`) },
    fr: { plus: `Un supplément de <strong>${v.price_difference}</strong> s'applique. Le justificatif suivra après paiement.`,              minus: (v.refund_state === 'deferred' ? modifiedRefundDeferredNote('fr', v.price_difference) : `Un remboursement de <strong>${v.price_difference}</strong> est émis sous forme d'avoir (joint) — ${refundTail.fr}`) },
    pl: { plus: `Wymagana jest dopłata <strong>${v.price_difference}</strong>. Potwierdzenie płatności nadejdzie po płatności.`,                 minus: (v.refund_state === 'deferred' ? modifiedRefundDeferredNote('pl', v.price_difference) : `Zwrot <strong>${v.price_difference}</strong> w formie noty kredytowej (załącznik) — ${refundTail.pl}`) },
    uk: { plus: `Потрібна доплата <strong>${v.price_difference}</strong>. Підтвердження оплати надійде після платежу.`,                          minus: (v.refund_state === 'deferred' ? modifiedRefundDeferredNote('uk', v.price_difference) : `Повернення <strong>${v.price_difference}</strong> у формі кредит-ноти (у вкладенні) — ${refundTail.uk}`) },
  }
  const attachInfo: Record<Lang, string> = {
    cs: `V příloze najdete <strong>aktualizovanou nájemní smlouvu, VOP</strong> a všechny <strong>nové doklady</strong> (zálohová faktura, doklad o platbě, případně dobropis).`,
    en: `Attached you'll find the <strong>updated rental agreement, terms</strong> and all <strong>new documents</strong> (proforma invoice, payment receipt, or credit note as applicable).`,
    de: `Im Anhang finden Sie den <strong>aktualisierten Mietvertrag, AGB</strong> und alle <strong>neuen Belege</strong> (Vorausrechnung, Zahlungsbeleg bzw. Gutschrift).`,
    nl: `In de bijlage vind je de <strong>bijgewerkte huurovereenkomst, voorwaarden</strong> en alle <strong>nieuwe documenten</strong> (proforma factuur, betalingsbewijs of creditnota).`,
    es: `Adjuntamos el <strong>contrato de alquiler actualizado, condiciones</strong> y todos los <strong>nuevos documentos</strong> (factura proforma, recibo de pago o nota de crédito).`,
    fr: `Vous trouverez en pièce jointe le <strong>contrat de location mis à jour, CGV</strong> et tous les <strong>nouveaux justificatifs</strong> (facture proforma, reçu, ou avoir).`,
    pl: `W załączniku znajdziesz <strong>zaktualizowaną umowę najmu, regulamin</strong> i wszystkie <strong>nowe dokumenty</strong> (faktura proforma, dowód wpłaty lub nota kredytowa).`,
    uk: `У вкладенні знайдете <strong>оновлений договір оренди, умови</strong> та всі <strong>нові документи</strong> (рахунок-проформа, підтвердження оплати або кредит-нота).`,
  }
  const verify: Record<Lang, string> = {
    cs: `Pokud změnu neiniciovali jste vy a jde o nesrovnalost, ihned nás kontaktujte na`,
    en: `If you didn't initiate this change and it looks suspicious, contact us immediately at`,
    de: `Falls Sie diese Änderung nicht selbst veranlasst haben und sie verdächtig wirkt, kontaktieren Sie uns sofort unter`,
    nl: `Heb je deze wijziging niet zelf aangevraagd en lijkt het verdacht, neem dan direct contact op via`,
    es: `Si no iniciaste este cambio y parece sospechoso, contáctanos de inmediato en`,
    fr: `Si vous n'êtes pas à l'origine de ce changement et qu'il semble suspect, contactez-nous immédiatement à`,
    pl: `Jeśli to nie Ty zainicjowałeś tę zmianę i wygląda podejrzanie, skontaktuj się z nami natychmiast pod`,
    uk: `Якщо цю зміну ініціювали не ви й вона виглядає підозріло, негайно зв’яжіться з нами:`,
  }
  const closing: Record<Lang, string> = {
    cs: 'S pozdravem,', en: 'Best regards,', de: 'Mit freundlichen Grüßen,',
    nl: 'Met vriendelijke groet,', es: 'Saludos cordiales,', fr: 'Cordialement,', pl: 'Pozdrawiamy,', uk: 'З повагою,',
  }

  let priceMessage = ''
  if (pd > 0) priceMessage = `<p>${priceMsgs[lang].plus}</p>`
  else if (pd < 0) priceMessage = `<p>${priceMsgs[lang].minus}</p>`
  // Výměna motorky přesunula sjednaný odvoz na navazující rezervaci (return-moved.ts) — jinak ''.
  const movedNote = returnMovedNote(lang, v)
  if (movedNote) priceMessage = `<p>${movedNote}</p>` + priceMessage
  const swapNote = swapMovedNote(lang, v)
  if (swapNote) priceMessage = `<p>${swapNote}</p>` + priceMessage

  return `<p>${HELLO[lang]}</p>
<p>${intros[lang]}</p>
<table style="width:100%;border-collapse:collapse;margin:16px 0;border:1px solid #e5e7eb">
  <thead>
    <tr style="background:#f9fafb">
      <th style="padding:10px 12px;text-align:left;font-size:11px;color:#6b7280;letter-spacing:.5px;text-transform:uppercase">${L.uda}</th>
      <th style="padding:10px 12px;text-align:left;font-size:11px;color:#6b7280;letter-spacing:.5px;text-transform:uppercase">${L.old}</th>
      <th style="padding:10px 12px;text-align:left;font-size:11px;color:#6b7280;letter-spacing:.5px;text-transform:uppercase">${L.new}</th>
    </tr>
  </thead>
  <tbody>
    ${renderDiffRow(L.moto,   v.original_motorcycle,    v.motorcycle)}
    ${renderDiffRow(L.from,   v.original_start_date,    v.start_date)}
    ${renderDiffRow(L.to,     v.original_end_date,      v.end_date)}
    ${renderDiffRow(L.pickup, pickupOrig,               pickupNew)}
    ${renderDiffRow(L.ret,    returnOrig,               returnNew)}
    ${renderDiffRow(L.total,  v.original_total_price,   v.total_price)}
  </tbody>
</table>
${priceMessage}${v.gate_codes_block || ''}
<p>${attachInfo[lang]}</p>
<p>${verify[lang]} <a href="mailto:info@motogo24.cz" style="color:#2563eb">info@motogo24.cz</a>.</p>
<p>${closing[lang]}<br>${SIGN[lang]}</p>`
}

// =============================================================================
// PUBLIC API
// =============================================================================

/** Render subject + body for a given (slug, lang). Falls back to 'cs' if lang missing. */
export function renderEmail(
  slug: string,
  lang: Lang,
  vars: Vars
): { subject: string; body: string } | null {
  const subjFns = SUBJECTS[slug]
  const bodyFns = BODIES[slug]
  if (!subjFns || !bodyFns) return null
  const subjectFn = subjFns[lang] || subjFns.cs
  const bodyFn = bodyFns[lang] || bodyFns.cs
  return { subject: subjectFn(vars), body: bodyFn(vars) }
}

/** Per-lang sign-off (for help card / footer in wrapInBrandedLayout). */
export function signOff(lang: Lang): string { return SIGN[lang] || SIGN.cs }
export function helloPhrase(lang: Lang): string { return HELLO[lang] || HELLO.cs }

/** Per-lang labels for the help card "Have a question?" + CTA. */
export function helpCardLabels(lang: Lang): { title: string; body: string; cta: string } {
  const map: Record<Lang, { title: string; body: string; cta: string }> = {
    cs: { title: 'Máš dotaz?',            body: 'Pokud budeš mít jakýkoliv dotaz, jsme ti k dispozici.',       cta: 'info@motogo24.cz' },
    en: { title: 'Have a question?',      body: 'If you have any questions, we\'re here to help.',              cta: 'info@motogo24.cz' },
    de: { title: 'Haben Sie eine Frage?', body: 'Bei Fragen sind wir gerne für Sie da.',                         cta: 'info@motogo24.cz' },
    nl: { title: 'Heb je een vraag?',     body: 'Heb je vragen? We helpen je graag.',                            cta: 'info@motogo24.cz' },
    es: { title: '¿Tienes preguntas?',    body: 'Si tienes alguna pregunta, estamos para ayudarte.',             cta: 'info@motogo24.cz' },
    fr: { title: 'Une question ?',        body: 'Pour toute question, nous sommes à votre disposition.',         cta: 'info@motogo24.cz' },
    pl: { title: 'Masz pytanie?',         body: 'W razie pytań jesteśmy do dyspozycji.',                         cta: 'info@motogo24.cz' },
    uk: { title: 'Маєте питання?',        body: 'Якщо виникнуть питання, ми до ваших послуг.',                   cta: 'info@motogo24.cz' },
  }
  return map[lang] || map.cs
}

// =============================================================================
// INVOICE EMAIL i18n — subject + intro/closing pro send-invoice-email
// (Tabulka s detaily faktury zůstává CZ — čísla/data jsou neutral. Faktura
//  jako příloha je vždy CZ per Q3a — zákonný požadavek pro CZ účetnictví.)
// =============================================================================

/** Per-lang label pro typ faktury (zálohová / konečná / doklad / e-shop). */
export function invoiceTypeLabel(invType: string, lang: Lang): string {
  const map: Record<string, Record<Lang, string>> = {
    advance:         { cs: 'Zálohová faktura', en: 'Proforma invoice',  de: 'Vorausrechnung', nl: 'Proforma factuur', es: 'Factura proforma',  fr: 'Facture proforma',   pl: 'Faktura proforma', uk: 'Рахунок-проформа' },
    proforma:        { cs: 'Zálohová faktura', en: 'Proforma invoice',  de: 'Vorausrechnung', nl: 'Proforma factuur', es: 'Factura proforma',  fr: 'Facture proforma',   pl: 'Faktura proforma', uk: 'Рахунок-проформа' },
    final:           { cs: 'Konečná faktura',  en: 'Final invoice',     de: 'Endrechnung',    nl: 'Eindfactuur',      es: 'Factura final',     fr: 'Facture finale',     pl: 'Faktura końcowa', uk: 'Остаточний рахунок' },
    issued:          { cs: 'Faktura vydaná',   en: 'Invoice',           de: 'Rechnung',       nl: 'Factuur',          es: 'Factura',           fr: 'Facture',            pl: 'Faktura', uk: 'Рахунок' },
    payment_receipt: { cs: 'Doklad o platbě',  en: 'Payment receipt',   de: 'Zahlungsbeleg',  nl: 'Betalingsbewijs',  es: 'Recibo de pago',    fr: 'Reçu de paiement',   pl: 'Potwierdzenie płatności', uk: 'Підтвердження оплати' },
    shop_final:      { cs: 'Faktura — e-shop', en: 'Invoice — shop',    de: 'Rechnung — Shop',nl: 'Factuur — shop',   es: 'Factura — tienda',  fr: 'Facture — boutique', pl: 'Faktura — sklep', uk: 'Рахунок — магазин' },
    shop_proforma:   { cs: 'Proforma — e-shop',en: 'Proforma — shop',   de: 'Proforma — Shop',nl: 'Proforma — shop',  es: 'Proforma — tienda', fr: 'Proforma — boutique',pl: 'Proforma — sklep', uk: 'Проформа — магазин' },
  }
  return map[invType]?.[lang] || map[invType]?.cs || 'Faktura'
}

/** Per-lang subject + intro/closing pro send-invoice-email. */
export function invoiceEmailSnippets(invType: string, lang: Lang, vars: Vars): {
  subject: string; intro: string; tableLabels: { num: string; issue: string; due: string; vs: string; total: string }; outro: string; closing: string;
} {
  const label = invoiceTypeLabel(invType, lang)
  const SUBJ: Record<Lang, string> = {
    cs: `${label} č. ${vars.invoice_number} — MOTO GO 24`,
    en: `${label} #${vars.invoice_number} — MOTO GO 24`,
    de: `${label} Nr. ${vars.invoice_number} — MOTO GO 24`,
    nl: `${label} nr. ${vars.invoice_number} — MOTO GO 24`,
    es: `${label} nº ${vars.invoice_number} — MOTO GO 24`,
    fr: `${label} n° ${vars.invoice_number} — MOTO GO 24`,
    pl: `${label} nr ${vars.invoice_number} — MOTO GO 24`,
    uk: `${label} № ${vars.invoice_number} — MOTO GO 24`,
  }
  const INTRO: Record<Lang, string> = {
    cs: `${HELLO.cs}\nzasíláme Vám ${label.toLowerCase()} č. <strong>${vars.invoice_number}</strong>.`,
    en: `${HELLO.en}\nplease find attached your ${label.toLowerCase()} <strong>#${vars.invoice_number}</strong>.`,
    de: `${HELLO.de}\nanbei senden wir Ihnen die ${label.toLowerCase()} Nr. <strong>${vars.invoice_number}</strong>.`,
    nl: `${HELLO.nl}\nin de bijlage vind je je ${label.toLowerCase()} nr. <strong>${vars.invoice_number}</strong>.`,
    es: `${HELLO.es}\nadjuntamos tu ${label.toLowerCase()} nº <strong>${vars.invoice_number}</strong>.`,
    fr: `${HELLO.fr}\nveuillez trouver ci-jointe votre ${label.toLowerCase()} n° <strong>${vars.invoice_number}</strong>.`,
    pl: `${HELLO.pl}\nw załączeniu ${label.toLowerCase()} nr <strong>${vars.invoice_number}</strong>.`,
    uk: `${HELLO.uk}\nу вкладенні ${label.toLowerCase()} № <strong>${vars.invoice_number}</strong>.`,
  }
  const TABLE: Record<Lang, { num: string; issue: string; due: string; vs: string; total: string }> = {
    cs: { num: 'Číslo:',     issue: 'Datum vystavení:', due: 'Splatnost:',     vs: 'VS:',  total: 'Celkem:' },
    en: { num: 'Number:',    issue: 'Issue date:',      due: 'Due date:',      vs: 'VS:',  total: 'Total:'  },
    de: { num: 'Nummer:',    issue: 'Ausstellungsdatum:', due: 'Fälligkeit:',  vs: 'VS:',  total: 'Gesamt:' },
    nl: { num: 'Nummer:',    issue: 'Uitgiftedatum:',   due: 'Vervaldatum:',   vs: 'VS:',  total: 'Totaal:' },
    es: { num: 'Número:',    issue: 'Fecha emisión:',   due: 'Vencimiento:',   vs: 'VS:',  total: 'Total:'  },
    fr: { num: 'Numéro :',   issue: 'Date d\'émission :', due: 'Échéance :',   vs: 'VS :', total: 'Total :' },
    pl: { num: 'Numer:',     issue: 'Data wystawienia:', due: 'Termin:',       vs: 'VS:',  total: 'Razem:'  },
    uk: { num: 'Номер:',     issue: 'Дата виставлення:', due: 'Термін:',       vs: 'VS:',  total: 'Разом:'  },
  }
  const OUTRO: Record<Lang, string> = {
    cs: 'Faktura je v příloze (PDF / HTML). V případě dotazů se na nás obraťte.',
    en: 'The invoice is attached (PDF / HTML). For any questions, please contact us.',
    de: 'Die Rechnung finden Sie im Anhang (PDF / HTML). Bei Fragen kontaktieren Sie uns gerne.',
    nl: 'De factuur is bijgevoegd (PDF / HTML). Heb je vragen? Neem contact op.',
    es: 'La factura está adjunta (PDF / HTML). Para cualquier consulta, contáctanos.',
    fr: 'La facture est en pièce jointe (PDF / HTML). Pour toute question, contactez-nous.',
    pl: 'Faktura jest w załączniku (PDF / HTML). W razie pytań prosimy o kontakt.',
    uk: 'Рахунок у вкладенні (PDF / HTML). Якщо виникнуть питання, зв’яжіться з нами.',
  }
  const CLOSING: Record<Lang, string> = {
    cs: `S pozdravem,<br>${SIGN.cs}`,
    en: `Best regards,<br>${SIGN.en}`,
    de: `Mit freundlichen Grüßen,<br>${SIGN.de}`,
    nl: `Met vriendelijke groet,<br>${SIGN.nl}`,
    es: `Saludos cordiales,<br>${SIGN.es}`,
    fr: `Cordialement,<br>${SIGN.fr}`,
    pl: `Pozdrawiamy,<br>${SIGN.pl}`,
    uk: `З повагою,<br>${SIGN.uk}`,
  }
  return {
    subject: SUBJ[lang],
    intro: INTRO[lang].replace(/\n/g, '<br>'),
    tableLabels: TABLE[lang],
    outro: OUTRO[lang],
    closing: CLOSING[lang],
  }
}
