<?php
// ===== MotoGo24 — sekce „Rosteme po celém Česku“ na úvodní stránce (majitel 2026-12-21) =====
// Živé počty (motorky bez vozíku, značky) z data/fleet-stats.php + plán na sezónu 2027:
// 60 motorek, 7 poboček = 6 samoobslužných + 1 obslužná. Po MG_FLEET_PLAN_UNTIL se plán
// (odstavec o sezóně + dlaždice plánu) sám skryje a zůstane jen dnešní flotila.
// Styl: css/fleet-growth.css (přidává pages/home.php).

require_once __DIR__ . '/fleet-stats.php';
require_once __DIR__ . '/fleet-growth-texts.php';

/** HTML sekce (prázdná bez motorek). */
function renderLpGrowth($motos) {
    $lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
    $s = mgFleetStats($motos);
    if ($s['bikes'] < 1) return '';
    $T = lpGrowthTexts($lang);
    $plan = mgFleetPlanActive();
    $r = ['{n}' => $s['bikes'], '{b}' => $s['brands'], '{y}' => MG_FLEET_PLAN_SEASON, '{pb}' => MG_FLEET_PLAN_BIKES,
        '{pbr}' => MG_FLEET_PLAN_BRANCHES, '{ps}' => MG_FLEET_PLAN_SELF, '{pst}' => MG_FLEET_PLAN_STAFFED];
    $nw = ['cs' => ['motorku', 'motorky', 'motorek'], 'pl' => ['motocykl', 'motocykle', 'motocykli'], 'uk' => ['мотоцикл', 'мотоцикли', 'мотоциклів']];
    $r['{nw}'] = isset($nw[$lang]) ? mgFleetPlural($s['bikes'], $nw[$lang], $lang) : '';
    $tile = function ($num, $label, $sub = '', $hot = false) use ($r) {
        return '<li class="lpg-tile' . ($hot ? ' lpg-tile--plan' : '') . '"><b>' . he($num) . '</b><span>' . he(strtr($label, $r)) . '</span>'
            . ($sub !== '' ? '<small>' . he(strtr($sub, $r)) . '</small>' : '') . '</li>';
    };
    $tiles = $tile($s['bikes'], $T['t1']) . $tile($s['brands'], $T['t2']);
    if ($plan) $tiles .= $tile(MG_FLEET_PLAN_BIKES, $T['t3'], '', true) . $tile(MG_FLEET_PLAN_BRANCHES, $T['t4'], $T['t4s'], true);
    $brands = implode(' · ', $s['brand_list']);
    return '<section class="lpg" aria-labelledby="lpg-h"><div class="container"><div class="lpg-card">'
        . '<div class="lpg-txt"><h2 id="lpg-h">' . he($T['h']) . '</h2>'
        . '<p>' . he(strtr($T['now'], $r)) . '</p>' . ($plan ? '<p class="lpg-plan">' . he(strtr($T['plan'], $r)) . '</p>' : '')
        . '<p class="lpg-brands">' . he($brands) . '</p>'
        . '<a class="lp-btn lp-btn-primary lpg-cta" href="' . he(BASE_URL . i18nLocalizePath('/katalog')) . '"><span>' . he($T['cta']) . '</span></a></div>'
        . '<ul class="lpg-tiles">' . $tiles . '</ul></div></div></section>';
}
