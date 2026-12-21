<?php
// ===== MotoGo24 Web PHP — Dynamický XML Sitemap =====
// Per-doména: každá TLD servíruje vlastní sitemap se svým primárním jazykem
// (motogo24.cz → cs, .com → en, .at → de, .es → es, .pl → pl, .fr → fr, .nl → nl).
// Každý <url> entry má kompletní cross-domain hreflang alternates
// (<xhtml:link rel="alternate" hreflang="…">) — Google si tak složí celou
// mřížku jazyků mezi doménami.
// U motorek a produktů přidáváme <image:image> rozšíření (Google Image SEO + AI vyhledávače).
// lastmod se bere z reálných updated_at pokud existují, jinak dnešní datum.

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/i18n.php';
require_once __DIR__ . '/supabase.php';

header('Content-Type: application/xml; charset=utf-8');

// Doménová detekce — určuje, na které doméně se sitemap servíruje.
// Base URL = origin pro doménový default jazyk (.fr → motogo24.fr atd.).
$primaryLang = i18nSiteDefaultLang();
$base = i18nOriginForLang($primaryLang);
// lastmod = poslední SKUTEČNÁ změna obsahu (Google: ne datum vygenerování). Statické a regionální
// stránky: SITEMAP_CONTENT_DATE (posunout při věcné změně jejich textů); neznámé datum = bez lastmod.
const SITEMAP_CONTENT_DATE = '2026-12-21';
$today = '';
$sb = new SupabaseClient();

// Vyrenderuje <xhtml:link rel="alternate"...> pro všechny jazyky pro daný path.
// Cross-domain: každý jazyk má vlastní TLD (.cz/.com/.at/.es/.pl/.fr/.nl).
function sitemapAlternates($path) {
    if (!defined('I18N_SUPPORTED')) return '';
    $live = defined('I18N_HREFLANG_LIVE') ? I18N_HREFLANG_LIVE : [];
    $out = '';
    foreach (I18N_SUPPORTED as $code) {
        // SEO: hreflang odkazy jen na zive domeny — viz I18N_HREFLANG_LIVE.
        if (isset($live[$code]) && $live[$code] === false) continue;
        // /pujcovna-motorek česky neexistuje (301 na úvodní stránku, index.php) → bez české alternativy
        if ($code === 'cs' && $path === '/pujcovna-motorek') continue;
        $href = i18nUrlForLang($code, $path);
        $out .= '    <xhtml:link rel="alternate" hreflang="' . htmlspecialchars($code) . '" href="' . htmlspecialchars($href) . '"/>' . "\n";
    }
    $out .= '    <xhtml:link rel="alternate" hreflang="x-default" href="' . htmlspecialchars(i18nUrlForLang('en', $path)) . '"/>' . "\n";
    return $out;
}

// Vyrenderuje <image:image> rozšíření — pole URL fotek + popisek.
function sitemapImages($urls, $caption, $base) {
    if (empty($urls)) return '';
    $out = '';
    foreach ($urls as $u) {
        if (!$u) continue;
        // Absolutní URL (Supabase storage je už absolutní; relativní převeď na current base)
        if (strpos($u, 'http') !== 0) {
            $u = $base . '/' . ltrim($u, '/');
        }
        $out .= '    <image:image>' . "\n"
              . '      <image:loc>' . htmlspecialchars($u) . '</image:loc>' . "\n";
        if ($caption !== '') {
            $out .= '      <image:caption>' . htmlspecialchars($caption) . '</image:caption>' . "\n";
        }
        $out .= '    </image:image>' . "\n";
    }
    return $out;
}

function sitemapEntry($base, $path, $changefreq, $priority, $lastmod, $alternates = true, $images = '') {
    $alt = $alternates ? sitemapAlternates($path) : '';
    // <loc> v primárním jazyce domény = lokalizovaný slug (.com → /catalog,
    // .at → /motorradverleih, …). i18nUrlForLang kanonizuje a přeloží cestu.
    $loc = i18nUrlForLang(i18nSiteDefaultLang(), $path);
    return '  <url>' . "\n"
         . '    <loc>' . htmlspecialchars($loc) . '</loc>' . "\n"
         . ($lastmod !== '' ? '    <lastmod>' . $lastmod . '</lastmod>' . "\n" : '')
         . '    <changefreq>' . $changefreq . '</changefreq>' . "\n"
         . '    <priority>' . $priority . '</priority>' . "\n"
         . $alt . $images
         . '  </url>' . "\n";
}

