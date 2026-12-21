<?php
// ===== MotoGo24 — Interaktivní mapa poboček v Česku (přehled /pobocky) =====
// Pobočky bere ŽIVĚ z DB (`branches`, jen otevřené, s GPS) — každá nová pobočka
// založená ve Velínu se na mapě objeví sama. Hodnocení = Google souhrn pobočky
// z data/reviews.php; pobočka s méně než 8 recenzemi = „Nově otevřená“ (BRM_MIN_REVIEWS).
// Odkazy: detail /pobocky/<slug> (data/pobocky.php), SEO stránka pobočky (jen česky,
// data/seo-pobocky.php), rezervace s předvybranou pobočkou, navigace Google Maps.
// Mapa = Leaflet 1.9.4 z vlastního serveru (js/vendor/leaflet-1.9.4) + dlaždice Mapy.com
// (od 2026-12-21, dřív OpenStreetMap); načítá se až při doscrollování (js/branch-map.js).
// Bez JS zůstane seznam poboček (SEO + přístupnost). Stejná mapa s přiblížením na jednu
// pobočku je i na SEO stránkách poboček (pages/seo-pobocka.php, $opt['focus']).

require_once __DIR__ . '/reviews.php';
require_once __DIR__ . '/pobocky.php';
require_once __DIR__ . '/seo-pobocky.php';

// Hvězdičky a počet recenzí na mapě až od tohoto počtu Google recenzí (rozhodnutí majitele
// 2026-12-21); méně = štítek „Nově otevřená“.
const BRM_MIN_REVIEWS = 8;

// Veřejný klíč Mapy.com (dlaždice) — stejný, jaký už web používá v rezervaci
// (js/pages-rezervace-pricing.js MG.MAPY_CZ_KEY); klíč je omezený na domény webu.
const BRM_MAPY_KEY = 'whg1ilj203oYhmsqkBHVtUqpk-tYr0E-HFTx4lGdue0';

