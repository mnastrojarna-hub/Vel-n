<?php
// MotoGo24 Předplatné — soulad s finálním SQL (P12c, 2026-12-14): odhad doplatku vyššího tarifu, důvody neobnovené
// platby, stav plateb, pozastavení obsluhou, dluh ukončeného předplatného. {…} dosazuje JS.
return [
    'sub.ui.a_up_quote_est' => 'Passage à {plan} : différence d’environ {price}, puis {monthly} par mois. Nous calculons le montant exact au moment du paiement et vous le verrez sur la page de paiement avant de confirmer ; en cas de paiement avec la carte enregistrée pour l’abonnement, nous le prélevons immédiatement et l’indiquons dans la confirmation.',
    'sub.ui.rt_up_paid' => 'Nous avons prélevé la différence de {price} sur votre carte. La formule {plan} sera activée dès que la banque aura confirmé le paiement — cette page se met à jour toute seule.',
    'sub.ui.rt_up_done' => 'C’est fait — la différence de {price} est payée et la formule {plan} s’applique.',
    'sub.ui.e_upgrade_not_charged' => 'La différence n’a pas pu être prélevée sur la carte, la formule n’a pas changé. Veuillez réessayer ou choisir le virement / QR ou la cryptomonnaie.',
    'sub.ui.nr_withdrawn' => 'Motif : vous vous êtes rétracté du contrat d’abonnement.',
    'sub.ui.nr_auto_renew_off' => 'Motif : le renouvellement automatique était désactivé et la période a pris fin entre-temps.',
    'sub.ui.nr_other_subscription' => 'Motif : vous avez déjà un autre abonnement en cours.',
    'sub.ui.nr_plan_gone' => 'Motif : cette formule n’est plus proposée.',
    'sub.ui.nr_sales_closed' => 'Motif : la vente d’abonnements est actuellement suspendue.',
    'sub.ui.nr_cancelled_by_staff' => 'Motif : notre équipe a mis fin à l’abonnement.',
    'sub.ui.nr_blocked' => 'Motif : le compte est bloqué.',
    'sub.ui.e_auto_renew_off' => 'La prochaine période ne peut pas être payée pour le moment, car le renouvellement automatique est désactivé. Veuillez l’activer et réessayer.',
    'sub.ui.e_delivery_payment_required' => 'La réservation comporte une livraison impayée. Veuillez la payer dans Mes réservations, puis réessayer.',
    'sub.ui.e_needs_card' => 'Aucune carte de paiement n’est associée à l’abonnement. Veuillez la saisir de nouveau — vous pourrez ensuite continuer.',
    'sub.ui.ps_void' => 'annulé, non prélevé',
    'sub.ui.op_debt' => 'Montant dû',
    'sub.ui.m_admin_suspended' => 'L’abonnement a été suspendu par l’équipe MotoGo24. Nous vous contacterons par e-mail pour la suite — d’ici là, vous n’avez rien à payer. Contact : {email}, {phone}.',
    'sub.ui.rv_debt_title' => 'Montant impayé de l’abonnement terminé',
    'sub.ui.rv_debt_text' => 'Il reste {price} à payer pour l’abonnement terminé. Le paiement solde la dette ; il ne rétablit pas l’abonnement.',
];
