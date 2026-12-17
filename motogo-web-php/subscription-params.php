<?php
// MotoGo24 Předplatné — čísla a věty skládané z nabídky get_subscription_offer (2026-12-17, požadavek majitele:
// co se změní ve Velínu — ceny, pobočky tarifu, sazba za km, počet nadcházejících rezervací, storno lhůta,
// přistavení ze samoobslužné pobočky, upomínky obnovení… — se na webu ukáže samo, žádné číslo z Velínu není v textu
// natvrdo). Chybí-li klíč v nabídce (starší SQL), platí dnešní výchozí hodnota serveru. Načítá subscription.php.

/** Kategorie množného čísla: 1 / 2 (cs 2–4; pl, uk i 22–24 …) / 5 (ostatní). Stejná pravidla má S.plural v JS. */
function subPluralCat($n, $lang = null) {
    if ($lang === null) $lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
    $n = abs((int)$n);
    $m10 = $n % 10;
    $m100 = $n % 100;
    if ($lang === 'cs') return $n === 1 ? 1 : (($n >= 2 && $n <= 4) ? 2 : 5);
    if ($lang === 'pl') return $n === 1 ? 1 : (($m10 >= 2 && $m10 <= 4 && ($m100 < 12 || $m100 > 14)) ? 2 : 5);
    if ($lang === 'uk') {
        if ($m10 === 1 && $m100 !== 11) return 1;
        return ($m10 >= 2 && $m10 <= 4 && ($m100 < 12 || $m100 > 14)) ? 2 : 5;
    }
    if ($lang === 'fr') return $n <= 1 ? 1 : 5;
    return $n === 1 ? 1 : 5;
}

/** Číslo se slovem ve správném tvaru z klíčů page.{base}1 / 2 / 5 (např. subPlural('page.fu', 3)). */
function subPlural($base, $n) {
    return subT($base . subPluralCat($n), ['n' => (int)$n]);
}

/** „2 dny“ / „5 dní“ (page.d1 / d2 / d5). */
function subDaysLabel($n) {
    return subPlural('page.d', (int)$n);
}

/** Výčet „A, B a C“ (spojka page.j_and / page.j_or podle jazyka). */
function subJoin($items, $conj = 'and') {
    $items = array_values(array_filter(array_map('strval', (array)$items), 'strlen'));
    if (count($items) < 2) return $items ? $items[0] : '';
    $last = array_pop($items);
    return implode(', ', $items) . subT('page.j_' . $conj) . $last;
}

function subUcfirst($s) {
    $s = (string)$s;
    if ($s === '' || !function_exists('mb_substr')) return ucfirst($s);
    return mb_strtoupper(mb_substr($s, 0, 1, 'UTF-8'), 'UTF-8') . mb_substr($s, 1, null, 'UTF-8');
}

/** Číslo z nabídky, nebo výchozí hodnota (klíč chybí / není číslo). */
function subNum($offer, $key, $def) {
    return isset($offer[$key]) && is_numeric($offer[$key]) ? (int)$offer[$key] : $def;
}

