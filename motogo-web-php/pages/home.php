<?php
// ===== MotoGo24 Web PHP — Homepage (CMS-driven) =====
// Kompletní obsah je editovatelný přes app_settings klíč 'site.home' (JSONB).
// Defaults níže jsou fallback, pokud v DB není nic.

require_once __DIR__ . '/../landing.php';
$lpV2 = landingV2Enabled();

$sb = new SupabaseClient();
$motos = $sb->fetchMotos();
$posts = $sb->fetchCmsPages();
$reviews = $sb->fetchPublicReviews(6);

$defaults = [
    'seo' => [
        // SEO 2026-11-28 (data Search Console): úvodní stránka = JEDINÁ celostátní stránka pro „půjčovna motorek“
        // i „motopůjčovna“ — bez zúžení na kraj (to patří /motopujcovna-vysocina a /motopujcovna-brno).
        // Znění = Velín (cms_variables web.home.*, migrace 20261128g → 20261221b: titulek bez značky
        // + neomezené km, popisek s výhodami — rozhodnutí majitele 2026-12-21). Značku MotoGo24 Google ukazuje
        // nad výsledkem sám (WebSite JSON-LD), do titulku ji nedávat.
        'title' => 'Půjčovna motorek a motopůjčovna bez kauce, neomezené km',
        'description' => 'Půjčovna motorek bez kauce, s neomezenými km a výbavou pro řidiče v ceně. Provoz 24/7, odbavení i platba online, 100% smluvní krytí škod.',
        'keywords' => 'půjčovna motorek, motopůjčovna, půjčovna motorek bez kauce, pronájem motorek, půjčení motorky, půjčovna motocyklů, online rezervace motorky',
        // og_image necháme na default v renderPage() — ten použije aktuální doménu
        'og_image' => null,
    ],
    'hero' => [
        'image' => 'gfx/hero-banner.jpg',
        'alt' => 'Půjčovna motorek MotoGo24',
        'eyebrow' => '<strong>Motopůjčovna nové generace</strong>',
        'body' => 'Pobočky v Mezné a u Brna, přistavení po celém Česku',
        'cta_primary' => ['label' => 'VYBER SI MOTORKU', 'href' => '/katalog', 'cls' => 'btngreen'],
        'cta_secondary' => ['label' => 'REZERVACE', 'href' => '/rezervace', 'cls' => 'btndark'],
    ],
    'h1' => 'Půjčovna motorek bez kauce a s výbavou v ceně',
    'intro' => '<strong>Půjč si motorku bez kauce a starostí – na pobočce v Mezné, samoobslužně u Brna nebo s přistavením kamkoli v Česku.</strong> V MotoGo24 máme <strong>automatizované interní procesy</strong>. Věříme v jasná pravidla, rychlost a předvídatelnost pro zákazníka. Celý pronájem řídí náš vlastní informační systém, který zajišťuje jednotný průběh každé rezervace i každé mimořádné situace. Výsledkem je <strong>služba</strong>, která <strong>odpovídá standardu velkých profesionálních společností</strong> – <strong>s výhodou osobního přístupu rodinné motopůjčovny</strong>.<div><br></div><div><strong>Hlavní benefity MotoGo24:</strong></div><div><ul><li>Jsme jediná půjčovna motorek v Česku s <strong>vlastní vymazlenou aplikací</strong> a <strong>věrnostním programem</strong>.</li><li>Motorku půjčíme <strong>každému nad 18 let s platným ŘP a bez omezení zkušeností</strong>.</li><li><strong>Pracujeme s přátelskou firemní filozofií a 100% smluvním krytím škod.</strong></li><li>U nás vyřídíš <strong>vše online 24/7</strong> z pohodlí domova.</li><li><strong>Nevybíráme žádnou kauci.</strong></li><li>Půjčujeme motorky s <strong>výbavou pro řidiče v ceně</strong>.</li><li><strong>Pokud máš vlastní motorku, můžeš si u nás samostatně půjčit výbavu</strong> (pobočka Mezná).</li><li>Neomezujeme najeté km, cesty do zahraničí ani mimo EU (stačí se řídit platností ZK).</li><li>Jsme <strong>jedna z nejmodernějších motopůjčoven v Česku</strong>.</li><li>Nabízíme <strong>široký výběr modelů</strong> i <strong>značek</strong>.</li><li>Pobočka v Mezné sídlí na <strong>strategickém místě mezi Prahou a Brnem</strong> – snadno dostupném ze všech směrů.</li><li>Pohodlné zázemí motopůjčovny s <strong>převlékací kabinkou, toaletou, wifi a parkováním zdarma</strong> (pobočka Mezná).</li></ul></div>',
    'signposts_title' => 'Rychlý rozcestník po Motogo24',
    'signposts' => [
        ['icon' => 'gfx/vyber-motorku.svg', 'title' => 'Katalog motorek', 'text' => 'Prohlédněte si naši nabídku motorek na pronájem – od sportovních po cestovní modely.', 'btn' => 'KATALOG MOTOREK', 'href' => '/katalog'],
        ['icon' => 'gfx/potvrzeni-rezervace.svg', 'title' => 'Jak si půjčit motorku', 'text' => 'Jednoduchý proces: vyberte motorku k zapůjčení, rezervujte a vyjeďte.', 'btn' => 'JAK SI PŮJČIT MOTORKU', 'href' => '/jak-pujcit'],
        ['icon' => 'gfx/rezervace-online.svg', 'title' => 'Online rezervace motorky', 'text' => 'Zarezervujte si motorku na pronájem přes snadný online systém.', 'btn' => 'REZERVOVAT MOTORKU', 'href' => '/rezervace'],
        ['icon' => 'gfx/kontakt.svg', 'title' => 'Kontakty a mapa', 'text' => 'Navštivte nás v Mezné u Pelhřimova nebo na samoobslužné pobočce ve Velkých Němčicích u Brna – případně nás kontaktujte.', 'btn' => 'KONTAKT', 'href' => '/kontakt'],
        ['icon' => 'gfx/faq.svg', 'title' => 'Často kladené dotazy', 'text' => 'Nejčastější dotazy k půjčení motorky přehledně na jednom místě.', 'btn' => 'ČASTÉ DOTAZY', 'href' => '/jak-pujcit/faq'],
        ['icon' => 'gfx/uzij-si-jizdu.svg', 'title' => 'Motocyklové výlety', 'text' => 'Objevte nejlepší motocyklové trasy v Česku pro turisty i místní.', 'btn' => 'MOTOCYKLOVÉ TRASY', 'href' => '/blog'],
    ],
    'motos_section' => [
        'title' => 'Motorky k pronájmu',
        'intro' => 'Prohlédni si nabídku <strong>cestovních</strong>, <strong>supermoto</strong>, <strong>naked</strong> a <strong>dětských motorek</strong>, <strong>skútrů</strong> i <strong>chopperů</strong> z našich dvou poboček. Vyber si motorku pro své dobrodružství po Česku i v zahraničí a rezervuj online.',
        'empty' => 'Momentálně nemáme žádné motorky v nabídce.',
        'cta_label' => 'KATALOG MOTOREK',
        'cta_href' => '/katalog',
        'limit' => 4,
    ],
    'process' => [
        'title' => 'Jak probíhá půjčení motorky',
        'steps' => [
            ['icon' => 'gfx/vyber-motorku.svg', 'title' => '1. Vyber', 'text' => 'Vyberte si svou ideální motorku z naší nabídky motorek na pronájem.'],
            ['icon' => 'gfx/rezervace-online.svg', 'title' => '2. Rezervuj', 'text' => 'Zarezervujte si půjčení motorky přes náš jednoduchý online systém.'],
            ['icon' => 'gfx/predani-motorky.svg', 'title' => '3. Převzetí', 'text' => 'Převezměte si motorku osobně v Mezné u Pelhřimova (odtud ji můžeme i přistavit kamkoli v ČR), nebo si ji vyzvedněte sami na samoobslužné pobočce ve Velkých Němčicích u Brna.'],
            ['icon' => 'gfx/uzij-si-jizdu.svg', 'title' => '4. Užij jízdu', 'text' => 'Užijte si svobodu a objevte Česko na motorkách k zapůjčení.'],
        ],
    ],
    'faq' => [
        'title' => 'Často kladené otázky',
        'more_link' => '/jak-pujcit/faq',
        // items se naplní z DB (faq_items WHERE featured_home=true) — viz níže
        'items' => [],
    ],
    'cta' => [
        'title' => 'Rezervuj svou motorku online',
        'text' => '<b>Rezervuj si motorku online</b> kdykoliv a odkudkoliv. Vyber termín, který ti vyhovuje. Pár kliků a tvoje jízda může začít.',
        'buttons' => [
            ['label' => 'REZERVOVAT MOTORKU', 'href' => '/rezervace', 'cls' => 'btndark pulse'],
            ['label' => 'Dárkový poukaz', 'href' => '/poukazy', 'cls' => 'btndark'],
            ['label' => 'Tipy na trasy', 'href' => '/blog', 'cls' => 'btndark'],
        ],
    ],
    'blog' => [
        'title' => 'Blog a tipy',
        'empty' => 'Zatím nemáme žádné články.',
        'cta_label' => 'ČÍST VÍCE V BLOGU',
        'cta_href' => '/blog',
        'limit' => 3,
    ],
    'reviews' => [
        'title' => 'Co o nás říkají zákazníci',
        'intro' => 'Reálné recenze od motorkářů, kteří si u nás půjčili. Děkujeme za každé hodnocení.',
    ],
];

