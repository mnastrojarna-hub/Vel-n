<?php
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
// Hrubá kontrola kompatibility webu s PHP 7.4 (hosting jazykových domén). Spuštění: php motogo-web-php/scripts/php74_scan.php motogo-web-php → musí vypsat „hits: 0“.
$root = $argv[1];
$newFns = array_flip(['str_contains','str_starts_with','str_ends_with','fdiv','get_debug_type','get_resource_id','array_is_list','enum_exists','fsync','fdatasync','array_find','array_find_key','array_any','array_all','json_validate','mb_str_pad','mb_trim','mb_ltrim','mb_rtrim','mb_ucfirst','mb_lcfirst','str_increment','str_decrement','ini_parse_quantity','memory_reset_peak_usage','array_key_first_','iterator_apply_','preg_last_error_msg','libxml_get_external_entity_loader','curl_upkeep','openssl_cipher_key_length','sodium_crypto_stream_xchacha20_xor_ic']);
$badTok = [];
foreach (['T_MATCH','T_NULLSAFE_OBJECT_OPERATOR','T_ATTRIBUTE','T_ENUM','T_READONLY'] as $n) if (defined($n)) $badTok[constant($n)] = $n;
$it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root, FilesystemIterator::SKIP_DOTS));
$polyfilled = [];
$hits = [];
foreach ($it as $f) {
    $p = $f->getPathname();
    if (substr($p, -4) !== '.php' || strpos($p, '/.cache/') !== false) continue;
    $src = file_get_contents($p);
    if (preg_match_all("/function_exists\\('([a-z_0-9]+)'\\)\\)\\s*\\{\\s*function\\s+\\1/", $src, $m)) foreach ($m[1] as $x) $polyfilled[$x] = 1;
    $t = token_get_all($src); $n = count($t);
    for ($i = 0; $i < $n; $i++) {
        $k = $t[$i]; if (!is_array($k)) continue;
        if (isset($badTok[$k[0]])) {
            // "enum"/"readonly"/"match" jako běžný identifikátor (klíč pole apod.) tokenizer nevrací jako T_*, takže je to skutečný výskyt
            $hits[] = [$p, $k[2], $badTok[$k[0]], trim($k[1])];
        }
        if ($k[0] === T_STRING && isset($newFns[strtolower($k[1])])) {
            $j = $i + 1; while ($j < $n && is_array($t[$j]) && $t[$j][0] === T_WHITESPACE) $j++;
            $b = $i - 1; while ($b >= 0 && is_array($t[$b]) && $t[$b][0] === T_WHITESPACE) $b--;
            $prev = $b >= 0 ? (is_array($t[$b]) ? $t[$b][0] : $t[$b]) : null;
            if ($j < $n && $t[$j] === '(' && $prev !== T_FUNCTION && $prev !== T_OBJECT_OPERATOR && $prev !== T_DOUBLE_COLON) $hits[] = [$p, $k[2], 'fn8', strtolower($k[1])];
        }
        // catch bez proměnné: catch (X) {
        if ($k[0] === T_CATCH) {
            $j = $i + 1; $depth = 0; $hasVar = false;
            for (; $j < $n; $j++) { $x = $t[$j]; if ($x === '(') $depth++; elseif ($x === ')') { $depth--; if ($depth === 0) break; } elseif (is_array($x) && $x[0] === T_VARIABLE) $hasVar = true; }
            if (!$hasVar) $hits[] = [$p, $k[2], 'catch-no-var', ''];
        }
        // deklarace funkce: čárka před ")" a union typy / mixed / static návrat
        if ($k[0] === T_FUNCTION || $k[0] === T_FN) {
            $j = $i + 1; while ($j < $n && $t[$j] !== '(') { if ($t[$j] === '{' || $t[$j] === ';') continue 2; $j++; }
            $depth = 0; $last = null; $inDefault = false;
            for (; $j < $n; $j++) { $x = $t[$j];
                if ($x === '(' || $x === '[') $depth++;
                elseif ($x === ')' || $x === ']') { $depth--; if ($depth === 0) { if ($last === ',') $hits[] = [$p, $k[2], 'trailing-comma-params', '']; break; } }
                if ($depth === 1) { if ($x === '=') $inDefault = true; if ($x === ',') $inDefault = false;
                    if ($x === '|' && !$inDefault) $hits[] = [$p, $k[2], 'union-type', ''];
                    if (is_array($x) && $x[0] === T_STRING && strtolower($x[1]) === 'mixed' && !$inDefault) $hits[] = [$p, $k[2], 'mixed-type', '']; }
                if (!(is_array($x) && in_array($x[0], [T_WHITESPACE, T_COMMENT, T_DOC_COMMENT], true))) $last = is_array($x) ? $x[1] : $x;
            }
            // návratový typ
            $j2 = $j + 1; $ret = '';
            for (; $j2 < $n && $j2 < $j + 12; $j2++) { $x = $t[$j2]; if ($x === '{' || $x === ';' || (is_array($x) && $x[0] === T_DOUBLE_ARROW)) break; $ret .= is_array($x) ? $x[1] : $x; }
            if (preg_match('/:\s*(static|mixed|never)\b|:\s*[\\\\\w?]+\s*\|/', $ret)) $hits[] = [$p, $k[2], 'return-type-8', trim($ret)];
        }
    }
}
$out = [];
foreach ($hits as $h) { if ($h[2] === 'fn8' && isset($polyfilled[$h[3]])) continue; $out[] = $h; }
echo "polyfilled: " . implode(', ', array_keys($polyfilled)) . "\n";
echo "hits: " . count($out) . "\n";
foreach ($out as $h) echo str_replace($root . '/', '', $h[0]) . ":{$h[1]} {$h[2]} {$h[3]}\n";
