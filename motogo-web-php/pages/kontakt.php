<?php
// ===== MotoGo24 Web PHP — Kontakt (CMS-driven s fallback na config.php) =====

$sb = new SupabaseClient();

$defaults = [
    'seo' => [
        'title' => 'Kontakt – telefon, e-mail a adresy poboček | MotoGo24',
        'description' => 'Motopůjčovna a půjčovna motorek MotoGo24 Pelhřimov — telefon ' . PHONE . ', e-mail ' . EMAIL_FULL . '. Nonstop, bez kauce.',
        'keywords' => 'motopůjčovna, motopůjčovna Pelhřimov, půjčovna motorek, půjčovna motorek Vysočina, kontakt MotoGo24, pronájem motorky Pelhřimov',
    ],
    'h1' => 'Kontakt na MotoGo24',
    'intro' => 'Máte dotaz k <strong>půjčení motorky</strong>, chcete si objednat <strong>dárkový poukaz</strong>, poradit s výběrem nebo si rovnou <strong>domluvit rezervaci</strong>? Jsme tu pro vás každý den, <strong>nonstop</strong>.',
    'quick' => [
        ['label' => 'ZAVOLEJTE NÁM', 'value' => PHONE, 'href' => PHONE_LINK, 'icon' => 'gfx/telefon.svg', 'alt' => 'Telefon'],
        ['label' => 'NAPIŠTE NÁM', 'value' => EMAIL_FULL, 'href' => 'mailto:' . EMAIL_FULL, 'icon' => 'gfx/email.svg', 'alt' => 'E-mail'],
        ['label' => 'DATOVÁ SCHRÁNKA', 'value' => COMPANY_DATA_BOX, 'href' => null, 'icon' => null, 'alt' => null],
    ],
    'place' => [
        'title' => 'Provozovna',
        'address_label' => 'Adresa:',
        'address' => ADDRESS,
        'hours_label' => 'Provozní doba:',
        'hours' => 'PO – NE: 00:00 – 24:00 (výdej a příjem motorek dle rezervace), včetně víkendů a svátků<br>Telefon: PO – PÁ 8:00 – 17:00',
        'billing_title' => 'Fakturační údaje',
        'billing_name' => COMPANY_NAME,
        'billing_address' => COMPANY_ADDRESS,
        'billing_ico' => COMPANY_ICO,
        'billing_vat' => 'Nejsme plátci DPH.',
        // Věta = zápis v OR z config.php (COMPANY_REGISTER); překlady v lang/pages_<jazyk>.php.
        'billing_note' => 'Společnost je zapsána v obchodním rejstříku vedeném Krajským soudem v Českých Budějovicích, oddíl C, vložka 36876.',
    ],
    'social_title' => 'Sledujte nás',
    'social' => [
        ['label' => 'facebook', 'href' => FB_URL, 'icon' => 'gfx/facebook.svg', 'alt' => 'Facebook'],
        ['label' => 'instagram', 'href' => IG_URL, 'icon' => 'gfx/instagram.svg', 'alt' => 'Instagram'],
        ['label' => 'tiktok', 'href' => TIKTOK_URL, 'icon' => 'gfx/tiktok.svg', 'alt' => 'TikTok'],
        ['label' => 'youtube', 'href' => YT_URL, 'icon' => 'gfx/youtube.svg', 'alt' => 'YouTube'],
    ],
    'side_cta' => [
        'title' => 'Chcete si domluvit rezervaci?',
        'text' => 'Rezervujte si motorku online během pár minut a vyražte za dobrodružstvím.',
        'button' => ['label' => 'REZERVOVAT ONLINE', 'href' => '/rezervace', 'cls' => 'btndark'],
    ],
    'map' => [
        'title' => 'Kde nás najdete',
        'src' => 'https://www.google.com/maps?q=Mezn%C3%A1+9%2C+393+01+Pelh%C5%99imov&hl=cs&z=15&output=embed',
    ],
    'seo_text' => [
        'title' => 'Půjčovna motorek u Pelhřimova',
        'body' => 'MotoGo24 sídlí v <strong>Mezné u Pelhřimova</strong>. Motorky tu vydáváme a přijímáme <strong>podle rezervace každý den</strong>, i o víkendu a ve svátek; telefon a e-mail vyřizujeme v pracovní dny od 8:00 do 17:00. Druhou, samoobslužnou pobočku máme ve <strong>Velkých Němčicích u Brna</strong>.',
    ],
    'outro' => [
        'title' => 'Proč si zákazníci vybírají MotoGo24',
        'body1' => 'Naše půjčovna motorek funguje na Vysočině od roku 2024 a za tu dobu jsme přivítali stovky spokojených zákazníků — místní i turisty, začátečníky i zkušené jezdce. Půjčujeme bez kauce, výbavu pro řidiče (helma, bunda, kalhoty a rukavice) máte vždy v ceně a vyzvednutí motorky si můžete domluvit i mimo standardní otevírací dobu díky našemu nonstop provozu.',
        'body2' => 'Pokud cestujete s motorkou do zahraničí, dostanete od nás zelenou kartu a všechny potřebné dokumenty. Při neočekávaných situacích na cestě máme k dispozici SOS linku a do 24 hodin zařídíme náhradní motorku. Ozvěte se nám telefonicky, e-mailem nebo přes sociální sítě — odpovíme zpravidla do hodiny a rádi pomůžeme s výběrem motorky, plánováním trasy i s dárkovým poukazem.',
    ],
];

