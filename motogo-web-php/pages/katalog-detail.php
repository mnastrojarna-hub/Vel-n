<?php
// ===== MotoGo24 Web PHP — Detail motorky =====
// Odpovídá pages-katalog.js (detail route)

$sb = new SupabaseClient();
$motoId = $_GET['id'] ?? '';
$motos = $sb->fetchMotos();
// Landing v2 (viz landing.php): místo kalendáře dostupnosti kalkulačka ceny s předvybranou motorkou (pages/katalog-calc.php).
require_once __DIR__ . '/../landing.php';
$kcV2 = landingV2Enabled();
if ($kcV2) require_once __DIR__ . '/katalog-calc.php';
// Pomocné funkce detailu: bloky v2 + český <title> a meta description (katalogMotoSeoCs, katalog-detail-v2.php);
// pobočka motorky → český název místa a shoda kategorie: katalog-v2-lib.php
require_once __DIR__ . '/katalog-v2-lib.php';
require_once __DIR__ . '/katalog-detail-v2.php';

// Najdi motorku
$moto = null;
$idx = -1;
foreach ($motos as $i => $m) {
    if (($m['id'] ?? null) === $motoId) {
        $moto = $m;
        $idx = $i;
        break;
    }
}

if (!$moto) {
    // Motorka vyřazená z nabídky (status retired / unavailable — v DB je, v katalogu ne): místo 404
    // přesměrování na její kategorii (bez ?lang= / ?currency=). Search Console 11/2026: 11 adres 404
    // jedné vyřazené motorky (…0005 Yamaha Niken GT, 413 zobrazení a odkazy z dřívějška). Vyřazená
    // natrvalo = 301, dočasně nedostupná = 302 (může se vrátit). Neznámé ID zůstává 404.
    if (preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/', (string)$motoId)) {
        $gone = $sb->query('motorcycles', 'id,category,status', ['id=eq.' . $motoId]);
        $gone = is_array($gone) && isset($gone[0]) && is_array($gone[0]) ? $gone[0] : null;
        if ($gone && in_array((string)($gone['status'] ?? ''), ['retired', 'unavailable'], true)) {
            $goneTo = '/katalog';
            $goneCat = (string)($gone['category'] ?? '');
            if (in_array($goneCat, KF_CATS, true)) {
                foreach ($motos as $m) { if (katalogCategoryMatch($m, $goneCat)) { $goneTo = '/katalog/' . $goneCat; break; } }
            }
            header('Location: ' . BASE_URL . i18nLocalizePath($goneTo), true, $gone['status'] === 'retired' ? 301 : 302);
            exit;
        }
    }
    // Vrat HTTP 404 + noindex — nesmazana motorka nesmi zustat v Google indexu
    // (jinak Google zobrazuje "Motorka nenalezena" jako titulek pro /katalog/{uuid}).
    http_response_code(404);
    $content = '<main id="content"><div class="container">' .
        renderBreadcrumb([['label' => t('breadcrumb.home'), 'href' => '/'], ['label' => t('breadcrumb.catalog'), 'href' => '/katalog'], t('detail.notFoundHeading')]) .
        '<div class="ccontent"><h1>' . te('detail.notFoundHeading') . '</h1><p><a class="btn btngreen" href="' . BASE_URL . '/katalog">' . te('detail.backToCatalog') . '</a></p></div></div></main>';
    renderPage(t('detail.notFoundTitle'), $content, '/katalog/' . $motoId, [
        'robots' => 'noindex,follow',
    ]);
    return;
}

// Defensive normalize — Velín/admin může uložit pole motorky jako array/object
// místo stringu (typicky při nedopečení JSON ve Velínu UI). htmlspecialchars()
// hází fatal TypeError v PHP 8 na non-string. Tady všechna scalar pole na string.
normalizeMoto($moto);
foreach ($motos as &$_m) { normalizeMoto($_m); }
unset($_m);

$model = htmlspecialchars($moto['model'] ?? '');
$prev = $idx > 0 ? $motos[$idx - 1] : null;
$next = $idx < count($motos) - 1 ? $motos[$idx + 1] : null;

$bc = renderBreadcrumb([['label' => t('breadcrumb.home'), 'href' => '/'], ['label' => t('breadcrumb.catalog'), 'href' => '/katalog'], $model]);

// Navigace prev/next
$navHtml = '<nav class="moto-nav">';
$navHtml .= $prev ? '<a class="moto-nav-prev" href="' . BASE_URL . '/katalog/' . htmlspecialchars($prev['id']) . '">&larr; ' . htmlspecialchars($prev['model']) . '</a>' : '<span class="moto-nav-prev moto-nav-disabled"></span>';
$navHtml .= '<a class="moto-nav-back" href="' . BASE_URL . '/katalog">&#8801; ' . te('detail.navBackCatalog') . '</a>';
$navHtml .= $next ? '<a class="moto-nav-next" href="' . BASE_URL . '/katalog/' . htmlspecialchars($next['id']) . '">' . htmlspecialchars($next['model']) . ' &rarr;</a>' : '<span class="moto-nav-next moto-nav-disabled"></span>';
$navHtml .= '</nav>';

// ---- Availability check: dostupné dnes? (rychlý dotaz na RPC booked_dates) ----
$isAvailableToday = false;
$motoStatus = $moto['status'] ?? '';
$motoBookable = ($motoStatus === 'active' || $motoStatus === 'maintenance');
if ($motoBookable) {
    $bookings = $sb->fetchMotoBookings($motoId);
    $today = date('Y-m-d');
    $isAvailableToday = true;
    if (is_array($bookings)) {
        foreach ($bookings as $b) {
            $s = $b['start_date'] ?? '';
            $e = $b['end_date'] ?? '';
            if ($s && $e && $today >= substr($s, 0, 10) && $today <= substr($e, 0, 10)) {
                $isAvailableToday = false;
                break;
            }
        }
    }
}

// ---- Branch info ----
$branch = $moto['branches'] ?? null;
$branchHtml = '';
if (is_array($branch) && !empty($branch['name'])) {
    $addr = trim(($branch['address'] ?? '') . ', ' . ($branch['city'] ?? ''), ', ');
    $branchHtml = '<p class="moto-branch-info"><span aria-hidden="true">📍</span> ' . te('detail.pickupPlace') . ': <strong>' . htmlspecialchars($branch['name']) . '</strong>'
        . ($addr ? ' · ' . htmlspecialchars($addr) : '')
        . '</p>';
}

// Header
$badgeHtml = $isAvailableToday
    ? '<span class="moto-badge-available">' . te('detail.availableToday') . '</span>'
    : ($motoBookable ? '<span class="moto-badge-busy">' . te('detail.busyToday') . '</span>' : '');

// H1 extension: samotný model (např. "Yamaha PW 50" = 12 px) je pod Seobility
// limit 120 px. Přidáváme suffix (česky „k pronájmu“, dřív na všech motorkách stejné
// „— půjčovna motorek MotoGo24“) aby H1 mělo reálnou informační hodnotu. Krátký label
// modelu zůstává vizuálně dominantní díky <span class="moto-h1-suffix">.
$h1Suffix = ' <span class="moto-h1-suffix">' . te('detail.h1Suffix') . '</span>';
$headerHtml = '<div class="moto-detail-header"><div>'
    . ($badgeHtml ? '<div>' . $badgeHtml . '</div>' : '')
    . '<h1>' . $model . $h1Suffix . '</h1>'
    . $branchHtml
    . '</div><div>'
    . '<a class="btn btngreen" href="' . BASE_URL . '/rezervace?moto=' . htmlspecialchars($moto['id']) . '">' . te('common.reserveOnline') . '</a></div></div>';