// Statické URL
$static = [
    ['loc' => '/',                       'priority' => '1.0',  'changefreq' => 'weekly'],
    ['loc' => '/katalog',                'priority' => '0.9',  'changefreq' => 'weekly'],
    // /katalog/<kategorie> — dynamicky níže: jen kategorie, které ve flotile (Velín) reálně mají motorky
    ['loc' => '/pujcovna-motorek',       'priority' => '0.8',  'changefreq' => 'monthly'],
    // /jak-pujcit byla smazána (301 redirect na /jak-pujcit/postup), ze sitemapy
    // vyřazena aby crawler neindexoval redirect.
    ['loc' => '/jak-pujcit/postup',      'priority' => '0.7',  'changefreq' => 'monthly'],
    ['loc' => '/jak-pujcit/pristaveni',  'priority' => '0.7',  'changefreq' => 'monthly'],
    // Canonical URL pro stránku převzetí — /jak-pujcit/vyzvednuti je legacy
    // alias (router ho servíruje stejně, ale layout dělá canonical na /prevzeti).
    ['loc' => '/jak-pujcit/prevzeti',    'priority' => '0.7',  'changefreq' => 'monthly'],
    ['loc' => '/jak-pujcit/co-v-cene',   'priority' => '0.7',  'changefreq' => 'monthly'],
    ['loc' => '/jak-pujcit/dokumenty',   'priority' => '0.7',  'changefreq' => 'monthly'],
    ['loc' => '/jak-pujcit/vraceni-pujcovna', 'priority' => '0.7', 'changefreq' => 'monthly'],
    ['loc' => '/jak-pujcit/vraceni-jinde',    'priority' => '0.7', 'changefreq' => 'monthly'],
    ['loc' => '/jak-pujcit/faq',         'priority' => '0.8',  'changefreq' => 'monthly'],
    ['loc' => '/poukazy',                'priority' => '0.8',  'changefreq' => 'monthly'],
    ['loc' => '/pujceni-obleceni',       'priority' => '0.7',  'changefreq' => 'monthly'],
    ['loc' => '/eshop',                  'priority' => '0.8',  'changefreq' => 'weekly'],
    ['loc' => '/blog',                   'priority' => '0.7',  'changefreq' => 'weekly'],
    ['loc' => '/pobocky',                'priority' => '0.7',  'changefreq' => 'monthly'],
    ['loc' => '/pobocky/mezna',          'priority' => '0.7',  'changefreq' => 'monthly'],
    ['loc' => '/pobocky/velke-nemcice',  'priority' => '0.7',  'changefreq' => 'monthly'],
    ['loc' => '/kontakt',                'priority' => '0.8',  'changefreq' => 'monthly'],
    // Právní stránky – cílíme přímo na /dokumenty/<slug> (legacy /obchodni-podminky,
    // /gdpr, /smlouva 301-redirektují tam, sitemap → redirect = mrhání crawl budgetem).
    ['loc' => '/dokumenty/obchodni-podminky',           'priority' => '0.3', 'changefreq' => 'yearly'],
    ['loc' => '/dokumenty/zasady-ochrany-osobnich-udaju', 'priority' => '0.3', 'changefreq' => 'yearly'],
    ['loc' => '/dokumenty/smlouva-o-pronajmu',          'priority' => '0.3', 'changefreq' => 'yearly'],
    ['loc' => '/mapa-stranek',           'priority' => '0.4',  'changefreq' => 'monthly'],
    ['loc' => '/partneri',               'priority' => '0.6',  'changefreq' => 'monthly'],
];
// Předplatné: jen při otevřeném prodeji (přepínač subscription_web + nabídka ze serveru)
require_once __DIR__ . '/subscription.php';
if (subSalesOpen()) $static[] = ['loc' => '/predplatne', 'priority' => '0.8', 'changefreq' => 'monthly'];

echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
echo '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'
   . ' xmlns:xhtml="http://www.w3.org/1999/xhtml"'
   . ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">' . "\n";

// Statické stránky
foreach ($static as $s) {
    // česká doména: /pujcovna-motorek je 301 na úvodní stránku → do sitemapy nepatří
    if ($primaryLang === 'cs' && $s['loc'] === '/pujcovna-motorek') continue;
    echo sitemapEntry($base, $s['loc'], $s['changefreq'], $s['priority'], SITEMAP_CONTENT_DATE);
}

