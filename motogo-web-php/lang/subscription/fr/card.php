<?php
// MotoGo24 Předplatné — ztracená vazba platební karty u měsíčního předplatného (P13 F-K, FK1, 2026-12-14).
// {date} dosazuje JS. Žádná hláška neposílá zákazníka „zavolat / napsat“ (P10 §5).
return [
    'sub.ui.nc_title' => 'Votre carte de paiement n’est plus associée',
    'sub.ui.nc_text' => 'Votre abonnement continue jusqu’au {date}. Sans carte associée, nous ne pouvons toutefois pas prélever la prochaine mensualité — veuillez saisir de nouveau votre carte pour que l’abonnement se poursuive sans interruption.',
    'sub.ui.nc_text0' => 'Votre abonnement continue jusqu’à la date payée. Sans carte associée, nous ne pouvons toutefois pas prélever la prochaine mensualité — veuillez saisir de nouveau votre carte pour que l’abonnement se poursuive sans interruption.',
    'sub.ui.b_rebind_card' => 'Saisir de nouveau la carte',
    'sub.ui.rt_card_ok' => 'Merci, nous vérifions la carte. Dès que la banque la confirme, cette page se met à jour toute seule.',
    'sub.ui.rt_card_done' => 'C’est fait — la carte est associée et les prochaines mensualités seront prélevées sur celle-ci.',
    'sub.ui.rt_card_cancel' => 'Vous n’avez pas terminé la saisie de la carte. Rien n’a changé — vous pouvez la saisir à tout moment avec le bouton ci-dessous.',
    'sub.ui.rt_card_slow' => 'La confirmation de la carte n’est pas encore arrivée. Si vous avez terminé la saisie, rechargez cette page dans un instant ; sinon, saisissez la carte encore une fois avec le bouton ci-dessous.',
    'sub.ui.e_not_monthly' => 'Cet abonnement n’est pas payé mensuellement par carte, il n’est donc pas nécessaire de saisir une carte. Veuillez charger l’état actuel.',
    'sub.ui.e_rebind_wrong_status' => 'La carte ne peut pas être saisie pour le moment, car l’état de votre abonnement a changé entre-temps. Veuillez charger l’état actuel — vous y verrez l’étape suivante.',
    'sub.ui.e_rebind_unavailable' => 'La saisie de la carte n’est pas disponible pour le moment. Veuillez réessayer plus tard — en attendant, votre abonnement continue jusqu’à la date payée.',
];
