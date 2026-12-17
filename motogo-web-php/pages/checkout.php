<?php
// ===== MotoGo24 Web PHP — E-shop pokladna (/objednavka) =====
// Server emituje layout + i18n; obsah košíku a submit logiku řeší
// js/checkout.js (čte MGCart, volá RPC create_web_shop_order, pak
// proces-payment edge fn → Stripe Checkout nebo QR / převod). UI sjednoceno se step 1
// rezervace (.rez-section + .rez-step-num + .rez-loc-grid).

require_once __DIR__ . '/../bank-qr.php'; // platba QR kódem / převodem (volba; údaje ukáže /potvrzeni)
require_once __DIR__ . '/../crypto-pay.php'; // platba kryptoměnou (skrytá, dokud ji Velín nezapne)

// Slevový kód / dárkový poukaz a firemní údaje — JEN když je server ohlásí (get_payment_capabilities('web'),
// přepínač checkout_parity_web). Bez odpovědi serveru je pokladna beze změny (pay-hold.php, payCap()).
$cxVoucher = payCap('codes.shop.voucher');
$cxCodes   = $cxVoucher || payCap('codes.shop.promo');
$cxCompany = payCap('company_invoice.shop');

$bc = renderBreadcrumb([
    ['label' => t('breadcrumb.home'), 'href' => '/'],
    ['label' => t('breadcrumb.shop'), 'href' => '/eshop'],
    ['label' => t('cart.title'), 'href' => '/kosik'],
    t('checkout.title'),
]);

$emptyHtml = '<div class="checkout-empty" data-checkout-empty hidden>'
    . '<p>' . tc('cart.empty') . '</p>'
    . '<p><a class="btn btngreen" href="' . BASE_URL . '/eshop">' . tc('cart.continueShopping') . '</a></p>'
    . '</div>';

// Section 1 — kontakt (reusable inputs ze stylu rezervace)
$contactHtml = '<section class="rez-section">'
    . '<div class="rez-section-head"><span class="rez-step-num">1</span><h2>' . tc('checkout.contact.title') . '</h2></div>'
    . '<p class="rez-section-sub">' . tc('checkout.contact.sub') . '</p>'
    . '<div class="checkout-grid-2">'
    . '<label class="checkout-field"><span>' . tc('checkout.contact.name') . ' *</span><input type="text" class="rez-input" id="co-name" name="name" autocomplete="name" required></label>'
    . '<label class="checkout-field"><span>' . tc('checkout.contact.email') . ' *</span><input type="email" class="rez-input" id="co-email" name="email" autocomplete="email" required></label>'
    . '<label class="checkout-field"><span>' . tc('checkout.contact.phone') . ' *</span><input type="tel" class="rez-input" id="co-phone" name="phone" autocomplete="tel" placeholder="+420 …" required></label>'
    . '</div>'
    . ($cxCompany
        ? '<div class="checkout-company" style="margin:.9rem 0 0">'
        . '<label for="co-company-toggle" style="display:flex;align-items:center;gap:.5rem;font-size:.85rem;font-weight:700;color:#1a2e22;cursor:pointer;margin:0 0 .5rem">'
        .   '<input type="checkbox" id="co-company-toggle" style="width:auto;margin:0">' . tc('rez.contact.companyToggle') . '</label>'
        . '<div id="co-company-fields" hidden><div class="checkout-grid-2">'
        .   '<label class="checkout-field checkout-field-wide"><span>' . tc('rez.contact.companyName') . '</span><input type="text" class="rez-input" id="co-company-name" autocomplete="organization" maxlength="200"></label>'
        .   '<label class="checkout-field"><span>' . tc('rez.contact.companyIco') . '</span><input type="text" class="rez-input" id="co-company-ico" inputmode="numeric" maxlength="16"></label>'
        .   '<label class="checkout-field"><span>' . tc('rez.contact.companyDic') . '</span><input type="text" class="rez-input" id="co-company-dic" maxlength="20"></label>'
        . '</div></div></div>'
        : '')
    . '</section>';