/** Všechny zástupné hodnoty textů stránky /predplatne (úvod, tarify, srovnání, „Co je dobré vědět“, FAQ, SEO). */
function subOfferParams($offer) {
    static $memo = [];
    $plans = array_values((array)($offer['plans'] ?? []));
    $mk = md5(json_encode($offer));
    if (isset($memo[$mk])) return $memo[$mk];
    $names = $selfPl = $allPl = $rates = $ratesNamed = $fut = $base = [];
    foreach ($plans as $p) {
        $nm = subPlanName($p);
        $names[] = $nm;
        if (!empty($p['staffed_branches'])) $allPl[] = $nm; else $selfPl[] = $nm;
        $rates[] = subMoney($p['delivery_km_rate'] ?? 0);
        $ratesNamed[] = $nm . ' ' . subMoney($p['delivery_km_rate'] ?? 0);
        $fut[$nm] = (int)($p['max_future_bookings'] ?? 3);
        $bf = $p['delivery_base_fee'] ?? null;
        $base[$nm] = is_numeric($bf) ? (float)$bf : null;
    }
    $months = subNum($offer, 'period_months', 12);
    $wd = subNum($offer, 'withdrawal_days', 14);
    // nadcházející rezervace najednou: stejný počet ve všech tarifech = jedno číslo, jinak po tarifech
    $futVals = array_unique(array_values($fut));
    $futList = [];
    foreach ($fut as $nm => $n) $futList[] = $nm . ' ' . $n;
    if (count($futVals) <= 1) {
        $fn = subPlural('page.fu', $futVals ? reset($futVals) : 3);
        $future = subT('page.future_same', ['n' => $fn]);
        $futureS = subT('page.future_s_same', ['n' => $fn]);
    } else {
        $future = subT('page.future_diff', ['list' => implode(', ', $futList)]);
        $futureS = subT('page.future_s_diff', ['list' => implode(', ', $futList)]);
    }
    // základní poplatek přistavení: null = jako u běžné rezervace
    $bVals = array_unique(array_map(function ($v) { return $v === null ? 'r' : (string)$v; }, array_values($base)));
    if (!$base || (count($bVals) === 1 && reset($bVals) === 'r')) {
        $baseTxt = subT('page.base_regular');
    } elseif (count($bVals) === 1) {
        $baseTxt = subT('page.base_fixed', ['price' => subMoney(reset($base))]);
    } else {
        $bl = [];
        foreach ($base as $nm => $v) $bl[] = $nm . ' ' . ($v === null ? subT('page.base_regular_short') : subMoney($v));
        $baseTxt = subT('page.base_plans', ['list' => implode(', ', $bl)]);
    }
    // které tarify smí na pobočky s obsluhou
    if (!$allPl) $brRule = subT('page.br_rule_self');
    elseif (!$selfPl) $brRule = subT('page.br_rule_all');
    else $brRule = subT('page.br_rule_split', ['self_plans' => subJoin($selfPl), 'all_plans' => subJoin($allPl)]);
    // upomínky před obnovením (dny předem, např. [30, 7])
    $nd = [];
    foreach ((array)($offer['renewal_notice_days'] ?? [30, 7]) as $d) if (is_numeric($d) && (int)$d > 0) $nd[] = (int)$d;
    rsort($nd);
    $notice = '';
    if ($nd) {
        $last = array_pop($nd);
        $notice = subT('page.notice_part', ['days' => subJoin(array_merge($nd, [subDaysLabel($last)]))]);
    }
    $selfDelivery = !empty($offer['self_service_delivery']);
    $czOnly = !array_key_exists('cz_only', (array)$offer) || !empty($offer['cz_only']);
    return $memo[$mk] = [
        'months' => $months, 'withdraw' => $wd, 'first' => $wd + 1,
        'km40' => subMoney(SUB_REGULAR_KM_RATE), 'rates' => implode(' / ', $rates), 'rates_named' => implode(', ', $ratesNamed),
        'plans_n' => subPlural('page.np', count($plans)), 'plans_or' => subJoin($names, 'or'), 'plans_and' => subJoin($names),
        'future' => $future, 'future_s' => $futureS,
        'hours' => subPlural('page.h', subNum($offer, 'late_cancel_hours', 48)),
        'grace' => subPlural('page.ad', subNum($offer, 'switch_grace_days', 3)),
        'notice' => $notice, 'br_rule' => $brRule,
        'base' => $baseTxt, 'base_cap' => subUcfirst($baseTxt),
        'self_part' => subT($selfDelivery ? 'page.dlv_self_part' : 'page.dlv_staffed_part'),
        'cz_part' => $czOnly ? subT('page.dlv_cz_part') : '',
        'self_delivery' => $selfDelivery,
    ];
}

/** Zástupné hodnoty popisu „Který tarif je pro mě?“ jednoho tarifu. */
function subPlanParams($p) {
    return ['days' => subDaysLabel($p['max_rental_days'] ?? 1), 'pause' => subDaysLabel($p['pause_days'] ?? 0),
        'branches' => subT(!empty($p['staffed_branches']) ? 'page.which_br_all' : 'page.which_br_self'),
        'future' => subPlural('page.fu', (int)($p['max_future_bookings'] ?? 3)), 'plan' => subPlanName($p)];
}

/** Dosadí {…} do hotového textu (popisy tarifu z Velínu i ze souboru jazyka). */
function subFill($s, $params) {
    foreach ((array)$params as $k => $v) $s = str_replace('{' . $k . '}', (string)$v, (string)$s);
    return $s;
}
