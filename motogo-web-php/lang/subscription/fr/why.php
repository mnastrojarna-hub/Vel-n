<?php
// MotoGo24 Předplatné — „proč je to zdarma / proč se to platí“ u výpůjčky z předplatného a věty pro zbylé kódy
// odmítnutí (2026-12-17). {…} dosazuje JS. Úplnost kódů hlídá scripts/sub_codes_check.php.
return [
    'sub.ui.w_rent' => 'Location de la moto : 0 Kč — gratuit dans le cadre de votre abonnement {plan}',
    'sub.ui.w_gear' => 'Équipement pour le pilote et le passager : 0 Kč — gratuit dans le cadre de votre abonnement',
    'sub.ui.w_cancel' => 'Annulation et raccourcissement de la réservation : gratuits jusqu’à la prise en charge de la moto — dans le cadre de votre abonnement',
    'sub.ui.w_limit' => 'La formule {plan} permet une location de {days} d’affilée au maximum. Une période plus longue n’est possible qu’en payant des jours supplémentaires au tarif normal.',
    'sub.ui.w_delivery' => 'La livraison et la reprise ne font pas partie de l’abonnement — vous les payez au tarif réduit de votre formule.',
    'sub.ui.w_total_free' => 'À payer : {price} — gratuit dans le cadre de votre abonnement {plan}',
    'sub.ui.w_total_delivery' => 'À payer : {price} — uniquement la livraison au tarif de votre formule ; la location est gratuite dans le cadre de votre abonnement {plan}',
    'sub.ui.w_extra_paid' => 'Jours supplémentaires au-delà de la limite de la formule ({n}) : {price} — facturés au tarif normal, car ils dépassent l’abonnement',
    'sub.ui.w_extra_waived' => 'Jours supplémentaires offerts par notre équipe ({n}) : 0 Kč',
    'sub.ui.w_delivery_paid' => 'Livraison / reprise : {price} — ne fait pas partie de l’abonnement, facturée au tarif réduit de votre formule',
    'sub.ui.w_list' => 'Prix normal pour ces dates : {price}. Avec l’abonnement {plan} : 0 Kč.',
    'sub.ui.w_confirm' => 'Location de la moto et équipement : 0 Kč — gratuit dans le cadre de votre abonnement {plan}.',
    'sub.ui.w_confirm_paid' => 'Vous avez payé {price} — uniquement ce qui ne fait pas partie de l’abonnement (livraison au tarif de votre formule, éventuellement jours supplémentaires au-delà de la limite).',
    'sub.ui.w_booking_free' => '0 Kč — gratuit dans le cadre de votre abonnement',
    'sub.ui.e_unknown' => 'Cela n’a pas pu être finalisé pour le moment. Veuillez réessayer. Si cela ne fonctionne toujours pas, écrivez-nous à {email} ou appelez le {phone} — nous vous aiderons.',
    'sub.ui.e_early_start_blocked' => 'Vous ne pouvez pas commencer à rouler tout de suite : vous vous êtes rétracté d’un autre abonnement au cours des 12 derniers mois, vous ne pouvez donc rouler qu’après la fin du délai de rétractation. La date figure dans la gestion de l’abonnement.',
    'sub.ui.e_customer_overlap' => 'Vous avez déjà une autre réservation sur cette période. Veuillez choisir d’autres dates ou modifier d’abord l’autre réservation.',
    'sub.ui.e_active_subscription' => 'Tant que votre abonnement est en cours, cette action est impossible. Veuillez d’abord mettre fin à l’abonnement dans la gestion de l’abonnement.',
    'sub.ui.e_card_active' => 'La carte de paiement est de nouveau associée, il n’est pas nécessaire de la saisir. Veuillez charger l’état actuel.',
];
