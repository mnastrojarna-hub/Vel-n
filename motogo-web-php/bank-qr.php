<?php
// Platba QR kódem / převodem — společný panel pro e-shop, dárkový poukaz, výpůjčku výbavy a doplatek
// úpravy rezervace (js/bank-qr.js, css/bank-qr.css). Platební údaje (VS, částka, účet, IBAN, lhůta)
// vrací vždy server (edge qr-payment / process-payment); na stránce nejsou nikde natvrdo.
// Texty: lang/*.php, klíče bankqr.*  (PHP 7.4+).
// Lhůta ve větách bankqr.qrNote* je značka {deadline} — číslo dodává server (pay-hold.php).

require_once __DIR__ . '/pay-hold.php';

// Druh lhůty pro větu bankqr.qrNote*: výbava = rezervace, doplatek úpravy, ostatní = objednávka.
function bankQrNote($key) {
    $short = substr($key, strlen('bankqr.'));
    $kind = $short === 'qrNoteGear' ? 'booking' : ($short === 'qrNoteEdit' ? 'change' : 'order');
    return payHoldText($key, $kind);
}

function bankQrTexts() {
    $keys = ['chooseTitle', 'card', 'cardNote', 'qr', 'qrNoteGear', 'qrNoteVoucher', 'qrNoteEdit', 'back', 'title',
        'subVoucher', 'subEdit', 'subGear', 'amount', 'account', 'bank', 'vs', 'copy', 'copied', 'vsWarn', 'qrHint',
        'waiting', 'instant', 'mailed', 'paidVoucher', 'paidEdit', 'expired', 'cancelled', 'failed', 'unavailable',
        'payCard', 'cancelBtn', 'showBooking', 'error', 'payBtn', 'foreign', 'notStarted', 'subOrder', 'qrNoteOrder'];
    $out = [];
    foreach ($keys as $k) {
        $out[$k] = strpos($k, 'qrNote') === 0 ? bankQrNote('bankqr.' . $k) : t('bankqr.' . $k);
    }
    return $out;
}

// <link> + konfigurace + skript. Vkládá se do těla stránky PŘED skripty, které panel používají.
function bankQrAssets() {
    $cfg = [
        'url'  => SUPABASE_URL,
        'key'  => SUPABASE_ANON_KEY,
        'lang' => function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs',
        'bic'  => defined('COMPANY_BIC') ? COMPANY_BIC : '',
        'T'    => bankQrTexts(),
    ];
    return '<link rel="stylesheet" href="' . assetUrl('/css/bank-qr.css') . '">'
        . '<script>window.MG_BANKQR=' . json_encode($cfg, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) . ';</script>'
        . '<script src="' . assetUrl('/js/bank-qr.js') . '"></script>';
}

// Volba „kartou / QR kódem“ (vzhled jako u rezervace motorky). $noteKey = bankqr.qrNote*.
// $gate = true: volba je skrytá, dokud server platbu převodem pro objednávky neumí (bank-qr.js
// ověří jedním dotazem) — do té doby stránka platí kartou jako dosud.
function bankQrChooserHtml($name, $noteKey, $gate = false) {
    $e = function ($k) { return htmlspecialchars(t($k), ENT_QUOTES, 'UTF-8'); };
    $n = htmlspecialchars($name, ENT_QUOTES, 'UTF-8');
    return '<div class="rez-pay-method bq-choose" data-bq-choose' . ($gate ? ' data-bq-gate hidden' : '') . '>'
        . '<div class="rez-pay-method-title">' . $e('bankqr.chooseTitle') . '</div>'
        . '<label class="rez-pay-opt"><input type="radio" name="' . $n . '" value="card" checked>'
        . '<span class="rez-pay-opt-body"><strong>' . $e('bankqr.card') . '</strong><small>' . $e('bankqr.cardNote') . '</small></span></label>'
        . '<label class="rez-pay-opt"><input type="radio" name="' . $n . '" value="bank">'
        . '<span class="rez-pay-opt-body"><strong>' . $e('bankqr.qr') . '</strong><small>' . htmlspecialchars(bankQrNote($noteKey), ENT_QUOTES, 'UTF-8') . '</small></span></label>'
        . '</div>';
}
