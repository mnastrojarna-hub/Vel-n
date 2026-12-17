// ===== send-cancellation-email/subscription-note.ts =====
// Storno e-mail u PŘEDPLATNÉHO (P11b 4.2, P13 A1, D):
//  • výpůjčka z předplatného, za kterou zákazník nic nezaplatil → žádná věta o vratce („nárok nevzniká“ / „vrátili
//    jsme“ by byly nepravdivé); místo ní: hrazeno předplatným, nic jsme neúčtovali;
//  • výpůjčka z předplatného s doplatkem (dny navíc, přistavení) → vrací se 100 % zaplaceného;
//  • běžně placená rezervace předplatitele stornovaná zdarma (`free_cancel:true` v historii — A1) → totéž vysvětlení.
// Bez SQL předplatného (chybí sloupec subscription_id) vrací null = e-mail beze změny.

// deno-lint-ignore no-explicit-any
type Sb = any
export type SubCancel = { kind: 'zero' | 'full' | 'free_cancel' }

const T: Record<string, Record<SubCancel['kind'], string>> = {
  cs: { zero: 'Tato výpůjčka byla hrazena z vašeho předplatného MotoGo24 — nic jsme vám za ni neúčtovali, proto se nic nevrací. Zrušené dny se do čerpání tarifu nepočítají.',
    full: 'Výpůjčka byla z vašeho předplatného MotoGo24. Vše, co jste k ní zaplatili navíc (dny nad rámec tarifu, přistavení, doplňky), vracíme v plné výši.',
    free_cancel: 'Jako předplatitel MotoGo24 rušíte rezervaci před převzetím zdarma — vracíme 100 % zaplacené částky.' },
  en: { zero: 'This rental was covered by your MotoGo24 Subscription — we did not charge you anything for it, so there is nothing to refund. The cancelled days do not count towards your plan.',
    full: 'This rental was part of your MotoGo24 Subscription. Everything you paid on top (days beyond the plan, delivery, extras) is refunded in full.',
    free_cancel: 'As a MotoGo24 subscriber you cancel free of charge before pick-up — we refund 100% of the amount paid.' },
  de: { zero: 'Diese Miete war durch Ihr MotoGo24 Abonnement gedeckt — wir haben Ihnen dafür nichts berechnet, daher wird nichts erstattet. Die stornierten Tage zählen nicht zu Ihrem Tarif.',
    full: 'Diese Miete lief über Ihr MotoGo24 Abonnement. Alles, was Sie zusätzlich bezahlt haben (Tage über den Tarif hinaus, Zustellung, Extras), erstatten wir vollständig.',
    free_cancel: 'Als MotoGo24 Abonnent stornieren Sie vor der Übernahme kostenlos — wir erstatten 100 % des gezahlten Betrags.' },
  es: { zero: 'Este alquiler estaba cubierto por su Suscripción MotoGo24: no le cobramos nada por él, por lo que no hay nada que devolver. Los días cancelados no cuentan en su tarifa.',
    full: 'Este alquiler formaba parte de su Suscripción MotoGo24. Todo lo que pagó aparte (días fuera de la tarifa, entrega, extras) se devuelve íntegramente.',
    free_cancel: 'Como suscriptor de MotoGo24 cancela gratis antes de la recogida: devolvemos el 100 % del importe pagado.' },
  fr: { zero: 'Cette location était couverte par votre Abonnement MotoGo24 — nous ne vous avons rien facturé, il n’y a donc rien à rembourser. Les jours annulés ne comptent pas dans votre formule.',
    full: 'Cette location relevait de votre Abonnement MotoGo24. Tout ce que vous avez payé en plus (jours au-delà de la formule, livraison, options) est remboursé intégralement.',
    free_cancel: 'En tant qu’abonné MotoGo24, vous annulez gratuitement avant la prise en charge — nous remboursons 100 % du montant payé.' },
  nl: { zero: 'Deze verhuur viel onder uw MotoGo24 Abonnement — we hebben er niets voor in rekening gebracht, dus er wordt niets terugbetaald. De geannuleerde dagen tellen niet mee voor uw tarief.',
    full: 'Deze verhuur viel onder uw MotoGo24 Abonnement. Alles wat u extra betaalde (dagen buiten het tarief, bezorging, extra’s) betalen we volledig terug.',
    free_cancel: 'Als MotoGo24 abonnee annuleert u vóór het ophalen gratis — we betalen 100% van het betaalde bedrag terug.' },
  pl: { zero: 'To wypożyczenie było objęte Twoim Abonamentem MotoGo24 — nic za nie nie pobraliśmy, więc nie ma czego zwracać. Anulowane dni nie liczą się do taryfy.',
    full: 'To wypożyczenie było w ramach Abonamentu MotoGo24. Wszystko, co zapłacono dodatkowo (dni ponad taryfę, dostawa, dodatki), zwracamy w całości.',
    free_cancel: 'Jako abonent MotoGo24 anulujesz przed odbiorem bezpłatnie — zwracamy 100% zapłaconej kwoty.' },
  uk: { zero: 'Цей прокат покривала ваша Передплата MotoGo24 — ми нічого за нього не списали, тож повертати нічого. Скасовані дні не зараховуються до тарифу.',
    full: 'Цей прокат був у межах Передплати MotoGo24. Усе, що ви сплатили додатково (дні понад тариф, доставка, додаткові послуги), повертаємо повністю.',
    free_cancel: 'Як передплатник MotoGo24 ви скасовуєте до отримання безкоштовно — повертаємо 100% сплаченої суми.' },
}

/** Čistě: jaký text patří ke stornu (null = běžný e-mail). `refund` = vracená částka v Kč. */
export function subCancelKind(b: Record<string, unknown> | null, refund: number): SubCancel | null {
  if (!b) return null
  const hist = Array.isArray(b.modification_history) ? b.modification_history as Array<Record<string, unknown>> : []
  const free = hist.some((h) => h && h.free_cancel === true)
  if (b.subscription_id) return { kind: refund > 0 ? 'full' : 'zero' }
  return free && refund > 0 ? { kind: 'free_cancel' } : null
}

export async function loadSubCancel(sb: Sb, bookingId: string, refund: number): Promise<SubCancel | null> {
  try {
    const { data, error } = await sb.from('bookings').select('subscription_id, modification_history').eq('id', bookingId).maybeSingle()
    if (error) return null
    return subCancelKind(data, refund)
  } catch { return null }
}

export function subCancelNote(c: SubCancel, lang: string): string {
  return `<p>${(T[lang] || T.cs)[c.kind]}</p>`
}

/** Vloží větu za úvod e-mailu (za odstavec s číslem rezervace), jinak na konec. */
export function withSubCancelNote(html: string, c: SubCancel | null, lang: string, bookingNumber: string): string {
  if (!c || !html) return html
  const note = subCancelNote(c, lang)
  if (html.includes(note)) return html
  const at = bookingNumber ? html.indexOf(bookingNumber) : -1
  const end = at >= 0 ? html.indexOf('</p>', at) : -1
  return end >= 0 ? html.slice(0, end + 4) + '\n' + note + html.slice(end + 4) : html + note
}