if ($kcV2) {
    // v2 vzhled (css/moto-detail-v2.css + js/moto-detail-v2.js): tmavý panel s chipy
    // (kategorie, ŘP, pobočka), živou cenou „od X / den“, CTA a mobilní sticky lištou.
    // Texty jen existující (landing common, kalkulačka) → jazyk bez nich zůstane na v1 (landingV2TextsReady).
    $mdT = lpTexts($sb)['common'];
    $mdLg = motoLicenseGroups($moto);
    $mdLic = array_values(array_diff($mdLg, ['N']));
    $mdBr = is_array($branch) ? trim(preg_replace('/^MotoGo24\s*/i', '', lpS($branch['name'] ?? ''))) : '';
    $mdChips = (($mdC = categoryLabel($moto['category'] ?? '')) !== '' ? '<li class="lp-chip">' . he($mdC) . '</li>' : '')
        . ($mdLg ? '<li class="lp-chip">' . he($mdLic ? str_replace('{g}', implode('/', $mdLic), lpS($mdT['license'] ?? '')) : lpS($mdT['license_none'] ?? '')) . '</li>' : '')
        . ($mdBr !== '' ? '<li class="lp-chip">' . lpIcon('pin') . he($mdBr) . '</li>' : '');
    $mdFrom = getMinPrice($moto) > 0 ? he(str_replace('{price}', lpMoneyFrom(getMinPrice($moto)), lpS($mdT['fleet_from'] ?? ''))) : '';
    $mdPd = he(lpS($mdT['fleet_per_day'] ?? ''));
    $mdCta = he(lpPlain(kcTexts($sb)['detail_cta'] ?? ''));
    $headerHtml = '<div class="moto-detail-header md-head"><div class="md-head-main">'
        . ($badgeHtml ? '<div>' . $badgeHtml . '</div>' : '')
        . '<h1>' . $model . $h1Suffix . '</h1>'
        . ($mdChips !== '' ? '<ul class="lp-chips md-chips">' . $mdChips . '</ul>' : '')
        . $branchHtml
        . ($mdFrom !== '' ? '<p class="md-price"><b>' . $mdFrom . '</b> <span>' . $mdPd . '</span></p>' : '')
        // Skutečný počet dalších zájemců (js/live-viewers.js, RPC get_live_viewers) — bez dat skryté
        . '<p class="lp-live md-live" data-live-moto="' . he($moto['id']) . '" hidden></p>'
        // 2026-10-22 (zadání majitele): jediné CTA „Vyber termín“ → kalendář s cenou níže
        // (místo „Rezervovat online“ + „Spočítat cenu“); rezervace až po výběru termínu.
        . '</div><div class="lp-cta-row lp-cta-row--one md-cta" data-md-sentinel>'
        . '<a class="lp-btn lp-btn-primary md-date-btn" href="#termin">' . lpIcon('cal') . '<span data-cms-key="web.landing_katalog.detail_cta">' . $mdCta . '</span></a>'
        // Uklidňující věta: „A · B“ → body s fajfkou (lpAssure, landing-guarantee.php; v CMS adminu nerozdělená)
        . (function_exists('lpAssure') ? lpAssure($mdT['assurance'] ?? '')
            : (lpPlain($mdT['assurance'] ?? '') !== '' ? '<p class="lp-assure" data-cms-key="web.landing.common.assurance">' . lpIcon('check') . he(lpPlain($mdT['assurance'])) . '</p>' : ''))
        . lpPanelRating($mdT, ['branch' => function_exists('lpReviewBranchSlug') ? lpReviewBranchSlug($moto['branch_id'] ?? '') : null]) . '</div></div>';
    $mdSticky = '<div class="md-sticky" data-md-sticky aria-hidden="true"><span class="md-sticky-t"><span class="md-sticky-m">' . $model . '</span>'
        . ($mdFrom !== '' ? '<span class="md-sticky-v">' . $mdFrom . ' <small>' . $mdPd . '</small></span>' : '') . '</span>'
        . '<a class="lp-btn lp-btn-primary md-date-btn" href="#termin" tabindex="-1">' . lpIcon('cal') . '<span>' . $mdCta . '</span></a></div>';
}

// Short desc + features (auto-překlad popisku z translations JSONB sloupce)
$motoDesc = localized($moto, 'description');
$descHtml = '<div class="moto-shortdesc">';
$mdDescHtml = '';
if ($motoDesc !== '') {
    // Pokud Velín uložil rich-text HTML (tagy), pustíme přes sanitizer.
    // Jinak plain text → escape + zachovat odřádkování (nl2br).
    $rendered = (strpos($motoDesc, '<') !== false)
        ? sanitizeHtml($motoDesc)
        : '<p>' . nl2br(htmlspecialchars($motoDesc)) . '</p>';
    // v2 (pořadí 2026-10-22): popis motorky až na konec informací ($mdDescHtml), v1 beze změny
    if ($kcV2) $mdDescHtml = '<section class="moto-info md-info md-desc"><div class="moto-shortdesc"><div class="wbox moto-desc-rich">' . $rendered . '</div></div></section>';
    else $descHtml .= '<div class="wbox moto-desc-rich">' . $rendered . '</div><p>&nbsp;</p>';
}
// Sekce „Základní údaje" — vybrané parametry řídí Velín přes sloupec short_desc_fields (text[]).
$features = array_map(function ($i) { return '<strong>' . $i['label'] . ':</strong> ' . $i['value']; }, buildShortDescItems($moto));
if ($features) {
    $descHtml .= '<h2>' . te('detail.shortDesc') . '</h2><ul>';
    foreach ($features as $f) { $descHtml .= '<li>' . $f . '</li>'; }
    $descHtml .= '</ul><p>&nbsp;</p>';
}
if (!empty($moto['features'])) {
    $descHtml .= '<h3>' . te('detail.featuresAdvantages') . '</h3><ul>';
    // Auto-překlad: pole `features` (text[]) se pro cizí jazyk čte z translations JSONB
    // (uloženo jako \n-spojený string), CZ fallback je původní sloupec.
    $featArr = localizedList($moto, 'features');
    foreach ($featArr as $f) { if (trim($f)) $descHtml .= '<li>' . htmlspecialchars(trim($f)) . '</li>'; }
    $descHtml .= '</ul>';
}
$descHtml .= '</div>';

// Gallery — sestavíme pole VŠECH fotek (main + ostatní), každá s indexem do lightboxu.
// Pro výkon: hlavní fotku renderujeme v ~1200 px (LCP element s fetchpriority=high),
// thumbnaily v ~400 px, lightbox cílí na ~1800 px. Origin URL ($mainImg) držíme
// jen pro Open Graph a Schema.org (sociální sítě a AI crawlery si raději stáhnou
// větší verzi).
$rawImages = is_array($moto['images'] ?? null) ? $moto['images'] : [];
$rawAlts   = is_array($moto['image_alts'] ?? null) ? $moto['image_alts'] : [];
$mainUrl   = $moto['image_url'] ?? (!empty($rawImages) ? $rawImages[0] : '');
$mainImg   = imgUrl($mainUrl);
// SEO: skládáme per-image alt "{model} {color} – {popisek z image_alts[i]}".
// Pokud image_alts[i] prázdný/NULL → fallback na "motorka {model} – půjčovna motogo24"
// (původní chování). Admin ve Velíně Fleet detail → fotky vyplňuje jen krátký
// popisek (např. „zepředu") aby alt na každé fotce byl unikátní pro Seobility.
$motoColor = trim((string)($moto['color'] ?? ''));
$altFallback = 'motorka ' . trim($model) . ' – půjčovna MotoGo24';
$composeAlt = function (string $desc) use ($model, $motoColor, $altFallback) {
    $desc = trim($desc);
    if ($desc === '') return $altFallback;
    $parts = [trim($model)];
    if ($motoColor !== '') $parts[] = $motoColor;
    $parts[] = $desc;
    return implode(' – ', $parts);
};

$allImages = [];
$allAlts   = [];
// Hlavní fotka (`image_url`) je první v galerii; v `rawImages` může a nemusí být.
// Pokud je tam, použijeme její image_alts[i] index.
$mainAltDesc = '';
if ($mainUrl !== '') {
    $foundIdx = array_search($mainUrl, $rawImages, true);
    if ($foundIdx !== false && isset($rawAlts[$foundIdx])) {
        $mainAltDesc = (string)$rawAlts[$foundIdx];
    }
}
if ($mainImg) {
    $allImages[] = $mainImg;
    $allAlts[]   = $mainAltDesc;
}
foreach ($rawImages as $i => $img) {
    $u = imgUrl($img);
    if ($u && !in_array($u, $allImages, true)) {
        $allImages[] = $u;
        $allAlts[]   = (string)($rawAlts[$i] ?? '');
    }
}

