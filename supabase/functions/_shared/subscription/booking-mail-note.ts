// ===== _shared/subscription/booking-mail-note.ts =====
// E-maily k výpůjčce z PŘEDPLATNÉHO (potvrzení, úprava, prodloužení / zkrácení, výměna motorky, dokončení s fakturou):
// blok, který u každé částky říká PROČ — co je zdarma v rámci předplatného (s názvem tarifu) a proč se zbytek platí
// (dny navíc nad limit tarifu dle ceníku, přistavení zvýhodněnou sazbou tarifu). Zadání majitele 2026-12-17.
// Rezervace bez předplatného / DB bez sloupců předplatného → '' (e-mail beze změny). 8 jazyků. Storno má vlastní text
// (send-cancellation-email/subscription-note.ts), dokončení bez faktury taky (send-booking-email/completed-mail.ts).
// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>
export const SUB_MAIL_MARK = '<!--mg-sub-note-->'
/** Typy e-mailů s cenou / doklady, kam blok patří (potvrzení, úprava vč. prodloužení / zkrácení / výměny, dokončení, doklad o platbě). */
export const SUB_NOTE_TYPES = new Set(['booking_reserved', 'booking_modified', 'booking_completed', 'web_booking_completed', 'invoice_payment_receipt', 'booking_payment_receipt', 'booking_advance'])