$C = $sb->siteContent('home', $defaults);
// Landing v2: volitelná náhrada eyebrow textu v hero (sjednocení s krátkým H1 v panelu)
if ($lpV2 && lpPlain(lpTexts($sb)['home']['hero_eyebrow'] ?? '') !== '') $C['hero']['eyebrow'] = lpTexts($sb)['home']['hero_eyebrow'];

// ---- Signpost
// SEO: pouzivame renderHeading() ktery prazdny <h2>/<h3> neemittuje (externi
// SEO checker hlasil 'Chybi text titulku' u prazdnych signpost karet kdyz
// CMS klic neni vyplneny). Fallback hodnota zajisti, ze pri uplnem prazdnem
// CMS dostane visitor aspon nazev tlacitka jako titulek karty.
$signpostTitle = $C['signposts_title'] ?? 'Rychlý rozcestník po Motogo24';
$signHtml = '<section aria-labelledby="signpost-h">' . renderHeading(2, $signpostTitle, ['id'=>'signpost-h', 'cmsKey'=>'web.home.signposts_title', 'fallback'=>'Rychlý rozcestník po Motogo24']) . '<p>&nbsp;</p><div class="gr3">';
foreach ($C['signposts'] as $i => $s) {
    $iconSrc = BASE_URL . '/' . ltrim($s['icon'], '/');
    $titleText = trim(strip_tags($s['title'] ?? ''));
    $btnText = trim(strip_tags($s['btn'] ?? ''));
    if ($titleText === '' && $btnText !== '') $titleText = $btnText;
    $kBase = 'web.home.signposts.' . $i;
    $sHref = ($s['href'] ?? '') === '/jak-pujcit' ? '/jak-pujcit/postup' : ($s['href'] ?? '/'); // bez 301 hopu
    $signHtml .= '<a class="gbox" href="' . BASE_URL . $sHref . '">' .
        '<div class="gr2"><div class="gbox-img"><img src="' . htmlspecialchars($iconSrc) . '" class="icon" alt="" aria-hidden="true" loading="lazy" width="36" height="36"></div><div>' .
        renderHeading(3, $titleText, ['cmsKey'=>$kBase.'.title', 'fallback'=>$btnText, 'allowHtml'=>true]) .
        '<p data-cms-key="' . $kBase . '.text">' . sanitizeHtml($s['text']) . '</p>' .
        '<div class="btn btngreen-small" data-cms-key="' . $kBase . '.btn">' . sanitizeHtml($s['btn']) . '</div></div></div></a>';
}
$signHtml .= '</div></section>';

