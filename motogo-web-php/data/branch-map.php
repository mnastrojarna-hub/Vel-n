<?php
// ===== MotoGo24 — Interaktivní mapa poboček v Česku (přehled /pobocky) =====
// Pobočky bere ŽIVĚ z DB (`branches`, jen otevřené, s GPS) — každá nová pobočka
// založená ve Velínu se na mapě objeví sama. Hodnocení = Google souhrn pobočky
// z data/reviews.php; pobočka s méně než 8 recenzemi = „Nově otevřená“ (BRM_MIN_REVIEWS).
// Odkazy: detail /pobocky/<slug> (data/pobocky.php), SEO stránka pobočky (jen česky,
// data/seo-pobocky.php), rezervace s předvybranou pobočkou, navigace Google Maps.
// Mapa = Leaflet 1.9.4 z vlastního serveru (js/vendor/leaflet-1.9.4) + dlaždice
// OpenStreetMap; načítá se až při doscrollování (js/branch-map.js). Bez JS zůstane
// seznam poboček (SEO + přístupnost).

require_once __DIR__ . '/reviews.php';
require_once __DIR__ . '/pobocky.php';
require_once __DIR__ . '/seo-pobocky.php';

// Hvězdičky a počet recenzí na mapě až od tohoto počtu Google recenzí (rozhodnutí majitele
// 2026-12-21); méně = štítek „Nově otevřená“.
const BRM_MIN_REVIEWS = 8;

/** Texty mapy v jazyce stránky. */
function brMapTexts($lang) {
    $T = [
        'cs' => ['title' => 'Mapa poboček MotoGo24 v Česku', 'intro' => 'Všechny pobočky naší motopůjčovny na jedné mapě. Přibliž si mapu, najdi nejbližší pobočku a rovnou si na ní rezervuj motorku. Další pobočky po Česku připravujeme.',
            'new' => 'Nově otevřená', 'staffed' => 'Obslužná pobočka · osobní předání nonstop', 'self' => 'Samoobslužná pobočka · 24/7 s kódy',
            'detail' => 'Detail pobočky', 'book' => 'Rezervovat zde', 'nav' => 'Navigovat', 'seo' => 'Okolí pobočky', 'nearest' => 'Najít nejbližší pobočku',
            'search' => 'Hledat pobočku nebo město', 'away' => '{km} km od tebe', 'geo_err' => 'Polohu se nepodařilo zjistit. Vyber pobočku na mapě.',
            'google' => 'na Google', 'map_label' => 'Interaktivní mapa poboček MotoGo24', 'none' => 'Žádná pobočka neodpovídá hledání.'],
        'en' => ['title' => 'Map of MotoGo24 branches in Czechia', 'intro' => 'All branches of our motorcycle rental on one map. Zoom in, find the nearest branch and book a bike there right away. More branches across Czechia are on the way.',
            'new' => 'Newly opened', 'staffed' => 'Staffed branch · personal handover nonstop', 'self' => 'Self-service branch · 24/7 with access codes',
            'detail' => 'Branch details', 'book' => 'Book here', 'nav' => 'Directions', 'seo' => 'About the area', 'nearest' => 'Find the nearest branch',
            'search' => 'Search branch or town', 'away' => '{km} km from you', 'geo_err' => 'We could not get your location. Pick a branch on the map.',
            'google' => 'on Google', 'map_label' => 'Interactive map of MotoGo24 branches', 'none' => 'No branch matches your search.'],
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

/** HTML sekce s mapou + seznamem (seznam funguje i bez JS). */
function renderBranchMap($sb) {
    $lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
    $T = brMapTexts($lang);
    $B = brMapBranches($sb, $lang);
    if (!$B) return '';
    $items = '';
    foreach ($B as $i => $b) {
        $rate = $b['rating'] !== null
            ? '<span class="brm-rate"><b>' . he(number_format($b['rating'], 1, $lang === 'en' ? '.' : ',', '')) . '</b> <span class="brm-stars" aria-hidden="true">★★★★★</span> '
                . he(brMapReviews($b['count'], $lang)) . ' ' . he($T['google']) . '</span>'
            : '<span class="brm-new">' . he($T['new']) . '</span>';
        $links = ($b['detail'] ? '<a href="' . he(BASE_URL . $b['detail']) . '">' . he($T['detail']) . '</a>' : '')
            . '<a class="brm-book" href="' . he(BASE_URL . $b['book']) . '">' . he($T['book']) . '</a>'
            . ($b['seo'] ? '<a href="' . he(BASE_URL . $b['seo']) . '">' . he($T['seo']) . '</a>' : '')
            . '<a href="' . he($b['nav']) . '" target="_blank" rel="noopener">' . he($T['nav']) . '</a>';
        $items .= '<li class="brm-item" data-i="' . $i . '"><button type="button" class="brm-name">' . he($b['name']) . '</button>'
            . $rate . '<span class="brm-type">' . he($b['self'] ? $T['self'] : $T['staffed']) . '</span>'
            . '<span class="brm-addr">' . he($b['addr']) . '</span><span class="brm-dist" hidden></span>'
            . '<span class="brm-links">' . $links . '</span></li>';
    }
    $cfg = ['b' => $B, 't' => ['away' => $T['away'], 'geo_err' => $T['geo_err'], 'none' => $T['none']], 'lf' => BASE_URL . '/js/vendor/leaflet-1.9.4/'];
    return '<section class="brm" aria-labelledby="brm-h"><div class="container">'
        . '<h2 id="brm-h">' . he($T['title']) . '</h2><p class="brm-intro">' . he($T['intro']) . '</p>'
        . '<div class="brm-grid"><div class="brm-map" id="brm-map" role="region" aria-label="' . he($T['map_label']) . '"></div>'
        . '<div class="brm-side"><div class="brm-tools"><input type="search" class="brm-search" placeholder="' . he($T['search']) . '" aria-label="' . he($T['search']) . '">'
        . '<button type="button" class="brm-near">📍 ' . he($T['nearest']) . '</button><p class="brm-msg" role="status"></p></div>'
        . '<ol class="brm-list">' . $items . '</ol></div></div></div>'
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