/** Texty mapy v jazyce stránky. */
function brMapTexts($lang) {
    $T = [
        'cs' => ['title' => 'Mapa poboček MotoGo24 v Česku', 'intro' => 'Všechny pobočky naší motopůjčovny na jedné mapě. Přibliž si mapu, najdi nejbližší pobočku a rovnou si na ní rezervuj motorku. Další pobočky po Česku připravujeme.',
            'new' => 'Nově otevřená', 'staffed' => 'Obslužná pobočka · osobní předání nonstop', 'self' => 'Samoobslužná pobočka · 24/7 s kódy',
            'detail' => 'Detail pobočky', 'book' => 'Rezervovat zde', 'nav' => 'Navigovat', 'seo' => 'Okolí pobočky', 'nearest' => 'Najít nejbližší pobočku',
            'search' => 'Hledat pobočku nebo město', 'away' => '{km} km od tebe', 'geo_err' => 'Polohu se nepodařilo zjistit. Vyber pobočku na mapě.',
            'google' => 'na Google', 'map_label' => 'Interaktivní mapa poboček MotoGo24', 'none' => 'Žádná pobočka neodpovídá hledání.',
            'focus_title' => 'Pobočka na mapě', 'focus_intro' => 'Pobočku {name} najdeš na adrese {addr}. Přibliž si mapu, naplánuj cestu a rovnou si tu rezervuj motorku. Na mapě vidíš i naše další pobočky.'],
        'en' => ['title' => 'Map of MotoGo24 branches in Czechia', 'intro' => 'All branches of our motorcycle rental on one map. Zoom in, find the nearest branch and book a bike there right away. More branches across Czechia are on the way.',
            'new' => 'Newly opened', 'staffed' => 'Staffed branch · personal handover nonstop', 'self' => 'Self-service branch · 24/7 with access codes',
            'detail' => 'Branch details', 'book' => 'Book here', 'nav' => 'Directions', 'seo' => 'About the area', 'nearest' => 'Find the nearest branch',
            'search' => 'Search branch or town', 'away' => '{km} km from you', 'geo_err' => 'We could not get your location. Pick a branch on the map.',
            'google' => 'on Google', 'map_label' => 'Interactive map of MotoGo24 branches', 'none' => 'No branch matches your search.',
            'focus_title' => 'The branch on the map', 'focus_intro' => 'You will find the {name} branch at {addr}. Zoom in, plan your trip and book a bike here right away. Our other branches are on the map too.'],
        'de' => ['title' => 'Karte der MotoGo24-Filialen in Tschechien', 'intro' => 'Alle Filialen unserer Motorradvermietung auf einer Karte. Hineinzoomen, die nächste Filiale finden und dort direkt ein Motorrad buchen. Weitere Filialen in Tschechien sind in Vorbereitung.',
            'new' => 'Neu eröffnet', 'staffed' => 'Filiale mit Personal · persönliche Übergabe rund um die Uhr', 'self' => 'Self-Service-Filiale · 24/7 mit Zugangscodes',
            'detail' => 'Filialdetails', 'book' => 'Hier buchen', 'nav' => 'Route', 'seo' => 'Die Umgebung', 'nearest' => 'Nächste Filiale finden',
            'search' => 'Filiale oder Ort suchen', 'away' => '{km} km von dir', 'geo_err' => 'Standort nicht verfügbar. Wähle eine Filiale auf der Karte.',
            'google' => 'auf Google', 'map_label' => 'Interaktive Karte der MotoGo24-Filialen', 'none' => 'Keine Filiale entspricht der Suche.'],
        'es' => ['title' => 'Mapa de sucursales de MotoGo24 en Chequia', 'intro' => 'Todas las sucursales de nuestro alquiler de motos en un mapa. Acerca el mapa, encuentra la sucursal más cercana y reserva allí tu moto. Preparamos más sucursales por toda Chequia.',
            'new' => 'Recién abierta', 'staffed' => 'Sucursal con personal · entrega en persona 24 h', 'self' => 'Sucursal de autoservicio · 24/7 con códigos',
            'detail' => 'Detalle de la sucursal', 'book' => 'Reservar aquí', 'nav' => 'Cómo llegar', 'seo' => 'Alrededores', 'nearest' => 'Buscar la sucursal más cercana',
            'search' => 'Buscar sucursal o ciudad', 'away' => 'a {km} km de ti', 'geo_err' => 'No pudimos obtener tu ubicación. Elige una sucursal en el mapa.',
            'google' => 'en Google', 'map_label' => 'Mapa interactivo de sucursales de MotoGo24', 'none' => 'Ninguna sucursal coincide con la búsqueda.'],
        'fr' => ['title' => 'Carte des agences MotoGo24 en Tchéquie', 'intro' => 'Toutes les agences de notre location de motos sur une seule carte. Zoomez, trouvez l’agence la plus proche et réservez-y votre moto. D’autres agences arrivent partout en Tchéquie.',
            'new' => 'Nouvelle agence', 'staffed' => 'Agence avec personnel · remise en main propre 24 h/24', 'self' => 'Agence en libre-service · 24/7 avec codes',
            'detail' => 'Détail de l’agence', 'book' => 'Réserver ici', 'nav' => 'Itinéraire', 'seo' => 'Les environs', 'nearest' => 'Trouver l’agence la plus proche',
            'search' => 'Chercher une agence ou une ville', 'away' => 'à {km} km de vous', 'geo_err' => 'Position introuvable. Choisissez une agence sur la carte.',
            'google' => 'sur Google', 'map_label' => 'Carte interactive des agences MotoGo24', 'none' => 'Aucune agence ne correspond.'],
        'nl' => ['title' => 'Kaart van MotoGo24-vestigingen in Tsjechië', 'intro' => 'Alle vestigingen van onze motorverhuur op één kaart. Zoom in, vind de dichtstbijzijnde vestiging en boek daar meteen een motor. Er komen meer vestigingen in Tsjechië.',
            'new' => 'Nieuw geopend', 'staffed' => 'Vestiging met personeel · persoonlijke overdracht 24/7', 'self' => 'Selfservicevestiging · 24/7 met codes',
            'detail' => 'Vestiging bekijken', 'book' => 'Hier boeken', 'nav' => 'Route', 'seo' => 'De omgeving', 'nearest' => 'Dichtstbijzijnde vestiging zoeken',
            'search' => 'Zoek vestiging of plaats', 'away' => '{km} km van je', 'geo_err' => 'Locatie niet beschikbaar. Kies een vestiging op de kaart.',
            'google' => 'op Google', 'map_label' => 'Interactieve kaart van MotoGo24-vestigingen', 'none' => 'Geen vestiging gevonden.'],
        'pl' => ['title' => 'Mapa oddziałów MotoGo24 w Czechach', 'intro' => 'Wszystkie oddziały naszej wypożyczalni motocykli na jednej mapie. Przybliż mapę, znajdź najbliższy oddział i od razu zarezerwuj motocykl. Kolejne oddziały w Czechach są w przygotowaniu.',
            'new' => 'Nowo otwarty', 'staffed' => 'Oddział z obsługą · osobiste przekazanie całą dobę', 'self' => 'Oddział samoobsługowy · 24/7 z kodami',
            'detail' => 'Szczegóły oddziału', 'book' => 'Zarezerwuj tutaj', 'nav' => 'Nawiguj', 'seo' => 'Okolica', 'nearest' => 'Znajdź najbliższy oddział',
            'search' => 'Szukaj oddziału lub miasta', 'away' => '{km} km od ciebie', 'geo_err' => 'Nie udało się ustalić lokalizacji. Wybierz oddział na mapie.',
            'google' => 'w Google', 'map_label' => 'Interaktywna mapa oddziałów MotoGo24', 'none' => 'Żaden oddział nie pasuje do wyszukiwania.'],
        'uk' => ['title' => 'Мапа філій MotoGo24 у Чехії', 'intro' => 'Усі філії нашого прокату мотоциклів на одній мапі. Наблизь мапу, знайди найближчу філію й одразу забронюй там мотоцикл. Нові філії по всій Чехії вже готуємо.',
            'new' => 'Нова філія', 'staffed' => 'Філія з персоналом · особиста передача цілодобово', 'self' => 'Філія самообслуговування · 24/7 з кодами',
            'detail' => 'Деталі філії', 'book' => 'Забронювати тут', 'nav' => 'Маршрут', 'seo' => 'Околиці', 'nearest' => 'Знайти найближчу філію',
            'search' => 'Шукати філію або місто', 'away' => '{km} км від тебе', 'geo_err' => 'Не вдалося визначити місце. Обери філію на мапі.',
            'google' => 'у Google', 'map_label' => 'Інтерактивна мапа філій MotoGo24', 'none' => 'Жодна філія не відповідає пошуку.'],
    ];
    return $T[$lang] ?? $T['en'];
}

