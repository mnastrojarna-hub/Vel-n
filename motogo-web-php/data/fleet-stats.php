<?php
// ===== MotoGo24 — počty flotily a věta o flotile (majitel 2026-12-21, AI/SEO report) =====
// Jedno číslo všude: motorky = aktivní + v servisu BEZ přívěsného vozíku (is_trailer), značky =
// různé značky těchto motorek (bez ohledu na velikost písmen). Bere se živě z fetchMotos()
// (stejná cache jako katalog), takže věta sedí s katalogem i po přidání motorky ve Velínu.
// Plán na sezónu 2027 (60 motorek, 7 poboček = 6 samoobslužných + 1 obslužná) = rozhodnutí majitele; část věty o plánu se
// zobrazuje jen do MG_FLEET_PLAN_UNTIL (pak zmizí sama, aby na webu nezůstal starý plán).

const MG_FLEET_PLAN_SEASON = 2027;
const MG_FLEET_PLAN_BIKES = 60;
const MG_FLEET_PLAN_BRANCHES = 7;
const MG_FLEET_PLAN_SELF = 6;     // z toho samoobslužných (24/7 s kódy)
const MG_FLEET_PLAN_STAFFED = 1;  // a obslužná (Mezná u Pelhřimova)
const MG_FLEET_PLAN_UNTIL = '2027-10-01';

/** ['bikes' => 23, 'brands' => 16, 'brand_list' => ['Aprilia', …]] ze živých motorek. */
function mgFleetStats($motos) {
    $brands = [];
    $n = 0;
    foreach ((array)$motos as $m) {
        if (!is_array($m) || !empty($m['is_trailer'])) continue;
        $n++;
        $b = trim(preg_replace('/\s+/u', ' ', (string)($m['brand'] ?? '')));
        if ($b === '') continue;
        $k = mb_strtolower($b, 'UTF-8');
        // „HONDA“ vs „Honda“ → hezčí (ne celé velkými), zkratky jako BMW / KTM / JAWA zůstávají
        if (!isset($brands[$k]) || ($brands[$k] === mb_strtoupper($brands[$k], 'UTF-8') && $b !== mb_strtoupper($b, 'UTF-8'))) $brands[$k] = $b;
    }
    $list = array_values($brands);
    sort($list, SORT_FLAG_CASE | SORT_STRING);
    return ['bikes' => $n, 'brands' => count($list), 'brand_list' => $list];
}

/** Platí ještě věta o plánu na sezónu? */
function mgFleetPlanActive() {
    return date('Y-m-d') < MG_FLEET_PLAN_UNTIL;
}

/** Tvar slova podle čísla (cs/pl/uk: 1 / 2–4 / 5+). */
function mgFleetPlural($n, $forms, $lang) {
    $n = (int)$n;
    if (!in_array($lang, ['cs', 'pl', 'uk'], true)) return $n === 1 ? $forms[0] : $forms[2];
    if ($n === 1) return $forms[0];
    if ($n >= 2 && $n <= 4) return $forms[1];
    if ($lang !== 'cs' && $n > 20 && $n % 10 >= 2 && $n % 10 <= 4 && ($n % 100 < 12 || $n % 100 > 14)) return $forms[1];
    return $forms[2];
}

