<?php
// MotoGo24 Předplatné — soulad s finálním SQL (P12c, 2026-12-14): odhad doplatku vyššího tarifu, důvody neobnovené
// platby, stav plateb, pozastavení obsluhou, dluh ukončeného předplatného. {…} dosazuje JS.
return [
    'sub.ui.a_up_quote_est' => 'Overstap naar {plan}: verschil van ongeveer {price}, daarna {monthly} per maand. Het exacte bedrag berekenen we op het moment van betalen en u ziet het op de betaalpagina voordat u bevestigt; betaalt u met de kaart die bij het abonnement is opgeslagen, dan schrijven we het direct af en tonen we het in de bevestiging.',
    'sub.ui.rt_up_paid' => 'We hebben het verschil van {price} van uw kaart afgeschreven. Het tarief {plan} gaat in zodra de bank de betaling bevestigt — deze pagina werkt zichzelf bij.',
    'sub.ui.rt_up_done' => 'Klaar — het verschil van {price} is betaald en het tarief {plan} geldt.',
    'sub.ui.e_upgrade_not_charged' => 'Het verschil kon niet van de kaart worden afgeschreven, het tarief is niet gewijzigd. Probeer het opnieuw of kies overschrijving / QR of cryptovaluta.',
    'sub.ui.nr_withdrawn' => 'Reden: u hebt de abonnementsovereenkomst herroepen.',
    'sub.ui.nr_auto_renew_off' => 'Reden: de automatische verlenging stond uit en de periode is intussen afgelopen.',
    'sub.ui.nr_other_subscription' => 'Reden: u hebt al een ander lopend abonnement.',
    'sub.ui.nr_plan_gone' => 'Reden: dit tarief wordt niet meer aangeboden.',
    'sub.ui.nr_sales_closed' => 'Reden: de verkoop van abonnementen is momenteel gepauzeerd.',
    'sub.ui.nr_cancelled_by_staff' => 'Reden: het abonnement is door ons team beëindigd.',
    'sub.ui.nr_blocked' => 'Reden: het account is geblokkeerd.',
    'sub.ui.e_auto_renew_off' => 'De volgende periode kan nu niet worden betaald, omdat de automatische verlenging uitstaat. Zet haar aan en probeer het opnieuw.',
    'sub.ui.e_delivery_payment_required' => 'De reservering heeft een onbetaalde bezorging. Betaal die onder Mijn reserveringen en probeer het daarna opnieuw.',
    'sub.ui.e_needs_card' => 'Er is geen betaalkaart aan het abonnement gekoppeld. Voer de kaart opnieuw in — daarna kunt u verdergaan.',
    'sub.ui.ps_void' => 'geannuleerd, niet afgeschreven',
    'sub.ui.op_debt' => 'Openstaand bedrag',
    'sub.ui.m_admin_suspended' => 'Het abonnement is door het MotoGo24-team gepauzeerd. We nemen per e-mail contact met u op over het vervolg — tot dan hoeft u niets te betalen. Contact: {email}, {phone}.',
    'sub.ui.rv_debt_title' => 'Onbetaald bedrag van het beëindigde abonnement',
    'sub.ui.rv_debt_text' => 'Van het beëindigde abonnement staat nog {price} open. Met de betaling wordt de schuld voldaan; het abonnement wordt daarmee niet hersteld.',
];
