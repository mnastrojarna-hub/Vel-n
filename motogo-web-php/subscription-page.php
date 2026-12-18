<?php
// MotoGo24 Předplatné — bloky stránky /predplatne (texty P7, data VÝHRADNĚ z get_subscription_offer).
// Tisková podoba téže stránky = informační leták (css/predplatne.css @media print).

function subPlanCards($offer, $sales) {
    $plans = $offer['plans'];
    $pop = count($plans) >= 3 ? $plans[1]['code'] : '';
    $h = '';
    foreach ($plans as $p) {
        $code = (string)$p['code'];
        $isPop = $code === $pop;
        $feat = [subT('page.feat_days', ['days' => subDaysLabel($p['max_rental_days'])]),
            subT('page.feat_pause', ['days' => subDaysLabel($p['pause_days'])]),
            subT(!empty($p['staffed_branches']) ? 'page.feat_all_br' : 'page.feat_self'),
            subT('page.feat_cancel')]; // P13 A1: storno zdarma do převzetí motorky (všechny tarify)
        $lis = '';
        foreach ($feat as $f) $lis .= '<li>' . subH($f) . '</li>';
        $btn = '';
        if ($sales) {
            $btn = !empty($p['sold_out'])
                ? '<span class="sub-soldout">' . subE('page.sold_out') . '</span>'
                : '<a class="btn btngreen sub-buy" data-sub-buy="' . subH($code) . '" href="' . BASE_URL . '/predplatne/koupit?tarif=' . rawurlencode($code) . '&amp;platba=monthly">' . subE('page.cta_plan', ['plan' => subPlanName($p)]) . '</a>';
        }
        $h .= '<article class="sub-plan' . ($isPop ? ' sub-plan--pop' : '') . '" data-plan="' . subH($code) . '">'
            . ($isPop ? '<span class="sub-pop">' . subE('page.popular') . '</span>' : '')
            . '<h3>' . subH(subPlanName($p)) . '</h3><p class="sub-tag">' . subH(subFill(subPlanText($p, 'tagline'), subPlanParams($p))) . '</p>'
            . '<p class="sub-price"><span data-b="monthly"><strong>' . subH(subMoney($p['monthly_price'])) . '</strong> ' . subE('page.per_month') . '</span>'
            . '<span data-b="annual" hidden><strong>' . subH(subMoney($p['annual_price'])) . '</strong> ' . subE('page.per_year')
            . '<small>' . subE('page.annual_save', ['saving' => subMoney($p['annual_saving'])]) . '</small></span></p>'
            . '<ul class="sub-feat">' . $lis . '</ul>' . $btn . '</article>';
    }
    return $h;
}

function subCompareTable($offer) {
    $pl = $offer['plans'];
    $th = '<th></th>';
    foreach ($pl as $p) $th .= '<th scope="col">' . subH(subPlanName($p)) . '</th>';
    $yes = '<span class="sub-yes" aria-label="✔">✔</span>';
    $no = '<span class="sub-no" aria-label="—">—</span>';
    $pct = 0 + ($offer['annual_discount_pct'] ?? 0);
    $sd = !empty($offer['self_service_delivery']) ? 1 : 0; // přistavení ze samoobslužné pobočky (Velín, app_settings.subscription)
    $rows = [
        [subT('page.cmp_monthly'), function ($p) { return subMoney($p['monthly_price']); }],
        [subT('page.cmp_annual', ['pct' => $pct]), function ($p) { return subMoney($p['annual_price']); }],
        [subT('page.cmp_maxdays'), function ($p) { return subDaysLabel($p['max_rental_days']); }],
        [subT('page.cmp_pause'), function ($p) { return subDaysLabel($p['pause_days']); }],
        [subT('page.cmp_cycle'), function ($p) {
            return subT('page.cycle_tpl', ['days' => subDaysLabel($p['max_rental_days']), 'cycle' => subDaysLabel((int)$p['max_rental_days'] + (int)$p['pause_days'])]);
        }],
        [subT('page.cmp_self'), function ($p) { return subPlanHasSelf($p); }],
        [subT('page.cmp_staffed'), function ($p) { return !empty($p['staffed_branches']) ? 1 : 0; }],
        [subT('page.cmp_km', ['rate' => subMoney(SUB_REGULAR_KM_RATE)]), function ($p) { return subT('page.per_km', ['price' => subMoney($p['delivery_km_rate'])]); }],
        [subT('page.cmp_sd'), function ($p) use ($sd) { return $sd; }],
        [subT('page.cmp_motos'), function ($p) { return 1; }],
        [subT('page.cmp_rides'), function ($p) { return subT('page.unlimited'); }],
        [subT('page.cmp_kmlimit'), function ($p) { return subT('page.no_limit'); }],
        [subT('page.cmp_gear'), function ($p) { return subT('page.included'); }],
        [subT('page.cmp_future'), function ($p) { return (string)(int)$p['max_future_bookings']; }],
        [subT('page.cmp_cancel'), function ($p) { return 1; }],
    ];
    $max = 0;
    foreach ($pl as $p) $max = max($max, (float)$p['monthly_price']);
    $rows[] = [subT('page.cmp_upgrade'), function ($p) use ($max) { return (float)$p['monthly_price'] < $max ? subT('page.anytime') : 0; }];
    $tb = '';
    foreach ($rows as $r) {
        $tb .= '<tr><th scope="row">' . subH($r[0]) . '</th>';
        foreach ($pl as $p) {
            $v = $r[1]($p);
            $tb .= '<td>' . ($v === 1 ? $yes : ($v === 0 ? $no : subH($v))) . '</td>';
        }
        $tb .= '</tr>';
    }
    return '<div class="sub-tablewrap"><table class="sub-table"><thead><tr>' . $th . '</tr></thead><tbody>' . $tb . '</tbody></table></div>';
}