/** „55 recenzí“ ve správném tvaru jazyka. */
function brMapReviews($n, $lang) {
    $n = (int)$n;
    $f = ['cs' => ['recenze', 'recenze', 'recenzí'], 'pl' => ['opinia', 'opinie', 'opinii'], 'uk' => ['відгук', 'відгуки', 'відгуків'],
        'en' => ['review', 'reviews', 'reviews'], 'de' => ['Bewertung', 'Bewertungen', 'Bewertungen'], 'es' => ['reseña', 'reseñas', 'reseñas'],
        'fr' => ['avis', 'avis', 'avis'], 'nl' => ['review', 'reviews', 'reviews']];
    $w = $f[$lang] ?? $f['en'];
    $i = $n === 1 ? 0 : (($n >= 2 && $n <= 4) ? 1 : 2);
    if (in_array($lang, ['pl', 'uk'], true) && $n > 20 && $n % 10 >= 2 && $n % 10 <= 4 && ($n % 100 < 12 || $n % 100 > 14)) $i = 1;
    return $n . ' ' . $w[$i];
}

/** Pobočky pro mapu: [id, name, addr, lat, lng, self, rating, count, detail, book, seo, nav]. */
function brMapBranches($sb, $lang) {
    $known = [];
    foreach (pobockyDefaults()['branches'] as $i => $b) $known[strtolower($b['branch_id'])] = ['slug' => $b['slug'], 'i' => $i];
    $seo = [];
    foreach (seoPobockyPages() as $p) $seo[$p['branch']] = $p['path'];
    $agg = []; $maps = [];
    foreach (lpReviewsData()['aggregates'] ?? [] as $a) {
        if (($a['source'] ?? '') === 'google' && !empty($a['branch']) && !empty($a['url'])) $maps[$a['branch']] = $a['url'];
        if (($a['source'] ?? '') === 'google' && !empty($a['branch']) && (int)($a['count'] ?? 0) >= BRM_MIN_REVIEWS) $agg[$a['branch']] = $a;
    }
    $out = [];
    foreach ((array)$sb->fetchBranches() as $r) {
        $lat = (float)($r['gps_lat'] ?? 0); $lng = (float)($r['gps_lng'] ?? 0);
        if (!$lat || !$lng) continue;
        $id = strtolower((string)($r['id'] ?? ''));
        $k = $known[$id] ?? null;
        $slug = $k['slug'] ?? '';
        $name = $slug ? lpReviewBranchName($slug, $lang) : '';
        if ($name === '') $name = trim(preg_replace('/^MotoGo24\s*/iu', '', (string)($r['name'] ?? '')));
        $addr = trim((string)($r['address'] ?? '') . ', ' . trim((string)($r['zip'] ?? '') . ' ' . preg_replace('/^Brno - /u', '', (string)($r['city'] ?? ''))), ', ');
        $a = $slug ? ($agg[$slug] ?? null) : null;
        $out[] = [
            'id' => $id, 'slug' => $slug, 'name' => $name, 'addr' => $addr, 'lat' => $lat, 'lng' => $lng,
            'self' => ($r['type'] ?? '') === 'samoobslužná',
            'rating' => $a ? (float)$a['rating'] : null, 'count' => $a ? (int)$a['count'] : 0, 'url' => $slug ? ($maps[$slug] ?? '') : '',
            'detail' => $slug ? i18nLocalizePath('/pobocky/' . $slug) : '',
            'book' => i18nLocalizePath('/rezervace') . '?pobocka=' . rawurlencode($id),
            'seo' => ($lang === 'cs' && $k !== null && isset($seo[$k['i']])) ? $seo[$k['i']] : '',
            'nav' => 'https://www.google.com/maps/dir/?api=1&destination=' . $lat . ',' . $lng,
        ];
    }
    return $out;
}