// ---- Motorky
$mo = $C['motos_section'];
$motosHtml = '<section aria-labelledby="catalogue">' . renderHeading(2, $mo['title'] ?? '', ['id'=>'catalogue', 'cmsKey'=>'web.home.motos_section.title', 'fallback'=>'Naše motorky', 'allowHtml'=>true]) .
    '<p data-cms-key="web.home.motos_section.intro">' . sanitizeHtml($mo['intro']) . '</p><p>&nbsp;</p>' .
    '<div id="home-motos" class="gr4">';
if (!empty($motos)) {
    foreach (array_slice($motos, 0, (int)($mo['limit'] ?? 4)) as $m) {
        $motosHtml .= '<section aria-labelledby="catalogue">' . renderMotoCard($m) . '</section>';
    }
} else {
    $motosHtml .= '<p data-cms-key="web.home.motos_section.empty">' . htmlspecialchars($mo['empty']) . '</p>';
}
$motosHtml .= '</div><p>&nbsp;</p><p class="text-center"><a class="btn btngreen" href="' . BASE_URL . $mo['cta_href'] . '" data-cms-key="web.home.motos_section.cta_label">' . $mo['cta_label'] . '</a></p></section>';

// ---- Proces
$processHtml = '<section aria-labelledby="process">' . renderHeading(2, $C['process']['title'] ?? '', ['id'=>'process', 'cmsKey'=>'web.home.process.title', 'fallback'=>'Jak si půjčit motorku', 'allowHtml'=>true]) . '<div class="gr4">';
foreach ($C['process']['steps'] as $i => $s) {
    $kBase = 'web.home.process.steps.' . $i;
    $processHtml .= renderWbox(
        $s['icon'],
        '<span data-cms-key="' . $kBase . '.title">' . $s['title'] . '</span>',
        '<span data-cms-key="' . $kBase . '.text">' . $s['text'] . '</span>'
    );
}
$processHtml .= '</div></section>';

// ---- FAQ — featured items z DB (faq_items WHERE featured_home=true)
// Položky se spravují ve Velíně v záložce „Časté dotazy"; admin označí 4 (nebo víc)
// otázek jako ⭐ a tady se zobrazí prvních N podle sort_order.
$lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
$featuredFaq = $sb->fetchFaqItems(['featured_only' => true, 'limit' => 4]);
$faqItemsKeyed = [];
foreach ($featuredFaq as $r) {
    $q = function_exists('localized') ? (localized($r, 'question', $lang) ?: $r['question']) : $r['question'];
    $a = function_exists('localized') ? (localized($r, 'answer', $lang) ?: $r['answer']) : $r['answer'];
    $faqItemsKeyed[] = ['q' => $q, 'a' => $a];
}
$faqTitleKeyed = '<span data-cms-key="web.home.faq.title">' . ($C['faq']['title'] ?? '') . '</span>';
$faqHtml = !empty($faqItemsKeyed)
    ? renderFaqSection($faqTitleKeyed, $faqItemsKeyed, $C['faq']['more_link'] ?? null)
    : '';

// ---- CTA
$ctaButtonsKeyed = [];
foreach (($C['cta']['buttons'] ?? []) as $i => $btn) {
    $b = $btn;
    $b['label'] = '<span data-cms-key="web.home.cta.buttons.' . $i . '.label">' . ($btn['label'] ?? '') . '</span>';
    $ctaButtonsKeyed[] = $b;
}
$ctaHtml = renderCta(
    '<span data-cms-key="web.home.cta.title">' . ($C['cta']['title'] ?? '') . '</span>',
    '<span data-cms-key="web.home.cta.text">' . ($C['cta']['text'] ?? '') . '</span>',
    $ctaButtonsKeyed
);

