<?php
// ===== MotoGo24 Web PHP — Spravovat předplatné (/moje-predplatne) =====
// Přehled (tarif, stav, období, platby, výpůjčky, smlouva) a samoobslužná správa: začít čerpat hned, vyšší tarif,
// tarif pro další období, automatické obnovení, karta, dlužné částky, platba dalšího roku, odstoupení.
// Data: get_my_subscription('web') + RPC / edge subscription-manage (js/subscription-manage*.js).
// Funguje i při vypnutém prodeji (stávající předplatitel). Bez SQL předplatného = 404. noindex, mimo mezipaměť.
// Návrat ze Stripe / po objednávce: ?vitejte=1 (poděkování + stav platby).

require_once __DIR__ . '/../subscription.php';
require_once __DIR__ . '/../bank-qr.php';
require_once __DIR__ . '/../crypto-pay.php';

if (subOffer() === null) {
    http_response_code(404);
    require __DIR__ . '/404.php';
    return;
}

$hasContract = false;
try {
    $tpl = (new SupabaseClient())->fetchDocumentTemplate('subscription_contract');
    $hasContract = is_array($tpl) && !empty($tpl['content_html']);
} catch (\Throwable $e) {
    $hasContract = false;
}
$bc = renderBreadcrumb([['label' => t('breadcrumb.home'), 'href' => '/'], ['label' => subT('page.breadcrumb'), 'href' => '/predplatne'], subT('ui.manage_title')]);
$payChoose = '<div class="sub-paybox" data-sub-pay hidden>'
    . bankQrChooserHtml('sub-pay', 'bankqr.qrNoteOrder', true) . cryptoPayOptionHtml('sub-pay', 'cryptopay.noteOrder') . '</div>';

$content = '<main id="content" class="sub-manage-page"><div class="container">' . $bc . '<div class="ccontent">'
    . '<h1>' . subE('ui.manage_title') . '</h1>'
    . '<div id="sub-manage" class="sub-manage" data-welcome="' . (isset($_GET['vitejte']) ? '1' : '0') . '" data-contract="' . ($hasContract ? '1' : '0') . '" aria-live="polite">'
    . '<p><span class="sub-spin" aria-hidden="true"></span> ' . subE('ui.loading') . '</p></div>'
    . $payChoose
    . '<noscript><p>' . subE('ui.noscript') . '</p></noscript>'
    . '</div></div></main>';

$js = bankQrAssets() . cryptoPayAssets()
    . subAssets(['/js/subscription-auth.js', '/js/subscription-pay.js', '/js/subscription-manage-more.js', '/js/subscription-manage-card.js', '/js/subscription-discount.js', '/js/subscription-manage.js', '/js/subscription-manage-actions.js'], true);

renderPage(subT('ui.manage_title') . ' | MotoGo24', $content . $js, '/moje-predplatne', [
    'description' => subT('page.seo_desc', subOfferParams(subOffer())),
    'robots' => 'noindex,nofollow',
]);