// Section 2 — doprava (2 karty: vyzvednutí / Česká pošta)
$shippingHtml = '<section class="rez-section">'
    . '<div class="rez-section-head"><span class="rez-step-num">2</span><h2>' . tc('checkout.shipping.title') . '</h2></div>'
    . '<p class="rez-section-sub">' . tc('checkout.shipping.sub') . '</p>'
    . '<div class="rez-loc-grid">'
    . '<label class="rez-loc-card">'
    .   '<input type="radio" name="ship" value="pickup" data-ship-method checked>'
    .   '<div class="checkout-ship-info"><strong>' . tc('checkout.shipping.pickup') . '</strong>'
    .     '<small>' . tc('checkout.shipping.pickupSub') . '</small>'
    .     '<span class="checkout-ship-price">' . tc('checkout.shipping.free') . '</span></div>'
    . '</label>'
    . '<label class="rez-loc-card">'
    .   '<input type="radio" name="ship" value="post" data-ship-method>'
    .   '<div class="checkout-ship-info"><strong>' . tc('checkout.shipping.post') . '</strong>'
    .     '<small>' . tc('checkout.shipping.postSub') . '</small>'
    .     '<span class="checkout-ship-price">' . tc('checkout.shipping.postPrice') . '</span></div>'
    . '</label>'
    . '</div>'
    . '<div class="checkout-address" data-checkout-address hidden>'
    . '<div class="checkout-grid-2">'
    . '<label class="checkout-field checkout-field-wide"><span>' . tc('checkout.address.street') . ' *</span><input type="text" class="rez-input" id="co-street" name="street" autocomplete="street-address"></label>'
    . '<label class="checkout-field"><span>' . tc('checkout.address.zip') . ' *</span><input type="text" class="rez-input" id="co-zip" name="zip" autocomplete="postal-code" inputmode="numeric"></label>'
    . '<label class="checkout-field"><span>' . tc('checkout.address.city') . ' *</span><input type="text" class="rez-input" id="co-city" name="city" autocomplete="address-level2"></label>'
    . '<label class="checkout-field"><span>' . tc('checkout.address.country') . ' *</span>'
    . '<select class="rez-input" id="co-country" name="country">'
    .   '<option value="CZ" selected>' . te('checkout.address.country.cz') . '</option>'
    .   '<option value="SK">' . te('checkout.address.country.sk') . '</option>'
    .   '<option value="DE">' . te('checkout.address.country.de') . '</option>'
    .   '<option value="AT">' . te('checkout.address.country.at') . '</option>'
    .   '<option value="PL">' . te('checkout.address.country.pl') . '</option>'
    . '</select></label>'
    . '</div>'
    . '</div>'
    . '</section>';

// Section 3 — souhrn objednávky + tlačítko
$summaryHtml = '<section class="rez-section">'
    . '<div class="rez-section-head"><span class="rez-step-num">3</span><h2>' . tc('checkout.summary.title') . '</h2></div>'
    . '<div class="checkout-summary-list" data-checkout-items></div>'
    . ($cxCodes
        ? '<div class="checkout-codes" style="margin:.8rem 0 .6rem">'
        . '<div class="rez-voucher-row"><input type="text" class="rez-input" id="co-code" placeholder="'
        .   te($cxVoucher ? 'rez.contact.voucher' : 'voucher.codeField') . '" maxlength="64" autocomplete="off" autocapitalize="characters">'
        .   '<button type="button" class="btn btngreen-small" data-cx-apply>' . tc('rez.contact.apply') . '</button></div>'
        . '<div data-cx-chips style="margin-top:.5rem"></div>'
        . '<div data-cx-msg aria-live="polite" style="font-size:.85rem;margin:0 0 .25rem"></div>'
        . ($cxVoucher ? '<p style="font-size:.8rem;color:#4a6b5a;margin:.15rem 0 0">' . tc('checkout.codes.voucherNote') . '</p>'
            . '<p data-cx-rest role="status" hidden style="font-size:.85rem;font-weight:600;color:#9a3412;margin:.3rem 0 0"></p>' : '')
        . '</div>'
        : '')
    . '<dl class="cart-totals checkout-totals">'
    . '<div class="cart-row"><dt>' . tc('cart.subtotal') . '</dt><dd data-checkout-subtotal>—</dd></div>'
    . '<div class="cart-row"><dt>' . tc('cart.shipping') . '</dt><dd data-checkout-shipping>—</dd></div>'
    . ($cxCodes ? '<div class="cart-row" data-checkout-discount-row hidden><dt>' . tc('checkout.codes.discount') . '</dt><dd data-checkout-discount>—</dd></div>' : '')
    . '<div class="cart-row cart-total-row"><dt>' . tc('cart.total') . '</dt><dd data-checkout-total>—</dd></div>'
    . '</dl>'
    . ($cxCodes ? '<p data-cx-free role="status" hidden style="font-size:.9rem;font-weight:600;color:#1a2e22;margin:.2rem 0 .6rem">' . tc('checkout.codes.free') . '</p>' : '')
    . '<label class="checkout-field"><span>' . tc('checkout.notes') . '</span>'
    . '<textarea class="rez-input checkout-notes" id="co-notes" name="notes" rows="2" placeholder="' . te('checkout.notesPlaceholder') . '"></textarea></label>'
    . bankQrChooserHtml('co-pay', 'bankqr.qrNoteOrder', true) . cryptoPayOptionHtml('co-pay', 'cryptopay.noteOrder')
    . '<p class="checkout-error" data-checkout-error hidden></p>'
    . '<div class="rez-step2-actions">'
    .   '<a class="btn btngrey" href="' . BASE_URL . '/kosik">&larr; ' . tc('checkout.backToCart') . '</a>'
    .   '<div class="rez-step2-pay">'
    .     '<span class="rez-step2-amount" data-checkout-pay>—</span>'
    .     '<button type="submit" class="btn btngreen" data-checkout-submit>' . tc('checkout.pay') . '</button>'
    .   '</div>'
    . '</div>'
    . '</section>';