/** Věta o flotile v jazyce stránky („Už teď půjčujeme 23 motorek od 16 značek …“). Prázdná bez motorek. */
function mgFleetClaim($motos, $lang = null) {
    if ($lang === null) $lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
    $s = mgFleetStats($motos);
    if ($s['bikes'] < 1) return '';
    $W = [
        'cs' => [['motorku', 'motorky', 'motorek'], ['značky', 'značek', 'značek'], 'Už teď půjčujeme {n} {bikes} od {b} {brands}', ' a na sezónu {y} chystáme {pb} motorek na {pbr} pobočkách po celém Česku ({ps} samoobslužných, {pst} obslužná)', ' – bez kauce, s neomezenými km a výbavou v ceně.'],
        'en' => [['motorcycle', 'motorcycles', 'motorcycles'], ['brand', 'brands', 'brands'], 'We already rent out {n} {bikes} from {b} {brands}', ', and for the {y} season we are preparing {pb} bikes at {pbr} branches across Czechia ({ps} self-service, {pst} staffed)', ' – no deposit, unlimited km and riding gear included.'],
        'de' => [['Motorrad', 'Motorräder', 'Motorräder'], ['Marke', 'Marken', 'Marken'], 'Schon jetzt vermieten wir {n} {bikes} von {b} {brands}', ', und für die Saison {y} bereiten wir {pb} Motorräder an {pbr} Standorten in ganz Tschechien vor ({ps} Self-Service, {pst} mit Personal)', ' – ohne Kaution, mit unbegrenzten Kilometern und Ausrüstung inklusive.'],
        'pl' => [['motocykl', 'motocykle', 'motocykli'], ['marki', 'marek', 'marek'], 'Już teraz wypożyczamy {n} {bikes} {b} {brands}', ', a na sezon {y} przygotowujemy {pb} motocykli w {pbr} oddziałach w całych Czechach ({ps} samoobsługowych, {pst} z obsługą)', ' – bez kaucji, z nielimitowanym przebiegiem i wyposażeniem w cenie.'],
        'es' => [['moto', 'motos', 'motos'], ['marca', 'marcas', 'marcas'], 'Ya alquilamos {n} {bikes} de {b} {brands}', ' y para la temporada {y} preparamos {pb} motos en {pbr} sucursales por toda Chequia ({ps} de autoservicio, {pst} con personal)', ': sin fianza, con kilómetros ilimitados y equipo incluido.'],
        'fr' => [['moto', 'motos', 'motos'], ['marque', 'marques', 'marques'], 'Nous louons déjà {n} {bikes} de {b} {brands}', ' et, pour la saison {y}, nous préparons {pb} motos dans {pbr} agences partout en Tchéquie ({ps} en libre-service, {pst} avec personnel)', ' – sans caution, kilométrage illimité et équipement inclus.'],
        'nl' => [['motor', 'motoren', 'motoren'], ['merk', 'merken', 'merken'], 'We verhuren nu al {n} {bikes} van {b} {brands}', ' en voor het seizoen {y} bereiden we {pb} motoren op {pbr} vestigingen in heel Tsjechië voor ({ps} selfservice, {pst} met personeel)', ' – zonder borg, onbeperkt kilometers en uitrusting inbegrepen.'],
        'uk' => [['мотоцикл', 'мотоцикли', 'мотоциклів'], ['марки', 'марок', 'марок'], 'Уже зараз ми здаємо в оренду {n} {bikes} {b} {brands}', ', а на сезон {y} готуємо {pb} мотоциклів на {pbr} філіях по всій Чехії ({ps} самообслуговування, {pst} з персоналом)', ' – без застави, з необмеженим пробігом і спорядженням у ціні.'],
    ];
    $w = $W[$lang] ?? $W['en'];
    $txt = strtr($w[2], ['{n}' => $s['bikes'], '{bikes}' => mgFleetPlural($s['bikes'], $w[0], $lang), '{b}' => $s['brands'], '{brands}' => mgFleetPlural($s['brands'], $w[1], $lang)]);
    if (mgFleetPlanActive()) $txt .= strtr($w[3], ['{y}' => MG_FLEET_PLAN_SEASON, '{pb}' => MG_FLEET_PLAN_BIKES, '{pbr}' => MG_FLEET_PLAN_BRANCHES, '{ps}' => MG_FLEET_PLAN_SELF, '{pst}' => MG_FLEET_PLAN_STAFFED]);
    return $txt . $w[4];
}

/** Jednotný popis firmy pro AI a katalogy (SEO/AI report 2026-12-21) s živými počty; cs / en (jinak en). */
function mgCompanyBlurb($motos, $lang = 'cs') {
    $s = mgFleetStats($motos);
    $n = $s['bikes']; $b = $s['brands'];
    if ($lang === 'cs') {
        $t = 'MotoGo24 je motopůjčovna pro celé Česko. Půjčuje ' . $n . ' ' . mgFleetPlural($n, ['motorku', 'motorky', 'motorek'], 'cs')
            . ' od ' . $b . ' ' . mgFleetPlural($b, ['značky', 'značek', 'značek'], 'cs')
            . ' bez kauce, s neomezenými kilometry a výbavou řidiče v ceně. Pobočky má v Mezné u Pelhřimova a ve Velkých Němčicích u Brna, motorku doveze kamkoli v ČR.';
        if (mgFleetPlanActive()) $t .= ' Na sezónu ' . MG_FLEET_PLAN_SEASON . ' chystá ' . MG_FLEET_PLAN_BIKES . ' motorek na ' . MG_FLEET_PLAN_BRANCHES . ' pobočkách po celém Česku (' . MG_FLEET_PLAN_SELF . ' samoobslužných 24/7, ' . MG_FLEET_PLAN_STAFFED . ' obslužná).';
        return $t;
    }
    $t = 'MotoGo24 is a motorcycle rental for the whole of Czechia. It rents out ' . $n . ' motorcycles from ' . $b
        . ' brands with no deposit, unlimited kilometres and riding gear included. Branches in Mezná near Pelhřimov and Velké Němčice near Brno; delivery anywhere in Czechia.';
    if (mgFleetPlanActive()) $t .= ' For the ' . MG_FLEET_PLAN_SEASON . ' season it is preparing ' . MG_FLEET_PLAN_BIKES . ' bikes at ' . MG_FLEET_PLAN_BRANCHES . ' branches across Czechia (' . MG_FLEET_PLAN_SELF . ' self-service 24/7, ' . MG_FLEET_PLAN_STAFFED . ' staffed).';
    return $t;
}