// Video(a) motorky (volitelné) — zobrazí se až v detailu, nad fotogalerií.
// Více videí jde za sebou (advance na 'ended'); jedno video se přehrává ve smyčce.
// Autoplay je muted (jinak prohlížeč nepovolí), uživatel může odmutovat přes controls.
$rawVideos = is_array($moto['videos'] ?? null)
    ? array_values(array_filter($moto['videos'], function ($v) { return is_string($v) && $v !== ''; }))
    : [];
$videoBlock = '';
if (!empty($rawVideos)) {
    $vlist = array_values(array_map(function ($v) { return imgUrl($v); }, $rawVideos));
    $vjson = htmlspecialchars(json_encode($vlist, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), ENT_QUOTES, 'UTF-8');
    $posterUrl = !empty($allImages) ? imgUrlSized($allImages[0], 1200) : '';
    $posterAttr = $posterUrl !== '' ? ' poster="' . htmlspecialchars($posterUrl) . '"' : '';
    $loopAttr = count($vlist) > 1 ? '' : ' loop';
    $vid = 'mgmv' . substr(md5((string)($motoId ?? '') . '|' . $vlist[0]), 0, 8);
    // První video dáváme přímo do `src` (deklarativně) — stejně jako fotky mají
    // `src` v HTML. Tím se video přehraje i bez JS (CSP na hostingu/CDN, chyba v
    // JS jinde na stránce apod.). Inline skript zůstává jen pro přepínání mezi
    // VÍCE videi (advance na 'ended'); jedno video řeší `loop` + autoplay+muted.
    $firstSrc = htmlspecialchars($vlist[0], ENT_QUOTES, 'UTF-8');
    // Rozměry dáváme INLINE s PEVNOU px výškou (nezávisle na main.css i na podpoře
    // aspect-ratio). Mobilní prohlížeče (iOS Safari i Android Chrome) u nepřehraného
    // <video> bez DEFINITIVNÍ výšky kolabovaly na 0 px → na mobilu nebyl vidět ani
    // box. `position:static` přebije případné position:absolute z main.css, ať video
    // zůstane v normálním toku a jeho height vytvoří výšku boxu na všech zařízeních.
    // Výšku dáváme na <div> kontejner (NE na <video>). Obyčejný blok s definitivní
    // výškou vykreslí každý prohlížeč spolehlivě (jako hero banner). Video do něj
    // roztáhneme absolutně (inset:0) → výška boxu vůbec nezávisí na tom, jak mobil
    // řeší rozměry <video> elementu. Inline, nezávisle na main.css.
    $vWrapStyle = 'position:relative;width:100%;height:clamp(240px,45vw,460px);margin:0 0 .9rem;border-radius:12px;overflow:hidden;background:#1a2e22;box-shadow:0 4px 16px rgba(26,46,34,.16)';
    $vElStyle = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;background:#1a2e22';
    $videoBlock = '<div class="moto-video" style="' . $vWrapStyle . '"><video id="' . $vid . '" class="moto-video-el" style="' . $vElStyle . '" muted autoplay playsinline webkit-playsinline controls preload="metadata"' . $loopAttr . $posterAttr . ' src="' . $firstSrc . '" data-videos="' . $vjson . '"></video></div>'
        . '<script>(function(){var v=document.getElementById("' . $vid . '");if(!v)return;var l=[];try{l=JSON.parse(v.getAttribute("data-videos")||"[]")}catch(e){}if(!l.length)return;var i=0;function pl(){v.muted=true;v.defaultMuted=true;v.playsInline=true;var p=v.play();if(p&&p.catch)p.catch(function(){})}if(l.length>1){v.addEventListener("ended",function(){i=(i+1)%l.length;v.src=l[i];pl()})}pl();})();</script>';
}

// v2: swipe galerie (.md-track, všechny fotky přes celou šířku) — mimo .moto-gallery, ať ji lightbox.js nepřestaví na mobilní pás
$galleryHtml = ($kcV2 ? '<div class="md-gallery"><div class="md-track">' : '<div class="moto-gallery">') . $videoBlock;
if (!empty($allImages)) {
    $openLabel = htmlspecialchars(t('gallery.openImage'), ENT_QUOTES, 'UTF-8');
    $main = $allImages[0];
    $mainHero    = imgUrlSized($main, 1200);
    $mainSrcset  = imgSrcset($main, [600, 900, 1200, 1600]);
    $mainFull    = imgUrlSized($main, 1400, 75); // lightbox zoom (Seobility: 3 MB JPEG -> ~600 kB)
    $mainAltAttr = htmlspecialchars($composeAlt($allAlts[0] ?? ''), ENT_QUOTES, 'UTF-8');
    $galleryHtml .= '<div class="moto-photo"><a href="' . htmlspecialchars($mainFull) . '" data-gallery="moto" data-index="0" aria-label="' . $openLabel . '"><div class="gallery-img"><img src="' . htmlspecialchars($mainHero) . '" srcset="' . htmlspecialchars($mainSrcset) . '" sizes="(max-width: 768px) 100vw, 60vw" alt="' . $mainAltAttr . '" fetchpriority="high" decoding="async"></div></a></div>';
    if (count($allImages) > 1) {
        $prevLabel = htmlspecialchars(t('gallery.prev'), ENT_QUOTES, 'UTF-8');
        $nextLabel = htmlspecialchars(t('gallery.next'), ENT_QUOTES, 'UTF-8');
        $galleryHtml .= '<div class="moto-thumbs-wrap">';
        $galleryHtml .= '<button type="button" class="moto-thumbs-nav moto-thumbs-prev" aria-label="' . $prevLabel . '">&#10094;</button>';
        $galleryHtml .= '<div class="moto-thumbs">';
        for ($i = 1; $i < count($allImages); $i++) {
            $u = $allImages[$i];
            $thumb = imgUrlSized($u, 400);
            $thumbSrcset = imgSrcset($u, $kcV2 ? [400, 600, 900, 1200, 1600] : [300, 600]);
            $full = imgUrlSized($u, 1400, 75);
            $thumbAltAttr = htmlspecialchars($composeAlt($allAlts[$i] ?? ''), ENT_QUOTES, 'UTF-8');
            $galleryHtml .= '<div><a href="' . htmlspecialchars($full) . '" data-gallery="moto" data-index="' . $i . '" aria-label="' . $openLabel . '"><div class="gallery-img"><img src="' . htmlspecialchars($thumb) . '" srcset="' . htmlspecialchars($thumbSrcset) . '" sizes="' . ($kcV2 ? '(max-width: 768px) 100vw, 60vw' : '200px') . '" alt="' . $thumbAltAttr . '" loading="lazy" decoding="async"></div></a></div>';
        }
        $galleryHtml .= '</div>';
        $galleryHtml .= '<button type="button" class="moto-thumbs-nav moto-thumbs-next" aria-label="' . $nextLabel . '">&#10095;</button>';
        $galleryHtml .= '</div>';
    }
}
$galleryHtml .= $kcV2 ? '</div></div>' : '</div>';

// v2: jen základní údaje + výbava a výhody (popis je v $mdDescHtml); prázdný blok se nevykreslí
$infoHtml = $kcV2 ? ($descHtml !== '<div class="moto-shortdesc"></div>' ? '<section class="moto-info md-info md-info--split">' . $descHtml . '</section>' : '') : '<section class="moto-info gr2">' . $descHtml . $galleryHtml . '</section>';