$C = $sb->siteContent('kontakt', $defaults);

$bc = renderBreadcrumb([['label' => t('breadcrumb.home'), 'href' => '/'], t('breadcrumb.contact')]);

$quickHtml = '<section><div class="contact-quick-boxes">';
foreach ((is_array($C['quick'] ?? null) ? $C['quick'] : []) as $i => $q) {
    if (!is_array($q)) continue;
    $kBase = 'web.kontakt.quick.' . $i;
    $iconHtml = '';
    if (!empty($q['icon'])) {
        $iconSrc = BASE_URL . '/' . ltrim($q['icon'], '/');
        $iconHtml = '<div class="img-icon dfcc"><img src="' . htmlspecialchars($iconSrc) . '" alt="' . htmlspecialchars($q['alt'] ?? '') . '" class="icon-small" loading="lazy"></div>';
    }
    $rawVal = (string)($q['value'] ?? '');
    // Email obfuskace: viditelný text dostane HTML-entity escape pro @ a . (anti-spam),
    // href zůstává plain (mailto: musí být validní). Bots scrapující plain text mail
    // pattern ho nenajdou; browsery rendrují entity korektně.
    $displayVal = htmlspecialchars($rawVal);
    if (strpos($rawVal, '@') !== false) {
        $displayVal = str_replace(['@', '.'], ['&#64;', '&#46;'], $displayVal);
    }
    if (!empty($q['href'])) {
        $val = '<a href="' . htmlspecialchars($q['href']) . '" data-cms-key="' . $kBase . '.value">' . $displayVal . '</a>';
    } else {
        $val = '<span data-cms-key="' . $kBase . '.value">' . $displayVal . '</span>';
    }
    $quickHtml .= '<div class="contact-quick-box dfc">' . $iconHtml .
        '<div><p><small data-cms-key="' . $kBase . '.label">' . htmlspecialchars((string)($q['label'] ?? '')) . '</small><br><strong>' . $val . '</strong></p></div></div>';
}
$quickHtml .= '</div></section>';

$p = is_array($C['place'] ?? null) ? $C['place'] : $defaults['place'];
$sideCta = is_array($C['side_cta'] ?? null) ? $C['side_cta'] : $defaults['side_cta'];
$infoSection = '<div class="gr2 contact-info"><section>' .
    '<h2 data-cms-key="web.kontakt.place.title">' . htmlspecialchars($p['title']) . '</h2>' .
    '<p><strong data-cms-key="web.kontakt.place.address_label">' . htmlspecialchars($p['address_label']) . '</strong><br><span data-cms-key="web.kontakt.place.address">' . $p['address'] . '</span></p><p>&nbsp;</p>' .
    '<p><strong data-cms-key="web.kontakt.place.hours_label">' . htmlspecialchars($p['hours_label']) . '</strong><br><span data-cms-key="web.kontakt.place.hours">' . $p['hours'] . '</span></p><p>&nbsp;</p>' .
    '<h2 data-cms-key="web.kontakt.place.billing_title">' . htmlspecialchars($p['billing_title']) . '</h2>' .
    '<p><strong data-cms-key="web.kontakt.place.billing_name">' . htmlspecialchars($p['billing_name']) . '</strong><br><span data-cms-key="web.kontakt.place.billing_address">' . htmlspecialchars($p['billing_address']) . '</span></p><p>&nbsp;</p>' .
    '<p>IČO: <span data-cms-key="web.kontakt.place.billing_ico">' . htmlspecialchars($p['billing_ico']) . '</span><br><span data-cms-key="web.kontakt.place.billing_vat">' . htmlspecialchars($p['billing_vat']) . '</span></p><p>&nbsp;</p>' .
    '<p data-cms-key="web.kontakt.place.billing_note">' . htmlspecialchars($p['billing_note']) . '</p>' .
    '</section><div>';