function subVsTable($offer) {
    $rates = [];
    foreach ($offer['plans'] as $p) $rates[] = subMoney($p['delivery_km_rate']);
    $tb = '';
    for ($i = 1; $i <= 8; $i++) {
        $pp = ['km40' => subMoney(SUB_REGULAR_KM_RATE), 'rates' => implode(' / ', $rates), 'months' => (int)($offer['period_months'] ?? 12)];
        $kb = 'page.vs' . $i . '_b' . ($i === 4 && !empty($offer['self_service_delivery']) ? '_self' : '');
        $tb .= '<tr><th scope="row">' . subC('page.vs' . $i . '_l') . '</th><td>' . subC('page.vs' . $i . '_a', $pp) . '</td><td>' . subC($kb, $pp) . '</td></tr>';
    }
    return '<div class="sub-tablewrap"><table class="sub-table sub-table--vs"><thead><tr><th></th><th scope="col">' . subE('page.vs_single')
        . '</th><th scope="col">' . subE('page.vs_sub') . '</th></tr></thead><tbody>' . $tb . '</tbody></table></div>';
}

/** Kalendářový proužek pauzy pro každý tarif: dny jízdy, pauza, „znovu“. */
function subPauseStrips($offer) {
    $h = '';
    foreach ($offer['plans'] as $p) {
        $n = max(1, (int)$p['max_rental_days']);
        $pa = max(0, (int)$p['pause_days']);
        $cells = '';
        for ($i = 0; $i < $n; $i++) $cells .= '<i class="r"></i>';
        for ($i = 0; $i < $pa; $i++) $cells .= '<i class="p"></i>';
        $cells .= '<i class="a"></i>';
        $h .= '<div class="sub-strip"><strong>' . subH(subPlanName($p)) . '</strong><div class="sub-cells" role="img" aria-label="'
            . subE('page.pause_aria', ['days' => subDaysLabel($n), 'pause' => subDaysLabel($pa)]) . '">' . $cells . '</div></div>';
    }
    return $h . '<p class="sub-legend"><i class="r"></i>' . subE('page.leg_ride') . ' <i class="p"></i>' . subE('page.leg_pause')
        . ' <i class="a"></i>' . subE('page.leg_again') . '</p>';
}

function subBranchList($offer, $staffed) {
    $names = [];
    foreach ($offer['plans'] as $p) {
        foreach ((array)($p['branches'] ?? []) as $b) {
            $isStaffed = ($b['type'] ?? '') !== 'samoobslužná';
            if ($isStaffed === $staffed) $names[$b['id'] ?? $b['name']] = trim(($b['name'] ?? '') . (!empty($b['city']) ? ' (' . $b['city'] . ')' : ''));
        }
    }
    return $names ? implode(', ', $names) : '—';
}

function subFaq($offer, &$schema) {
    $pp = subFaqParams($offer);
    $items = '';
    $ld = [];
    $admin = function_exists('mgCmsAdminValid') && mgCmsAdminValid(); // správce webu: texty upravitelné přímo na stránce
    for ($i = 1; $i <= 17; $i++) {
        $q = subT('page.faq' . $i . '_q', $pp);
        $a = subT('page.faq' . $i . '_a', $pp);
        if ($q === '' || $q === 'sub.page.faq' . $i . '_q') continue;
        $items .= $admin ? renderFaqItem(subC('page.faq' . $i . '_q', $pp), subC('page.faq' . $i . '_a', $pp)) : renderFaqItem(subH($q), subH($a));
        $ld[] = ['@type' => 'Question', 'name' => $q, 'acceptedAnswer' => ['@type' => 'Answer', 'text' => $a]];
    }
    $schema = '<script type="application/ld+json">' . json_encode(['@context' => 'https://schema.org', '@type' => 'FAQPage', 'mainEntity' => $ld],
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) . '</script>';
    return '<div class="gr2">' . $items . '</div>';
}

function subFaqParams($offer) {
    $pp = subOfferParams($offer);
    $pp['rates'] = $pp['rates_named']; // v FAQ sazby s názvem tarifu („START 30 Kč, …“)
    return $pp;
}

/** Tarif smí na samoobslužné pobočky (seznam poboček tarifu je obsahuje; bez seznamu = ano). */
function subPlanHasSelf($p) {
    $br = (array)($p['branches'] ?? []);
    if (!$br) return 1;
    foreach ($br as $b) if (($b['type'] ?? '') === 'samoobslužná') return 1;
    return 0;
}
