<?php
// MotoGo24 Předplatné — společné funkce webu (stránka /predplatne, koupě, správa, rezervace, úprava).
// Ceny, parametry tarifů a pobočky VÝHRADNĚ ze serveru: RPC get_subscription_offer('web') (anon).
// Chybí-li RPC (SQL předplatného ještě není nasazené) = vše skryté a stránky beze změny.
// Prodej (menu, pásy, sitemapa, tlačítka koupě) jen při feature_flags.subscription_web + sales_open.
// Stávající předplatitel (čerpání, správa, odstoupení) funguje i při vypnutém prodeji (P11b §8.3).
// Texty: lang/subscription/<jazyk>/*.php (klíče sub.page.* a sub.ui.*). PHP 7.4+.

const SUB_REGULAR_KM_RATE = 40; // běžná sazba přistavení (jen pro text „běžně 40 Kč“; počítá vždy server)
require_once __DIR__ . '/subscription-params.php'; // věty a čísla skládaná z nabídky (Velín → web)

function subT($key, $params = []) {
    $v = function_exists('tSafe') ? tSafe('sub.' . $key) : t('sub.' . $key);
    if (!is_string($v)) return '';
    foreach ((array)$params as $k => $p) $v = str_replace('{' . $k . '}', (string)$p, $v);
    return $v;
}
function subE($key, $params = []) { return htmlspecialchars(subT($key, $params), ENT_QUOTES, 'UTF-8'); }
/**
 * Jako subE(), ale pro přihlášeného správce webu (úprava textů přímo na stránce, js/cms-admin.js) obalí text
 * do <span data-cms-key="web.layout.sub.…">. Jen v těle stránky, NIKDY v atributu. Text se značkami {…} se
 * správci ukáže jako předloha (se značkami), aby úprava značky nepřepsala pevnou hodnotou.
 */
