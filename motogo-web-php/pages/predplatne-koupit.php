<?php
// ===== MotoGo24 Web PHP — Koupě předplatného (/predplatne/koupit?tarif=…&platba=monthly|annual) =====
// Tarif → přihlášení / registrace → 18+ (datum narození) → předsmluvní informace → smluvní strana (jméno, adresa, telefon) → souhlasy → „Objednat a zaplatit“
// (edge subscription-checkout: karta = zabezpečená stránka Stripe; ročně i převod / QR a kryptoměna).
// Logika: js/subscription-buy.js (+ subscription-auth.js). Bez SQL = 404; prodej vypnutý = informace bez koupě
// (testovací účet vidí prodej i tak — JS se zeptá na nabídku s přihlášením). noindex, mimo mezipaměť.

require_once __DIR__ . '/../subscription.php';
require_once __DIR__ . '/../bank-qr.php';
require_once __DIR__ . '/../crypto-pay.php';

$offer = subOffer();
if ($offer === null || empty($offer['plans'])) {
    http_response_code(404);
    require __DIR__ . '/404.php';
    return;
}
$plan = strtolower((string)($_GET['tarif'] ?? ''));
$billing = (($_GET['platba'] ?? '') === 'annual') ? 'annual' : 'monthly';
$hasContract = false;
try {
    $tpl = (new SupabaseClient())->fetchDocumentTemplate('subscription_contract');
    $hasContract = is_array($tpl) && !empty($tpl['content_html']);
} catch (\Throwable $e) {
    $hasContract = false;
}

$bc = renderBreadcrumb([['label' => t('breadcrumb.home'), 'href' => '/'], ['label' => subT('page.breadcrumb'), 'href' => '/predplatne'], subT('ui.buy_title')]);
$payChoose = '<div class="sub-paybox" data-sub-pay hidden>'
    . bankQrChooserHtml('sub-pay', 'bankqr.qrNoteOrder', true) . cryptoPayOptionHtml('sub-pay', 'cryptopay.noteOrder') . '</div>';

$content = '<main id="content" class="sub-buy-page"><div class="container">' . $bc . '<div class="ccontent">'
    . '<h1>' . subE('ui.buy_title') . '</h1>'
    . '<div id="sub-buy" class="sub-buy" data-plan="' . subH($plan) . '" data-billing="' . $billing . '" data-contract="' . ($hasContract ? '1' : '0') . '" aria-live="polite">'
    . '<p><span class="sub-spin" aria-hidden="true"></span> ' . subE('ui.loading') . '</p></div>'
    . $payChoose
    . '<noscript><p>' . subE('ui.noscript') . '</p></noscript>'
    . '</div></div></main>';

$js = bankQrAssets() . cryptoPayAssets() . subAssets(['/js/subscription-auth.js', '/js/subscription-pay.js', '/js/subscription-identity.js', '/js/subscription-discount.js', '/js/subscription-company.js', '/js/ai-prefill.js', '/js/subscription-buy.js'], true);

renderPage(subT('ui.buy_title') . ' | MotoGo24', $content . $js, '/predplatne/koupit', [
    'description' => subT('page.seo_desc', subOfferParams(subOffer())),
    'robots' => 'noindex,nofollow',
]);
