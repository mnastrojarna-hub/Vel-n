<?php
// Platba kryptoměnou — společný panel pro rezervaci motorky, výpůjčku výbavy, doplatek úpravy rezervace,
// „Přidat kus“, dárkový poukaz a e-shop (js/crypto-pay.js, css/crypto-pay.css).
// Adresu, přesnou částku v minci, kurz i platnost vrací VŽDY server (edge crypto-payment,
// process-payment pay_method:'crypto', RPC get_crypto_payment_request) — na stránce nic natvrdo.
// Viditelnost: přepínač feature_flags.crypto_payments_web (chybí = vypnuto) + RPC
// get_crypto_payment_options('web') (zapnuté mince s čerstvým kurzem). Vypnuto = žádné HTML ani skript.
// Výjimka $live (stránky uložené v mezipaměti stránek, např. objednávka poukazu): skrytá volba a skript se
// vypíšou vždy a o zobrazení rozhodne ŽIVĚ prohlížeč dotazem na get_crypto_payment_options (RPC už přepínač
// zahrnuje) — zapnutí krypta se tak projeví hned, ne až po vypršení mezipaměti stránky a přepínače.
// Texty: lang/cryptopay/<jazyk>.php (klíče cryptopay.*). PHP 7.4+.

function cryptoPayOn() {
    static $on = null;
    if ($on !== null) return $on;
    try {
        $on = (bool)(new SupabaseClient())->fetchFeatureFlag('crypto_payments_web');
    } catch (Throwable $e) {
        $on = false;
    }
    return $on;
}

function cryptoPayTexts() {
    $keys = ['opt', 'optNote', 'noteBooking', 'noteGear', 'noteOrder', 'noteVoucher', 'noteEdit', 'pickAsset', 'pickFirst',
        'netLabel', 'title', 'subBooking', 'subGear', 'subEdit', 'subOrder', 'subVoucher', 'amount', 'rate', 'address',
        'network', 'copy', 'copied', 'openWallet', 'qrHint', 'validFor', 'validExpired', 'warnExact', 'warnNetwork',
        'warnExchange', 'mailed', 'waiting', 'detected', 'paid', 'paidEdit', 'paidVoucher', 'expiredBooking', 'expiredOrder',
        'review', 'failed', 'failedEdit', 'cancelled', 'payOther', 'retry', 'payBtn', 'unavailable', 'tooLow', 'error',
        'contact', 'continue', 'back', 'chooseTitle', 'docsPayInfo', 'docsEmailInfo', 'amountChanged', 'notStarted',
        'tooMany', 'conflict', 'seen'];
    $out = [];
    foreach ($keys as $k) {
        $out[$k] = function_exists('tSafe') ? tSafe('cryptopay.' . $k) : t('cryptopay.' . $k);
    }
    $email = defined('EMAIL_FULL') ? EMAIL_FULL : 'info@motogo24.cz';
    $phone = defined('PHONE') ? PHONE : '';
    $out['contact'] = str_replace(['{email}', '{phone}'], [$email, $phone], $out['contact']);
    return $out;
}

// <link> + konfigurace + skripty. Vypnutý přepínač = prázdný řetězec (stránka beze změny), pokud
// $force (stránka s rozjetou krypto platbou: ?flow=crypto …) nevyžaduje panel i tak.
// $extra = další skripty toku (např. '/js/crypto-pay-rez.js'), načtou se hned za jádrem.
function cryptoPayAssets($extra = [], $force = false, $live = false) {
    $on = cryptoPayOn();
    if (!$on && !$force && !$live) return '';
    $logos = [];
    foreach (['btc', 'ltc', 'dgb', 'usdt', 'usdc'] as $c) {
        $logos[$c] = assetUrl('/gfx/crypto/' . $c . '.svg');
    }
    $cfg = [
        'url'   => SUPABASE_URL,
        'key'   => SUPABASE_ANON_KEY,
        'lang'  => function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs',
        'on'    => ($live && !$on) ? null : $on, // null = rozhodne prohlížeč živě (RPC)
        'logos' => $logos,
        'T'     => cryptoPayTexts(),
    ];
    $html = '<link rel="stylesheet" href="' . assetUrl('/css/crypto-pay.css') . '">'
        . '<script>window.MG_CRYPTOPAY=' . json_encode($cfg, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) . ';</script>'
        . '<script src="' . assetUrl('/js/crypto-pay.js') . '"></script>'
        . '<script src="' . assetUrl('/js/crypto-pay-panel.js') . '"></script>';
    foreach ((array)$extra as $src) {
        $html .= '<script src="' . assetUrl($src) . '"></script>';
    }
    return $html;
}

// Třetí volba „Kryptoměnou“ k volbě kartou / QR (bankQrChooserHtml se stejným $name). Skrytá; js/crypto-pay.js
// ji vloží do volby a odkryje, až server potvrdí zapnuté mince. $kind = booking | other (platnost kurzu).
function cryptoPayOptionHtml($name, $noteKey, $kind = 'other', $live = false) {
    if (!$live && !cryptoPayOn()) return '';
    $e = function ($k) { return htmlspecialchars(t($k), ENT_QUOTES, 'UTF-8'); };
    $n = htmlspecialchars($name, ENT_QUOTES, 'UTF-8');
    return '<div class="cp-opt" data-cp-gate data-cp-name="' . $n . '" data-cp-kind="' . ($kind === 'booking' ? 'booking' : 'other') . '" hidden>'
        . '<label class="rez-pay-opt"><input type="radio" name="' . $n . '" value="crypto">'
        . '<span class="rez-pay-opt-body"><strong>' . $e('cryptopay.opt') . '</strong><small data-cp-note>' . $e($noteKey) . '</small></span></label>'
        . '<div class="cp-assets" data-cp-assets hidden></div>'
        . '</div>';
}