// Specs table (pořadí dle originálního webu)
$specsRows = [];
// Identifikace
if (!empty($moto['year']))    $specsRows[] = [t('detail.specYear'), $moto['year']];
if (!empty($moto['color']))   $specsRows[] = [t('detail.specColor'), htmlspecialchars($moto['color'])];
if (!empty($moto['engine_cc'])) $specsRows[] = [t('detail.specEngineCc'), numLoc($moto['engine_cc'], true) . ' ccm'];
if (!empty($moto['power_kw'])) {
    $kwVal = numLoc($moto['power_kw']) . ' kW';
    if (!empty($moto['power_hp'])) $kwVal .= ' (cca ' . numLoc($moto['power_hp']) . ' ' . t('detail.hpUnit') . ')';
    $specsRows[] = [t('detail.specEngineKw'), $kwVal];
}
if (!empty($moto['torque_nm'])) $specsRows[] = [t('detail.specTorque'), numLoc($moto['torque_nm']) . ' Nm'];
if (!empty($moto['engine_type'])) $specsRows[] = [t('detail.specEngineTypeRow'), $moto['engine_type']];
if (!empty($moto['transmission'])) $specsRows[] = [t('detail.specTransmission'), $moto['transmission']];
if (!empty($moto['drivetrain'])) {
    $dtMap = ['chain' => t('detail.drivetrainChain'), 'shaft' => t('detail.drivetrainShaft'), 'belt' => t('detail.drivetrainBelt')];
    $specsRows[] = [t('detail.specDrivetrain'), $dtMap[$moto['drivetrain']] ?? $moto['drivetrain']];
}
if (!empty($moto['top_speed_kmh'])) $specsRows[] = [t('detail.specTopSpeed'), $moto['top_speed_kmh'] . ' km/h'];
if (!empty($moto['fuel_consumption_l100km'])) $specsRows[] = [t('detail.specFuelConsumption'), 'cca ' . numLoc($moto['fuel_consumption_l100km']) . ' l/100 km'];
if (!empty($moto['fuel_type'])) $specsRows[] = [t('detail.specFuelType'), $moto['fuel_type']];
if (!empty($moto['fuel_tank_l'])) $specsRows[] = [t('detail.specFuelTank'), numLoc($moto['fuel_tank_l']) . ' l'];
if (!empty($moto['brake_type'])) $specsRows[] = [t('detail.specBrakeType'), $moto['brake_type']];
if (!empty($moto['has_abs'])) $specsRows[] = [t('detail.specAbs'), t('detail.specYes')];
if (!empty($moto['has_asc'])) $specsRows[] = [t('detail.specAsc'), t('detail.specYes')];
if (!empty($moto['weight_kg'])) $specsRows[] = [t('detail.specWeight'), numLoc($moto['weight_kg']) . ' kg'];
if (!empty($moto['seat_height_mm'])) $specsRows[] = [t('detail.specSeatHeight'), $moto['seat_height_mm'] . ' mm'];
if (!empty($moto['seats_count'])) $specsRows[] = [t('detail.specSeatsCount'), $moto['seats_count']];
$detailLicGroups = motoLicenseGroups($moto);
if ($detailLicGroups) {
    if (count($detailLicGroups) === 1 && $detailLicGroups[0] === 'N') {
        $specsRows[] = [t('detail.specLicense'), t('filters.licenseNone')];
    } else {
        // Více přijímaných skupin (např. A1 / B) → spojíme; 'N' z výpisu vynecháme.
        $nonChild = array_values(array_filter($detailLicGroups, function ($x) { return $x !== 'N'; }));
        $specsRows[] = [t('detail.specLicense'), t('detail.specLicenseGroup', ['group' => implode(' / ', $nonChild)])];
    }
}
if (!empty($moto['min_rental_days'])) $specsRows[] = [t('detail.specMinRental'), daysUnitLabel($moto['min_rental_days'])];
if (!empty($moto['max_rental_days'])) {
    $specsRows[] = [t('detail.specMaxRental'), daysUnitLabel($moto['max_rental_days'])];
}

// Návod / dokumenty — na celý řádek (popis motorky je už pod fotkou v sekci moto-shortdesc)
// Návod: PDF (manual_url ze storage) má přednost před externím odkazem (manual_external_url).
$manualHref = !empty($moto['manual_url']) ? $moto['manual_url'] : (!empty($moto['manual_external_url']) ? $moto['manual_external_url'] : '');
$manualHtml = $manualHref !== ''
    ? '<section class="moto-desc-block"><p><a class="btn btngreen" href="' . htmlspecialchars($manualHref) . '" target="_blank" rel="noopener">' . te('detail.userManual') . '</a></p></section>'
    : '';
// v1: návod nad parametry; v2: pod parametry (připojí se za </section> níže)
$descSpecsHtml = $kcV2 ? '' : $manualHtml;

// Technická specifikace — na desktopu dvě tabulky vedle sebe, na mobilu zůstává jedna (původní layout)
$descSpecsHtml .= '<section class="moto-specs"><h2>' . te('detail.specsTitle') . '</h2>';
if ($specsRows && $kcV2) {
    // v2: mřížka s ikonami (SVG doplní js/moto-detail-v2.js podle data-ico; popisek → klíč parametru)
    $mdIco = [];
    foreach (['specYear' => 'year', 'specColor' => 'color', 'specEngineCc' => 'engine', 'specEngineKw' => 'power', 'specTorque' => 'torque',
        'specEngineTypeRow' => 'engine', 'specTransmission' => 'gear', 'specDrivetrain' => 'chain', 'specTopSpeed' => 'speed',
        'specFuelConsumption' => 'fuel', 'specFuelType' => 'fuel', 'specFuelTank' => 'tank', 'specBrakeType' => 'brake', 'specAbs' => 'shield',
        'specAsc' => 'shield', 'specWeight' => 'weight', 'specSeatHeight' => 'height', 'specSeatsCount' => 'seats', 'specLicense' => 'lic',
        'specMinRental' => 'time', 'specMaxRental' => 'time'] as $mdK => $mdV) $mdIco[t('detail.' . $mdK)] = $mdV;
    $descSpecsHtml .= '<ul class="md-specs">';
    foreach ($specsRows as $mdI => $mdR) {
        $descSpecsHtml .= '<li class="md-spec lp-reveal" data-ico="' . ($mdIco[$mdR[0]] ?? 'dot') . '" style="--i:' . ($mdI % 4) . '"><span class="md-spec-l">' . $mdR[0] . '</span><span class="md-spec-v">' . $mdR[1] . '</span></li>';
    }
    $descSpecsHtml .= '</ul>';
} elseif ($specsRows) {
    $specHeaders = [t('detail.specHeaderParam'), t('detail.specHeaderValue')];
    // Mobilní zobrazení — jedna tabulka jako doposud
    $descSpecsHtml .= '<div class="moto-specs-mobile">' . renderTable($specHeaders, $specsRows) . '</div>';
    // Desktopové zobrazení — rozdělené na dvě poloviny vedle sebe
    $half = (int)ceil(count($specsRows) / 2);
    $leftRows = array_slice($specsRows, 0, $half);
    $rightRows = array_slice($specsRows, $half);
    $descSpecsHtml .= '<div class="moto-specs-desktop gr2"><div>'
        . renderTable($specHeaders, $leftRows)
        . '</div><div>'
        . (!empty($rightRows) ? renderTable($specHeaders, $rightRows) : '')
        . '</div></div>';
}
$descSpecsHtml .= '</section>';
if ($kcV2) $descSpecsHtml .= $manualHtml;

// Pricing table — názvy dnů ze slovníku
$days = [t('days.mon'), t('days.tue'), t('days.wed'), t('days.thu'), t('days.fri'), t('days.sat'), t('days.sun')];
$priceKeys = ['price_mon', 'price_tue', 'price_wed', 'price_thu', 'price_fri', 'price_sat', 'price_sun'];
$priceRows = [];
foreach ($days as $i => $day) {
    $p = $moto[$priceKeys[$i]] ?? 0;
    if ($p) $priceRows[] = [$day, formatPrice($p)];
}

$pricesHtml = '<section class="moto-prices' . ($kcV2 ? ' moto-prices--kc' : ' gr2') . '"><div><h2>' . te('detail.priceTitle') . '</h2>' .
    '<p>' . te('detail.priceLead') . '</p>';
if ($priceRows) $pricesHtml .= renderTable([t('detail.priceHeaderDay'), t('detail.priceHeaderPrice')], $priceRows);
// Vozík/přívěs (is_trailer) se půjčuje samostatně bez výbavy — větu „V ceně je zahrnuta výbava…" nezobrazujeme.
if (empty($moto['is_trailer'])) $pricesHtml .= $kcV2
    ? '<div class="md-gear lp-reveal"><span class="md-gear-ico" aria-hidden="true"><i class="g-helmet"></i><i class="g-jacket"></i><i class="g-pants"></i><i class="g-gloves"></i></span><p>' . t('detail.priceIncludes') . '</p></div>'
    : '<p>' . t('detail.priceIncludes') . '</p>';
