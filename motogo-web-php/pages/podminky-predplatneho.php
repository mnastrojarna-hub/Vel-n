<?php
// ===== MotoGo24 Web PHP — Náhled smlouvy o předplatném (/podminky-predplatneho?tarif=…&platba=…) =====
// Šablona document_templates.type='subscription_contract' (Velín, P5a+P5b) s parametry zvoleného tarifu
// z get_subscription_offer — zákazník vidí přesně to, co uzavírá. Lhůty a počty z Velína (Předplatné → Nastavení)
// dosazuje subscription-contract.php stejně jako edge do smlouvy zákazníka. Smlouva je na jméno: přihlášenému
// zákazníkovi doplní js/subscription-contract-me.js údaje z jeho účtu (jinak „doplníme při uzavření“).
// Bez šablony nebo bez SQL předplatného = 404. noindex.

require_once __DIR__ . '/../subscription.php';
require_once __DIR__ . '/../subscription-contract.php';

$offer = subOffer();
$tpl = null;
if ($offer !== null) {
    try { $tpl = (new SupabaseClient())->fetchDocumentTemplate('subscription_contract'); } catch (\Throwable $e) { $tpl = null; }
}
$plan = null;
$code = strtolower((string)($_GET['tarif'] ?? ''));
foreach ((array)($offer['plans'] ?? []) as $p) {
    if ($plan === null || (string)$p['code'] === $code) $plan = $p;
    if ((string)$p['code'] === $code) break;
}
if (!$tpl || empty($tpl['content_html']) || !$plan) {
    http_response_code(404);
    require __DIR__ . '/404.php';
    return;
}
$annual = ($_GET['platba'] ?? '') === 'annual';
$blank = '<em>' . subE('page.contract_blank') . '</em>';
$num = function ($v) { return number_format((float)$v, 0, ',', "\u{00A0}"); };
$vars = array_map('subH', subContractTermVars($offer, $plan)) + [
    'plan_name' => subH($plan['name']), // smlouva nese oficiální název tarifu
    'max_rental_days' => (int)$plan['max_rental_days'],
    'pause_days' => (int)$plan['pause_days'],
    'max_future_bookings' => (int)$plan['max_future_bookings'],
    'price_monthly' => $num($plan['monthly_price']),
    'price_period' => $num($annual ? $plan['annual_price'] : $plan['monthly_total']),
    'annual_discount_pct' => 0 + ($offer['annual_discount_pct'] ?? 0),
    'delivery_km_rate' => $num($plan['delivery_km_rate']),
    'branches_label' => subE(!empty($plan['staffed_branches']) ? 'page.feat_all_br' : 'page.feat_self'),
    'billing_label' => $annual ? subE('page.bill_annual', ['price' => subMoney($plan['annual_price'])])
        : subE('page.bill_monthly', ['price' => subMoney($plan['monthly_price']), 'months' => (int)($offer['period_months'] ?? 12)]),
    'contract_place' => 'Mezné',
];
// odstavce jen pro jinou úhradu se netisknou (stejně jako edge fillContract)
$body = preg_replace('/<(p|div|li|tr)\b[^>]*\bdata-only="' . ($annual ? 'monthly' : 'annual') . '"[^>]*>[\s\S]*?<\/\1>\s*/', '', (string)$tpl['content_html']);
$body = preg_replace('/\s*data-only="(annual|monthly)"/', '', (string)$body);
$html = preg_replace_callback('/\{\{\s*([a-z0-9_]+)\s*\}\}/i', function ($m) use ($vars, $blank) {
    if (array_key_exists($m[1], $vars)) return (string)$vars[$m[1]];
    // údaje zákazníka: po přihlášení je doplní js/subscription-contract-me.js
    return in_array($m[1], SUB_CONTRACT_ME, true) ? '<span data-sub-me="' . subH($m[1]) . '">' . $blank . '</span>' : $blank;
}, (string)$body);

$bc = renderBreadcrumb([['label' => t('breadcrumb.home'), 'href' => '/'], ['label' => subT('page.breadcrumb'), 'href' => '/predplatne'], subT('page.contract_title')]);
$content = '<main id="content" class="sub-contract"><div class="container">' . $bc . '<div class="ccontent">'
    . '<p class="sub-note" data-sub-me-note data-plan="' . subH(subPlanName($plan)) . '">' . subE('page.contract_note', ['plan' => subPlanName($plan)]) . '</p>'
    . '<p class="sub-note sub-ok">' . subE('page.contract_cancel') . '</p>' // P13 A1 — stejná věta jako na /predplatne
    . '<article class="sub-contract-body">' . $html . '</article></div></div></main>';

$content .= subAssets(['/js/subscription-contract-me.js'], true);

renderPage(subT('page.contract_title') . ' | MotoGo24', $content, '/podminky-predplatneho', [
    'robots' => 'noindex,follow',
    'styles' => ['/css/subscription-ui.css'],
]);