/** Ikony mapy (inline SVG, barva = currentColor). */
function brMapIcon($n) {
    $p = [
        'pin' => '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
        'user' => '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.2-3.6 4-5.5 7-5.5s5.8 1.9 7 5.5"/>',
        'kiosk' => '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 11h6M12 17h.01"/>',
        'spark' => '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
        'nav' => '<path d="M3 11 21 3l-8 18-2-8-8-2z"/>',
        'locate' => '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/>',
    ];
    return '<svg class="brm-svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' . ($p[$n] ?? '') . '</svg>';
}

/**
 * HTML sekce s mapou + seznamem (seznam funguje i bez JS).
 * $opt: focus = id pobočky (mapa začne přiblížená na ni, bublina otevřená — SEO stránky poboček),
 *       container = false (sekce je už uvnitř .container), title / intro = vlastní nadpis a úvod.
 */
function renderBranchMap($sb, $opt = []) {
    $lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
    $T = brMapTexts($lang);
    $B = brMapBranches($sb, $lang);
    if (!$B) return '';
    $focus = -1;
    foreach ($B as $i => $b) if (!empty($opt['focus']) && $b['id'] === strtolower((string)$opt['focus'])) $focus = $i;
    $order = array_keys($B);
    if ($focus >= 0) $order = array_merge([$focus], array_values(array_diff($order, [$focus])));
    $dec = $lang === 'en' ? '.' : ',';
    $items = '';
    foreach ($order as $i) {
        $b = $B[$i];
        $new = $b['rating'] === null;
        $rate = '';
        if (!$new) {
            $cnt = he(brMapReviews($b['count'], $lang) . ' ' . $T['google']);
            $rate = '<span class="brm-rate"><b class="brm-score">' . he(number_format($b['rating'], 1, $dec, '')) . '</b>'
                . '<span class="brm-stars" aria-hidden="true" style="--r:' . round(min(5, max(0, $b['rating'])) * 20) . '%">★★★★★<i>★★★★★</i></span>'
                . ($b['url'] ? '<a class="brm-cnt" href="' . he($b['url']) . '" target="_blank" rel="noopener">' . $cnt . '</a>' : '<span class="brm-cnt">' . $cnt . '</span>') . '</span>';
        }
        $links = '<a class="brm-book" href="' . he(BASE_URL . $b['book']) . '">' . he($T['book']) . '</a>'
            . ($b['detail'] ? '<a href="' . he(BASE_URL . $b['detail']) . '">' . he($T['detail']) . '</a>' : '')
            . ($b['seo'] ? '<a href="' . he(BASE_URL . $b['seo']) . '">' . he($T['seo']) . '</a>' : '')
            . '<a href="' . he($b['nav']) . '" target="_blank" rel="noopener">' . brMapIcon('nav') . he($T['nav']) . '</a>';
        $items .= '<li class="brm-item' . ($i === $focus ? ' is-active' : '') . ($b['self'] ? ' brm-item--self' : '') . '" data-i="' . $i . '">'
            . '<span class="brm-head"><span class="brm-ico">' . brMapIcon('pin') . '</span><button type="button" class="brm-name">' . he($b['name']) . '</button>'
            . ($new ? '<span class="brm-new">' . brMapIcon('spark') . he($T['new']) . '</span>' : '') . '</span>'
            . $rate . '<span class="brm-type">' . brMapIcon($b['self'] ? 'kiosk' : 'user') . he($b['self'] ? $T['self'] : $T['staffed']) . '</span>'
            . '<span class="brm-addr">' . he($b['addr']) . '</span><span class="brm-dist" hidden></span>'
            . '<span class="brm-links">' . $links . '</span></li>';
    }
    $title = $opt['title'] ?? ($focus >= 0 ? ($T['focus_title'] ?? $T['title']) : $T['title']);
    $intro = $opt['intro'] ?? ($focus >= 0 && isset($T['focus_intro'])
        ? strtr($T['focus_intro'], ['{name}' => $B[$focus]['name'], '{addr}' => $B[$focus]['addr']]) : $T['intro']);
    $cfg = ['b' => $B, 'f' => $focus, 't' => ['away' => $T['away'], 'geo_err' => $T['geo_err'], 'none' => $T['none']],
        'lf' => BASE_URL . '/js/vendor/leaflet-1.9.4/', 'k' => BRM_MAPY_KEY];
    $wrap = ($opt['container'] ?? true) ? ['<div class="container">', '</div>'] : ['', ''];
    return '<section class="brm' . ($focus >= 0 ? ' brm--focus' : '') . '" aria-labelledby="brm-h">' . $wrap[0] . '<div class="brm-card">'
        . '<h2 id="brm-h">' . he($title) . '</h2><p class="brm-intro">' . he($intro) . '</p>'
        . '<div class="brm-grid"><div class="brm-map" id="brm-map" role="region" aria-label="' . he($T['map_label']) . '"></div>'
        . '<div class="brm-side"><div class="brm-tools"><input type="search" class="brm-search" placeholder="' . he($T['search']) . '" aria-label="' . he($T['search']) . '">'
        . '<button type="button" class="brm-near">' . brMapIcon('locate') . he($T['nearest']) . '</button><p class="brm-msg" role="status"></p></div>'
        . '<ol class="brm-list">' . $items . '</ol></div></div></div>' . $wrap[1]
        . '<script type="application/json" id="brm-data">' . json_encode($cfg, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) . '</script></section>';
}

/** JSON-LD ItemList poboček (odkazuje na @id poboček z layout-ld.php). */
function brMapSchema($sb) {
    $lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
    $els = [];
    foreach (brMapBranches($sb, $lang) as $i => $b) {
        $slug = $b['slug'];
        $item = ['@type' => 'AutoRental', 'name' => 'MotoGo24 ' . $b['name'], 'address' => $b['addr'],
            'geo' => ['@type' => 'GeoCoordinates', 'latitude' => $b['lat'], 'longitude' => $b['lng']]];
        if ($slug) $item = ['@id' => 'https://www.motogo24.cz/pobocky/' . $slug . '#branch'] + $item + ['url' => siteCanonicalUrl('/pobocky/' . $slug)];
        if ($b['url']) $item['hasMap'] = $b['url'];
        $els[] = ['@type' => 'ListItem', 'position' => $i + 1, 'item' => $item];
    }
    if (!$els) return '';
    return "\n  <script type=\"application/ld+json\">" . json_encode(['@context' => 'https://schema.org', '@type' => 'ItemList', 'name' => brMapTexts($lang)['title'], 'itemListElement' => $els], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) . '</script>';
}