// ---- Reviews (zobrazí se jen pokud data existují)
$reviewsHtml = '';
if (!empty($reviews)) {
    $reviewsHtml = '<section aria-labelledby="reviews">' . renderHeading(2, $C['reviews']['title'] ?? '', ['id'=>'reviews', 'cmsKey'=>'web.home.reviews.title', 'fallback'=>'Hodnocení zákazníků'])
        . '<p data-cms-key="web.home.reviews.intro">' . htmlspecialchars($C['reviews']['intro']) . '</p><p>&nbsp;</p>'
        . '<div class="gr3">';
    foreach ($reviews as $r) {
        $rating = (int)($r['rating'] ?? 0);
        $stars = str_repeat('★', max(0, min(5, $rating))) . str_repeat('☆', max(0, 5 - $rating));
        $author = htmlspecialchars($r['author_name'] ?? 'Spokojený zákazník');
        $comment = htmlspecialchars($r['comment'] ?? '');
        $reviewsHtml .= '<div class="review-card">'
            . '<div class="review-stars" aria-label="Hodnocení ' . $rating . ' z 5">' . $stars . '</div>'
            . '<p class="review-comment">„' . $comment . '"</p>'
            . '<p class="review-author">— <strong>' . $author . '</strong></p>'
            . '</div>';
    }
    $reviewsHtml .= '</div></section>';
}

// ---- Blog
$bl = $C['blog'];
$blogHtml = '<section aria-labelledby="blog">' . renderHeading(2, $bl['title'] ?? '', ['id'=>'blog', 'cmsKey'=>'web.home.blog.title', 'fallback'=>'Z blogu', 'allowHtml'=>true]) . '<div id="home-blog" class="gr3">';
if (!empty($posts)) {
    foreach (array_slice($posts, 0, (int)($bl['limit'] ?? 3)) as $p) {
        $blogHtml .= renderBlogCard($p);
    }
} else {
    $blogHtml .= '<p data-cms-key="web.home.blog.empty">' . htmlspecialchars($bl['empty']) . '</p>';
}
$blogHtml .= '</div><p>&nbsp;</p><p class="text-center"><a class="btn btngreen" href="' . BASE_URL . $bl['cta_href'] . '" data-cms-key="web.home.blog.cta_label">' . $bl['cta_label'] . '</a></p></section>';

// ---- Banner (hero)
$hero = $C['hero'];
$heroImgUrl = BASE_URL . '/' . ltrim($hero['image'], '/');
$heroWebp = preg_replace('/\.(png|jpg|jpeg)$/i', '.webp', $heroImgUrl);
$ctaP = $hero['cta_primary'];
$ctaS = $hero['cta_secondary'];

// Caption overlay je IDENTICKÝ pro slideshow i statický fallback — texty
// (eyebrow/body/CTA) se nemění, mění se jen obrazové pozadí banneru.
$heroCaption = '<div class="banner-wrapper"><div class="container"><div class="banner-caption">' .
    '<p data-cms-key="web.home.hero.eyebrow">' . sanitizeHtml($hero['eyebrow']) . '</p><p>&nbsp;</p>' .
    '<p data-cms-key="web.home.hero.body">' . sanitizeHtml($hero['body']) . '</p>' .
    // Landing v2: tlačítka z hero pryč (na mobilu zakrývala banner) — jsou v akčním panelu pod ním.
    ($lpV2 ? '' : '<p>&nbsp;</p><p><a class="btn ' . ($ctaP['cls'] ?? 'btngreen') . '" href="' . BASE_URL . $ctaP['href'] . '" data-cms-key="web.home.hero.cta_primary.label">' . $ctaP['label'] . '</a> <a class="btn ' . ($ctaS['cls'] ?? 'btndark') . '" href="' . BASE_URL . $ctaS['href'] . '" data-cms-key="web.home.hero.cta_secondary.label">' . $ctaS['label'] . '</a></p>') .
'</div></div></div>';

// Hero slideshow — automatický CSS crossfade hlavních fotek CELÉ aktuální
// flotily. Zdroj = $motos (fetchMotos), takže nová motorka přidaná ve Velíně
// se v hero objeví sama. Hlavní foto = image_url, fallback images[0]; motorky
// bez fotky přeskočíme. Když žádná motorka foto nemá → původní statický banner.
$heroSlides = [];
$heroHasVideo = false;
foreach ($motos as $hm) {
    // Videa TÉ motorky (volitelné). Když existují → slide je video a přepne se až
    // po dovysílání VŠECH videí (čas zobrazení = délka videí). Bez videa → foto slide.
    $vids = [];
    if (is_array($hm['videos'] ?? null)) {
        foreach ($hm['videos'] as $v) {
            if (is_string($v) && $v !== '') { $u = imgUrl($v); if ($u !== '' && !in_array($u, $vids, true)) $vids[] = $u; }
        }
    }
    // Pool všech DISTINCT fotek TÉ motorky: image_url (cover) + images[] galerie.
    $pool = [];
    $cover = (!empty($hm['image_url']) && is_string($hm['image_url'])) ? $hm['image_url'] : '';
    if ($cover !== '') $pool[] = $cover;
    if (is_array($hm['images'] ?? null)) {
        foreach ($hm['images'] as $u) {
            if (is_string($u) && $u !== '' && !in_array($u, $pool, true)) $pool[] = $u;
        }
    }
    if (empty($pool) && empty($vids)) continue;
    $modelName = trim((string)($hm['model'] ?? ''));
    if (!empty($vids)) {
        // U každé motorky přehráváme jen PRVNÍ DVĚ videa.
        $vids = array_slice($vids, 0, 2);
        // Video slide. Poster = hlavní foto (když je), jinak žádný. `photos` = celý
        // pool fotek TÉ motorky → loading fotky se mezi videi střídají (ne pořád ta hlavní).
        $heroHasVideo = true;
        $heroSlides[] = ['type' => 'video', 'videos' => $vids, 'poster' => ($pool[0] ?? ''), 'photos' => $pool, 'model' => $modelName];
        continue;
    }
    $main = $pool[0];
    $rest = array_slice($pool, 1);
    if (!empty($rest)) {
        // 2+ fotky → druhá je náhodná DALŠÍ fotka stejné motorky.
        $secondary = $rest[array_rand($rest)];
        $split = false;
    } else {
        // Jen jedna fotka → na desktopu ji rozdělíme do dvou panelů (levá/pravá část),
        // ať je layout „dvě vedle sebe" konzistentní. Na mobilu se ukáže celá jako cover.
        $secondary = $main;
        $split = true;
    }
    $heroSlides[] = ['type' => 'image', 'main' => $main, 'secondary' => $secondary, 'split' => $split, 'model' => $modelName];
}

