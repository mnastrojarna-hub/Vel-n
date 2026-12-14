<?php
// MotoGo24 Předplatné — soulad s finálním SQL (P12c, 2026-12-14): odhad doplatku vyššího tarifu, důvody neobnovené
// platby, stav plateb, pozastavení obsluhou, dluh ukončeného předplatného. {…} dosazuje JS.
return [
    'sub.ui.a_up_quote_est' => 'Přechod na {plan}: doplatek přibližně {price}, potom {monthly} měsíčně. Přesnou částku spočítáme v okamžiku platby a uvidíte ji na platební stránce před potvrzením; při platbě kartou uloženou u předplatného ji strhneme hned a ukážeme v potvrzení.',
    'sub.ui.rt_up_paid' => 'Doplatek {price} jsme strhli z vaší karty. Tarif {plan} se zapne, jakmile banka platbu potvrdí — stránka se obnoví sama.',
    'sub.ui.rt_up_done' => 'Hotovo — doplatek {price} je zaplacený a platí tarif {plan}.',
    'sub.ui.e_upgrade_not_charged' => 'Doplatek se z karty nepodařilo strhnout, tarif se nezměnil. Zkuste to prosím znovu, nebo zvolte převod / QR či kryptoměnu.',
    'sub.ui.nr_withdrawn' => 'Důvod: od smlouvy o předplatném jste odstoupili.',
    'sub.ui.nr_auto_renew_off' => 'Důvod: automatické obnovení bylo vypnuté a období mezitím skončilo.',
    'sub.ui.nr_other_subscription' => 'Důvod: už máte jiné běžící předplatné.',
    'sub.ui.nr_plan_gone' => 'Důvod: tento tarif už není v nabídce.',
    'sub.ui.nr_sales_closed' => 'Důvod: prodej předplatného je teď pozastavený.',
    'sub.ui.nr_cancelled_by_staff' => 'Důvod: předplatné ukončila obsluha.',
    'sub.ui.nr_blocked' => 'Důvod: účet je zablokovaný.',
    'sub.ui.e_auto_renew_off' => 'Další období teď zaplatit nejde, protože máte vypnuté automatické obnovení. Zapněte ho prosím a zkuste to znovu.',
    'sub.ui.e_delivery_payment_required' => 'Rezervace má nezaplacené přistavení. Zaplaťte ho prosím v Moje rezervace a potom to zkuste znovu.',
    'sub.ui.e_needs_card' => 'U předplatného není připojená platební karta. Zadejte ji prosím znovu — potom půjde pokračovat.',
    'sub.ui.ps_void' => 'zrušeno, nestrženo',
    'sub.ui.op_debt' => 'Dlužná částka',
    'sub.ui.m_admin_suspended' => 'Předplatné pozastavila obsluha MotoGo24. Ozveme se vám e-mailem s dalším postupem — do té doby není potřeba nic platit. Kontakt: {email}, {phone}.',
    'sub.ui.rv_debt_title' => 'Neuhrazená částka z ukončeného předplatného',
    'sub.ui.rv_debt_text' => 'Z ukončeného předplatného zbývá uhradit {price}. Úhradou se dluh uzavře; předplatné se tím neobnoví.',
];
