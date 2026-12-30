// ===== _shared/subscription/texts-f.ts =====
// Záložní text e-mailu `subscription_card_lost` (P13 F-K FK2) — platební karta u předplatného už není připojená
// (Stripe předplatné zaniklo mimo MotoGo24). Všech 8 jazyků; DB šablona: sql-navrhy/p16b_email_templates_2.sql.
// Proměnné: plan_name, paid_until (do kdy je zaplaceno), manage_url (tlačítko „Správa předplatného“ doplní obal).
export const TEXTS_CARD = {
  cs: {
    subscription_card_lost: [
      'Platební karta u předplatného {{plan_name}} už není připojená',
      'platební karta u vašeho předplatného {{plan_name}} už není připojená, a další splátky z ní proto nemůžeme strhnout. Předplatné běží dál do {{paid_until}} — do tohoto data máte zaplaceno. Aby pokračovalo bez přerušení, zadejte prosím kartu znovu ve správě předplatného (tlačítko „Zadat kartu znovu“). Splátku můžete uhradit také převodem nebo kryptoměnou.'
    ]
  },
  en: {
    subscription_card_lost: [
      'The payment card for your {{plan_name}} subscription is no longer connected',
      'the payment card for your {{plan_name}} subscription is no longer connected, so we cannot charge further instalments to it. Your subscription keeps running until {{paid_until}} — it is paid up to that date. To continue without interruption, please add your card again in your subscription settings (the “Add card again” button). You can also pay an instalment by bank transfer or cryptocurrency.'
    ]
  },
  de: {
    subscription_card_lost: [
      'Die Zahlungskarte Ihres Abos {{plan_name}} ist nicht mehr hinterlegt',
      'die Zahlungskarte Ihres Abos {{plan_name}} ist nicht mehr hinterlegt, weitere Raten können wir daher nicht abbuchen. Ihr Abo läuft weiter bis {{paid_until}} — bis zu diesem Datum ist es bezahlt. Damit es ohne Unterbrechung weiterläuft, hinterlegen Sie die Karte bitte erneut in der Aboverwaltung (Schaltfläche „Karte erneut hinterlegen“). Eine Rate können Sie auch per Überweisung oder Kryptowährung bezahlen.'
    ]
  },
  es: {
    subscription_card_lost: [
      'La tarjeta de pago de tu suscripción {{plan_name}} ya no está vinculada',
      'la tarjeta de pago de tu suscripción {{plan_name}} ya no está vinculada, por lo que no podemos cargar en ella las próximas cuotas. Tu suscripción sigue activa hasta el {{paid_until}}: está pagada hasta esa fecha. Para que continúe sin interrupciones, vuelve a añadir la tarjeta en la gestión de tu suscripción (botón «Añadir tarjeta de nuevo»). También puedes pagar una cuota por transferencia o con criptomoneda.'
    ]
  },
  fr: {
    subscription_card_lost: [
      'La carte de paiement de votre abonnement {{plan_name}} n’est plus enregistrée',
      'la carte de paiement de votre abonnement {{plan_name}} n’est plus enregistrée ; nous ne pouvons donc plus y prélever les prochaines mensualités. Votre abonnement reste actif jusqu’au {{paid_until}} — il est payé jusqu’à cette date. Pour qu’il se poursuive sans interruption, veuillez ajouter de nouveau votre carte dans la gestion de votre abonnement (bouton « Ajouter de nouveau la carte »). Vous pouvez aussi régler une mensualité par virement ou en cryptomonnaie.'
    ]
  },
  nl: {
    subscription_card_lost: [
      'De betaalkaart van je abonnement {{plan_name}} is niet meer gekoppeld',
      'de betaalkaart van je abonnement {{plan_name}} is niet meer gekoppeld, waardoor we er geen volgende termijnen van kunnen afschrijven. Je abonnement loopt door tot {{paid_until}} — tot die datum is het betaald. Voeg je kaart opnieuw toe in je abonnementsbeheer (knop „Kaart opnieuw toevoegen”), zodat het zonder onderbreking doorloopt. Je kunt een termijn ook per overschrijving of met cryptovaluta betalen.'
    ]
  },
  pl: {
    subscription_card_lost: [
      'Karta płatnicza abonamentu {{plan_name}} nie jest już podpięta',
      'karta płatnicza Twojego abonamentu {{plan_name}} nie jest już podpięta, dlatego nie możemy pobrać z niej kolejnych rat. Abonament działa dalej do {{paid_until}} — do tego dnia jest opłacony. Aby trwał bez przerwy, dodaj kartę ponownie w zarządzaniu abonamentem (przycisk „Dodaj kartę ponownie”). Ratę możesz też opłacić przelewem lub kryptowalutą.'
    ]
  },
  uk: {
    subscription_card_lost: [
      'Платіжну картку передплати {{plan_name}} більше не підключено',
      'платіжну картку вашої передплати {{plan_name}} більше не підключено, тому ми не можемо списувати з неї наступні платежі. Передплата діє далі до {{paid_until}} — до цієї дати її оплачено. Щоб вона тривала без перерви, додайте, будь ласка, картку знову в керуванні передплатою (кнопка «Додати картку знову»). Платіж можна також сплатити переказом або криптовалютою.'
    ]
  }
};