if (!empty($heroSlides) && $heroHasVideo) {
    // ---- JS-driven slideshow (aspoň jedna motorka má video) ----
    // Video slide se přepne až po skončení všech svých videí; foto slide po $per s.
    // Crossfade přes .is-active class (opacity transition v main.css).
    $per = 5;
    $slidesHtml = '';
    foreach ($heroSlides as $i => $s) {
        $modelName = $s['model'] !== '' ? $s['model'] : t('card.unnamedMotorcycle');
        $altText = he(t('common.motorcycleAlt', ['model' => $modelName]));
        $activeCls = ($i === 0) ? ' is-active' : '';
        if ($s['type'] === 'video') {
            $videosJson = htmlspecialchars(json_encode(array_values($s['videos']), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), ENT_QUOTES, 'UTF-8');
            // Loading fotky TÉ motorky — vždy aspoň jedna (fallback = statický hero
            // banner). JS jimi mezi videi rotuje, ať se neukazuje pořád ta hlavní.
            $posterList = [];
            foreach (($s['photos'] ?? []) as $ph) {
                if (is_string($ph) && $ph !== '') { $u = imgUrlSized($ph, 1400, 70); if ($u !== '' && !in_array($u, $posterList, true)) $posterList[] = $u; }
            }
            if (empty($posterList)) $posterList[] = $heroImgUrl;
            $posterSrc = $posterList[0];
            $postersJson = htmlspecialchars(json_encode(array_values($posterList), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), ENT_QUOTES, 'UTF-8');
            $posterAttr = ' poster="' . htmlspecialchars($posterSrc, ENT_QUOTES, 'UTF-8') . '"';
            // Video NEMÁ autoplay ani src v HTML — JS ho načte (preload) a spustí
            // teprve až je načtené; do té doby jsou vidět fotky (viz controller).
            // Dvě fotky té motorky tvoří POZADÍ banneru (na PC dvě RŮZNÉ vedle sebe,
            // na mobilu jedna). Jsou vidět vždy — při načítání, když video chybí, i
            // KDYŽ video běží (video je přes ně, contain, takže fotky lemují okraje).
            $pMain = $posterList[0];
            $hasAlt = count($posterList) > 1;
            $pAlt = $hasAlt ? $posterList[1] : '';
            $slidesHtml .= '<div class="mg-hero-slide mg-hero-slide-video' . $activeCls . '" data-type="video" data-videos="' . $videosJson . '" data-posters="' . $postersJson . '">'
                . '<div class="mg-hero-vbg" aria-hidden="true">'
                . '<img class="mg-hero-img mg-hero-img-main" src="' . htmlspecialchars($pMain, ENT_QUOTES, 'UTF-8') . '" alt="" decoding="async" width="960" height="480">'
                . ($hasAlt ? '<img class="mg-hero-img mg-hero-img-alt" src="' . htmlspecialchars($pAlt, ENT_QUOTES, 'UTF-8') . '" alt="" decoding="async" width="960" height="480">' : '')
                . '</div>'
                . '<video class="mg-hero-video" muted playsinline webkit-playsinline preload="metadata"' . $posterAttr . ' aria-label="' . $altText . '"></video>'
                . '</div>';
        } else {
            $eager = ($i === 0);
            $imgMain = '<img class="mg-hero-img mg-hero-img-main" src="' . htmlspecialchars(imgUrlSized($s['main'], 1000, 70)) . '"'
                . ' srcset="' . htmlspecialchars(imgSrcset($s['main'], [600, 1000, 1400], 70)) . '" sizes="(max-width:768px) 100vw, 50vw" alt="' . $altText . '"'
                . ($eager ? ' fetchpriority="high" decoding="async"' : ' loading="lazy" decoding="async"')
                . ' width="960" height="480">';
            $imgSecondary = '<img class="mg-hero-img mg-hero-img-alt" src="' . htmlspecialchars(imgUrlSized($s['secondary'], 1000, 70)) . '"'
                . ' srcset="' . htmlspecialchars(imgSrcset($s['secondary'], [600, 1000, 1400], 70)) . '" sizes="50vw" alt="' . $altText . '"'
                . ' loading="lazy" decoding="async" width="960" height="480">';
            $cls = 'mg-hero-slide' . (!empty($s['split']) ? ' mg-hero-split' : '') . $activeCls;
            $slidesHtml .= '<div class="' . $cls . '" data-type="image" data-duration="' . ($per * 1000) . '">' . $imgMain . $imgSecondary . '</div>';
        }
    }
    // Inline controller (stejný vzor inline <script> jako kalendář v katalog-detail.php).
    // Tok: VŽDY začni fotkou; video se mezitím načítá (preload/„předčítá") a spustí
    // se TEPRVE až je načtené (canplaythrough). Po videu zase fotka + načítání dalšího
    // videa, pak video, pak další motorka. Max. 2 videa na motorku (omezeno v PHP).
    // Skrytý <video preload="auto"> navíc předčítá nadcházející video, když je na
    // obrazovce fotkový slide (volné pásmo) — nikdy ne během přehrávání videa.
    $heroJs = '<script>(function(){var w=document.querySelector(".banner-slideshow-js");if(!w)return;'
        . 'var MINP=1200,RTMO=15000;'
        . 'var sl=Array.prototype.slice.call(w.querySelectorAll(".mg-hero-slide"));if(!sl.length)return;'
        . 'var pf=document.createElement("video");pf.muted=true;pf.defaultMuted=true;pf.preload="auto";pf.setAttribute("muted","");pf.setAttribute("playsinline","");pf.style.cssText="position:absolute;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none";w.appendChild(pf);var lastPf="";'
        . 'function prefetch(u){if(!u||u===lastPf)return;lastPf=u;try{pf.src=u;pf.load();}catch(e){}}'
        . 'function vids(el){var l=[];try{l=JSON.parse(el.getAttribute("data-videos")||"[]");}catch(e){}return l;}'
        . 'function nextUrl(i,vi){var cur=sl[i];if(cur.getAttribute("data-type")==="video"){var l=vids(cur);if(vi+1<l.length)return l[vi+1];}for(var k=1;k<=sl.length;k++){var el=sl[(i+k)%sl.length];if(el.getAttribute("data-type")==="video"){var l2=vids(el);if(l2.length)return l2[0];}}return "";}'
        . 'var idx=0,timer=null;'
        . 'function clearT(){if(timer){clearTimeout(timer);timer=null;}}'
        . 'function next(){idx=(idx+1)%sl.length;show(idx);}'
        . 'function show(i){clearT();sl.forEach(function(el,k){el.classList.toggle("is-active",k===i);if(k!==i){var v=el.querySelector("video");if(v){try{v.pause();}catch(e){}}}el.classList.remove("vid-ready");});'
        . 'var cur=sl[i];if(cur.getAttribute("data-type")==="video"){playVid(cur,i,next);}else{var d=parseInt(cur.getAttribute("data-duration"),10)||5000;timer=setTimeout(next,d);prefetch(nextUrl(i,-1));}}'
        . 'function playVid(el,i,onDone){var v=el.querySelector("video");if(!v){timer=setTimeout(onDone,5000);return;}'
        . 'var list=vids(el);if(!list.length){timer=setTimeout(onDone,5000);return;}'
        . 'var box=el.querySelector(".mg-hero-vbg");var pMain=box&&box.querySelector(".mg-hero-img-main");var pAlt=box&&box.querySelector(".mg-hero-img-alt");var posters=[];try{posters=JSON.parse(el.getAttribute("data-posters")||"[]");}catch(e){}if(typeof el._pi!=="number")el._pi=0;'
        . 'var vi=0,ready=false,minOk=false,started=false,safety=null,minT=null;'
        // pozadí: nastav dvě RŮZNÉ fotky té motorky (vždy začínáme fotkami)
        . 'function rotate(){if(posters.length>1){var a=posters[el._pi%posters.length],b=posters[(el._pi+1)%posters.length];if(pMain)pMain.src=a;if(pAlt)pAlt.src=b;var n=new Image();n.src=posters[(el._pi+2)%posters.length];el._pi=(el._pi+1)%posters.length;}}'
        . 'function photo(){el.classList.remove("vid-ready");}'
        // spusť video TEPRVE až je načtené (ready) A fotky byly vidět aspoň MINP;
        // vid-ready jen plynule odkryje video PŘES fotky (fotky zůstávají na pozadí)
        . 'function maybePlay(){if(!(ready&&minOk)||started)return;started=true;clearTimeout(safety);el.classList.add("vid-ready");v.muted=true;v.defaultMuted=true;v.playsInline=true;var p=v.play();if(p&&p.catch){p.catch(function(){nextV();});}}'
        // ukaž fotky a začni načítat (předčítat) video; play až v maybePlay()
        . 'function loadCur(){ready=false;minOk=false;started=false;el.classList.remove("vid-landscape");rotate();photo();clearTimeout(minT);minT=setTimeout(function(){minOk=true;maybePlay();},MINP);v.muted=true;v.defaultMuted=true;v.playsInline=true;v.setAttribute("muted","");v.setAttribute("playsinline","");v.preload="auto";v.src=list[vi];try{v.load();}catch(e){}clearTimeout(safety);safety=setTimeout(function(){ready=true;maybePlay();},RTMO);}'
        . 'function nextV(){clearTimeout(safety);clearTimeout(minT);vi++;if(vi>=list.length){onDone();return;}loadCur();}'
        // video NA ŠÍŘKU vyplní celý banner (cover) → fotka za ním není vidět; video
        // NA VÝŠKU je contain a fotky ho lemují po stranách (žádné prosvítání zespoda)
        . 'v.onloadedmetadata=function(){if(v.videoWidth&&v.videoHeight){el.classList.toggle("vid-landscape",v.videoWidth>=v.videoHeight);}};'
        . 'v.oncanplaythrough=function(){ready=true;maybePlay();};'
        . 'v.onended=nextV;'
        // mid-play stutter → ukaž fotku; po obnovení zase video (žádná zelená/sek)
        . 'v.onwaiting=function(){if(started)photo();};v.onplaying=function(){if(started)el.classList.add("vid-ready");};'
        . 'v.onerror=function(){clearTimeout(safety);clearTimeout(minT);nextV();};'
        . 'loadCur();}'
        . 'show(0);})();</script>';
    if ($lpV2) [$slidesHtml, $heroJs] = lpHeroLazy($slidesHtml, $heroJs);
    $bannerHtml = '<div class="banner banner-slideshow banner-slideshow-js">' . $slidesHtml . $heroCaption . '</div>' . $heroJs;
} elseif (!empty($heroSlides)) {
    // CSS-only crossfade: každý snímek viditelný $per s, celý cyklus = $per*N.
    // Per-snímek animation-delay fázuje snímky za sebe; poslední se prolne zpět
    // do prvního (bezešvá smyčka). Klíčové snímky závisí na počtu motorek →
    // generují se inline. (CSP povoluje inline <style>, viz blog.php.)
    $per = 5;
    $count = count($heroSlides);
    $cycle = $per * $count;
    $fadePct = $cycle > 0 ? round((0.8 / $cycle) * 100, 3) : 0; // ~0.8 s crossfade
    $onePct = round(100 / $count, 3);
    $kIn = $fadePct;                       // fade-in hotový
    $kHold = $onePct;                      // konec viditelnosti snímku
    $kOut = round($onePct + $fadePct, 3);  // fade-out hotový
    $heroStyle = '<style>'
        . '@keyframes mgHeroFade{0%{opacity:0}' . $kIn . '%{opacity:1}' . $kHold . '%{opacity:1}' . $kOut . '%{opacity:0}100%{opacity:0}}'
        . '.banner-slideshow .mg-hero-slide{animation:mgHeroFade ' . $cycle . 's linear infinite both}'
        . '</style>';

    $slidesHtml = '';
    foreach ($heroSlides as $i => $s) {
        $modelName = $s['model'] !== '' ? $s['model'] : t('card.unnamedMotorcycle');
        $altText = he(t('common.motorcycleAlt', ['model' => $modelName]));
        $eager = ($i === 0);
        // Hlavní foto — na mobilu jediné (plný cover), na desktopu levá polovina.
        $imgMain = '<img class="mg-hero-img mg-hero-img-main" src="' . htmlspecialchars(imgUrlSized($s['main'], 1000, 70)) . '"'
            . ' srcset="' . htmlspecialchars(imgSrcset($s['main'], [600, 1000, 1400], 70)) . '" sizes="(max-width:768px) 100vw, 50vw" alt="' . $altText . '"'
            . ($eager ? ' fetchpriority="high" decoding="async"' : ' loading="lazy" decoding="async"')
            . ' width="960" height="480">';
        // Pravá polovina — druhá fotka stejné motorky (nebo druhá část téže fotky
        // při split). Jen desktop (na mobilu skryté přes CSS).
        $imgSecondary = '<img class="mg-hero-img mg-hero-img-alt" src="' . htmlspecialchars(imgUrlSized($s['secondary'], 1000, 70)) . '"'
            . ' srcset="' . htmlspecialchars(imgSrcset($s['secondary'], [600, 1000, 1400], 70)) . '" sizes="50vw" alt="' . $altText . '"'
            . ' loading="lazy" decoding="async" width="960" height="480">';
        $cls = 'mg-hero-slide' . (!empty($s['split']) ? ' mg-hero-split' : '');
        $slidesHtml .= '<div class="' . $cls . '" style="animation-delay:' . ($i * $per) . 's">' . $imgMain . $imgSecondary . '</div>';
    }

    $bannerHtml = $heroStyle . '<div class="banner banner-slideshow">' . $slidesHtml . $heroCaption . '</div>';
} else {
    // Fallback: původní statický banner (responsive srcset, beze změny).
    $heroBase = preg_replace('/\.webp$/i', '', $heroWebp);
    $heroSrcset = $heroBase . '-480.webp 480w, ' . $heroBase . '-768.webp 768w, ' . $heroBase . '-1500.webp 1500w, ' . $heroWebp . ' 1920w';
    $bannerHtml = '<div class="banner">' .
        '<picture>' .
            '<source srcset="' . htmlspecialchars($heroSrcset) . '" type="image/webp" sizes="100vw">' .
            '<img fetchpriority="high" decoding="async" alt="' . htmlspecialchars($hero['alt']) . '" src="' . htmlspecialchars($heroImgUrl) . '" width="1920" height="480">' .
        '</picture>' . $heroCaption . '</div>';
}

