<?php
/**
 * MotoGo24 Předplatné — důkaz úplnosti hlášek (majitel 2026-12-17: srozumitelná hláška ve 100 % případů).
 * Projde SQL migrace předplatného a zdroje edge funkcí, vypíše každý kód odmítnutí, který server umí vrátit,
 * a ověří, že ho web přeloží na větu (vlastní text sub.ui.e_<kód>, nebo alias v js/subscription-core.js)
 * ve všech 8 jazycích. Chybějící kód = návratový kód 1. Spuštění z kořene repa nebo odkudkoli:
 *   php motogo-web-php/scripts/sub_codes_check.php
 * Neznámý (budoucí) kód dostane na webu větu sub.ui.e_unknown s kontaktem — i ta se tu hlídá.
 */
$web = dirname(__DIR__);
$repo = dirname($web);
$langs = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'];
// klíče JSON, které vzor zachytí, ale nejsou kódy odmítnutí
$notCodes = ['params', 'code', 'by', 'reason'];

$codes = [];
$add = function ($c, $src) use (&$codes, $notCodes) { if (!in_array($c, $notCodes, true)) $codes[$c][$src] = 1; };
foreach (glob($repo . '/supabase/migrations/20261215a*.sql') ?: [] as $f) {
    $s = file_get_contents($f);
    preg_match_all("/'(?:error|code)'\\s*,\\s*'([a-z_0-9]+)'/", $s, $m);
    foreach ($m[1] as $c) $add($c, 'sql');
    // výjimky pojistek (RAISE EXCEPTION '<kód>') a kódy skládané přes proměnnou (v_err := '<kód>')
    preg_match_all("/RAISE EXCEPTION '([a-z_0-9]+)'|v_(?:err|code|error) := '([a-z_0-9]+)'/", $s, $m);
    foreach (array_filter(array_merge($m[1], $m[2])) as $c) $add($c, 'sql');
}
$edge = array_merge(glob($repo . '/supabase/functions/subscription-checkout/*.ts') ?: [], glob($repo . '/supabase/functions/process-payment/sub*.ts') ?: []);
foreach ($edge as $f) {
    $s = file_get_contents($f);
    preg_match_all("/(?:error|code):\\s*'([a-z_0-9]+)'/", $s, $m);
    foreach ($m[1] as $c) $add($c, 'edge');
    preg_match_all("/return '([a-z_0-9]+)'/", $s, $m);
    foreach ($m[1] as $c) $add($c, 'edge');
}
// kódy, které skládá web sám (spojení, časový limit, vlastní stavy)
foreach (['network', 'server', 'auth_required', 'unavailable', 'stale', 'unknown', 'one_at_time', 'pay', 'switch_wrong_status',
    'rebind_wrong_status', 'rebind_unavailable', 'upgrade_not_charged'] as $c) $add($c, 'web');
// volitelný seznam od agenta SQL (jeden kód na řádek / oddělené mezerou)
foreach (glob($repo . '/.claude/plan-krypto-predplatne/*kody*.txt') ?: [] as $f) {
    foreach (preg_split('/[\s,]+/', file_get_contents($f)) as $c) if (preg_match('/^[a-z_0-9]+$/', $c)) $add($c, 'list');
}

$core = file_get_contents($web . '/js/subscription-core.js');
$alias = [];
if (preg_match('/var ALIAS = \{\};(.*?)\]\.forEach/s', $core, $blk)) {
    preg_match_all("/\\['([a-z_]+)',\\s*'([a-z_ 0-9]+)'\\]/", $blk[1], $m, PREG_SET_ORDER);
    foreach ($m as $a) foreach (explode(' ', $a[2]) as $k) $alias[$k] = $a[1];
}
$T = [];
foreach ($langs as $l) {
    $T[$l] = [];
    foreach (glob($web . '/lang/subscription/' . $l . '/*.php') ?: [] as $f) $T[$l] = array_merge($T[$l], require $f);
}
ksort($codes);
$bad = 0; $own = 0; $ali = 0;
foreach ($codes as $c => $src) {
    $t = isset($alias[$c]) ? $alias[$c] : $c;
    $key = 'sub.ui.e_' . $t;
    $miss = [];
    foreach ($langs as $l) if (!isset($T[$l][$key]) || trim((string)$T[$l][$key]) === '') $miss[] = $l;
    if ($miss) { $bad++; echo 'CHYBI ' . str_pad($c, 32) . ' (' . implode(',', array_keys($src)) . ') text ' . $key . ' v: ' . implode(',', $miss) . "\n"; }
    elseif (isset($alias[$c])) $ali++; else $own++;
    if (in_array('-v', $argv, true) && !$miss) echo 'OK    ' . str_pad($c, 32) . (isset($alias[$c]) ? '-> ' . $t : '') . "\n";
}
foreach ($langs as $l) {
    $u = isset($T[$l]['sub.ui.e_unknown']) ? $T[$l]['sub.ui.e_unknown'] : '';
    if (strpos($u, '{email}') === false || strpos($u, '{phone}') === false) { $bad++; echo "CHYBI e_unknown s kontaktem v: $l\n"; }
}
echo 'kodu: ' . count($codes) . ', vlastni text: ' . $own . ', alias: ' . $ali . ', bez textu: ' . $bad . ', jazyku: ' . count($langs) . "\n";
exit($bad ? 1 : 0);
