<?php
// ===== MotoGo24 Web PHP — Adresa pro vrácení platby v kryptoměně (/vratka-krypto?t=<token>) =====
// Odkaz přichází e-mailem z vratky (process-refund → crypto_refunds.address_token). Stránka ukáže, co
// vracíme (edge crypto-payment {action:'refund_get', token}), zákazník zadá adresu dvakrát + potvrdí síť
// → {action:'refund_set'} (formát adresy ověřuje server). Adresu jde měnit až do odeslání vratky, dokud odkaz
// platí (60 dní; pak `token_expired` → vysvětlení a kontakt, nový odkaz posílá obsluha).
// Funguje i při vypnuté platbě kryptoměnou (vratky běží dál). noindex, mimo sitemapu i mezipaměť stránek.

require_once __DIR__ . '/../crypto-pay.php';

$h = function ($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); };
$token = (string)($_GET['t'] ?? '');
if (!preg_match('/^[0-9a-fA-F-]{36}$/', $token)) $token = '';

$refKeys = ['refTitle', 'refLead', 'refBooking', 'refOrder', 'refPayment', 'refHow', 'refAddr', 'refAddr2', 'refConfirm',
    'refSubmit', 'refSaved', 'refCurrent', 'refSent', 'refMismatch', 'refBad', 'refNotFound', 'refNeedConfirm',
    'refExpired', 'refExpiredSet', 'refCancelled', 'refNoChecksum', 'refChange', 'refOwn', 'refTooMany'];
$RT = [];
foreach ($refKeys as $k) {
    $RT[$k] = t('cryptopay.' . $k);
}

$content = '<main id="content"><div class="container"><div class="ccontent cp-ref">'
    . '<h1>' . $h($RT['refTitle']) . '</h1>'
    . '<div id="cp-ref" data-token="' . $h($token) . '" aria-live="polite">'
    . ($token === '' ? '<p class="cp-err">' . $h($RT['refNotFound']) . ' ' . $h(cryptoPayTexts()['contact']) . '</p>' : '<p><span class="cp-spin" aria-hidden="true"></span></p>')
    . '</div></div></div></main>';

$content .= '<script>window.MG_CRYPTOREF=' . json_encode($RT, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) . ';</script>'
    . cryptoPayAssets(['/js/crypto-refund.js'], true);

renderPage(t('cryptopay.refPageTitle'), $content, '/vratka-krypto', [
    'description' => $RT['refTitle'],
    'robots' => 'noindex,nofollow',
]);
