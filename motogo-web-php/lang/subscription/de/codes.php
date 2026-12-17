<?php
// MotoGo24 Předplatné — soulad s finálním SQL (P12c, 2026-12-14): odhad doplatku vyššího tarifu, důvody neobnovené
// platby, stav plateb, pozastavení obsluhou, dluh ukončeného předplatného. {…} dosazuje JS.
return [
    'sub.ui.a_up_quote_est' => 'Wechsel zu {plan}: Aufpreis von ungefähr {price}, danach {monthly} pro Monat. Den genauen Betrag berechnen wir im Moment der Zahlung, Sie sehen ihn vor der Bestätigung auf der Zahlungsseite; bei Zahlung mit der beim Abo hinterlegten Karte buchen wir ihn sofort ab und zeigen ihn in der Bestätigung.',
    'sub.ui.rt_up_paid' => 'Wir haben den Aufpreis von {price} von Ihrer Karte abgebucht. Der Tarif {plan} wird aktiviert, sobald die Bank die Zahlung bestätigt — diese Seite aktualisiert sich von selbst.',
    'sub.ui.rt_up_done' => 'Erledigt — der Aufpreis von {price} ist bezahlt und es gilt der Tarif {plan}.',
    'sub.ui.e_upgrade_not_charged' => 'Der Aufpreis konnte nicht von der Karte abgebucht werden, der Tarif hat sich nicht geändert. Bitte versuchen Sie es erneut oder wählen Sie Überweisung / QR oder Kryptowährung.',
    'sub.ui.nr_withdrawn' => 'Grund: Sie haben den Abo-Vertrag widerrufen.',
    'sub.ui.nr_auto_renew_off' => 'Grund: Die automatische Verlängerung war ausgeschaltet und der Zeitraum ist inzwischen abgelaufen.',
    'sub.ui.nr_other_subscription' => 'Grund: Sie haben bereits ein anderes laufendes Abo.',
    'sub.ui.nr_plan_gone' => 'Grund: Dieser Tarif wird nicht mehr angeboten.',
    'sub.ui.nr_sales_closed' => 'Grund: Der Verkauf von Abos ist derzeit pausiert.',
    'sub.ui.nr_cancelled_by_staff' => 'Grund: Das Abo wurde von unserem Team beendet.',
    'sub.ui.nr_blocked' => 'Grund: Das Konto ist gesperrt.',
    'sub.ui.e_auto_renew_off' => 'Der nächste Zeitraum kann jetzt nicht bezahlt werden, weil die automatische Verlängerung ausgeschaltet ist. Bitte schalten Sie sie ein und versuchen Sie es erneut.',
    'sub.ui.e_delivery_payment_required' => 'Die Buchung hat eine unbezahlte Zustellung. Bitte bezahlen Sie sie unter Meine Buchungen und versuchen Sie es dann erneut.',
    'sub.ui.e_needs_card' => 'Mit dem Abo ist keine Zahlungskarte verbunden. Bitte geben Sie sie erneut ein — danach können Sie fortfahren.',
    'sub.ui.ps_void' => 'storniert, nicht abgebucht',
    'sub.ui.op_debt' => 'Offener Betrag',
    'sub.ui.m_admin_suspended' => 'Das Abo wurde vom MotoGo24-Team pausiert. Wir melden uns per E-Mail mit dem weiteren Vorgehen — bis dahin müssen Sie nichts bezahlen. Kontakt: {email}, {phone}.',
    'sub.ui.rv_debt_title' => 'Offener Betrag aus dem beendeten Abo',
    'sub.ui.rv_debt_text' => 'Aus dem beendeten Abo sind noch {price} offen. Mit der Zahlung wird die Schuld beglichen; das Abo wird dadurch nicht wiederhergestellt.',
];