$introHtml = !empty($C['intro']) ? '<p class="home-intro" data-cms-key="web.home.intro">' . sanitizeHtml($C['intro']) . '</p>' : '';

$content = $lpV2 ? require __DIR__ . '/home-v2.php' : ($bannerHtml .
    '<main id="content"><div class="container"><h1 data-cms-key="web.home.h1">' . $C['h1'] . '</h1>' . $introHtml .
    $signHtml . $motosHtml . $processHtml . $faqHtml . $reviewsHtml . $ctaHtml . $blogHtml .
    '</div></main>');

// ---- Strukturovaná data: FAQ + HowTo + AggregateRating ze sekcí výše ----

// FAQPage schema z $faqItemsKeyed (DB-driven) — stripuje HTML, zachycuje strong/em jako text.
$faqSchemaItems = [];
if (!empty($faqItemsKeyed) && is_array($faqItemsKeyed)) {
    foreach ($faqItemsKeyed as $f) {
        $q = trim(strip_tags($f['q'] ?? ''));
        $a = trim(strip_tags($f['a'] ?? ''));
        if ($q === '' || $a === '') continue;
        $faqSchemaItems[] = '{"@type":"Question","name":' . json_encode($q, JSON_UNESCAPED_UNICODE) . ',"acceptedAnswer":{"@type":"Answer","text":' . json_encode($a, JSON_UNESCAPED_UNICODE) . '}}';
    }
}
$faqSchema = '';
if (!empty($faqSchemaItems)) {
    $faqSchema = '<script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[' . implode(',', $faqSchemaItems) . ']}</script>';
}

