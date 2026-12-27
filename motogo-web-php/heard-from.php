<?php
// „Odkud o nás víte?“ — karta na KAŽDÉ děkovací stránce rezervace (js/heard-from.js, css/heard-from.css):
// /potvrzeni (motorka — karta, převod / QR, kryptoměna, s doklady i bez) a /pujceni-obleceni (jen výbava).
// Zadání majitele 2026-12-27: nový zákazník po zaplacení první rezervace jedním klepnutím řekne, odkud
// MotoGo24 zná. Jestli se karta ukáže a jaké odpovědi nabídne, rozhoduje VŽDY server (RPC heard_from_ask:
// jen zaplacená rezervace zákazníka bez starší rezervace a bez dřívější odpovědi). Dokud RPC v databázi
// není, skript tiše skončí a stránka vypadá jako dřív. Texty: lang/heard.php. PHP 7.4+.

function heardFromTexts() {
    $all = @include __DIR__ . '/lang/heard.php';
    if (!is_array($all) || empty($all['cs'])) return null;
    $lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
    $t = (isset($all[$lang]) && is_array($all[$lang])) ? $all[$lang] : $all['cs'];
    foreach ($all['cs'] as $k => $v) {
        if (!isset($t[$k])) $t[$k] = $v;
    }
    foreach ($all['cs']['o'] as $k => $v) {
        if (!isset($t['o'][$k])) $t['o'][$k] = $v;
    }
    return $t;
}

// $where: ['host' => selektor potvrzení, 'ok' => selektor „potvrzení je vykreslené“] — výchozí = stránka /potvrzeni.
function heardFromAssets($where = []) {
    $t = heardFromTexts();
    if ($t === null) return '';
    $cfg = ['T' => $t, 'url' => SUPABASE_URL, 'key' => SUPABASE_ANON_KEY];
    foreach (['host', 'ok'] as $k) {
        if (!empty($where[$k])) $cfg[$k] = (string) $where[$k];
    }
    return '<link rel="stylesheet" href="' . assetUrl('/css/heard-from.css') . '">'
        . '<script>window.MG_HEARD=' . json_encode($cfg, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) . ';</script>'
        . '<script src="' . assetUrl('/js/heard-from.js') . '"></script>';
}