$infoSection .= '<section><h2 data-cms-key="web.kontakt.social_title">' . htmlspecialchars((string)($C['social_title'] ?? '')) . '</h2>';
// URL a ikony sítí jdou vždy z defaults (kód = zdroj pravdy) — jazykové/CMS
// overlaye nesou u social jen texty odkazů (v překladech mají href '#').
foreach ($defaults['social'] as $i => $s) {
    $ov = (is_array($C['social'] ?? null) && is_array($C['social'][$i] ?? null)) ? $C['social'][$i] : [];
    $label = trim((string)($ov['label'] ?? '')) !== '' ? (string)$ov['label'] : (string)$s['label'];
    $iconSrc = BASE_URL . '/' . ltrim((string)$s['icon'], '/');
    $infoSection .= '<p class="dfc"><span class="social-icon"><img alt="' . htmlspecialchars((string)$s['alt']) . '" src="' . htmlspecialchars($iconSrc) . '"></span>&nbsp;<a href="' . htmlspecialchars((string)$s['href']) . '" data-cms-key="web.kontakt.social.' . $i . '.label">' . htmlspecialchars($label) . '</a></p><p>&nbsp;</p>';
}
$infoSection .= '</section>';

$btn = is_array($sideCta['button'] ?? null) ? $sideCta['button'] : $defaults['side_cta']['button'];
$infoSection .= '<section class="cta-green-box"><h2 data-cms-key="web.kontakt.side_cta.title">' . htmlspecialchars($sideCta['title']) . '</h2>' .
    '<p data-cms-key="web.kontakt.side_cta.text">' . $sideCta['text'] . '</p><p>&nbsp;</p>' .
    '<p><a class="btn ' . ($btn['cls'] ?? 'btndark') . '" href="' . BASE_URL . $btn['href'] . '" data-cms-key="web.kontakt.side_cta.button.label">' . htmlspecialchars($btn['label']) . '</a></p></section>' .
    '</div></div>';

$mapSrc = $C['map']['src'] ?? '';
if (stripos($mapSrc, 'mapy.cz') !== false || $mapSrc === '') {
    $mapSrc = 'https://www.google.com/maps?q=Mezn%C3%A1+9%2C+393+01+Pelh%C5%99imov&hl=cs&z=15&output=embed';
}
$mapSection = '<section>' .
    '<h2 data-cms-key="web.kontakt.map.title">' . htmlspecialchars($C['map']['title']) . '</h2>' .
    '<p><iframe aria-label="' . te('contact.mapAria') . '" class="map" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen src="' . htmlspecialchars($mapSrc) . '"></iframe></p></section>';

$seoText = '<h2 data-cms-key="web.kontakt.seo_text.title">' . htmlspecialchars($C['seo_text']['title']) . '</h2><p data-cms-key="web.kontakt.seo_text.body">' . $C['seo_text']['body'] . '</p>';

$kontaktOutro = is_array($C['outro'] ?? null) ? $C['outro'] : $defaults['outro'];
$kontaktOutroHtml = '<section class="kontakt-outro">'
    . '<h2 data-cms-key="web.kontakt.outro.title">' . sanitizeHtml($kontaktOutro['title']) . '</h2>'
    . '<p data-cms-key="web.kontakt.outro.body1">' . sanitizeHtml($kontaktOutro['body1']) . '</p>'
    . '<p data-cms-key="web.kontakt.outro.body2">' . sanitizeHtml($kontaktOutro['body2']) . '</p>'
    . '</section>';

// ===== Hero banner provozovny — rotující fotky po 5 s (CSS-only crossfade) =====
// Stejný princip jako CSS-only slideshow na homepage (.banner-slideshow):
// každý snímek je vidět $per s, mezi snímky ~0,8 s prolnutí, smyčka je bezešvá.
// Respektuje prefers-reduced-motion (zobrazí jen první fotku) — řešeno v main.css.
// Fotky lze přepsat z CMS přes klíč `place_photos`, jinak fallback níže.
$placeDefaults = [
    ['img' => 'gfx/provozovna-1.jpg', 'alt' => t('contact.photoAlt.1')],
    ['img' => 'gfx/provozovna-2.jpg', 'alt' => t('contact.photoAlt.2')],
    ['img' => 'gfx/provozovna-3.jpg', 'alt' => t('contact.photoAlt.3')],
    ['img' => 'gfx/provozovna-4.jpg', 'alt' => t('contact.photoAlt.4')],
];
$placePhotos = (isset($C['place_photos']) && is_array($C['place_photos']) && !empty($C['place_photos']))
    ? $C['place_photos'] : $placeDefaults;

