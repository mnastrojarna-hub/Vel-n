// ===== _shared/subscription/texts-e.ts =====
// Záložní texty e-mailů předplatného doplněné rozhodnutím P13 (2026-12-14) — všech 8 jazyků:
//  • subscription_revived        — pozdní platba předplatné obnovila (P13 A2, C2)
//  • subscription_switch_monthly — výzva k zadání karty pro měsíční platbu dalšího období (P13 A4, C3)
// DB šablony: sql-navrhy/p16b_email_templates_2.sql (česky; jiný jazyk přeloží send-email). Formát jako texts-a.ts.
export const TEXTS_EXTRA = {
  cs: {
    _revived_same: [
      '',
      'Pokračuje původní období.'
    ],
    _revived_new: [
      '',
      'Začalo nové dvanáctiměsíční období se stejným tarifem za aktuální cenu.'
    ],
    subscription_revived: [
      'Předplatné {{plan_name}} zase běží',
      'děkujeme za platbu {{amount}}. Předplatné {{plan_name}} jsme obnovili — platí od {{starts_at}} do {{ends_at}}. {{revived_note}} Rezervovat můžete hned ve správě předplatného.'
    ],
    subscription_switch_monthly: [
      'Měsíční platba předplatného {{plan_name}} — zadejte prosím kartu',
      'další období předplatného {{plan_name}} (od {{next_start}}) můžete platit měsíčně: {{next_price}} měsíčně, dvanáct splátek. Měsíční splátky strháváme z platební karty — zadejte ji prosím ve správě předplatného. Teď se nic nestrhne; první splátku strhneme {{next_start}}. Dokud kartu nezadáte, zůstává platba dalšího období roční.'
    ]
  },
  en: {
    _revived_same: [
      '',
      'Your original period continues.'
    ],
    _revived_new: [
      '',
      'A new twelve-month period has started with the same plan at the current price.'
    ],
    subscription_revived: [
      'Your {{plan_name}} subscription is running again',
      'thank you for your payment of {{amount}}. We have restored your {{plan_name}} subscription — it is valid from {{starts_at}} to {{ends_at}}. {{revived_note}} You can book right away in your subscription settings.'
    ],
    subscription_switch_monthly: [
      'Monthly payments for your {{plan_name}} subscription — please add a card',
      'you can pay the next period of your {{plan_name}} subscription (from {{next_start}}) monthly: {{next_price}} per month, twelve instalments. Monthly instalments are charged to a payment card — please add it in your subscription settings. Nothing is charged now; the first instalment will be charged on {{next_start}}. Until you add a card, the next period stays on annual payment.'
    ]
  },
  de: {
    _revived_same: [
      '',
      'Der ursprüngliche Zeitraum läuft weiter.'
    ],
    _revived_new: [
      '',
      'Ein neuer Zeitraum von zwölf Monaten hat mit demselben Tarif zum aktuellen Preis begonnen.'
    ],
    subscription_revived: [
      'Ihr Abo {{plan_name}} läuft wieder',
      'vielen Dank für Ihre Zahlung von {{amount}}. Wir haben Ihr Abo {{plan_name}} wiederhergestellt — es gilt vom {{starts_at}} bis {{ends_at}}. {{revived_note}} Sie können sofort in der Aboverwaltung buchen.'
    ],
    subscription_switch_monthly: [
      'Monatliche Zahlung für Ihr Abo {{plan_name}} — bitte Karte hinterlegen',
      'den nächsten Zeitraum Ihres Abos {{plan_name}} (ab {{next_start}}) können Sie monatlich bezahlen: {{next_price}} pro Monat, zwölf Raten. Die Monatsraten buchen wir von einer Zahlungskarte ab — bitte hinterlegen Sie sie in der Aboverwaltung. Jetzt wird nichts abgebucht; die erste Rate buchen wir am {{next_start}} ab. Solange keine Karte hinterlegt ist, bleibt der nächste Zeitraum bei jährlicher Zahlung.'
    ]
  },
  es: {
    _revived_same: [
      '',
      'Continúa el periodo original.'
    ],
    _revived_new: [
      '',
      'Ha comenzado un nuevo periodo de doce meses con la misma tarifa al precio actual.'
    ],
    subscription_revived: [
      'Tu suscripción {{plan_name}} vuelve a estar activa',
      'gracias por tu pago de {{amount}}. Hemos restablecido tu suscripción {{plan_name}}: es válida del {{starts_at}} al {{ends_at}}. {{revived_note}} Ya puedes reservar desde la gestión de tu suscripción.'
    ],
    subscription_switch_monthly: [
      'Pago mensual de tu suscripción {{plan_name}}: añade una tarjeta',
      'puedes pagar el próximo periodo de tu suscripción {{plan_name}} (desde el {{next_start}}) mensualmente: {{next_price}} al mes, doce cuotas. Las cuotas mensuales se cargan en una tarjeta de pago; añádela en la gestión de tu suscripción. Ahora no se cobra nada; la primera cuota se cargará el {{next_start}}. Mientras no añadas una tarjeta, el próximo periodo seguirá con pago anual.'
    ]
  },
  fr: {
    _revived_same: [
      '',
      'La période d’origine se poursuit.'
    ],
    _revived_new: [
      '',
      'Une nouvelle période de douze mois a commencé avec la même formule au tarif actuel.'
    ],
    subscription_revived: [
      'Votre abonnement {{plan_name}} est de nouveau actif',
      'merci pour votre paiement de {{amount}}. Nous avons rétabli votre abonnement {{plan_name}} — il est valable du {{starts_at}} au {{ends_at}}. {{revived_note}} Vous pouvez réserver dès maintenant dans la gestion de votre abonnement.'
    ],
    subscription_switch_monthly: [
      'Paiement mensuel de votre abonnement {{plan_name}} — ajoutez une carte',
      'vous pouvez payer la prochaine période de votre abonnement {{plan_name}} (à partir du {{next_start}}) chaque mois : {{next_price}} par mois, douze mensualités. Les mensualités sont prélevées sur une carte de paiement — ajoutez-la dans la gestion de votre abonnement. Rien n’est prélevé maintenant ; la première mensualité sera prélevée le {{next_start}}. Tant qu’aucune carte n’est ajoutée, la prochaine période reste en paiement annuel.'
    ]
  },
  nl: {
    _revived_same: [
      '',
      'De oorspronkelijke periode loopt door.'
    ],
    _revived_new: [
      '',
      'Er is een nieuwe periode van twaalf maanden gestart met hetzelfde tarief tegen de huidige prijs.'
    ],
    subscription_revived: [
      'Je abonnement {{plan_name}} loopt weer',
      'bedankt voor je betaling van {{amount}}. We hebben je abonnement {{plan_name}} hersteld — het is geldig van {{starts_at}} tot {{ends_at}}. {{revived_note}} Je kunt direct boeken in je abonnementsbeheer.'
    ],
    subscription_switch_monthly: [
      'Maandelijkse betaling voor je abonnement {{plan_name}} — voeg een kaart toe',
      'de volgende periode van je abonnement {{plan_name}} (vanaf {{next_start}}) kun je maandelijks betalen: {{next_price}} per maand, twaalf termijnen. De maandtermijnen schrijven we af van een betaalkaart — voeg die toe in je abonnementsbeheer. Nu wordt er niets afgeschreven; de eerste termijn schrijven we af op {{next_start}}. Zolang je geen kaart toevoegt, blijft de volgende periode op jaarbetaling staan.'
    ]
  },
  pl: {
    _revived_same: [
      '',
      'Trwa pierwotny okres.'
    ],
    _revived_new: [
      '',
      'Rozpoczął się nowy dwunastomiesięczny okres z tą samą taryfą w aktualnej cenie.'
    ],
    subscription_revived: [
      'Abonament {{plan_name}} znów działa',
      'dziękujemy za płatność {{amount}}. Przywróciliśmy abonament {{plan_name}} — jest ważny od {{starts_at}} do {{ends_at}}. {{revived_note}} Rezerwować możesz od razu w zarządzaniu abonamentem.'
    ],
    subscription_switch_monthly: [
      'Miesięczna płatność za abonament {{plan_name}} — dodaj kartę',
      'kolejny okres abonamentu {{plan_name}} (od {{next_start}}) możesz opłacać miesięcznie: {{next_price}} miesięcznie, dwanaście rat. Raty miesięczne pobieramy z karty płatniczej — dodaj ją w zarządzaniu abonamentem. Teraz nic nie pobierzemy; pierwszą ratę pobierzemy {{next_start}}. Dopóki nie dodasz karty, kolejny okres pozostaje z płatnością roczną.'
    ]
  },
  uk: {
    _revived_same: [
      '',
      'Триває початковий період.'
    ],
    _revived_new: [
      '',
      'Розпочався новий дванадцятимісячний період із тим самим тарифом за актуальною ціною.'
    ],
    subscription_revived: [
      'Передплата {{plan_name}} знову діє',
      'дякуємо за платіж {{amount}}. Ми відновили передплату {{plan_name}} — вона діє з {{starts_at}} до {{ends_at}}. {{revived_note}} Бронювати можна одразу в керуванні передплатою.'
    ],
    subscription_switch_monthly: [
      'Щомісячна оплата передплати {{plan_name}} — додайте, будь ласка, картку',
      'наступний період передплати {{plan_name}} (з {{next_start}}) можна оплачувати щомісяця: {{next_price}} на місяць, дванадцять платежів. Щомісячні платежі списуємо з платіжної картки — додайте її в керуванні передплатою. Зараз нічого не списується; перший платіж спишемо {{next_start}}. Поки картку не додано, наступний період залишається з річною оплатою.'
    ]
  }
};
