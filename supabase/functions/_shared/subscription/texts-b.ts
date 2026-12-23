// ===== _shared/subscription/texts-b.ts =====
// Záložní texty e-mailů předplatného (P6) — de, es. Viz texts-a.ts.
export const TEXTS_DE = {
  _greet: [
    '',
    'Hallo {{first_name}},'
  ],
  _manage: [
    '',
    'Abo verwalten'
  ],
  _team: [
    '',
    'Ihr MotoGo24-Team · +420 774 256 271 · info@motogo24.cz'
  ],
  _next_monthly: [
    '',
    'Nächste Rate {{price_monthly}}: {{next_payment_date}} (wird automatisch von der Karte abgebucht).'
  ],
  _paid_full: [
    '',
    'Für den gesamten Zeitraum bezahlt. Vielen Dank!'
  ],
  _discount_line: [
    '',
    'Angewendeter Rabatt ({{discount_codes}}): −{{discount_total}} auf den ersten Zeitraum.'
  ],
  _card_renew: [
    '',
    'Nach einem Jahr verlängert sich das Abo automatisch und das nächste Jahr wird von der Karte abgebucht — wir erinnern Sie einen Monat und eine Woche vorher; die Verlängerung können Sie jederzeit abschalten.'
  ],
  _start_later: [
    '',
    'Ihre erste Miete können Sie ab {{usable_from}} beginnen — buchen können Sie schon jetzt. Früher fahren? Bestätigen Sie es in der Abo-Verwaltung.'
  ],
  _how_card: [
    '',
    'auf Ihre Zahlungskarte'
  ],
  _how_bank: [
    '',
    'auf das von Ihnen angegebene Bankkonto'
  ],
  _how_crypto: [
    '',
    'in Kryptowährung an die Adresse, die Sie über eine separate E-Mail angeben'
  ],
  _renew_card: [
    '',
    'Am {{charge_date}} buchen wir {{next_price}} für den nächsten Zeitraum von Ihrer Karte ab.'
  ],
  _renew_order: [
    '',
    'Um fortzufahren, zahlen Sie den nächsten Zeitraum ({{next_price}}) bis {{ends_at}} — in der Abo-Verwaltung.'
  ],
  _off_auto: [
    '',
    'die automatische Verlängerung ist ausgeschaltet'
  ],
  _off_sales: [
    '',
    'das Abo wird nicht mehr angeboten'
  ],
  _pay_title: [
    '',
    'Zahlungsdaten'
  ],
  _pay_account: [
    '',
    'Konto'
  ],
  _pay_vs: [
    '',
    'Variabler Symbol'
  ],
  _pay_amount: [
    '',
    'Betrag'
  ],
  _contract_later: [
    '',
    'Den Abovertrag senden wir Ihnen in einer separaten E-Mail.'
  ],
  subscription_confirmed: [
    'Willkommen beim MotoGo24-Abo — Tarif {{plan_name}} ist aktiv',
    'vielen Dank, dass Sie sich für das MotoGo24-Abo entschieden haben. Tarif <strong>{{plan_name}}</strong>, Vertragsnr. {{subscription_number}}, gültig vom {{starts_at}} bis {{ends_at}}. {{next_payment_line}}<br><br>Inklusive: alle Motorräder, für die Ihr Führerschein gilt, unbegrenzt viele Mieten ohne Kilometerlimit, Ausrüstung für Sie und Ihren Sozius und Zustellung für {{delivery_km_rate}} pro km (innerhalb Tschechiens). Eine Miete dauert höchstens {{max_rental_days}} Tage, zwischen den Mieten liegt eine Pause von {{pause_days}} Tagen und Sie können bis zu {{max_future_bookings}} Buchungen im Voraus haben. {{start_note}}<br><br>Zahlungsbeleg und Abovertrag finden Sie im Anhang. Innerhalb von 14 Tagen können Sie in der Abo-Verwaltung vom Vertrag zurücktreten.'
  ],
  subscription_payment_receipt: [
    'Rate {{seq}}/12 bezahlt — MotoGo24-Abo',
    'vielen Dank, wir haben Ihre Rate von {{amount}} für das Abo {{plan_name}} erhalten. Der Beleg ist angehängt.'
  ],
  subscription_payment_failed: [
    'Die Abozahlung ist fehlgeschlagen',
    'die Rate von {{amount}} konnte nicht von Ihrer Karte abgebucht werden. Wir versuchen es erneut; am schnellsten prüfen Sie die Karte oder zahlen die Rate jetzt in der Abo-Verwaltung. Ihr Abo läuft vorerst weiter.'
  ],
  subscription_reminder_2: [
    'Erinnerung an eine offene Rate',
    'die Rate für Ihr Abo {{plan_name}} ist noch offen. Wird sie bis {{suspend_date}} nicht bezahlt, setzen wir das Abo aus.'
  ],
  subscription_suspended: [
    'Abo ausgesetzt — {{due_total}} offen',
    'das tut uns leid. Neue Abo-Mieten sind jetzt nicht möglich und Ihre künftigen Buchungen werden 24 Stunden vor Beginn storniert, wenn die Schuld bis dahin nicht bezahlt ist. Nach der Zahlung läuft alles sofort weiter. Ohne Zahlung bis {{accelerate_date}} werden alle restlichen Raten bis Ende des Zeitraums ({{remaining_total}}) fällig.'
  ],
  subscription_final_notice: [
    'Letzte Mahnung vor Fälligstellung',
    'die Raten Ihres Abos {{plan_name}} sind noch offen ({{due_total}}). Ohne Zahlung bis {{accelerate_date}} werden alle restlichen Raten bis Ende des Zeitraums ({{remaining_total}}) fällig.'
  ],
  subscription_accelerated: [
    'Zahlungsaufforderung für den restlichen Abopreis',
    'da die Raten offen blieben, wurden gemäß Art. 7.5 des Vertrags alle restlichen Raten fällig: {{remaining_total}}, fällig am {{due_date}}. Nach der Zahlung aktivieren wir das Abo bis {{ends_at}} wieder.{{payment_block}}'
  ],
  subscription_resumed: [
    'Erledigt — Ihr Abo läuft wieder',
    'vielen Dank für die Zahlung von {{amount}}. Ihr Abo {{plan_name}} läuft wieder und gilt bis {{ends_at}}.'
  ],
  subscription_renewal_notice: [
    'Ihr Abo verlängert sich am {{ends_at}} um ein Jahr',
    'Tarif {{next_plan_name}}, Preis {{next_price_line}}. {{renewal_line}} Wenn Sie den Tarif ändern oder nicht fortfahren möchten, stellen Sie es bis {{ends_at}} in der Abo-Verwaltung ein.'
  ],
  subscription_renewal_off_notice: [
    'Ihr Abo endet am {{ends_at}}',
    'Ihr Abo {{plan_name}} gilt bis {{ends_at}} und wird nicht verlängert ({{off_reason}}). Bis dahin fahren Sie wie gewohnt.'
  ],
  subscription_renewal_failed: [
    'Verlängerung des Abos fehlgeschlagen',
    'die Zahlung für den nächsten Zeitraum konnte nicht von Ihrer Karte abgebucht werden. Wir versuchen es bis {{grace_until}} erneut — bitte prüfen Sie Ihre Karte oder wechseln Sie zur monatlichen Zahlung. Klappt die Zahlung nicht, endet das Abo; Sie schulden uns nichts.'
  ],
  subscription_renewed: [
    'Abo verlängert bis {{ends_at}}',
    'vielen Dank! Ihr Abo {{plan_name}} läuft im nächsten Zeitraum vom {{starts_at}} bis {{ends_at}} weiter.'
  ],
  subscription_ended: [
    'Ihr Abo ist beendet',
    'Ihr Abo {{plan_name}} ist beendet. Danke, dass Sie mit uns gefahren sind. Die normalen Preise gelten weiter und Sie können jederzeit wieder ein Abo abschließen.'
  ],
  subscription_upgraded: [
    'Tarif geändert auf {{plan_name}}',
    'der Wechsel zum Tarif {{plan_name}} ist erledigt (Aufpreis {{amount}}). Eine Miete jetzt bis {{max_rental_days}} Tage, Pause {{pause_days}} Tage. Gültig bis {{ends_at}}.'
  ],
  subscription_withdrawn: [
    'Bestätigung des Vertragsrücktritts',
    'wir bestätigen Ihren Rücktritt vom Abovertrag {{subscription_number}}. Anteil für die Nutzung: {{used_amount}}. Wir erstatten {{refund_amount}} {{refund_how}} innerhalb von 14 Tagen.'
  ],
  subscription_conflict: [
    'Ihre Buchung {{booking_number}} muss angepasst werden',
    'ein Motorrad wurde später zurückgegeben, Ihre Pause hat sich verschoben. In der Buchungsverwaltung können Sie die Buchung {{booking_number}} kostenlos verschieben, kostenlos stornieren oder zum normalen Preis behalten. Ohne Auswahl stornieren wir sie 24 Stunden vor Beginn kostenlos.'
  ],
  subscription_auto_renew_off: [
    'Verlängerung ausgeschaltet — Abo gilt bis {{ends_at}}',
    'die automatische Verlängerung Ihres Abos {{plan_name}} ist ausgeschaltet. Das Abo gilt bis {{ends_at}}; Sie können die Verlängerung jederzeit in der Abo-Verwaltung wieder einschalten.'
  ],
  subscription_refund_sent: [
    'Erstattung {{amount}} gesendet',
    'wir haben die Erstattung von {{amount}} zum Abo {{subscription_number}} gesendet.'
  ],
  subscription_payment_request: [
    'Abozahlung {{plan_name}} — {{amount}}',
    'um Ihr Abo fortzusetzen, zahlen Sie bitte {{amount}} bis {{due_date}}.{{payment_block}}'
  ]
};
export const TEXTS_ES = {
  _greet: [
    '',
    'Hola, {{first_name}}:'
  ],
  _manage: [
    '',
    'Gestionar suscripción'
  ],
  _team: [
    '',
    'El equipo de MotoGo24 · +420 774 256 271 · info@motogo24.cz'
  ],
  _next_monthly: [
    '',
    'Próxima cuota {{price_monthly}}: {{next_payment_date}} (se cargará automáticamente a tu tarjeta).'
  ],
  _paid_full: [
    '',
    'Pagado para todo el periodo. ¡Gracias!'
  ],
  _discount_line: [
    '',
    'Descuento aplicado ({{discount_codes}}): −{{discount_total}} sobre el primer periodo.'
  ],
  _card_renew: [
    '',
    'Dentro de un año la suscripción se renovará sola y cargaremos el siguiente año a tu tarjeta — te avisamos un mes y una semana antes; puedes desactivar la renovación cuando quieras.'
  ],
  _start_later: [
    '',
    'Puedes empezar tu primer alquiler a partir del {{usable_from}} — ya puedes reservarlo. ¿Quieres salir antes? Confírmalo en la gestión de la suscripción.'
  ],
  _how_card: [
    '',
    'a tu tarjeta de pago'
  ],
  _how_bank: [
    '',
    'a la cuenta bancaria que indicaste'
  ],
  _how_crypto: [
    '',
    'en criptomoneda a la dirección que indiques mediante un correo aparte'
  ],
  _renew_card: [
    '',
    'El {{charge_date}} cargaremos {{next_price}} a tu tarjeta por el siguiente periodo.'
  ],
  _renew_order: [
    '',
    'Para continuar, paga el siguiente periodo ({{next_price}}) antes del {{ends_at}} en la gestión de la suscripción.'
  ],
  _off_auto: [
    '',
    'la renovación automática está desactivada'
  ],
  _off_sales: [
    '',
    'la suscripción ya no se ofrece'
  ],
  _pay_title: [
    '',
    'Datos de pago'
  ],
  _pay_account: [
    '',
    'Cuenta'
  ],
  _pay_vs: [
    '',
    'Símbolo variable'
  ],
  _pay_amount: [
    '',
    'Importe'
  ],
  _contract_later: [
    '',
    'Te enviaremos el contrato de suscripción en un correo aparte.'
  ],
  subscription_confirmed: [
    'Bienvenido a la Suscripción MotoGo24 — tu plan {{plan_name}} está activo',
    'gracias por elegir la Suscripción MotoGo24. Plan <strong>{{plan_name}}</strong>, contrato n.º {{subscription_number}}, válido del {{starts_at}} al {{ends_at}}. {{next_payment_line}}<br><br>Incluye: todas las motos que cubre tu permiso, alquileres ilimitados sin límite de kilómetros, equipamiento para ti y tu acompañante y entrega a {{delivery_km_rate}} por km (dentro de Chequia). Un alquiler dura como máximo {{max_rental_days}} días, entre alquileres hay una pausa de {{pause_days}} días y puedes tener hasta {{max_future_bookings}} reservas futuras. {{start_note}}<br><br>Adjuntamos el justificante de pago y el contrato. Puedes desistir del contrato en 14 días desde la gestión de la suscripción.'
  ],
  subscription_payment_receipt: [
    'Cuota {{seq}}/12 pagada — Suscripción MotoGo24',
    'gracias, hemos recibido tu cuota de {{amount}} de la suscripción {{plan_name}}. El justificante va adjunto.'
  ],
  subscription_payment_failed: [
    'No se pudo cobrar la suscripción',
    'no hemos podido cargar la cuota de {{amount}} a tu tarjeta. Lo intentaremos de nuevo; lo más rápido es revisar la tarjeta o pagar la cuota ahora en la gestión de la suscripción. Tu suscripción sigue activa por ahora.'
  ],
  subscription_reminder_2: [
    'Recordatorio de cuota pendiente',
    'la cuota de tu suscripción {{plan_name}} sigue pendiente. Si no se paga antes del {{suspend_date}}, suspenderemos la suscripción.'
  ],
  subscription_suspended: [
    'Suscripción suspendida — pendiente {{due_total}}',
    'lo sentimos. Ahora no se pueden crear alquileres de la suscripción y tus reservas futuras se cancelarán 24 horas antes del inicio si la deuda no se paga. Tras el pago todo continúa al instante. Si no pagas antes del {{accelerate_date}}, vencerán todas las cuotas restantes hasta el final del periodo ({{remaining_total}}).'
  ],
  subscription_final_notice: [
    'Último aviso antes del vencimiento anticipado',
    'las cuotas de tu suscripción {{plan_name}} siguen pendientes ({{due_total}}). Si no las pagas antes del {{accelerate_date}}, vencerán todas las cuotas restantes ({{remaining_total}}).'
  ],
  subscription_accelerated: [
    'Solicitud de pago del precio restante',
    'como las cuotas quedaron sin pagar, según el art. 7.5 del contrato han vencido todas las cuotas restantes: {{remaining_total}}, con vencimiento el {{due_date}}. Tras el pago reactivaremos la suscripción hasta el {{ends_at}}.{{payment_block}}'
  ],
  subscription_resumed: [
    'Listo — tu suscripción vuelve a funcionar',
    'gracias por pagar {{amount}}. Tu suscripción {{plan_name}} vuelve a estar activa hasta el {{ends_at}}.'
  ],
  subscription_renewal_notice: [
    'Tu suscripción se renueva el {{ends_at}} por otro año',
    'plan {{next_plan_name}}, precio {{next_price_line}}. {{renewal_line}} Para cambiar de plan o no continuar, configúralo antes del {{ends_at}} en la gestión de la suscripción.'
  ],
  subscription_renewal_off_notice: [
    'Tu suscripción termina el {{ends_at}}',
    'tu suscripción {{plan_name}} es válida hasta el {{ends_at}} y no se renovará ({{off_reason}}). Hasta entonces puedes seguir disfrutándola.'
  ],
  subscription_renewal_failed: [
    'La renovación de la suscripción ha fallado',
    'no hemos podido cargar el siguiente periodo a tu tarjeta. Lo intentaremos hasta el {{grace_until}} — revisa la tarjeta o cambia al pago mensual. Si el pago no se realiza, la suscripción termina; no nos debes nada.'
  ],
  subscription_renewed: [
    'Suscripción renovada hasta el {{ends_at}}',
    '¡gracias! Tu suscripción {{plan_name}} continúa con el siguiente periodo del {{starts_at}} al {{ends_at}}.'
  ],
  subscription_ended: [
    'Tu suscripción ha terminado',
    'tu suscripción {{plan_name}} ha terminado. Gracias por rodar con nosotros. Los precios normales siguen vigentes y puedes volver a suscribirte cuando quieras.'
  ],
  subscription_upgraded: [
    'Plan cambiado a {{plan_name}}',
    'el cambio al plan {{plan_name}} está hecho (suplemento {{amount}}). Un alquiler ahora hasta {{max_rental_days}} días, pausa {{pause_days}} días. Válido hasta el {{ends_at}}.'
  ],
  subscription_withdrawn: [
    'Confirmación del desistimiento',
    'confirmamos tu desistimiento del contrato de suscripción {{subscription_number}}. Parte proporcional por el uso: {{used_amount}}. Te devolvemos {{refund_amount}} {{refund_how}} en 14 días.'
  ],
  subscription_conflict: [
    'Tu reserva {{booking_number}} necesita un cambio',
    'una moto se devolvió tarde y tu pausa se ha desplazado. En la gestión de la reserva puedes mover la reserva {{booking_number}} gratis, cancelarla gratis o mantenerla al precio normal. Sin elección la cancelaremos gratis 24 horas antes del inicio.'
  ],
  subscription_auto_renew_off: [
    'Renovación desactivada — válida hasta el {{ends_at}}',
    'la renovación automática de tu suscripción {{plan_name}} está desactivada. La suscripción es válida hasta el {{ends_at}}; puedes reactivarla cuando quieras en la gestión de la suscripción.'
  ],
  subscription_refund_sent: [
    'Devolución de {{amount}} enviada',
    'hemos enviado la devolución de {{amount}} de la suscripción {{subscription_number}}.'
  ],
  subscription_payment_request: [
    'Pago de la suscripción {{plan_name}} — {{amount}}',
    'para continuar tu suscripción, paga {{amount}} antes del {{due_date}}.{{payment_block}}'
  ]
};