// SEO stránky poboček (Motopůjčovna Brno / Vysočina) — jen česky, tedy jen v sitemapě
// české domény a bez hreflang alternativ (/oblasti zrušeny 2026-11-26, vedou 301 sem).
require_once __DIR__ . '/data/seo-pobocky.php';
if (i18nSiteDefaultLang() === 'cs') {
    foreach (seoPobockyPages() as $p) echo sitemapEntry($base, $p['path'], 'monthly', '0.8', SITEMAP_CONTENT_DATE, false);
}

// Dynamické: motorky z DB — image extension obsahuje image_url + images[]
$motos = $sb->fetchMotos();
// Kategorie katalogu podle aktuální flotily (2026-10-11; dřív napevno 4, chyběl chopper/skútry/ostatní)
require_once __DIR__ . '/pages/katalog-v2-lib.php';
foreach (KF_CATS as $cat) {
    $catMod = ''; $hit = false;   // kategorie = nejnovější změna motorky v ní
    foreach ($motos as $m) {
        if (!katalogCategoryMatch($m, $cat)) continue;
        $hit = true;
        $u = !empty($m['updated_at']) ? substr($m['updated_at'], 0, 10) : '';
        if ($u > $catMod) $catMod = $u;
    }
    if ($hit) echo sitemapEntry($base, '/katalog/' . $cat, 'weekly', '0.8', $catMod);
}
foreach ($motos as $m) {
    if (empty($m['id'])) continue;
    $lastmod = !empty($m['updated_at']) ? substr($m['updated_at'], 0, 10) : $today;
    $imgs = [];
    if (!empty($m['image_url'])) $imgs[] = $m['image_url'];
    if (!empty($m['images']) && is_array($m['images'])) {
        foreach ($m['images'] as $img) { if ($img) $imgs[] = $img; }
    }
    // De-dup, max 6 obrázků per URL (Google limit ~1000, ale 6 stačí pro motorku)
    $imgs = array_slice(array_values(array_unique($imgs)), 0, 6);
    $caption = trim(($m['model'] ?? '') . ' — ' . ($m['category'] ?? 'motorka k pronájmu') . ' MotoGo24');
    $imageBlock = sitemapImages($imgs, $caption, $base);
    echo sitemapEntry($base, '/katalog/' . $m['id'], 'weekly', '0.8', $lastmod, true, $imageBlock);
}

// Dynamické: produkty z DB (e-shop) — image extension
$products = $sb->fetchProducts();
if (is_array($products)) {
    foreach ($products as $p) {
        if (empty($p['id'])) continue;
        $lastmod = !empty($p['updated_at']) ? substr($p['updated_at'], 0, 10) : $today;
        $imgs = [];
        if (!empty($p['images']) && is_array($p['images'])) {
            foreach ($p['images'] as $img) { if ($img) $imgs[] = $img; }
        }
        if (empty($imgs) && !empty($p['image_url'])) $imgs[] = $p['image_url'];
        $imgs = array_slice(array_values(array_unique($imgs)), 0, 4);
        $caption = trim(($p['name'] ?? 'Produkt') . ' — MotoGo24 e-shop');
        $imageBlock = sitemapImages($imgs, $caption, $base);
        echo sitemapEntry($base, '/eshop/' . $p['id'], 'weekly', '0.7', $lastmod, true, $imageBlock);
    }
}

// Dynamické: blog posty z DB + fallback když DB prázdná
$posts = $sb->fetchCmsPages();
if (!$posts || empty($posts)) {
    require_once __DIR__ . '/pages/blog_fallback.php';
    $posts = getBlogFallbackPosts();
}
$blogNoindex = require __DIR__ . '/data/blog-noindex.php'; // články s noindex do sitemap nepatří
foreach ($posts as $p) {
    if (empty($p['slug']) || in_array($p['slug'], $blogNoindex, true)) continue;
    $lastmod = !empty($p['updated_at']) ? substr($p['updated_at'], 0, 10)
        : (!empty($p['created_at']) ? substr($p['created_at'], 0, 10) : $today);
    $imgs = [];
    if (!empty($p['images']) && is_array($p['images'])) {
        foreach ($p['images'] as $img) { if ($img) $imgs[] = $img; }
    }
    if (empty($imgs) && !empty($p['image_url'])) $imgs[] = $p['image_url'];
    $imgs = array_slice(array_values(array_unique($imgs)), 0, 3);
    $imageBlock = sitemapImages($imgs, trim($p['title'] ?? ''), $base);
    echo sitemapEntry($base, '/blog/' . $p['slug'], 'monthly', '0.7', $lastmod, true, $imageBlock);
}

echo '</urlset>';