$pricesHtml .= '</div>';

// Kalendář — zůstane jako JS (interaktivní komponenta), labely propagujeme do JS.
// Min. délka pronájmu se NEZOBRAZUJE pod kalendářem — uživatel ji vidí v tabulce
// specifikací výše (řádek "Minimální délka pronájmu") a vynucuje se na rezervační
// stránce. Default je 1 den, tj. ve výchozím stavu žádné omezení.
$calId = 'detail-cal-' . $moto['id'];
if ($kcV2) {
    // v2 (pořadí 2026-10-22, zadání majitele): hero → garance → recenze → „Vyber si termín“ → ceník → informace
    // → podobné → outro. Bloky se skládají až v $content níže; ceník je samostatná sekce.
    // Garance (kompaktní), recenze (nejvýš 3, o tomhle modelu napřed), kalkulačka: pages/katalog-detail-v2.php
    $pricesHtml .= '</section>';
    $mdB = mdV2Blocks($sb, $motos, $moto, $mdT);
    $mdGuarHtml = $mdB['guar']; $mdRevHtml = $mdB['rev']; $mdCalcHtml = $mdB['calc'];
}
else $pricesHtml .= '<div class="moto-reservation"><h2>' . te('detail.availabilityTitle') . '</h2>' .
    '<p>' . te('detail.availabilityLead') . '</p>' .
    '<div id="' . $calId . '" class="calendar-placeholder"><div class="loading-overlay"><span class="spinner"></span> ' . te('detail.calendarLoading') . '</div></div>' .
    '<div class="calendar-icons gr3"><div><span class="cicon loosely">&nbsp;</span> ' . te('detail.calendarFree') . '</div><div><span class="cicon occupied">&nbsp;</span> ' . te('detail.calendarOccupied') . '</div><div><span class="cicon unconfirmed">&nbsp;</span> ' . te('detail.calendarPending') . '</div></div>' .
    '<div id="' . $calId . '-banner" style="display:none"></div>' .
    '<div class="reservation-btn"><a id="' . $calId . '-reserve-btn" class="btn btngreen" href="' . BASE_URL . '/rezervace?moto=' . htmlspecialchars($moto['id']) . '">' . te('detail.calendarGoToReservation') . '</a></div>' .
'</div></section>';

// Podobné motorky
$related = array_filter($motos, function($m) use ($moto) {
    if ($m['id'] === $moto['id']) return false;
    $sameLP = ($m['license_required'] ?? '') === ($moto['license_required'] ?? '');
    $sameCat = ($m['category'] ?? '') === ($moto['category'] ?? '');
    return $sameLP || $sameCat;
});
usort($related, function($a, $b) use ($moto) {
    $aScore = (($a['category'] ?? '') === ($moto['category'] ?? '') ? 2 : 0) + (($a['license_required'] ?? '') === ($moto['license_required'] ?? '') ? 1 : 0);
    $bScore = (($b['category'] ?? '') === ($moto['category'] ?? '') ? 2 : 0) + (($b['license_required'] ?? '') === ($moto['license_required'] ?? '') ? 1 : 0);
    return $bScore - $aScore;
});
$related = array_slice($related, 0, 4);

$relatedHtml = '';
if ($related) {
    $relatedHtml = '<section class="moto-related"><h2>' . te('detail.relatedTitle') . '</h2><div class="gr4">';
    foreach ($related as $m) {
        $relatedHtml .= '<section aria-label="' . te('filters.aria.catalog') . '">' . renderMotoCard($m) . '</section>';
    }
    $relatedHtml .= '</div></section>';
}

// Inline JS pro kalendář (interaktivní komponenta — zůstává v JS)
$calMonths = [t('months.1'), t('months.2'), t('months.3'), t('months.4'), t('months.5'), t('months.6'), t('months.7'), t('months.8'), t('months.9'), t('months.10'), t('months.11'), t('months.12')];
$calDayNames = [t('days.short.mon'), t('days.short.tue'), t('days.short.wed'), t('days.short.thu'), t('days.short.fri'), t('days.short.sat'), t('days.short.sun')];
// Pořadí Sun-first pro getDay() (0=Sun)
$calDayFull = [t('days.short.sun'), t('days.short.mon'), t('days.short.tue'), t('days.short.wed'), t('days.short.thu'), t('days.short.fri'), t('days.short.sat')];
$calStartLabel = t('detail.calendarStartSelected', ['date' => '__DATE__']);
$calRangeLabel = t('detail.calendarRangeSelected', ['start' => '__START__', 'end' => '__END__']);
$calClearLabel = t('detail.calendarClearSelection');

// Pro AI agenta — kontext aktuálně prohlížené motorky (značka, model, kategorie, cena, výkon).
// Widget si tohle čte z window.MOTOGO_PAGE_CTX a posílá s každou zprávou, ať agent ví,
// na co se zákazník dívá, když řekne "rezervuj mi tuhle motorku".
$aiPageCtx = json_encode([
    'type' => 'moto_detail',
    'moto_id' => $moto['id'] ?? null,
    'brand' => $moto['brand'] ?? null,
    'model' => $moto['model'] ?? null,
    'category' => $moto['category'] ?? null,
    'license_required' => $moto['license_required'] ?? null,
    'power_kw' => $moto['power_kw'] ?? null,
    'price_min_kc' => getMinPrice($moto) ?: null,   // sloupec price_min neexistuje — nejnižší denní cena
    'license_groups' => motoLicenseGroups($moto),
    'status' => $moto['status'] ?? null,
    'available_today' => $isAvailableToday,
], JSON_UNESCAPED_UNICODE);

$calendarJs = '<script>
window.MOTOGO_PAGE_CTX = ' . $aiPageCtx . ';
var SUPABASE_URL = ' . json_encode(SUPABASE_URL) . ';
var SUPABASE_ANON_KEY = ' . json_encode(SUPABASE_ANON_KEY) . ';
var MOTO_ID = ' . json_encode($moto['id']) . ';
var CAL_ID = ' . json_encode($calId) . ';
var CAL_I18N = {
  months: ' . json_encode($calMonths, JSON_UNESCAPED_UNICODE) . ',
  dayNames: ' . json_encode($calDayNames, JSON_UNESCAPED_UNICODE) . ',
  dayFull: ' . json_encode($calDayFull, JSON_UNESCAPED_UNICODE) . ',
  startSelectedTpl: ' . json_encode($calStartLabel, JSON_UNESCAPED_UNICODE) . ',
  rangeSelectedTpl: ' . json_encode($calRangeLabel, JSON_UNESCAPED_UNICODE) . ',
  clearLabel: ' . json_encode($calClearLabel, JSON_UNESCAPED_UNICODE) . '
};

