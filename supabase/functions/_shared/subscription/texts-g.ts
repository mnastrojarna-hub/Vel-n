// ===== _shared/subscription/texts-g.ts =====
// Záložní text e-mailu `subscription_payment_reversed` (F-SQL FS1 / P12c §3) — platba předplatného se vrátila mimo
// MotoGo24 (vratka přímo ve Stripe, reklamace u banky) a předplatné je kvůli tomu znovu nezaplacené / pozastavené.
// Všech 8 jazyků; DB šablona: sql-navrhy/p16b_email_templates_2.sql. Proměnné: plan_name, amount, reversed_note
// (jedna z vět `_rev_*` podle toho, co SQL udělalo), manage_url (tlačítko „Správa předplatného“ doplní obal).
export const REVERSED_SLUG = 'subscription_payment_reversed';
export const TEXTS_REVERSED = {
  cs: {
    subscription_payment_reversed: [
      'Platba předplatného {{plan_name}} se vrátila',
      'platba {{amount}} za vaše předplatné {{plan_name}} se vrátila zpět na vaši kartu. {{reversed_note}} Částku můžete uhradit kartou, převodem nebo kryptoměnou ve správě předplatného. Pokud jde o omyl, ozvěte se nám.'
    ],
    _rev_suspended: [
      '',
      'Předplatné je proto do uhrazení pozastavené — nové rezervace ani vyzvednutí motorky teď nejsou možné.'
    ],
    _rev_unpaid: [
      '',
      'Tuto platbu proto znovu vedeme jako neuhrazenou.'
    ],
    _rev_renewal: [
      '',
      'Další období předplatného proto zatím není zaplacené.'
    ]
  },
  en: {
    subscription_payment_reversed: [
      'A payment for your {{plan_name}} subscription was returned',
      'the payment of {{amount}} for your {{plan_name}} subscription was returned to your card. {{reversed_note}} You can pay the amount by card, bank transfer or cryptocurrency in your subscription settings. If this happened by mistake, please get in touch with us.'
    ],
    _rev_suspended: [
      '',
      'Your subscription is therefore suspended until the amount is paid — new bookings and motorcycle pick-ups are not possible for now.'
    ],
    _rev_unpaid: [
      '',
      'We therefore record this payment as unpaid again.'
    ],
    _rev_renewal: [
      '',
      'The next period of your subscription is therefore not paid yet.'
    ]
  },
  de: {
    subscription_payment_reversed: [
      'Eine Zahlung für Ihr Abo {{plan_name}} wurde zurückgebucht',
      'die Zahlung von {{amount}} für Ihr Abo {{plan_name}} wurde auf Ihre Karte zurückgebucht. {{reversed_note}} Den Betrag können Sie in der Aboverwaltung per Karte, Überweisung oder Kryptowährung begleichen. Sollte es sich um ein Versehen handeln, melden Sie sich bitte bei uns.'
    ],
    _rev_suspended: [
      '',
      'Ihr Abo ist deshalb bis zur Zahlung pausiert — neue Buchungen und die Abholung eines Motorrads sind derzeit nicht möglich.'
    ],
    _rev_unpaid: [
      '',
      'Diese Zahlung führen wir deshalb wieder als offen.'
    ],
    _rev_renewal: [
      '',
      'Der nächste Abozeitraum ist deshalb noch nicht bezahlt.'
    ]
  },
  es: {
    subscription_payment_reversed: [
      'Se ha devuelto un pago de tu suscripción {{plan_name}}',
      'el pago de {{amount}} de tu suscripción {{plan_name}} se ha devuelto a tu tarjeta. {{reversed_note}} Puedes abonar el importe con tarjeta, transferencia o criptomoneda en la gestión de tu suscripción. Si se trata de un error, ponte en contacto con nosotros.'
    ],
    _rev_suspended: [
      '',
      'Por eso tu suscripción queda suspendida hasta que se abone el importe: por ahora no es posible hacer nuevas reservas ni recoger una moto.'
    ],
    _rev_unpaid: [
      '',
      'Por eso este pago vuelve a constar como pendiente.'
    ],
    _rev_renewal: [
      '',
      'Por eso el siguiente periodo de tu suscripción todavía no está pagado.'
    ]
  },
  fr: {
    subscription_payment_reversed: [
      'Un paiement de votre abonnement {{plan_name}} a été restitué',
      'le paiement de {{amount}} pour votre abonnement {{plan_name}} a été restitué sur votre carte. {{reversed_note}} Vous pouvez régler ce montant par carte, virement ou cryptomonnaie dans la gestion de votre abonnement. S’il s’agit d’une erreur, contactez-nous.'
    ],
    _rev_suspended: [
      '',
      'Votre abonnement est donc suspendu jusqu’au règlement : les nouvelles réservations et le retrait d’une moto ne sont pas possibles pour le moment.'
    ],
    _rev_unpaid: [
      '',
      'Ce paiement est donc de nouveau considéré comme impayé.'
    ],
    _rev_renewal: [
      '',
      'La prochaine période de votre abonnement n’est donc pas encore payée.'
    ]
  },
  nl: {
    subscription_payment_reversed: [
      'Een betaling voor je abonnement {{plan_name}} is teruggeboekt',
      'de betaling van {{amount}} voor je abonnement {{plan_name}} is teruggeboekt naar je kaart. {{reversed_note}} Je kunt het bedrag met kaart, overschrijving of cryptovaluta betalen in het beheer van je abonnement. Gaat het om een vergissing, neem dan contact met ons op.'
    ],
    _rev_suspended: [
      '',
      'Je abonnement is daarom gepauzeerd tot het bedrag is betaald — nieuwe reserveringen en het ophalen van een motor zijn nu niet mogelijk.'
    ],
    _rev_unpaid: [
      '',
      'Deze betaling staat daarom weer als onbetaald geregistreerd.'
    ],
    _rev_renewal: [
      '',
      'De volgende periode van je abonnement is daarom nog niet betaald.'
    ]
  },
  pl: {
    subscription_payment_reversed: [
      'Płatność za abonament {{plan_name}} została zwrócona',
      'płatność {{amount}} za Twój abonament {{plan_name}} została zwrócona na Twoją kartę. {{reversed_note}} Kwotę możesz opłacić kartą, przelewem lub kryptowalutą w zarządzaniu abonamentem. Jeśli to pomyłka, skontaktuj się z nami.'
    ],
    _rev_suspended: [
      '',
      'Dlatego abonament jest wstrzymany do czasu uregulowania kwoty — nowe rezerwacje i odbiór motocykla nie są teraz możliwe.'
    ],
    _rev_unpaid: [
      '',
      'Dlatego tę płatność ponownie traktujemy jako nieopłaconą.'
    ],
    _rev_renewal: [
      '',
      'Dlatego kolejny okres abonamentu nie jest jeszcze opłacony.'
    ]
  },
  uk: {
    subscription_payment_reversed: [
      'Платіж за передплату {{plan_name}} повернуто',
      'платіж {{amount}} за вашу передплату {{plan_name}} повернуто на вашу картку. {{reversed_note}} Сплатити цю суму можна карткою, банківським переказом або криптовалютою в керуванні передплатою. Якщо це сталося помилково, зв’яжіться з нами.'
    ],
    _rev_suspended: [
      '',
      'Тому передплату призупинено до сплати — нові бронювання та отримання мотоцикла зараз неможливі.'
    ],
    _rev_unpaid: [
      '',
      'Тому цей платіж знову вважається несплаченим.'
    ],
    _rev_renewal: [
      '',
      'Тому наступний період передплати ще не сплачено.'
    ]
  }
};
