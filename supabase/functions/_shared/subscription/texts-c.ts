// ===== _shared/subscription/texts-c.ts =====
// Záložní texty e-mailů předplatného (P6) — fr, nl. Viz texts-a.ts.
export const TEXTS_FR = {
  _greet: [
    '',
    'Bonjour {{first_name}},'
  ],
  _manage: [
    '',
    'Gérer l’abonnement'
  ],
  _team: [
    '',
    'L’équipe MotoGo24 · +420 774 256 271 · info@motogo24.cz'
  ],
  _next_monthly: [
    '',
    'Prochaine mensualité {{price_monthly}} : {{next_payment_date}} (prélevée automatiquement sur ta carte).'
  ],
  _paid_full: [
    '',
    'Payé pour toute la période. Merci !'
  ],
  _discount_line: [
    '',
    'Remise appliquée ({{discount_codes}}) : −{{discount_total}} sur la première période.'
  ],
  _card_renew: [
    '',
    'Dans un an, l’abonnement se renouvelle automatiquement et l’année suivante est prélevée sur ta carte — nous te le rappelons un mois et une semaine avant ; tu peux désactiver le renouvellement à tout moment.'
  ],
  _start_later: [
    '',
    'Tu peux commencer ta première location à partir du {{usable_from}} — tu peux déjà la réserver. Envie de rouler plus tôt ? Confirme-le dans la gestion de l’abonnement.'
  ],
  _how_card: [
    '',
    'sur ta carte de paiement'
  ],
  _how_bank: [
    '',
    'sur le compte bancaire indiqué'
  ],
  _how_crypto: [
    '',
    'en cryptomonnaie à l’adresse que tu indiqueras via un e-mail séparé'
  ],
  _renew_card: [
    '',
    'Le {{charge_date}}, nous prélèverons {{next_price}} sur ta carte pour la période suivante.'
  ],
  _renew_order: [
    '',
    'Pour continuer, paie la période suivante ({{next_price}}) avant le {{ends_at}} dans la gestion de l’abonnement.'
  ],
  _off_auto: [
    '',
    'le renouvellement automatique est désactivé'
  ],
  _off_sales: [
    '',
    'l’abonnement n’est plus proposé'
  ],
  _pay_title: [
    '',
    'Coordonnées de paiement'
  ],
  _pay_account: [
    '',
    'Compte'
  ],
  _pay_vs: [
    '',
    'Symbole variable'
  ],
  _pay_amount: [
    '',
    'Montant'
  ],
  _contract_later: [
    '',
    'Nous t’enverrons le contrat d’abonnement dans un e-mail séparé.'
  ],
  subscription_confirmed: [
    'Bienvenue dans l’Abonnement MotoGo24 — la formule {{plan_name}} est active',
    'merci d’avoir choisi l’Abonnement MotoGo24. Formule <strong>{{plan_name}}</strong>, contrat n° {{subscription_number}}, valable du {{starts_at}} au {{ends_at}}. {{next_payment_line}}<br><br>Inclus : toutes les motos couvertes par ton permis, locations illimitées sans limite de kilomètres, équipement pour toi et ton passager et livraison à {{delivery_km_rate}} par km (en Tchéquie). Une location dure au maximum {{max_rental_days}} jours, une pause de {{pause_days}} jours sépare les locations et tu peux avoir jusqu’à {{max_future_bookings}} réservations à venir. {{start_note}}<br><br>Le justificatif de paiement et le contrat sont joints. Tu peux te rétracter dans les 14 jours depuis la gestion de l’abonnement.'
  ],
  subscription_payment_receipt: [
    'Mensualité {{seq}}/12 payée — Abonnement MotoGo24',
    'merci, nous avons reçu ta mensualité de {{amount}} pour l’abonnement {{plan_name}}. Le justificatif est joint.'
  ],
  subscription_payment_failed: [
    'Le paiement de l’abonnement a échoué',
    'nous n’avons pas pu prélever la mensualité de {{amount}} sur ta carte. Nous réessaierons ; le plus rapide est de vérifier ta carte ou de payer maintenant dans la gestion de l’abonnement. L’abonnement continue pour l’instant.'
  ],
  subscription_reminder_2: [
    'Rappel : mensualité impayée',
    'la mensualité de ton abonnement {{plan_name}} est toujours impayée. Sans paiement avant le {{suspend_date}}, nous suspendrons l’abonnement.'
  ],
  subscription_suspended: [
    'Abonnement suspendu — {{due_total}} à régler',
    'nous en sommes désolés. Les nouvelles locations de l’abonnement sont impossibles pour le moment et tes réservations à venir seront annulées 24 heures avant le début si la dette n’est pas réglée. Après paiement, tout reprend aussitôt. Sans paiement avant le {{accelerate_date}}, toutes les mensualités restantes jusqu’à la fin de la période ({{remaining_total}}) deviennent exigibles.'
  ],
  subscription_final_notice: [
    'Dernier rappel avant déchéance du terme',
    'les mensualités de ton abonnement {{plan_name}} sont toujours impayées ({{due_total}}). Sans paiement avant le {{accelerate_date}}, toutes les mensualités restantes ({{remaining_total}}) deviennent exigibles.'
  ],
  subscription_accelerated: [
    'Demande de paiement du prix restant',
    'les mensualités étant restées impayées, toutes les mensualités restantes sont devenues exigibles selon l’art. 7.5 du contrat : {{remaining_total}}, échéance le {{due_date}}. Après paiement, nous réactiverons l’abonnement jusqu’au {{ends_at}}.{{payment_block}}'
  ],
  subscription_resumed: [
    'C’est fait — ton abonnement fonctionne à nouveau',
    'merci pour le paiement de {{amount}}. Ton abonnement {{plan_name}} est de nouveau actif jusqu’au {{ends_at}}.'
  ],
  subscription_renewal_notice: [
    'Ton abonnement se renouvelle le {{ends_at}} pour un an',
    'formule {{next_plan_name}}, prix {{next_price_line}}. {{renewal_line}} Pour changer de formule ou arrêter, règle-le avant le {{ends_at}} dans la gestion de l’abonnement.'
  ],
  subscription_renewal_off_notice: [
    'Ton abonnement se termine le {{ends_at}}',
    'ton abonnement {{plan_name}} est valable jusqu’au {{ends_at}} et ne sera pas renouvelé ({{off_reason}}). D’ici là, tu roules comme d’habitude.'
  ],
  subscription_renewal_failed: [
    'Le renouvellement de l’abonnement a échoué',
    'nous n’avons pas pu prélever la période suivante sur ta carte. Nous réessaierons jusqu’au {{grace_until}} — vérifie ta carte ou passe au paiement mensuel. Si le paiement échoue, l’abonnement prend fin ; tu ne nous dois rien.'
  ],
  subscription_renewed: [
    'Abonnement renouvelé jusqu’au {{ends_at}}',
    'merci ! Ton abonnement {{plan_name}} continue avec la période suivante du {{starts_at}} au {{ends_at}}.'
  ],
  subscription_ended: [
    'Ton abonnement est terminé',
    'ton abonnement {{plan_name}} est terminé. Merci d’avoir roulé avec nous. Les prix normaux restent valables et tu peux te réabonner à tout moment.'
  ],
  subscription_upgraded: [
    'Formule changée en {{plan_name}}',
    'le passage à la formule {{plan_name}} est effectué (supplément {{amount}}). Une location jusqu’à {{max_rental_days}} jours, pause {{pause_days}} jours. Valable jusqu’au {{ends_at}}.'
  ],
  subscription_withdrawn: [
    'Confirmation de rétractation',
    'nous confirmons ta rétractation du contrat d’abonnement {{subscription_number}}. Part proportionnelle d’utilisation : {{used_amount}}. Nous remboursons {{refund_amount}} {{refund_how}} sous 14 jours.'
  ],
  subscription_conflict: [
    'Ta réservation {{booking_number}} doit être modifiée',
    'une moto a été rendue en retard et ta pause s’est décalée. Dans la gestion de la réservation, tu peux déplacer la réservation {{booking_number}} gratuitement, l’annuler gratuitement ou la garder au prix normal. Sans choix, nous l’annulons gratuitement 24 heures avant le début.'
  ],
  subscription_auto_renew_off: [
    'Renouvellement désactivé — valable jusqu’au {{ends_at}}',
    'le renouvellement automatique de ton abonnement {{plan_name}} est désactivé. L’abonnement est valable jusqu’au {{ends_at}} ; tu peux le réactiver à tout moment dans la gestion de l’abonnement.'
  ],
  subscription_refund_sent: [
    'Remboursement de {{amount}} envoyé',
    'nous avons envoyé le remboursement de {{amount}} pour l’abonnement {{subscription_number}}.'
  ],
  subscription_payment_request: [
    'Paiement de l’abonnement {{plan_name}} — {{amount}}',
    'pour poursuivre ton abonnement, paie {{amount}} avant le {{due_date}}.{{payment_block}}'
  ]
};
export const TEXTS_NL = {
  _greet: [
    '',
    'Hallo {{first_name}},'
  ],
  _manage: [
    '',
    'Abonnement beheren'
  ],
  _team: [
    '',
    'Het MotoGo24-team · +420 774 256 271 · info@motogo24.cz'
  ],
  _next_monthly: [
    '',
    'Volgende termijn {{price_monthly}}: {{next_payment_date}} (automatisch van je kaart afgeschreven).'
  ],
  _paid_full: [
    '',
    'Betaald voor de hele periode. Dank je!'
  ],
  _discount_line: [
    '',
    'Toegepaste korting ({{discount_codes}}): −{{discount_total}} op de eerste periode.'
  ],
  _card_renew: [
    '',
    'Over een jaar verlengt het abonnement automatisch en schrijven we het volgende jaar van je kaart af — we herinneren je een maand en een week vooraf; verlengen kun je altijd uitzetten.'
  ],
  _start_later: [
    '',
    'Je eerste huur kan starten vanaf {{usable_from}} — reserveren kan nu al. Eerder rijden? Bevestig het in je abonnementsbeheer.'
  ],
  _how_card: [
    '',
    'op je betaalkaart'
  ],
  _how_bank: [
    '',
    'op de bankrekening die je hebt opgegeven'
  ],
  _how_crypto: [
    '',
    'in cryptovaluta naar het adres dat je via een aparte e-mail opgeeft'
  ],
  _renew_card: [
    '',
    'Op {{charge_date}} schrijven we {{next_price}} van je kaart af voor de volgende periode.'
  ],
  _renew_order: [
    '',
    'Om door te gaan betaal je de volgende periode ({{next_price}}) vóór {{ends_at}} in je abonnementsbeheer.'
  ],
  _off_auto: [
    '',
    'automatisch verlengen staat uit'
  ],
  _off_sales: [
    '',
    'het abonnement wordt niet meer aangeboden'
  ],
  _pay_title: [
    '',
    'Betaalgegevens'
  ],
  _pay_account: [
    '',
    'Rekening'
  ],
  _pay_vs: [
    '',
    'Variabel symbool'
  ],
  _pay_amount: [
    '',
    'Bedrag'
  ],
  _contract_later: [
    '',
    'Het abonnementscontract sturen we je in een aparte e-mail.'
  ],
  subscription_confirmed: [
    'Welkom bij het MotoGo24-abonnement — je {{plan_name}}-pakket is actief',
    'bedankt dat je voor het MotoGo24-abonnement hebt gekozen. Pakket <strong>{{plan_name}}</strong>, contractnr. {{subscription_number}}, geldig van {{starts_at}} tot {{ends_at}}. {{next_payment_line}}<br><br>Inbegrepen: alle motoren waarvoor je rijbewijs geldt, onbeperkt huren zonder kilometerlimiet, uitrusting voor jou en je duopassagier en bezorging voor {{delivery_km_rate}} per km (binnen Tsjechië). Eén huur duurt maximaal {{max_rental_days}} dagen, tussen huurperiodes zit een pauze van {{pause_days}} dagen en je kunt tot {{max_future_bookings}} toekomstige reserveringen hebben. {{start_note}}<br><br>Het betaalbewijs en het contract zijn bijgevoegd. Binnen 14 dagen kun je je in je abonnementsbeheer herroepen.'
  ],
  subscription_payment_receipt: [
    'Termijn {{seq}}/12 betaald — MotoGo24-abonnement',
    'bedankt, we hebben je termijn van {{amount}} voor het abonnement {{plan_name}} ontvangen. Het betaalbewijs is bijgevoegd.'
  ],
  subscription_payment_failed: [
    'Betaling van het abonnement mislukt',
    'we konden de termijn van {{amount}} niet van je kaart afschrijven. We proberen het opnieuw; het snelst is je kaart controleren of de termijn nu betalen in je abonnementsbeheer. Je abonnement loopt voorlopig door.'
  ],
  subscription_reminder_2: [
    'Herinnering: onbetaalde termijn',
    'de termijn van je abonnement {{plan_name}} is nog niet betaald. Is die vóór {{suspend_date}} niet betaald, dan schorten we het abonnement op.'
  ],
  subscription_suspended: [
    'Abonnement opgeschort — {{due_total}} openstaand',
    'het spijt ons. Nieuwe abonnementshuur kan nu niet en je toekomstige reserveringen worden 24 uur voor de start geannuleerd als de schuld dan niet betaald is. Na betaling loopt alles meteen door. Zonder betaling vóór {{accelerate_date}} worden alle resterende termijnen tot het einde van de periode ({{remaining_total}}) opeisbaar.'
  ],
  subscription_final_notice: [
    'Laatste aanmaning vóór opeising',
    'de termijnen van je abonnement {{plan_name}} zijn nog niet betaald ({{due_total}}). Zonder betaling vóór {{accelerate_date}} worden alle resterende termijnen ({{remaining_total}}) opeisbaar.'
  ],
  subscription_accelerated: [
    'Betalingsverzoek voor de resterende abonnementsprijs',
    'omdat de termijnen onbetaald bleven, zijn volgens art. 7.5 van het contract alle resterende termijnen opeisbaar: {{remaining_total}}, te betalen vóór {{due_date}}. Na betaling activeren we het abonnement weer tot {{ends_at}}.{{payment_block}}'
  ],
  subscription_resumed: [
    'Klaar — je abonnement loopt weer',
    'bedankt voor de betaling van {{amount}}. Je abonnement {{plan_name}} loopt weer en is geldig tot {{ends_at}}.'
  ],
  subscription_renewal_notice: [
    'Je abonnement verlengt op {{ends_at}} met een jaar',
    'pakket {{next_plan_name}}, prijs {{next_price_line}}. {{renewal_line}} Wil je van pakket wisselen of stoppen, stel het dan vóór {{ends_at}} in je abonnementsbeheer in.'
  ],
  subscription_renewal_off_notice: [
    'Je abonnement eindigt op {{ends_at}}',
    'je abonnement {{plan_name}} is geldig tot {{ends_at}} en wordt niet verlengd ({{off_reason}}). Tot dan rijd je zoals gewoonlijk.'
  ],
  subscription_renewal_failed: [
    'Verlenging van het abonnement mislukt',
    'we konden de volgende periode niet van je kaart afschrijven. We proberen het tot {{grace_until}} opnieuw — controleer je kaart of stap over op maandelijks betalen. Lukt de betaling niet, dan eindigt het abonnement; je bent ons niets verschuldigd.'
  ],
  subscription_renewed: [
    'Abonnement verlengd tot {{ends_at}}',
    'bedankt! Je abonnement {{plan_name}} loopt door met de volgende periode van {{starts_at}} tot {{ends_at}}.'
  ],
  subscription_ended: [
    'Je abonnement is beëindigd',
    'je abonnement {{plan_name}} is beëindigd. Bedankt dat je met ons reed. De gewone prijzen blijven gelden en je kunt altijd opnieuw een abonnement nemen.'
  ],
  subscription_upgraded: [
    'Pakket gewijzigd naar {{plan_name}}',
    'de overstap naar pakket {{plan_name}} is klaar (bijbetaling {{amount}}). Eén huur nu tot {{max_rental_days}} dagen, pauze {{pause_days}} dagen. Geldig tot {{ends_at}}.'
  ],
  subscription_withdrawn: [
    'Bevestiging van herroeping',
    'we bevestigen je herroeping van abonnementscontract {{subscription_number}}. Evenredig deel voor gebruik: {{used_amount}}. We storten {{refund_amount}} {{refund_how}} binnen 14 dagen terug.'
  ],
  subscription_conflict: [
    'Je reservering {{booking_number}} moet worden aangepast',
    'een motor is later teruggebracht en je pauze is verschoven. In je reserveringsbeheer kun je reservering {{booking_number}} gratis verplaatsen, gratis annuleren of tegen de gewone prijs houden. Zonder keuze annuleren we haar 24 uur voor de start gratis.'
  ],
  subscription_auto_renew_off: [
    'Verlenging uitgezet — geldig tot {{ends_at}}',
    'automatisch verlengen van je abonnement {{plan_name}} staat uit. Het abonnement is geldig tot {{ends_at}}; je kunt verlengen altijd weer aanzetten in je abonnementsbeheer.'
  ],
  subscription_refund_sent: [
    'Terugbetaling van {{amount}} verzonden',
    'we hebben de terugbetaling van {{amount}} voor abonnement {{subscription_number}} verzonden.'
  ],
  subscription_payment_request: [
    'Abonnementsbetaling {{plan_name}} — {{amount}}',
    'om je abonnement voort te zetten, betaal je {{amount}} vóór {{due_date}}.{{payment_block}}'
  ]
};