// [titulek, v tarifu zdarma, odpuštěné dny, dny navíc, přistavení, další placené služby, celkem, nic se neplatí]
const T: Record<string, string[]> = {
  cs: ['Výpůjčka z vašeho předplatného MotoGo24 — tarif {plan}', 'Nájem motorky a výbava v rámci tarifu ({d}): <strong>0 Kč — zdarma v rámci vašeho předplatného</strong>.',
    'Dny navíc nad limit tarifu ({d}): <strong>0 Kč — odpuštěno obsluhou</strong>.', 'Dny navíc nad limit tarifu ({d}): <strong>{a}</strong> — platí se podle ceníku motorky, protože přesahují počet dní tarifu.',
    'Přistavení / odvoz motorky: <strong>{a}</strong> — zvýhodněná sazba vašeho tarifu.', 'Doplňky a služby mimo tarif: <strong>{a}</strong>.',
    'Celkem za tuto výpůjčku platíte <strong>{a}</strong>.', 'Za tuto výpůjčku <strong>nic neplatíte</strong> — vše je zdarma v rámci vašeho předplatného.'],
  en: ['Rental under your MotoGo24 Subscription — {plan} plan', 'Motorcycle rent and gear within the plan ({d}): <strong>0 CZK — free as part of your subscription</strong>.',
    'Days beyond the plan limit ({d}): <strong>0 CZK — waived by our staff</strong>.', 'Days beyond the plan limit ({d}): <strong>{a}</strong> — charged at the motorcycle price list because they exceed the days in your plan.',
    'Delivery / collection: <strong>{a}</strong> — the reduced rate of your plan.', 'Extras and services outside the plan: <strong>{a}</strong>.',
    'In total you pay <strong>{a}</strong> for this rental.', 'You pay <strong>nothing</strong> for this rental — everything is free as part of your subscription.'],
  de: ['Miete über Ihr MotoGo24 Abonnement — Tarif {plan}', 'Motorradmiete und Ausrüstung im Tarifumfang ({d}): <strong>0 CZK — kostenlos im Rahmen Ihres Abonnements</strong>.',
    'Tage über das Tariflimit hinaus ({d}): <strong>0 CZK — vom Team erlassen</strong>.', 'Tage über das Tariflimit hinaus ({d}): <strong>{a}</strong> — nach Preisliste des Motorrads, da sie die Tage Ihres Tarifs überschreiten.',
    'Zustellung / Abholung: <strong>{a}</strong> — ermäßigter Satz Ihres Tarifs.', 'Extras und Leistungen außerhalb des Tarifs: <strong>{a}</strong>.',
    'Insgesamt zahlen Sie für diese Miete <strong>{a}</strong>.', 'Für diese Miete zahlen Sie <strong>nichts</strong> — alles ist kostenlos im Rahmen Ihres Abonnements.'],
  es: ['Alquiler con su Suscripción MotoGo24 — tarifa {plan}', 'Alquiler de la moto y equipamiento dentro de la tarifa ({d}): <strong>0 CZK — gratis dentro de su suscripción</strong>.',
    'Días por encima del límite de la tarifa ({d}): <strong>0 CZK — condonados por nuestro equipo</strong>.', 'Días por encima del límite de la tarifa ({d}): <strong>{a}</strong> — se cobran según la lista de precios de la moto porque superan los días de su tarifa.',
    'Entrega / recogida: <strong>{a}</strong> — tarifa reducida de su plan.', 'Extras y servicios fuera de la tarifa: <strong>{a}</strong>.',
    'En total paga <strong>{a}</strong> por este alquiler.', 'Por este alquiler <strong>no paga nada</strong>: todo es gratis dentro de su suscripción.'],
  fr: ['Location avec votre Abonnement MotoGo24 — formule {plan}', 'Location de la moto et équipement dans la formule ({d}) : <strong>0 CZK — gratuit dans le cadre de votre abonnement</strong>.',
    'Jours au-delà de la limite de la formule ({d}) : <strong>0 CZK — offerts par notre équipe</strong>.', 'Jours au-delà de la limite de la formule ({d}) : <strong>{a}</strong> — facturés au tarif de la moto car ils dépassent les jours de votre formule.',
    'Livraison / reprise : <strong>{a}</strong> — tarif réduit de votre formule.', 'Options et services hors formule : <strong>{a}</strong>.',
    'Au total, vous payez <strong>{a}</strong> pour cette location.', 'Vous ne payez <strong>rien</strong> pour cette location — tout est gratuit dans le cadre de votre abonnement.'],
  nl: ['Verhuur met uw MotoGo24 Abonnement — tarief {plan}', 'Motorhuur en uitrusting binnen het tarief ({d}): <strong>0 CZK — gratis binnen uw abonnement</strong>.',
    'Dagen boven de tarieflimiet ({d}): <strong>0 CZK — kwijtgescholden door ons team</strong>.', 'Dagen boven de tarieflimiet ({d}): <strong>{a}</strong> — volgens de prijslijst van de motor, omdat ze het aantal dagen van uw tarief overschrijden.',
    'Bezorgen / ophalen: <strong>{a}</strong> — het verlaagde tarief van uw abonnement.', 'Extra’s en diensten buiten het tarief: <strong>{a}</strong>.',
    'In totaal betaalt u <strong>{a}</strong> voor deze verhuur.', 'Voor deze verhuur betaalt u <strong>niets</strong> — alles is gratis binnen uw abonnement.'],
  pl: ['Wypożyczenie w ramach Twojego Abonamentu MotoGo24 — taryfa {plan}', 'Najem motocykla i wyposażenie w ramach taryfy ({d}): <strong>0 CZK — bezpłatnie w ramach abonamentu</strong>.',
    'Dni ponad limit taryfy ({d}): <strong>0 CZK — umorzone przez obsługę</strong>.', 'Dni ponad limit taryfy ({d}): <strong>{a}</strong> — płatne według cennika motocykla, ponieważ przekraczają liczbę dni taryfy.',
    'Dostawa / odbiór: <strong>{a}</strong> — obniżona stawka Twojej taryfy.', 'Dodatki i usługi poza taryfą: <strong>{a}</strong>.',
    'Łącznie za to wypożyczenie płacisz <strong>{a}</strong>.', 'Za to wypożyczenie <strong>nic nie płacisz</strong> — wszystko jest bezpłatne w ramach abonamentu.'],
  uk: ['Прокат за вашою Передплатою MotoGo24 — тариф {plan}', 'Оренда мотоцикла та спорядження в межах тарифу ({d}): <strong>0 CZK — безкоштовно в межах вашої передплати</strong>.',
    'Дні понад ліміт тарифу ({d}): <strong>0 CZK — скасовано персоналом</strong>.', 'Дні понад ліміт тарифу ({d}): <strong>{a}</strong> — оплачуються за прайсом мотоцикла, бо перевищують кількість днів тарифу.',
    'Доставка / вивезення: <strong>{a}</strong> — пільгова ставка вашого тарифу.', 'Додаткові послуги поза тарифом: <strong>{a}</strong>.',
    'Разом за цей прокат ви сплачуєте <strong>{a}</strong>.', 'За цей прокат ви <strong>нічого не сплачуєте</strong> — усе безкоштовно в межах вашої передплати.'],
}
const DAYS: Record<string, (n: number) => string> = {
  cs: (n) => `${n} ${n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní'}`, en: (n) => `${n} ${n === 1 ? 'day' : 'days'}`,
  de: (n) => `${n} ${n === 1 ? 'Tag' : 'Tage'}`, es: (n) => `${n} ${n === 1 ? 'día' : 'días'}`, fr: (n) => `${n} ${n === 1 ? 'jour' : 'jours'}`,
  nl: (n) => `${n} ${n === 1 ? 'dag' : 'dagen'}`, pl: (n) => `${n} ${n === 1 ? 'dzień' : 'dni'}`, uk: (n) => `${n} дн.`,
}
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
const money = (n: number, lang: string) => `${new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 }).format(n).replace(/\s/g, ' ')} ${lang === 'cs' ? 'Kč' : 'CZK'}`
const num = (v: unknown) => Math.max(0, Number(v) || 0)