$validPhotos = [];
foreach ($placePhotos as $ph) {
    if (!is_array($ph) || empty($ph['img'])) continue;
    $validPhotos[] = $ph;
}

$provozovnaBanner = '';
if (!empty($validPhotos)) {
    $per = 8;                                       // sekund na jednu fotku
    $count = count($validPhotos);
    $cycle = $per * $count;
    $fadePct = $cycle > 0 ? round((0.8 / $cycle) * 100, 3) : 0; // ~0,8 s prolnutí
    $onePct = round(100 / $count, 3);
    // Fotky provozovny jsou nízkého rozlišení → NEroztahujeme je přes celou šířku
    // (na velkém monitoru by byly rozmazané). Každý snímek: ostrá fotka v původním
    // poměru vycentrovaná (object-fit:contain) + rozmazaná kopie téže fotky na pozadí
    // vyplní zbytek banneru. Výška banneru je responzivní (clamp), aby se na velkých
    // monitorech extrémně nezvětšovala.
    $heroCss = '.banner.contact-provozovna{min-height:clamp(200px,26vw,360px);background:#0e1a13}'
        . '.contact-provozovna .mg-hero-slide{display:block;gap:0;-webkit-mask-image:none;mask-image:none}'
        . '.contact-provozovna .mg-hero-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:blur(22px) brightness(.6);transform:scale(1.12)}'
        . '.contact-provozovna .mg-hero-fg{position:absolute;inset:0;margin:auto;width:auto;height:100%;max-width:100%;object-fit:contain}';
    if ($count > 1) {
        $kIn = $fadePct;                            // fade-in hotový
        $kHold = $onePct;                           // konec viditelnosti snímku
        $kOut = round($onePct + $fadePct, 3);       // fade-out hotový
        $heroCss .= '@keyframes mgHeroFade{0%{opacity:0}' . $kIn . '%{opacity:1}' . $kHold . '%{opacity:1}' . $kOut . '%{opacity:0}100%{opacity:0}}'
            . '.contact-provozovna .mg-hero-slide{animation:mgHeroFade ' . $cycle . 's linear infinite both}';
    } else {
        $heroCss .= '.contact-provozovna .mg-hero-slide{opacity:1}';
    }
    $heroStyle = '<style>' . $heroCss . '</style>';
    $slidesHtml = '';
    foreach ($validPhotos as $i => $ph) {
        $src = BASE_URL . '/' . ltrim((string)$ph['img'], '/');
        $srcEsc = htmlspecialchars($src);
        $alt = htmlspecialchars((string)($ph['alt'] ?? ''));
        $eager = ($i === 0);
        $load = $eager ? ' fetchpriority="high" decoding="async"' : ' loading="lazy" decoding="async"';
        $slidesHtml .= '<div class="mg-hero-slide" style="animation-delay:' . ($i * $per) . 's">'
            . '<img class="mg-hero-bg" src="' . $srcEsc . '" alt="" aria-hidden="true" decoding="async"'
            . ($eager ? ' fetchpriority="high"' : ' loading="lazy"') . '>'
            . '<img class="mg-hero-fg" src="' . $srcEsc . '" alt="' . $alt . '"' . $load . '>'
            . '</div>';
    }
    $provozovnaBanner = $heroStyle . '<div class="banner banner-slideshow contact-provozovna">' . $slidesHtml . '</div>';
}

$content = $provozovnaBanner . '<main id="content"><div class="container contact">' . $bc .
    '<div class="ccontent contacts">' .
    '<h1 data-cms-key="web.kontakt.h1">' . htmlspecialchars($C['h1']) . '</h1>' .
    '<p data-cms-key="web.kontakt.intro">' . $C['intro'] . '</p><p>&nbsp;</p>' .
    $quickHtml . $infoSection . $mapSection . $seoText . $kontaktOutroHtml .
    '</div></div></main>';

