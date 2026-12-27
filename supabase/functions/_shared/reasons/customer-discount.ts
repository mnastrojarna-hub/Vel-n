// ===== _shared/reasons/customer-discount.ts — texty odmítnutí pro zákazníka (rodiny), 8 jazyků =====
// Slevové kódy a dárkové poukazy při koupi předplatného + zrušení nezaplacené koupě (2026-12-17).
export const DISCOUNT_FAMILIES = {
  cs: {
    promo_invalid: 'Takový slevový kód ani poukaz neznáme. Zkontrolujte prosím, jestli je napsaný správně.',
    promo_expired: 'Platnost kódu už skončila, nebo ještě nezačala.',
    promo_used: 'Tento kód nebo poukaz je už využitý.',
    promo_slevomat: 'Kódy a poukazy ze Slevomatu na předplatné uplatnit nelze. Použijte je prosím u běžné rezervace.',
    promo_combo: 'Uplatnit lze jen jednu procentní slevu. Nechte si tu výhodnější.',
    promo_later: 'Slevové kódy u předplatného zatím uplatnit nejdou. Kód jsme nepoužili — pokračujte prosím bez něj, nebo to zkuste později.',
    sub_pending_none: 'Nemáte žádnou nezaplacenou objednávku předplatného, kterou by šlo zrušit.'
  },
  en: {
    promo_invalid: 'We don’t know this discount code or voucher. Please check the spelling.',
    promo_expired: 'This code has expired or is not valid yet.',
    promo_used: 'This code or voucher has already been used.',
    promo_slevomat: 'Slevomat codes and vouchers can’t be used for a subscription. Please use them for a regular booking.',
    promo_combo: 'Only one percentage discount can be applied. Keep the better one.',
    promo_later: 'Discount codes can’t be used for subscriptions yet. We did not use your code — please continue without it or try again later.',
    sub_pending_none: 'You have no unpaid subscription order that could be cancelled.'
  },
  de: {
    promo_invalid: 'Diesen Rabattcode oder Gutschein kennen wir nicht. Bitte prüfe die Schreibweise.',
    promo_expired: 'Dieser Code ist abgelaufen oder noch nicht gültig.',
    promo_used: 'Dieser Code oder Gutschein wurde bereits eingelöst.',
    promo_slevomat: 'Codes und Gutscheine von Slevomat können für ein Abo nicht eingelöst werden. Bitte nutze sie für eine normale Buchung.',
    promo_combo: 'Es kann nur ein prozentualer Rabatt angewendet werden. Behalte den besseren.',
    promo_later: 'Rabattcodes können beim Abo noch nicht eingelöst werden. Dein Code wurde nicht verwendet — bitte fahre ohne ihn fort oder versuche es später.',
    sub_pending_none: 'Du hast keine unbezahlte Abo-Bestellung, die storniert werden könnte.'
  },
  es: {
    promo_invalid: 'No conocemos este código de descuento ni vale. Comprueba que esté bien escrito.',
    promo_expired: 'Este código ha caducado o todavía no es válido.',
    promo_used: 'Este código o vale ya se ha utilizado.',
    promo_slevomat: 'Los códigos y vales de Slevomat no se pueden usar para una suscripción. Úsalos en una reserva normal.',
    promo_combo: 'Solo se puede aplicar un descuento porcentual. Quédate con el mejor.',
    promo_later: 'Los códigos de descuento aún no se pueden usar en las suscripciones. No hemos usado tu código — continúa sin él o inténtalo más tarde.',
    sub_pending_none: 'No tienes ningún pedido de suscripción sin pagar que se pueda cancelar.'
  },
  fr: {
    promo_invalid: 'Nous ne connaissons pas ce code de réduction ni ce bon. Vérifie qu’il est bien saisi.',
    promo_expired: 'Ce code a expiré ou n’est pas encore valable.',
    promo_used: 'Ce code ou ce bon a déjà été utilisé.',
    promo_slevomat: 'Les codes et bons Slevomat ne peuvent pas être utilisés pour un abonnement. Utilise-les pour une réservation classique.',
    promo_combo: 'Une seule réduction en pourcentage peut être appliquée. Garde la plus avantageuse.',
    promo_later: 'Les codes de réduction ne sont pas encore utilisables pour les abonnements. Ton code n’a pas été utilisé — continue sans lui ou réessaie plus tard.',
    sub_pending_none: 'Tu n’as aucune commande d’abonnement impayée à annuler.'
  },
  nl: {
    promo_invalid: 'Deze kortingscode of voucher kennen we niet. Controleer of je hem goed hebt ingevuld.',
    promo_expired: 'Deze code is verlopen of nog niet geldig.',
    promo_used: 'Deze code of voucher is al gebruikt.',
    promo_slevomat: 'Codes en vouchers van Slevomat kunnen niet voor een abonnement worden gebruikt. Gebruik ze voor een gewone boeking.',
    promo_combo: 'Er kan maar één procentuele korting worden toegepast. Houd de beste.',
    promo_later: 'Kortingscodes kunnen nog niet voor abonnementen worden gebruikt. Je code is niet gebruikt — ga verder zonder code of probeer het later opnieuw.',
    sub_pending_none: 'Je hebt geen onbetaalde abonnementsbestelling die geannuleerd kan worden.'
  },
  pl: {
    promo_invalid: 'Nie znamy takiego kodu rabatowego ani vouchera. Sprawdź, czy jest wpisany poprawnie.',
    promo_expired: 'Ten kod stracił ważność albo jeszcze nie obowiązuje.',
    promo_used: 'Ten kod lub voucher został już wykorzystany.',
    promo_slevomat: 'Kodów i voucherów ze Slevomatu nie można użyć przy subskrypcji. Wykorzystaj je przy zwykłej rezerwacji.',
    promo_combo: 'Można zastosować tylko jeden rabat procentowy. Zostaw korzystniejszy.',
    promo_later: 'Kodów rabatowych nie można jeszcze używać przy subskrypcji. Nie wykorzystaliśmy Twojego kodu — kontynuuj bez niego albo spróbuj później.',
    sub_pending_none: 'Nie masz nieopłaconego zamówienia subskrypcji, które można anulować.'
  },
  uk: {
    promo_invalid: 'Ми не знаємо такого промокоду чи ваучера. Перевір, чи він введений правильно.',
    promo_expired: 'Термін дії цього коду закінчився або ще не почався.',
    promo_used: 'Цей код або ваучер уже використано.',
    promo_slevomat: 'Коди та ваучери зі Slevomat не можна використати для передплати. Використай їх для звичайного бронювання.',
    promo_combo: 'Можна застосувати лише одну відсоткову знижку. Залиш вигіднішу.',
    promo_later: 'Промокоди для передплати поки що не працюють. Ми не використали твій код — продовжуй без нього або спробуй пізніше.',
    sub_pending_none: 'У тебе немає неоплаченого замовлення передплати, яке можна скасувати.'
  }
};