// HowTo schema z $C['process']['steps'] — návod "Jak si půjčit motorku v Motogo24".
// Landing v2 HowTo vynechává: Google HowTo rich results od 9/2023 nezobrazuje a schéma
// mělo natvrdo český název, CZK a kroky z CMS (v2 ukazuje vlastní krátké kroky).
$howToSteps = [];
if (!$lpV2 && !empty($C['process']['steps']) && is_array($C['process']['steps'])) {
    foreach ($C['process']['steps'] as $i => $s) {
        $name = trim(strip_tags($s['title'] ?? ''));
        $text = trim(strip_tags($s['text'] ?? ''));
        if ($name === '' || $text === '') continue;
        $howToSteps[] = '{"@type":"HowToStep","position":' . ($i + 1) . ',"name":' . json_encode($name, JSON_UNESCAPED_UNICODE) . ',"text":' . json_encode($text, JSON_UNESCAPED_UNICODE) . ',"url":' . json_encode(siteCanonicalUrl('/jak-pujcit/postup') . '#step-' . ($i + 1), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . '}';
    }
}
$howToSchema = '';
if (!empty($howToSteps)) {
    $howToSchema = '<script type="application/ld+json">{"@context":"https://schema.org","@type":"HowTo","name":' . json_encode(t('ld.howtoName'), JSON_UNESCAPED_UNICODE) . ',"description":' . json_encode(t('ld.howtoDesc'), JSON_UNESCAPED_UNICODE) . ',"totalTime":"PT10M","estimatedCost":{"@type":"MonetaryAmount","currency":"CZK","value":"' . ldPriceLow() . '"},"supply":[{"@type":"HowToSupply","name":' . json_encode(ldLicenseSupply(), JSON_UNESCAPED_UNICODE) . '},{"@type":"HowToSupply","name":' . json_encode(t('ld.supplyId'), JSON_UNESCAPED_UNICODE) . '},{"@type":"HowToSupply","name":' . json_encode(t('ld.supplyCardShort'), JSON_UNESCAPED_UNICODE) . '}],"tool":[{"@type":"HowToTool","name":' . json_encode(t('ld.channelForm'), JSON_UNESCAPED_UNICODE) . '}],"step":[' . implode(',', $howToSteps) . ']}</script>';
}

// Bez aggregateRating: souhrn z několika interních komentářů není hodnocení firmy a převzaté skóre
// z Googlu do vlastního LocalBusiness Google nepřipouští (audit 2026-12-21). Hodnocení je na stránce
// jako čitelný text s pobočkou, datem ověření a odkazem na profil (data/reviews.php).
$aggRating = null;

// Pro non-CZ jazyky preferuj prelozenou seo.home.description/keywords pred CZ defaultem
// (Velin CMS ma jen CZ texty; bez fallbacku Google indexuje EN/DE/FR... s CZ popiskem).
$lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';
$homeDesc = ($lang !== 'cs' && function_exists('t')) ? t('seo.home.description') : $C['seo']['description'];
$homeKw   = ($lang !== 'cs' && function_exists('t')) ? t('seo.home.keywords')    : $C['seo']['keywords'];
// Titulek stejně: cizojazyčné domény cílí na „půjčovna motorek + Česko“, strojový překlad českého
// titulku z Velínu zemi neobsahuje (a starý překlad v DB říkal „in Vysočina“). Chybí-li klíč, platí CMS.
$homeTitle = $C['seo']['title'];
if ($lang !== 'cs' && function_exists('t')) {
    $tt = t('seo.home.title');
    if (is_string($tt) && $tt !== '' && $tt !== 'seo.home.title') $homeTitle = $tt;
}

if (function_exists('subInjectBanner')) $content = subInjectBanner($content, 'home'); // Předplatné: pás jen při otevřeném prodeji
require_once __DIR__ . '/../data/fleet-stats.php';
$homeMeta = $lpV2 ? lpPageMeta() : [];
if ($lpV2) $homeMeta['styles'][] = '/css/fleet-growth.css';
$homeMeta['styles'][] = '/css/header-bg.css'; // pozadí hlavičky (silnice se zelenými pruhy)
renderPage($homeTitle, $content, '/', $homeMeta + [
    // věta o flotile s živými počty i do popisu firmy ve strukturovaných datech (SEO/AI report 2026-12-21)
    'fleet_claim' => mgFleetClaim($motos ?? []),
    'description' => $homeDesc,
    'keywords' => $homeKw,
    'og_image' => $C['seo']['og_image'] ?? null,
    'schema' => $faqSchema . $howToSchema,
    'aggregate_rating' => $aggRating,
    'speakable' => $lpV2 ? ['h1', '.home-intro', '#catalogue', '#lp-process'] : ['h1', '.home-intro', '[aria-labelledby="catalogue"] > h2', '[aria-labelledby="process"]'],
    'breadcrumbs' => [
        ['name' => t('breadcrumb.home'), 'url' => siteCanonicalUrl('/')],
    ],
]);
