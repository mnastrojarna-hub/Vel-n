<?php
// ===== MotoGo24 Web PHP — MotoGo24 Předplatné (/predplatne) =====
// Texty P7 (lang/subscription/<jazyk>/page.php), ceny / parametry / pobočky jen z get_subscription_offer('web').
// SQL předplatného chybí = 404 (stránka neexistuje). Prodej vypnutý = informační stránka bez koupě
// s odkazem na správu pro stávající předplatitele (P11b §8.3), noindex. Tisk = informační leták.

require_once __DIR__ . '/../subscription.php';
require_once __DIR__ . '/../subscription-page.php';

$offer = subOffer();
if ($offer === null || empty($offer['plans'])) {
    http_response_code(404);
    require __DIR__ . '/404.php';
    return;
}
$sales = subSalesOpen();
$pct = 0 + ($offer['annual_discount_pct'] ?? 0);
$months = (int)($offer['period_months'] ?? 12);
$min = null;
foreach ($offer['plans'] as $p) {
    if ($min === null || (float)$p['monthly_price'] < $min) $min = (float)$p['monthly_price'];
}
$bc = renderBreadcrumb([['label' => t('breadcrumb.home'), 'href' => '/'], subT('page.breadcrumb')]);
$op = subOfferParams($offer); // čísla a věty z nabídky (Velín)
$faqSchema = '';
$faq = subFaq($offer, $faqSchema);
$sec = function ($id, $title, $body, $cls = '') {
    return '<section class="sub-sec ' . $cls . '" aria-labelledby="' . $id . '"><h2 id="' . $id . '">' . subH($title) . '</h2>' . $body . '</section>';
};

$hero = '<section class="sub-hero"><h1>' . subC('page.hero_title') . '</h1><p class="sub-lead">' . subC('page.hero_sub') . '</p>'
    . ($sales ? '<p><a class="btn btngreen" href="#sub-plans">' . subC('page.hero_cta') . '</a></p>' : '')
    . '<p class="sub-small">' . subC('page.hero_small', ['price' => subMoney($min), 'months' => $months]) . '</p></section>';
// Návrat z nedokončené platby koupě (výchozí návratová adresa edge: /predplatne?purchase=cancel)
if ($sales && ($_GET['purchase'] ?? '') === 'cancel') {
    $hero = '<div class="sub-closed sub-return" role="status"><p>' . subE('page.return_cancel') . '</p>'
        . '<p><a class="btn btngreen-small" href="' . BASE_URL . '/predplatne/koupit">' . subE('page.return_cta') . '</a></p></div>' . $hero;
}
if (!$sales) {
    $hero .= '<div class="sub-closed" role="status"><h2>' . subC('page.closed_title') . '</h2><p>' . subC('page.closed_text') . '</p>'
        . '<p><a class="btn btngreen-small" href="' . BASE_URL . '/moje-predplatne">' . subC('page.closed_manage') . '</a></p></div>';
}
$steps = '<ol class="sub-steps">';
for ($i = 1; $i <= 3; $i++) $steps .= '<li><span>' . $i . '</span><h3>' . subC('page.how' . $i . '_t', $op) . '</h3><p>' . subC('page.how' . $i . '_x', $op) . '</p></li>';
$steps .= '</ol>';

$toggle = '<div class="sub-toggle" role="radiogroup" aria-label="' . subE('page.plans_title') . '">'
    . '<label><input type="radio" name="sub-billing" value="monthly" checked> ' . subC('page.toggle_monthly') . '</label>'
    . '<label><input type="radio" name="sub-billing" value="annual"> ' . subC('page.toggle_annual', ['pct' => $pct]) . '</label></div>';
$plans = $toggle . '<div class="sub-plans" data-sales="' . ($sales ? '1' : '0') . '">' . subPlanCards($offer, $sales) . '</div>'
    . '<p class="sub-all">' . subC('page.all_plans', $op) . '</p><p class="sub-all sub-all--cancel">' . subC('page.all_cancel') . '</p><p class="sub-annual-note" data-b="annual" hidden>' . subC('page.annual_note') . '</p>';

$which = '<div class="sub-which">';
foreach ($offer['plans'] as $p) {
    $w = subFill(subPlanText($p, 'which'), subPlanParams($p));
    if ($w !== '') $which .= '<p><strong>' . subH(subPlanName($p)) . '</strong> — ' . subH($w) . '</p>';
}
$which .= '</div>';

$good = '<ul class="sub-good">';
$gp = array_merge($op, ['self' => subBranchList($offer, false), 'staffed' => subBranchList($offer, true)]);
for ($i = 1; $i <= 9; $i++) $good .= '<li>' . subC('page.good' . $i, $gp) . '</li>';
$good .= '</ul>';

$pause = '<p>' . subC('page.pause_intro') . '</p>' . subPauseStrips($offer) . '<p>' . subC('page.pause_outro') . '</p>';

$final = '<section class="sub-final"><h2>' . subC('page.final_title') . '</h2><p>' . subC('page.final_text') . '</p><p>'
    . ($sales ? '<a class="btn btngreen" href="#sub-plans">' . subC('page.hero_cta') . '</a> ' : '')
    . '<button type="button" class="btn btndark sub-print" onclick="window.print()">' . subC('page.leaflet') . '</button></p>'
    . '<p class="sub-print-only">' . subH(COMPANY_NAME) . ' · ' . subH(PHONE) . ' · ' . subH(EMAIL_FULL) . ' · ' . subH(siteCanonicalUrl('/predplatne')) . '</p></section>';

$content = '<main id="content" class="sub-page"><div class="container">' . $bc . '<div class="ccontent">'
    . $hero
    . $sec('sub-how', subT('page.how_title'), $steps)
    . '<section class="sub-sec" id="sub-plans" aria-labelledby="sub-plans-t"><h2 id="sub-plans-t">' . subC('page.plans_title') . '</h2>' . $plans . '</section>'
    . $sec('sub-cmp', subT('page.cmp_title'), subCompareTable($offer), 'sub-break')
    . $sec('sub-vs', subT('page.vs_title'), subVsTable($offer))
    . $sec('sub-which-t', subT('page.which_title'), $which)
    . $sec('sub-pause', subT('page.pause_title'), $pause)
    . $sec('sub-good-t', subT('page.good_title'), $good)
    . $sec('sub-faq', subT('page.faq_title'), $faq, 'sub-noprint')
    . $final
    . '</div></div></main>'
    . '<script src="' . assetUrl('/js/subscription-page.js') . '" defer></script>';

renderPage(subT('page.seo_title'), $content, '/predplatne', [
    'description' => subT('page.seo_desc', $op),
    'schema' => $faqSchema,
    'robots' => $sales ? null : 'noindex,follow',
    'styles' => ['/css/subscription-ui.css', '/css/predplatne.css'],
]);