function subC($key, $params = []) {
    if (!function_exists('mgCmsAdminValid') || !mgCmsAdminValid()) return subE($key, $params);
    return '<span data-cms-key="web.layout.sub.' . subH($key) . '">' . subH(subT($key)) . '</span>';
}
function subH($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
function subMoney($czk) { return function_exists('money') ? money($czk) : number_format((float)$czk, 0, ',', "\u{00A0}") . "\u{00A0}Kč"; }

// Malá souborová mezipaměť (2 min) — změna tarifu ve Velínu se na webu ukáže nejpozději za 2 minuty; správce webu čte vždy čerstvě.
function _subCache($key, $val = null) {
    $dir = null;
    foreach ([__DIR__ . '/.cache', sys_get_temp_dir() . '/motogo_cache'] as $c) {
        if (is_dir($c) && is_writable($c)) { $dir = $c; break; }
    }
    if (!$dir || (function_exists('mgCmsAdminValid') && mgCmsAdminValid())) return null;
    $f = $dir . '/sub_' . md5($key) . '.json';
    if ($val !== null) { @file_put_contents($f, json_encode($val), LOCK_EX); return $val; }
    if (!is_file($f) || filemtime($f) < time() - 120) return null;
    $d = json_decode((string)@file_get_contents($f), true);
    return is_array($d) ? $d : null;
}

/** Nabídka tarifů, nebo null (RPC chybí / výpadek). */
function subOffer() {
    static $o = false;
    if ($o !== false) return $o;
    $c = _subCache('offer_web');
    if ($c !== null) return $o = (!empty($c['missing']) ? null : $c);
    $r = [];
    try { $r = (new SupabaseClient())->rpc('get_subscription_offer', ['p_source' => 'web']); } catch (\Throwable $e) { $r = []; }
    if (!is_array($r) || !isset($r['plans']) || !is_array($r['plans'])) {
        _subCache('offer_web', ['missing' => 1]);
        return $o = null;
    }
    _subCache('offer_web', $r);
    return $o = $r;
}

/** Přepínač webu (feature_flags.subscription_web; chybí = vypnuto). */
function subWebFlag() {
    static $v = null;
    if ($v === null) {
        try { $v = (bool)(new SupabaseClient())->fetchFeatureFlag('subscription_web'); } catch (\Throwable $e) { $v = false; }
    }
    return $v;
}

/** Prodej na webu otevřený (menu, pásy, sitemapa). Vypnutý přepínač = žádný dotaz na nabídku. */
function subSalesOpen() {
    if (!subWebFlag()) return false;
    $o = subOffer();
    return $o !== null && !empty($o['sales_open']) && !empty($o['plans']);
}

/** Název tarifu v jazyce stránky (plan.translations.<jazyk>.name z Velínu), jinak název tarifu. */
function subPlanName($plan) {
    $lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
    $tr = is_array($plan['translations'] ?? null) ? $plan['translations'] : [];
    $n = $tr[$lang]['name'] ?? null;
    return is_string($n) && trim($n) !== '' ? $n : (string)($plan['name'] ?? '');
}

/** Jazykový popis tarifu (překlad z plan.translations, jinak soubor jazyka, jinak nic). */
function subPlanText($plan, $field) {
    $lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
    $tr = is_array($plan['translations'] ?? null) ? $plan['translations'] : [];
    if (isset($tr[$lang][$field]) && is_string($tr[$lang][$field]) && $tr[$lang][$field] !== '') return $tr[$lang][$field];
    $k = 'sub.page.plan_' . preg_replace('/[^a-z0-9_]/', '', strtolower((string)($plan['code'] ?? ''))) . '_' . $field;
    $v = t($k);
    return (is_string($v) && $v !== $k) ? $v : '';
}

/** Texty pro JS: všechny klíče sub.ui.* (+ volitelně další prefix). */
function subUiTexts($prefix = 'sub.ui.') {
    $out = [];
    $dict = function_exists('i18nDictionary') ? i18nDictionary() : [];
    foreach ($dict as $k => $v) {
        if (is_string($k) && strpos($k, $prefix) === 0) $out[substr($k, strlen($prefix))] = function_exists('tSafe') ? tSafe($k) : t($k);
    }
    return $out;
}

/** Konfigurace + skripty předplatného. $withSdk = načíst i Supabase SDK (stránky, které ho nemají). */
function subAssets($scripts, $withSdk = false, $extra = []) {
    $offer = subOffer();
    $cfg = array_merge([
        'url'   => SUPABASE_URL,
        'key'   => SUPABASE_ANON_KEY,
        'lang'  => function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs',
        'sales' => subSalesOpen(),
        'offer' => $offer,
        'km40'  => SUB_REGULAR_KM_RATE,
        'contact' => ['email' => defined('EMAIL_FULL') ? EMAIL_FULL : '', 'phone' => defined('PHONE') ? PHONE : ''],
        'T'     => subUiTexts(),
    ], $extra);
    $h = '<link rel="stylesheet" href="' . assetUrl('/css/subscription-ui.css') . '">';
    if ($withSdk) {
        $h .= '<script>window.MOTOGO_CONFIG=window.MOTOGO_CONFIG||{};window.MOTOGO_CONFIG.SUPABASE_URL=' . json_encode(SUPABASE_URL)
            . ';window.MOTOGO_CONFIG.SUPABASE_ANON_KEY=' . json_encode(SUPABASE_ANON_KEY) . ';</script>'
            . '<script src="' . assetUrl('/js/supabase-sdk.js') . '"></script><script src="' . assetUrl('/js/supabase-init.js') . '"></script>';
    }
    $h .= '<script>window.MG_SUB=' . json_encode($cfg, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) . ';</script>'
        . '<script src="' . assetUrl('/js/subscription-core.js') . '"></script>'
        . '<script src="' . assetUrl('/js/subscription-why.js') . '"></script>';
    foreach ((array)$scripts as $s) $h .= '<script src="' . assetUrl($s) . '"></script>';
    return $h;
}

/** Háček pro rezervaci a úpravu rezervace: jen když existuje SQL předplatného (jinak ''). */
function subHookAssets($scripts) {
    return subOffer() === null ? '' : subAssets($scripts);
}

/** Menu: „Poukazy“ → „Poukazy a předplatné“ s podmenu. Vypnuto = položka beze změny. */
function subMenuVouchers($item) {
    if (!subSalesOpen()) return $item;
    $item['label'] = tc('sub.page.menu_parent');
    $item['children'] = [
        ['label' => tc('sub.page.menu_vouchers'), 'route' => '/poukazy'],
        ['label' => tc('sub.page.menu_subscription'), 'route' => '/predplatne'],
    ];
    return $item;
}

/** Pás s odkazem (home / moto / vouchers). Vypnuto = ''. */
function subBannerHtml($where) {
    if (!subSalesOpen()) return '';
    $min = null;
    foreach (subOffer()['plans'] as $p) {
        $m = (float)($p['monthly_price'] ?? 0);
        if ($m > 0 && ($min === null || $m < $min)) $min = $m;
    }
    return '<link rel="stylesheet" href="' . assetUrl('/css/subscription-ui.css') . '">'
        . '<aside class="sub-band" aria-label="' . subE('page.menu_subscription') . '"><p>'
        . subE('page.band_' . $where, ['price' => $min !== null ? subMoney($min) : '']) . '</p>'
        . '<a class="btn btngreen-small" href="' . BASE_URL . '/predplatne">' . subE('page.band_cta') . '</a></aside>';
}

/** Vloží pás před poslední </main> (stránka beze změny, když je prodej vypnutý). */
function subInjectBanner($content, $where) {
    $b = subBannerHtml($where);
    if ($b === '') return $content;
    $p = strrpos($content, '</main>');
    return $p === false ? $content . $b : substr($content, 0, $p) . '<div class="container">' . $b . '</div>' . substr($content, $p);
}