// ===== Per-branch LocalBusiness JSON-LD =====
// Pro každou aktivní pobočku z DB vystavíme samostatný AutomotiveBusiness záznam
// s adresou, GPS, otevírací dobou a vazbou na hlavní Organization. AI agenti tak
// vědí, kde přesně si zákazník motorku vyzvedne (multi-branch routing).
$branches = $sb->fetchBranches();
$branchSchemas = [];
if (is_array($branches)) {
    foreach ($branches as $br) {
        if (empty($br['id']) || empty($br['name'])) continue;
        $brName = (string)$br['name'];
        $brAddr = (string)($br['address'] ?? '');
        $brCity = (string)($br['city'] ?? '');
        $brZip  = (string)($br['zip'] ?? '');
        $brPhone= (string)($br['phone'] ?? PHONE);
        $brEmail= (string)($br['email'] ?? EMAIL_FULL);
        // Živé schéma má gps_lat/gps_lng (latitude/longitude neexistují → geo se nikdy nevypsalo).
        $brLat  = isset($br['gps_lat']) ? (float)$br['gps_lat'] : (isset($br['latitude'])  ? (float)$br['latitude']  : null);
        $brLng  = isset($br['gps_lng']) ? (float)$br['gps_lng'] : (isset($br['longitude']) ? (float)$br['longitude'] : null);
        $isOpen = !empty($br['is_open']);
        $brType = (string)($br['type'] ?? '');
        // DB typ je česky ('obslužná' / 'samoobslužná') → v cizím jazyce i18n popis.
        if ($brType !== '' && function_exists('i18nDetectLanguage') && i18nDetectLanguage() !== 'cs') {
            $brTypeKey = ['obslužná' => 'contact.branchType.staffed', 'samoobslužná' => 'contact.branchType.self'][$brType] ?? null;
            if ($brTypeKey) $brType = (string)t($brTypeKey);
        }
        $brNotes = trim((string)localized($br, 'notes'));

        $hours = $isOpen
            ? '"openingHoursSpecification":{"@type":"OpeningHoursSpecification","dayOfWeek":["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"],"opens":"00:00","closes":"23:59"}'
            : '"openingHoursSpecification":{"@type":"OpeningHoursSpecification","dayOfWeek":["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"],"opens":"08:00","closes":"20:00"}';

        $geo = ($brLat !== null && $brLng !== null)
            ? ',"geo":{"@type":"GeoCoordinates","latitude":' . $brLat . ',"longitude":' . $brLng . '}'
            : '';

        $branchSchemas[] = '{"@type":["LocalBusiness","AutomotiveBusiness"]'
            . ',"@id":' . json_encode(siteCanonicalUrl('/kontakt') . '#branch-' . $br['id'], JSON_UNESCAPED_SLASHES)
            . ',"name":' . json_encode('MotoGo24 — ' . $brName, JSON_UNESCAPED_UNICODE)
            . ',"branchOf":{"@id":' . json_encode(siteOrigin() . '/#organization', JSON_UNESCAPED_SLASHES) . '}'
            . ',"parentOrganization":{"@id":' . json_encode(siteOrigin() . '/#organization', JSON_UNESCAPED_SLASHES) . '}'
            . ',"telephone":' . json_encode($brPhone)
            . ',"email":' . json_encode($brEmail)
            . ',"url":' . json_encode(siteCanonicalUrl('/kontakt'), JSON_UNESCAPED_SLASHES)
            . ',"address":{"@type":"PostalAddress","streetAddress":' . json_encode($brAddr, JSON_UNESCAPED_UNICODE)
                . ',"addressLocality":' . json_encode($brCity, JSON_UNESCAPED_UNICODE)
                . ',"postalCode":' . json_encode($brZip)
                . ',"addressCountry":"CZ"}'
            . $geo
            . ',' . $hours
            . ($brType !== '' ? ',"description":' . json_encode($brType . ($brNotes !== '' ? ' — ' . $brNotes : ''), JSON_UNESCAPED_UNICODE) : ($brNotes !== '' ? ',"description":' . json_encode($brNotes, JSON_UNESCAPED_UNICODE) : ''))
            . ',"priceRange":"' . number_format(ldPriceLow(), 0, ',', ' ') . ' – ' . number_format(ldPriceHigh(), 0, ',', ' ') . ' ' . t('ld.priceUnit') . '"'
            . '}';
    }
}

$branchesSchema = '';
if (!empty($branchSchemas)) {
    $branchesSchema = '
  <script type="application/ld+json">
  {"@context":"https://schema.org","@graph":[' . implode(',', $branchSchemas) . ']}
  </script>';
}

// Landing v2 (jen jazyky s v2, dnes ES): stejný obsah ve v2 vzhledu — viz landing-info.php
require_once __DIR__ . '/../landing-info.php';
[$content, $lpiMeta] = lpInfoPage($content, 'kontakt', $sb);

renderPage($C['seo']['title'], $content, '/kontakt', $lpiMeta + [
    'description' => $C['seo']['description'],
    'keywords' => $C['seo']['keywords'],
    'schema' => $branchesSchema,
    'breadcrumbs' => [
        ['name' => t('breadcrumb.home'), 'url' => siteCanonicalUrl('/')],
        ['name' => t('breadcrumb.contact'), 'url' => siteCanonicalUrl('/kontakt')],
    ],
]);
