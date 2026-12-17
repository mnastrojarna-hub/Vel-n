<?php
// Lhůta na zaplacení převodem / QR a schopnosti kanálu „web“ — VŽDY ze serveru:
// RPC get_payment_capabilities('web') (veřejné čtení; SQL 20261219a). Z odpovědi se berou
//   hold.{booking,change,order}_minutes   → text lhůty PŘED volbou platby (věty se značkou {deadline}),
//   codes.shop / company_invoice.shop     → pole pro kód a firemní údaje v pokladně e-shopu.
// Po založení platby platí přesný čas z odpovědi serveru (expires_at / hold_minutes / deadline_text).
// Dokud RPC neexistuje (web nahraný dřív než SQL) nebo při výpadku, platí lhůty, které server drží
// bez nastavení (PAY_HOLD_LEGACY — stejné hodnoty jako _pay_hold_minutes()), a nové prvky se neukážou.
// Texty: lang/<jazyk>.php — věty s {deadline}, jednotky payhold.* (tvar po předložce „do“). PHP 7.4+.

const PAY_HOLD_LEGACY = ['booking' => 240, 'change' => 60, 'order' => 10080];

// Malá souborová mezipaměť (2 min; i pro „RPC chybí“) — správce webu čte vždy čerstvě.
function _payCache($val = null) {
    $dir = null;
    foreach ([__DIR__ . '/.cache', sys_get_temp_dir() . '/motogo_cache'] as $c) {
        if (is_dir($c) && is_writable($c)) { $dir = $c; break; }
    }
    if (!$dir || (function_exists('mgCmsAdminValid') && mgCmsAdminValid())) return null;
    $f = $dir . '/pay_caps_web.json';
    if ($val !== null) { @file_put_contents($f, json_encode($val), LOCK_EX); return $val; }
    if (!is_file($f) || filemtime($f) < time() - 120) return null;
    $d = json_decode((string)@file_get_contents($f), true);
    return is_array($d) ? $d : null;
}

/** Schopnosti kanálu web, nebo null (RPC chybí / výpadek). */
function payCaps() {
    static $o = false;
    if ($o !== false) return $o;
    $c = _payCache();
    if ($c !== null) return $o = (!empty($c['missing']) ? null : $c);
    $r = [];
    try {
        if (class_exists('SupabaseClient')) $r = (new SupabaseClient())->rpc('get_payment_capabilities', ['p_source' => 'web']);
    } catch (\Throwable $e) { $r = []; }
    if (!is_array($r) || !isset($r['hold']) || !is_array($r['hold'])) {
        _payCache(['missing' => 1]);
        return $o = null;
    }
    _payCache($r);
    return $o = $r;
}

/** Příznak ze schopností tečkovou cestou („codes.shop.voucher“); bez odpovědi serveru vždy false. */
function payCap($path) {
    $node = payCaps();
    foreach (explode('.', $path) as $p) {
        if (!is_array($node) || !array_key_exists($p, $node)) return false;
        $node = $node[$p];
    }
    return $node === true;
}

/** Lhůta v minutách. $kind: booking (rezervace, výbava) | change (doplatek úpravy) | order (e-shop, poukaz, předplatné). */
function payHoldMinutes($kind) {
    $kind = array_key_exists($kind, PAY_HOLD_LEGACY) ? $kind : 'booking';
    $c = payCaps();
    $v = is_array($c) ? ($c['hold'][$kind . '_minutes'] ?? null) : null;
    return (is_numeric($v) && (float)$v >= 1) ? (int)round((float)$v) : PAY_HOLD_LEGACY[$kind];
}

/** „3 hodin“ / „90 minut“ / „7 dnů“ v jazyce stránky (stejné dělení jako _pay_hold_label na serveru). */
function payHoldLabel($minutes) {
    $m = (int)round((float)$minutes);
    if ($m <= 0) return '';
    if ($m >= 2880 && $m % 1440 === 0) { $n = intdiv($m, 1440); $u = 'day'; }
    elseif ($m % 60 === 0) { $n = intdiv($m, 60); $u = 'hour'; }
    else { $n = $m; $u = 'min'; }
    return $n . ' ' . t('payhold.' . $u . (payHoldIsOne($n) ? '.one' : '.many'));
}

function payHoldIsOne($n) {
    $lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
    return $n === 1 || ($lang === 'uk' && $n % 10 === 1 && $n % 100 !== 11);
}

/** Text se značkou {deadline}; chybí-li značka v úpravě z Velínu / strojovém překladu, platí text ze souboru (tSafe). */
function payHoldText($key, $kind, $params = []) {
    $v = function_exists('tSafe') ? tSafe($key) : t($key);
    if (!is_string($v)) return '';
    $v = str_replace('{deadline}', payHoldLabel(payHoldMinutes($kind)), $v);
    foreach ((array)$params as $k => $p) $v = str_replace('{' . $k . '}', (string)$p, $v);
    return $v;
}

/**
 * Konfigurace + skript pro stránky, kde text lhůty skládá JavaScript až z odpovědi serveru
 * (js/pay-hold.js → window.MGPayHold). $tplKeys = klíče textů, které JS potřebuje jako předlohu se značkou.
 */
function payHoldAssets($tplKeys = []) {
    $u = [];
    foreach (['hour', 'min', 'day'] as $k) $u[$k] = [t('payhold.' . $k . '.one'), t('payhold.' . $k . '.many')];
    $tpl = [];
    foreach ($tplKeys as $k) {
        $v = function_exists('tSafe') ? tSafe($k) : t($k);
        if (is_string($v)) $tpl[$k] = $v;
    }
    $lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
    $cfg = [
        'min' => ['booking' => payHoldMinutes('booking'), 'change' => payHoldMinutes('change'), 'order' => payHoldMinutes('order')],
        'u'   => $u,
        'uk'  => $lang === 'uk',
        'tpl' => $tpl,
    ];
    return '<script>window.MG_PAYHOLD=' . json_encode($cfg, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) . ';</script>'
        . '<script src="' . assetUrl('/js/pay-hold.js') . '"></script>';
}