$formHtml = '<form id="checkout-form" data-checkout-form onsubmit="return false;" novalidate>'
    . $contactHtml . $shippingHtml . $summaryHtml
    . '</form>';

$loadingHtml = '<div class="checkout-loading" data-checkout-loading><span class="spinner"></span> ' . tc('cart.loading') . '</div>';

$content = '<main id="content"><div class="container">' . $bc
    . '<article class="checkout-page ccontent pcontent">'
    . '<h1>' . tc('checkout.title') . '</h1>'
    . '<p class="checkout-intro">' . tc('checkout.intro') . '</p>'
    . $loadingHtml
    . $emptyHtml
    . '<div data-checkout-content hidden>' . $formHtml . '</div>'
    . '</article>'
    . '</div></main>';

// JS: Supabase SDK + checkout.js
// Minimální platba kartou + přeložené odmítnutí platby (odpověď majitele 2026-10-16, „i web").
$coI18n = [];
foreach (['pay.card.round', 'pay.card.roundNote', 'shop.card.waive', 'shop.pay.updating', 'shop.pay.inProgress',
          'shop.pay.gateway', 'shop.pay.generic'] as $k) {
    $v = t($k);
    if (is_string($v)) $coI18n[$k] = $v;
}
// Texty a příznaky pro js/checkout-extras.js (jen když je co ukázat).
$cxJs = '';
if ($cxCodes || $cxCompany) {
    $cxT = [];
    foreach (['enter' => 'rez.voucher.enter', 'dup' => 'rez.voucher.duplicate', 'wait' => 'rez.voucher.verifying',
              'bad' => 'rez.voucher.invalid', 'pct' => 'rez.voucher.percentOnce', 'min' => 'voucher.codeMin',
              'moto' => 'voucher.codeMoto', 'rate' => 'voucher.codeRate', 'belowMin' => 'voucher.codeBelowMin',
              'remove' => 'voucher.codeRemove', 'rest' => 'checkout.codes.voucherRest', 'inUse' => 'checkout.codes.inUse',
              'slevomat' => 'checkout.codes.slevomat', 'off' => 'checkout.codes.off', 'freeBtn' => 'checkout.codes.freeBtn',
              'busy' => 'checkout.codes.wait', 'generic' => 'shop.pay.generic', 'coErr' => 'checkout.company.err',
              'coErrIco' => 'checkout.company.errIco', 'coErrDic' => 'checkout.company.errDic',
              'coErrSave' => 'checkout.company.errSave'] as $k => $key) {
        $v = function_exists('tSafe') ? tSafe($key) : t($key);
        if (is_string($v)) $cxT[$k] = $v;
    }
    // ověření kódu se nepovedlo (výpadek spojení): „Chyba ověření kódu“ bez technického detailu
    $cxT['quoteErr'] = (string)preg_replace('/[\s:\x{a0}]+$/u', '', str_replace('{msg}', '', (string)t('rez.voucher.error')));
    $cxCfg = ['codes' => $cxCodes, 'voucher' => $cxVoucher, 'company' => $cxCompany, 'T' => $cxT,
              'cs' => (function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs') === 'cs'];
    $cxJs = '<script>window.MG_CHECKOUT_X=' . json_encode($cxCfg, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG) . ';</script>'
        . '<script src="' . assetUrl('/js/checkout-extras.js') . '" defer></script>' . "\n";
}
$checkoutJs = '<script>
window.MG_I18N = Object.assign(window.MG_I18N || {}, ' . json_encode($coI18n, JSON_UNESCAPED_UNICODE) . ');
window.MOTOGO_CONFIG = window.MOTOGO_CONFIG || {};
window.MOTOGO_CONFIG.SUPABASE_URL = ' . json_encode(SUPABASE_URL) . ';
window.MOTOGO_CONFIG.SUPABASE_ANON_KEY = ' . json_encode(SUPABASE_ANON_KEY) . ';
window.MOTOGO_CONFIG.LANG = ' . json_encode(function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs') . ';
</script>
<script src="' . assetUrl('/js/supabase-sdk.js') . '"></script>
<script src="' . assetUrl('/js/supabase-init.js') . '"></script>
' . bankQrAssets() . cryptoPayAssets() . '
' . $cxJs . '<script src="' . assetUrl('/js/checkout.js') . '" defer></script>
<script src="' . assetUrl('/js/card-rounding.js') . '" defer></script>';

renderPage(t('checkout.title') . ' | ' . t('shop.title'), $content . $checkoutJs, '/objednavka', [
    'description' => mb_substr(t('checkout.intro'), 0, 160),
    'robots' => 'noindex, follow',
    'breadcrumbs' => [
        ['name' => t('breadcrumb.home'),  'url' => siteCanonicalUrl('/')],
        ['name' => t('breadcrumb.shop'),  'url' => siteCanonicalUrl('/eshop')],
        ['name' => t('cart.title'),       'url' => siteCanonicalUrl('/kosik')],
        ['name' => t('checkout.title'),   'url' => siteCanonicalUrl('/objednavka')],
    ],
]);