/** Čistě: blok pro e-mail z řádku rezervace a názvu tarifu. */
export function subscriptionMailNote(b: Row, planName: string, lang: string): string {
  const t = T[lang] || T.cs, d = DAYS[lang] || DAYS.cs, L = T[lang] ? lang : 'cs'
  const a = Date.parse(String(b.start_date || '').slice(0, 10)), z = Date.parse(String(b.end_date || '').slice(0, 10))
  const days = Number.isFinite(a) && Number.isFinite(z) && z >= a ? Math.round((z - a) / 86400000) + 1 : 0
  const all = num(b.subscription_extra_days), waived = Math.min(all, num(b.subscription_extra_waived)), extra = all - waived
  const total = num(b.total_price), delivery = num(b.delivery_fee), extraPaid = num(b.subscription_extra_paid)
  const other = Math.max(0, Math.round((total - delivery - extraPaid) * 100) / 100)
  const li: string[] = [t[1].replace('{d}', d(Math.max(0, days - all)))]
  if (waived > 0) li.push(t[2].replace('{d}', d(waived)))
  if (extra > 0 || extraPaid > 0) li.push(t[3].replace('{d}', d(extra)).replace('{a}', money(extraPaid, L)))
  if (delivery > 0) li.push(t[4].replace('{a}', money(delivery, L)))
  if (other >= 1) li.push(t[5].replace('{a}', money(other, L)))
  return `${SUB_MAIL_MARK}<div style="border:1px solid #1a8a18;border-radius:8px;padding:12px 14px;margin:14px 0;background:#f3fbf3">`
    + `<p style="margin:0 0 6px"><strong>${t[0].replace('{plan}', esc(planName))}</strong></p>`
    + `<ul style="margin:0 0 6px;padding-left:18px">${li.map((x) => `<li style="margin:2px 0">${x}</li>`).join('')}</ul>`
    + `<p style="margin:0">${total > 0 ? t[6].replace('{a}', money(total, L)) : t[7]}</p></div>`
}

/** Blok z rozpisu serveru (česky): řádky `text_cs` s částkou + souhrnná věta; '' když rozpis nemá řádky. */
export function breakdownMailNote(bd: Row): string {
  const lines = (Array.isArray(bd.lines) ? bd.lines as Row[] : []).filter((l) => String(l.text_cs || '').trim()
    && !(l.code === 'gear' && !(Number(l.amount) > 0) && !(Number(l.items) > 0)))
  if (!lines.length) return ''
  const li = lines.map((l) => `<li style="margin:2px 0">${esc(l.text_cs)}: <strong>${money(Number(l.amount) || 0, 'cs')}</strong></li>`).join('')
  return `${SUB_MAIL_MARK}<div style="border:1px solid #1a8a18;border-radius:8px;padding:12px 14px;margin:14px 0;background:#f3fbf3">`
    + `<p style="margin:0 0 6px"><strong>${T.cs[0].replace('{plan}', esc(bd.plan_name || ''))}</strong></p>`
    + `<ul style="margin:0 0 6px;padding-left:18px">${li}</ul>`
    + `<p style="margin:0">${esc(bd.summary_cs || '')}${Number(bd.total) > 0 ? ` ${T.cs[6].replace('{a}', money(Number(bd.total), 'cs'))}` : ''}</p></div>`
}

/** Blok pro rezervaci; '' když rezervace není z předplatného nebo ji / tarif nejde přečíst (e-mail beze změny). */
export async function subscriptionBookingNote(sb: Sb, bookingId: string, lang: string): Promise<string> {
  try {
    const { data: b, error } = await sb.from('bookings')
      .select('id, subscription_id, start_date, end_date, total_price, delivery_fee, subscription_extra_days, subscription_extra_paid, subscription_extra_waived')
      .eq('id', bookingId).maybeSingle()
    if (error || !b?.subscription_id) return ''   // i chybějící sloupce předplatného (42703) → beze změny
    if (lang === 'cs') {   // česky: věty i částky rovnou ze serveru (SQL _sub_booking_breakdown, 20261215b7a); bez RPC vlastní výpočet
      try {
        const bd = await sb.rpc('_sub_booking_breakdown', { p_booking_id: bookingId })
        const note = !bd.error && bd.data ? breakdownMailNote(bd.data as Row) : ''
        if (note) return note
      } catch { /* vlastní výpočet */ }
    }
    const { data: sub } = await sb.from('subscriptions').select('plan_name, plan_code').eq('id', b.subscription_id).maybeSingle()
    return subscriptionMailNote(b as Row, String(sub?.plan_name || sub?.plan_code || '').trim(), lang)
  } catch { return '' }
}

/** Vloží blok do těla e-mailu (jednou): před závěrečný pozdrav, jinak na konec. */
export function placeSubMailNote(html: string, note: string): string {
  if (!note || !html || html.includes(SUB_MAIL_MARK)) return html
  const idx = html.search(/<p\b[^>]*>[^<]*(Těšíme|Looking forward|Wir freuen|¡Nos vemos|Au plaisir|Tot ziens|Do zobaczenia|Чекаємо|S pozdravem|Best regards)/i)
  return idx >= 0 ? html.slice(0, idx) + note + html.slice(idx) : html + note
}