(function(){
  var _calState = {};
  function formatDateCal(iso){
    if(!iso) return "";
    var d = new Date(iso);
    return d.getDate()+"."+(d.getMonth()+1)+"."+d.getFullYear();
  }
  async function fetchBookings(motoId){
    try {
      var r = await fetch(SUPABASE_URL+"/rest/v1/rpc/get_moto_booked_dates",{
        method:"POST",headers:{"apikey":SUPABASE_ANON_KEY,"Authorization":"Bearer "+SUPABASE_ANON_KEY,"Content-Type":"application/json"},
        body:JSON.stringify({p_moto_id:motoId})
      });
      return await r.json();
    } catch(e){ return []; }
  }
  // Den jako UTC ms z kalendarniho data (krok po 864e5 bez posunu DST)
  function dayUtc(v){
    if(v==null||v==="") return NaN;
    var m=/^([0-9]{4})-([0-9]{2})-([0-9]{2})/.exec(String(v));
    if(m) return Date.UTC(+m[1],m[2]-1,+m[3]);
    var t=new Date(v); return Date.UTC(t.getFullYear(),t.getMonth(),t.getDate());
  }
  function buildBookedDays(bookings){
    var bookedDays = {}, now = new Date();
    (bookings||[]).forEach(function(b){
      var s=dayUtc(b.start_date),e=dayUtc(b.end_date),d=s;
      var isPending=b.status==="pending",createdAt=b.created_at?new Date(b.created_at):null;
      var isRecent=createdAt&&(now-createdAt)<4*60*60*1000;
      var status=(isPending&&isRecent)?"unconfirmed":"occupied";
      while(d<=e){var key=new Date(d).toISOString().split("T")[0];bookedDays[key]=status;d+=864e5;}
    });
    return bookedDays;
  }
  async function buildCalendar(){
    var el = document.getElementById(CAL_ID); if(!el) return;
    var bookings = await fetchBookings(MOTO_ID);
    var bookedDays = buildBookedDays(bookings);
    var now = new Date();
    _calState={year:now.getFullYear(),month:now.getMonth(),bookedDays:bookedDays,motoId:MOTO_ID,startDate:null,endDate:null};
    renderMonth();
    startLiveRefresh();
  }
  // Real-time refresh — pending bookings se zobrazí všem v 30s okně (anon RLS bypass přes get_moto_booked_dates RPC)
  var _liveTimer = null;
  function startLiveRefresh(){
    if(_liveTimer) return;
    _liveTimer = setInterval(async function(){
      var el = document.getElementById(CAL_ID);
      if(!el){ clearInterval(_liveTimer); _liveTimer = null; return; }
      var bookings = await fetchBookings(MOTO_ID);
      var fresh = buildBookedDays(bookings);
      if(JSON.stringify(fresh) !== JSON.stringify(_calState.bookedDays)){
        _calState.bookedDays = fresh;
        renderMonth();
      }
    }, 30000);
  }
  function renderMonth(){
    var el=document.getElementById(CAL_ID);if(!el)return;
    var s=_calState,y=s.year,m=s.month;
    var months=CAL_I18N.months;
    var dayNames=CAL_I18N.dayNames,dayFull=CAL_I18N.dayFull;
    var firstDay=new Date(y,m,1),lastDay=new Date(y,m+1,0);
    var startDow=(firstDay.getDay()+6)%7,todayStr=new Date().toISOString().split("T")[0];
    var sd=s.startDate,ed=s.endDate;
    var html=\'<div class="cal-nav"><button onclick="calPrev()">&larr;</button><span>\'+months[m]+" "+y+\'</span><button onclick="calNext()">&rarr;</button></div>\';
    html+=\'<div class="cal-grid">\';
    dayNames.forEach(function(d){html+=\'<div class="cal-header">\'+d+"</div>";});
    for(var i=0;i<startDow;i++)html+=\'<div class="cal-day empty"></div>\';
    for(var d=1;d<=lastDay.getDate();d++){
      var ds=y+"-"+String(m+1).padStart(2,"0")+"-"+String(d).padStart(2,"0");
      var booked=s.bookedDays[ds],isPast=ds<todayStr;
      var inRange=sd&&ed&&ds>=sd&&ds<=ed,isStart=sd&&ds===sd,isEnd=ed&&ds===ed;
      var dayOfWeek=dayFull[new Date(y,m,d).getDay()];
      var bg,color,cursor="default",border="none";
      if(isPast||booked==="occupied"){bg="#444";color="#fff";cursor="not-allowed";}
      else if(booked==="unconfirmed"){bg="#fff";color="#333";cursor="not-allowed";border="2px solid #ccc";}
      else if(isStart||isEnd){bg="#0d6e0d";color="#fff";cursor="pointer";border="2px solid #fff";}
      else if(inRange){bg="#0d6e0d";color="#fff";cursor="pointer";border="2px solid #fff";}
      else{bg="#74FB71";color="#0b0b0b";cursor="pointer";}
      var canClick=!isPast&&!booked;
      var style="background:"+bg+";color:"+color+";cursor:"+cursor+";border:"+border+";border-radius:12px;";
      var click=canClick?" onclick=\"calPick(\'"+ds+"\')\"":"";
      html+=\'<div class="cal-day" style="\'+style+\'"\'+click+\'><span style="font-size:.65rem;opacity:.7;display:block;line-height:1">\'+dayOfWeek+"</span><span style=\"font-weight:700\">"+d+"</span></div>";
    }
    html+="</div>";el.innerHTML=html;
  }
  window.calPick=function(ds){
    var s=_calState;
    if(!s.startDate||s.endDate){s.startDate=ds;s.endDate=null;}
    else if(ds<s.startDate){s.startDate=ds;s.endDate=null;}
    else{s.endDate=ds;}
    renderMonth();updateBanner();updateBtn();
  };
  function updateBanner(){
    var ban=document.getElementById(CAL_ID+"-banner");if(!ban)return;
    var s=_calState;
    if(!s.startDate){ban.style.display="none";return;}
    var clearBtn=\'<span class="btn" style="background:#0b0b0b;color:#74FB71;padding:6px 14px;font-size:.85rem;cursor:pointer;border-radius:20px" onclick="calReset()">\'+CAL_I18N.clearLabel+\'</span>\';
    if(!s.endDate){
      ban.style.display="block";
      var startMsg=CAL_I18N.startSelectedTpl.replace("__DATE__", formatDateCal(s.startDate));
      ban.innerHTML=\'<div style="background:#74FB71;color:#0b0b0b;padding:12px 16px;border-radius:25px;margin:12px 0;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><span>\'+startMsg+\'</span>\'+clearBtn+\'</div>\';
      return;
    }
    ban.style.display="block";
    var rangeMsg=CAL_I18N.rangeSelectedTpl.replace("__START__", formatDateCal(s.startDate)).replace("__END__", formatDateCal(s.endDate));
    ban.innerHTML=\'<div style="background:#74FB71;color:#0b0b0b;padding:14px 18px;border-radius:25px;margin:12px 0;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><span style="font-size:1.05rem">\'+rangeMsg+\'</span>\'+clearBtn+\'</div>\';
  }
  function updateBtn(){
    var s=_calState;var btn=document.getElementById(CAL_ID+"-reserve-btn");if(!btn)return;
    var href="' . BASE_URL . '/rezervace?moto="+s.motoId;
    if(s.startDate)href+="&start="+s.startDate;
    if(s.endDate)href+="&end="+s.endDate;
    btn.href=href;
  }
  window.calReset=function(){_calState.startDate=null;_calState.endDate=null;renderMonth();updateBanner();updateBtn();};
  window.calPrev=function(){_calState.month--;if(_calState.month<0){_calState.month=11;_calState.year--;}renderMonth();};
  window.calNext=function(){_calState.month++;if(_calState.month>11){_calState.month=0;_calState.year++;}renderMonth();};
  buildCalendar();
})();
</script>';

// Sdílená SEO outro sekce — Velín → Texty webu → Detail motorky
$motoDetailDefaults = [
    // = znění majitele ve Velíně (web.katalog_detail.outro.*, 2026-10); jazyk bez překladu ve Velínu bere lang/v2/<lang>
    'outro' => [
        'title' => 'Půjčení motorky bez obav a stresu',
        'body1' => 'Všechny motorky v naší flotile pečlivě udržujeme — pravidelný servis, kontrola pneumatik, brzd a celkového stavu stroje jsou samozřejmost. Před každým vyzvednutím motorku připravíme, prohlédneme její stav, vyfotíme a vystavíme předávací protokol.<br>Motocykly půjčujeme <strong>bez kauce (i při první rezervaci)</strong> a check-in si uděláš jednoduše <strong>online</strong> sám/sama z pohodlí domova. <strong>Rezervaci můžeš i po zaplacení dál spravovat.</strong> Potřebuješ změnit termín? Vyměnit motorku? Prodloužit výpůjčku? Není problém. Úpravy můžeš provádět opakovaně na webu v sekci <strong>Upravit rezervaci</strong> nebo ve své <strong>aplikaci</strong> MotoGo24 — a to dokonce 1 den před výpůjčkou dle VOP.',
        'body2' => '<strong>S našimi motorkami můžeš bez obav vyrazit do zahraničí — i mimo EU!</strong> Stačí se řídit pokyny v zelené kartě. <strong>Neomezujeme ani najeté kilometry</strong>, takže nemusíš mít strach z doplatků za překročené limity — u nás žádné nenajdeš.<br>Pokud bys cestou narazil/a na jakýkoliv problém, jednoduše nás kontaktuj. <strong>Pro naše zákazníky jsme na telefonu k dispozici 24/7.</strong>',
    ],
];
$MDC = $sb->siteContent('katalog_detail', $motoDetailDefaults);
$motoOutroT = $MDC['outro']['title'] ?? $motoDetailDefaults['outro']['title'];
$motoOutroB1 = $MDC['outro']['body1'] ?? $motoDetailDefaults['outro']['body1'];
$motoOutroB2 = $MDC['outro']['body2'] ?? $motoDetailDefaults['outro']['body2'];
$motoOutroHtml = '<section class="moto-detail-outro">'
    . '<h2 data-cms-key="web.katalog_detail.outro.title">' . sanitizeHtml($motoOutroT) . '</h2>'
    . '<p data-cms-key="web.katalog_detail.outro.body1">' . sanitizeHtml($motoOutroB1) . '</p>'
    . '<p data-cms-key="web.katalog_detail.outro.body2">' . sanitizeHtml($motoOutroB2) . '</p>'
    . '</section>';

$content = '<main id="content"><div class="container">' . $bc .
    '<article class="moto-detail ccontent' . ($kcV2 ? ' md' : '') . '">' .
        ($kcV2
            ? '<header class="md-hero">' . $navHtml . $galleryHtml . $headerHtml . '</header>' . $mdGuarHtml . $mdRevHtml . $mdCalcHtml .
                $pricesHtml . $infoHtml . $descSpecsHtml . $mdDescHtml
            : '<header>' . $navHtml . $headerHtml . '</header>' . $infoHtml . $descSpecsHtml . $pricesHtml) .
        $relatedHtml . $motoOutroHtml .
    '</article></div></main>' . ($kcV2 ? $mdSticky : '') . $calendarJs;

// ===== Product + Vehicle (Motorcycle subtype) JSON-LD =====
// AI agenti dostávají kompletní popis motorky: motor, výkon, kapacita,
// cena per den (UnitPriceSpecification), dostupnost (InStock/OutOfStock dle dnes),
// brand, fotky, kategorie ŘP. Schema.org Motorcycle dědí z Vehicle.
$minPrice = getMinPrice($moto);
$availability = $isAvailableToday ? 'https://schema.org/InStock' : 'https://schema.org/PreOrder';
$motoUrl = siteCanonicalUrl('/katalog/' . $motoId);

// Sbírej všechny obrázky (ne jen mainImg)
$schemaImages = [];
if ($mainImg) $schemaImages[] = $mainImg;
if (!empty($moto['images']) && is_array($moto['images'])) {
    foreach ($moto['images'] as $img) {
        $u = imgUrl($img);
        if ($u && !in_array($u, $schemaImages, true)) $schemaImages[] = $u;
    }
}
if (empty($schemaImages)) $schemaImages[] = siteOrigin() . '/gfx/logo.svg';

// Per-day pricing → UnitPriceSpecification[]
$dayMap = ['mon' => 'Monday', 'tue' => 'Tuesday', 'wed' => 'Wednesday', 'thu' => 'Thursday', 'fri' => 'Friday', 'sat' => 'Saturday', 'sun' => 'Sunday'];
$priceSpecs = [];
foreach ($dayMap as $short => $long) {
    $p = (float)($moto['price_' . $short] ?? 0);
    if ($p > 0) {
        $priceSpecs[] = '{"@type":"UnitPriceSpecification","price":' . $p . ',"priceCurrency":"CZK","unitCode":"DAY","name":' . json_encode(t('ld.priceDay', ['day' => $long]), JSON_UNESCAPED_UNICODE) . ',"eligibleQuantity":{"@type":"QuantitativeValue","unitCode":"DAY","value":1}}';
    }
}

// Vehicle properties — všechno co máme v DB
$vehicleProps = [];
$vehicleProps[] = '"vehicleSpecialUsage":"https://schema.org/RentalVehicleUsage"';
if (!empty($moto['year']))           $vehicleProps[] = '"vehicleModelDate":' . json_encode((string)$moto['year']);
if (!empty($moto['mileage']))        $vehicleProps[] = '"mileageFromOdometer":{"@type":"QuantitativeValue","value":' . (int)$moto['mileage'] . ',"unitCode":"KMT"}';
if (!empty($moto['weight_kg']))      $vehicleProps[] = '"weight":{"@type":"QuantitativeValue","value":' . (float)$moto['weight_kg'] . ',"unitCode":"KGM"}';
if (!empty($moto['fuel_tank_l']))    $vehicleProps[] = '"fuelCapacity":{"@type":"QuantitativeValue","value":' . (float)$moto['fuel_tank_l'] . ',"unitCode":"LTR"}';
if (!empty($moto['seat_height_mm'])) $vehicleProps[] = '"height":{"@type":"QuantitativeValue","value":' . (float)$moto['seat_height_mm'] . ',"unitCode":"MMT","name":' . json_encode(t('ld.seatHeight'), JSON_UNESCAPED_UNICODE) . '}';
// VIN ani SPZ do strukturovaných dat nepatří (údaj konkrétního vozidla bez přínosu pro vyhledávání) — 2026-11-28.

// Engine — kombinace výkon + zdvih
$engineParts = [];
if (!empty($moto['power_kw']))    $engineParts[] = '"enginePower":{"@type":"QuantitativeValue","value":' . (float)$moto['power_kw'] . ',"unitCode":"KWT"}';
if (!empty($moto['torque_nm']))   $engineParts[] = '"torque":{"@type":"QuantitativeValue","value":' . (float)$moto['torque_nm'] . ',"unitCode":"NU"}';
if (!empty($moto['engine_cc']))   $engineParts[] = '"engineDisplacement":{"@type":"QuantitativeValue","value":' . (float)$moto['engine_cc'] . ',"unitCode":"CMQ"}';
if (!empty($moto['engine_type'])) $engineParts[] = '"name":' . json_encode((string)$moto['engine_type'], JSON_UNESCAPED_UNICODE);
if (!empty($engineParts)) {
    $vehicleProps[] = '"vehicleEngine":{"@type":"EngineSpecification",' . implode(',', $engineParts) . '}';
}

// Bez `audience` a `requiresSubscription`: Google u produktu přijímá jen PeopleAudience s pevnými hodnotami
// věku (0 / 0,25 / 1 / 5 / 13) — „Audience + requiredMinAge 18“ hlásil Search Console u 20 motorek jako
// „Neplatný typ objektu v poli audience“; requiresSubscription k produktu nepatří. Skupina ŘP je v textu stránky.

// Branch info → seller
$sellerBlock = '';
if (is_array($branch) && !empty($branch['name'])) {
    $sellerBlock = ',"seller":{"@type":"Organization","name":' . json_encode($branch['name'], JSON_UNESCAPED_UNICODE)
        . ',"address":{"@type":"PostalAddress","streetAddress":' . json_encode($branch['address'] ?? '', JSON_UNESCAPED_UNICODE)
        . ',"addressLocality":' . json_encode($branch['city'] ?? '', JSON_UNESCAPED_UNICODE)
        . ',"addressCountry":"CZ"}}';
}

// Bez aggregateRating: hodnocení na webu patří půjčovně jako celku (Google recenze firmy), ne konkrétní
// motorce — pravidla Googlu pro hvězdičky u produktu chtějí recenze právě toho produktu. Dřív se sem
// dávalo průměrné hodnocení firmy z tabulky reviews (≥ 3 recenze) ke každé motorce.

$offerBlock = '{"@type":"Offer","priceCurrency":"CZK","price":' . json_encode($minPrice)
    . ',"availability":' . json_encode($availability)
    . ',"url":' . json_encode($motoUrl)
    . ',"priceValidUntil":' . json_encode(date('Y-m-d', strtotime('+1 year')))
    . ',"businessFunction":"https://purl.org/goodrelations/v1#LeaseOut"'
    . ',"itemCondition":"https://schema.org/UsedCondition"'
    . (!empty($priceSpecs) ? ',"priceSpecification":[' . implode(',', $priceSpecs) . ']' : '')
    . ($sellerBlock !== '' ? $sellerBlock : '')
    . '}';

// brand: Google Merchant listing vyžaduje globální identifikátor (gtin/mpn/brand).
// DB sloupec `brand` může být NULL (demo/seed motorky) → fallback na první slovo
// modelu (typicky výrobce, např. "Honda CB500" → "Honda"), v krajním případě
// MotoGo24. Brand tak emitujeme VŽDY → odstraní varování "Nebyl poskytnut globální
// identifikátor" v Search Console.
$brandName = trim((string)($moto['brand'] ?? ''));
if ($brandName === '') {
    $modelWords = preg_split('/\s+/', trim((string)($moto['model'] ?? '')), -1, PREG_SPLIT_NO_EMPTY);
    $brandName = $modelWords[0] ?? '';
}
if ($brandName === '') $brandName = 'MotoGo24';
$brandBlock = ',"brand":{"@type":"Brand","name":' . json_encode($brandName, JSON_UNESCAPED_UNICODE) . '}';
$catBlock = !empty($moto['category']) ? ',"category":' . json_encode((string)$moto['category'], JSON_UNESCAPED_UNICODE) : '';
$colorBlock = !empty($moto['color']) ? ',"color":' . json_encode((string)$moto['color'], JSON_UNESCAPED_UNICODE) : '';
// sku = stabilní interní ID motorky (je už v adrese stránky). SPZ se nezveřejňuje a u dětských motorek
// bez SPZ dávala „Neplatná hodnota v poli sku“ (mezery) — Search Console 11/2026, 2 motorky.
$skuVal = trim((string)($moto['id'] ?? ''));
$skuBlock = $skuVal !== '' ? ',"sku":' . json_encode($skuVal) : '';

// popis bez HTML entit (&nbsp; z editoru Velínu se dřív dostalo do JSON-LD doslova)
$descForSchema = $motoDesc !== '' ? trim(preg_replace('/[\s\x{00A0}]+/u', ' ', html_entity_decode(strip_tags($motoDesc), ENT_QUOTES | ENT_HTML5, 'UTF-8'))) : ($moto['model'] ?? '');

$productSchema = '
  <script type="application/ld+json">
  {"@context":"https://schema.org","@type":["Product","Motorcycle"],"name":' . json_encode($moto['model'], JSON_UNESCAPED_UNICODE)
  . ',"description":' . json_encode($descForSchema, JSON_UNESCAPED_UNICODE)
  . ',"image":' . json_encode($schemaImages)
  . ',"url":' . json_encode($motoUrl)
  . $brandBlock . $catBlock . $colorBlock . $skuBlock
  . ',' . implode(',', $vehicleProps)
  . ',"offers":' . $offerBlock
  . '}
  </script>';

// LCP preload — prohlížeč začne stahovat hlavní fotku ještě před parsováním CSS/JS.
// Použijeme imagesrcset/sizes ať preload odpovídá tomu, co reálně požaduje <img> tag.
$preloadHero = [];
if (!empty($allImages)) {
    $preloadHero[] = [
        'as' => 'image',
        'href' => imgUrlSized($allImages[0], 1200),
        'imagesrcset' => imgSrcset($allImages[0], [600, 900, 1200, 1600]),
        'imagesizes' => '(max-width: 768px) 100vw, 60vw',
        'fetchpriority' => 'high',
    ];
}

// Bohata meta description: model + spec + standardni kontext. Bez teto skladacky
// byl Seobility 'meta description too short' u motorek bez DB description (jen
// fallback ~70 znaku). Ridime se 150-180 znaky (Google snippet cap).
// Česky (SEO revize 2026-11-27): titulek i popis skládá katalogMotoSeoCs() (pages/katalog-detail-v2.php) —
// „Pronájem motorky {model} (…) v Mezné u Pelhřimova od X Kč/den. Bez kauce, …“ z celých vět, bez přilepeného
// popisu z DB a bez useknutí; ostatní jazyky zůstávají na původní skládačce níže.
if (mgIsCs()) {
    [$pageTitle, $metaDescBuilt] = katalogMotoSeoCs($moto);
} else {
    $pageTitle = $model . ' ' . t('detail.titleSuffix');
    $metaDescParts = [];
    $metaDescParts[] = str_replace('{model}', (string)($moto['model'] ?? 'MotoGo24'), t('detail.metaRent'));
    $metaDescSpec = [];
    if (!empty($moto['engine_cc'])) $metaDescSpec[] = $moto['engine_cc'] . ' ccm';
    if (!empty($moto['power_kw']))  $metaDescSpec[] = $moto['power_kw'] . ' kW';
    if (!empty($moto['category']))  $metaDescSpec[] = mb_strtolower(categoryLabel($moto['category']), 'UTF-8');
    if ($metaDescSpec) $metaDescParts[0] .= ' (' . implode(', ', $metaDescSpec) . ')';
    // Místo = město pobočky motorky (motorky z Velkých Němčic dřív hlásily „Pelhřimov“)
    $metaDescParts[] = str_replace('{place}', trim((string)(is_array($branch) && !empty($branch['city']) ? $branch['city'] : 'Pelhřimov')), t('detail.metaNoDeposit'));
    if ($motoDesc !== '') {
        $metaDescParts[] = trim(html_entity_decode(strip_tags($motoDesc), ENT_QUOTES | ENT_HTML5, 'UTF-8'));   // bez &amp;#039; (escapuje se jen jednou níže)
    } else {
        $metaDescParts[] = t('detail.metaDefault');
    }
    // Věty za tečkou s velkým písmenem („…). Bez kauce u…“)
    $metaDescParts = array_map(function ($x) { $x = (string)$x; return mb_strtoupper(mb_substr($x, 0, 1, 'UTF-8'), 'UTF-8') . mb_substr($x, 1, null, 'UTF-8'); }, array_values(array_filter($metaDescParts)));
    $metaDescBuilt = implode('. ', $metaDescParts) . '.';
    // Seobility limit ~1000 px = ~140 znaku (Czech s diakritikou ~7 px/znak).
    // 155 znaku produkovalo 1004-1019 px (tesne nad limit) — sniženo na 140.
    $metaDescBuilt = mb_substr(preg_replace('/\s+/', ' ', $metaDescBuilt), 0, 140);
    // Trim na hranici slova, aby nebyla seknuta uprostred.
    $metaDescBuilt = preg_replace('/\s+\S*$/u', '', $metaDescBuilt);
}

$mdMeta = [];
if ($kcV2) {
    $mdMeta = kcPageMeta();
    array_push($mdMeta['styles'], '/css/landing-trust.css', '/css/landing-guar.css', '/css/moto-detail-v2.css');
    array_push($mdMeta['scripts'], '/js/landing.js', '/js/moto-detail-v2.js', '/js/live-viewers.js');
    $mdMeta['body_class'] = trim(($mdMeta['body_class'] ?? '') . ' md-v2');
}
if (function_exists('subInjectBanner')) $content = subInjectBanner($content, 'moto'); // Předplatné: pás jen při otevřeném prodeji
renderPage($pageTitle, $content, '/katalog/' . $motoId, $mdMeta + [
    'description' => $metaDescBuilt,   // escapuje renderPage (dřív dvakrát → &amp;#039;)
    'keywords' => t('detail.descKeywords', ['model' => $moto['model'] ?? '']),
    // SEO: og:image MAX 1200px / quality 85 (Facebook/Twitter optimal). Predtim
    // raw URL z Supabase = 3-5 MB jpg (Seobility 'Large file size' issue).
    'og_image' => $mainImg ? imgUrlSized($moto['image_url'] ?? (!empty($rawImages) ? $rawImages[0] : ''), 1200, 85) : null,
    'og_type' => 'product',
    'schema' => $productSchema,
    'preload' => $preloadHero,
    'breadcrumbs' => [['name' => t('breadcrumb.home'), 'url' => siteCanonicalUrl('/')], ['name' => t('breadcrumb.catalog'), 'url' => siteCanonicalUrl('/katalog')], ['name' => $moto['model'], 'url' => siteCanonicalUrl('/katalog/') . $motoId]],
]);
