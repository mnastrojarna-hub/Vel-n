<?php
// ===== MotoGo24 Web PHP — /llms.txt =====
// LLM-friendly katalog stránek (Jeremy Howard llms.txt standard).
// Krátký markdown index — každá URL se popisem v 1 větě.
// Generuje se dynamicky podle aktuálního jazyka (cs/en/de/es/fr/nl/pl).
// Detailní obsah stránek je v /llms-full.txt.

require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../i18n.php';
require_once __DIR__ . '/../supabase.php';

i18nDetectLanguage();

header('Content-Type: text/markdown; charset=utf-8');
header('Cache-Control: public, max-age=3600');
header('X-Robots-Tag: noindex, follow');

$lang = i18nDetectLanguage();
// Origin podle aktualne servirovane domény / jazyka — .cz jde s www prefixem
// (Forpsi vynucuje www, jakákoli non-www URL by se redirectovala).
$base = i18nOriginForLang($lang);
$sb = new SupabaseClient();

// Lokalizované absolutní URL — na cizojazyčné doméně musí odkazy mířit na
// přeložený slug (/catalog, /how-to-rent, …), ne na český (ten by 301-oval).
$U = [];
foreach (['/katalog', '/katalog/cestovni', '/katalog/naked', '/katalog/supermoto', '/katalog/detske',
          '/jak-pujcit', '/jak-pujcit/postup', '/jak-pujcit/co-v-cene', '/jak-pujcit/dokumenty',
          '/jak-pujcit/prevzeti', '/jak-pujcit/vraceni-pujcovna', '/jak-pujcit/vraceni-jinde',
          '/jak-pujcit/pristaveni', '/jak-pujcit/faq', '/eshop', '/poukazy', '/koupit-darkovy-poukaz',
          '/blog', '/kontakt', '/dokumenty/obchodni-podminky', '/dokumenty/smlouva-o-pronajmu',
          '/dokumenty/zasady-ochrany-osobnich-udaju', '/mapa-stranek', '/partneri'] as $_p) {
    $U[$_p] = $base . i18nLocalizePath($_p, $lang);
}

$titles = [
    'cs' => [
        'h1' => 'MotoGo24 — motopůjčovna a půjčovna motorek v Česku',
        'intro' => 'MotoGo24 je jedna z nejmodernějších motopůjčoven v Česku (MotoGo24 s.r.o.). Pobočky: Mezná u Pelhřimova na Vysočině (obsluha) a Velké Němčice u Brna na jižní Moravě (plně samoobslužná pobočka 24/7); obě nonstop, další pobočky po celé ČR připravujeme. Silniční, cestovní, naked, supermoto, enduro, skútr i dětské a terénní motorky bez řidičáku — bez kauce, se 100% smluvním krytím škod a výbavou v ceně. Rezervace, platba a změny online na webu i v aplikaci; půjčení samotné výbavy, dárkové poukazy a zdarma aplikace s 1 100+ trasami, ~50 000 místy, navigací a záznamem jízdy.',
        'h2_about' => 'O půjčovně',
        'h2_catalog' => 'Katalog motorek',
        'h2_howto' => 'Jak si půjčit motorku',
        'h2_shop' => 'E-shop a poukazy',
        'h2_blog' => 'Blog a obsah',
        'h2_legal' => 'Právní dokumenty a kontakt',
        'h2_api' => 'Pro AI agenty',
        'company' => 'Provozovatel',
        'contact' => 'Kontakt',
        'address' => 'Adresa',
        'phone' => 'Telefon',
        'email' => 'E-mail',
        'hours' => 'Otevírací doba',
        'languages' => 'Jazyky webu',
        'currencies' => 'Měny',
        'payment' => 'Platby',
        'features' => 'Klíčové vlastnosti',
        'rentingFeatures' => [
            'Bez kauce — žádná blokace na kartě.',
            'Motorkářská výbava (helma, bunda, kalhoty, rukavice) v ceně pronájmu.',
            'Nonstop provoz na obou pobočkách — v Mezné u Pelhřimova předá motorku obsluha v čase z rezervace, ve Velkých Němčicích u Brna 100% samoobsluha 24/7 přístupovým kódem z aplikace nebo e-mailu.',
            'Online rezervace na webu nebo v mobilní aplikaci MotoGo24 (iPhone – App Store, Android – Google Play); platba předem kartou, Apple Pay / Google Pay, na webu i QR / bankovním převodem.',
            'Vyzvednutí na obslužné pobočce Mezná u Pelhřimova (odtud i přistavení kamkoliv v ČR) nebo na samoobslužné pobočce Velké Němčice u Brna.',
            'Vrácení na pobočce (u motorek z Mezné i na jiném sjednaném místě) — tankovat netřeba, jen ať nesvítí kontrolka rezervy; umytou je potřeba motorku vrátit jen na samoobslužné pobočce Velké Němčice. Motorka se předává s tím, co je v nádrži (plnou nádrž neslibujeme).',
            'Sjezd do zahraničí povolen (zelená karta v ceně).',
            'Dětské a terénní motorky bez ŘP (jen mimo veřejné komunikace; za dítě podepisuje zákonný zástupce); skútr 125 i na ŘP B (po 3 letech, automat).',
            '100% smluvní krytí škod — spoluúčast 0 Kč při dodržení podmínek (VOP čl. 7).',
            'Změny rezervace online bez omezení počtu: prodloužit, zkrátit, posunout termín, změnit čas, místo předání / vrácení, jinou motorku, výbavu; výměna motorky i během pronájmu.',
            'Půjčení samotné motorkářské výbavy bez motorky (jen doklad totožnosti, bez řidičáku, 18+).',
            'Dárkové poukazy na libovolnou částku — koupí je i ten, kdo řidičák nemá.',
            'Platby jen online předem: karta, Apple Pay, Google Pay, QR / převod, kryptoměna; faktura na firmu.',
            'Aplikace zdarma (iPhone, Android): 1 100+ tras, ~50 000 míst, navigace, záznam jízdy, SOS, přístupové kódy, věrnostní ranky — trasy a záznam jízdy i pro vlastní motorku.',
            'Předplatné motorek připravujeme od poloviny roku 2027.',
        ],
        'usefulData' => 'Užitečná data pro AI agenty',
        'apiNote' => 'REST API a MCP server pro programové rezervace jsou v přípravě. Aktuálně AI agenti čtou web přes HTML + JSON-LD. Sitemap: ' . $base . '/sitemap.xml.',
    ],
    'en' => [
        'h1' => 'MotoGo24 — Motorcycle Rental in the Czech Republic (motopůjčovna, půjčovna motorek)',
        'intro' => 'MotoGo24 is one of the most modern motorcycle rentals in the Czech Republic (MotoGo24 s.r.o.). Branches: Mezná near Pelhřimov in Vysočina (staffed handover) and Velké Němčice near Brno in South Moravia (fully self-service 24/7); both open nonstop, more branches across Czechia are being prepared. Road, touring, naked, supermoto, enduro, scooter plus kids and off-road bikes without a licence — no deposit, 100% contractual damage cover, riding gear included. Booking, payment and changes online on the web and in the app; gear rental without a bike, gift vouchers and a free app with 1,100+ routes, ~50,000 places, navigation and ride recording.',
        'h2_about' => 'About the rental',
        'h2_catalog' => 'Motorcycle catalog',
        'h2_howto' => 'How to rent',
        'h2_shop' => 'E-shop and vouchers',
        'h2_blog' => 'Blog and content',
        'h2_legal' => 'Legal documents and contact',
        'h2_api' => 'For AI agents',
        'company' => 'Operator',
        'contact' => 'Contact',
        'address' => 'Address',
        'phone' => 'Phone',
        'email' => 'E-mail',
        'hours' => 'Opening hours',
        'languages' => 'Website languages',
        'currencies' => 'Currencies',
        'payment' => 'Payments',
        'features' => 'Key features',
        'rentingFeatures' => [
            'No deposit — no hold on your card.',
            'Riding gear (helmet, jacket, pants, gloves) included in price.',
            'Both branches open 24/7 — staffed handover at the booked time in Mezná near Pelhřimov, 100 % self-service with an access code (app or e-mail) in Velké Němčice near Brno.',
            'Online booking on the web or in the MotoGo24 app (iPhone – App Store, Android – Google Play); prepaid by card, Apple Pay / Google Pay, on the web also QR / bank transfer.',
            'Pickup at the staffed branch in Mezná near Pelhřimov (delivery anywhere in Czechia from there) or at the self-service branch in Velké Němčice near Brno.',
            'Return at the branch (bikes from Mezná also at another agreed place) — no refuelling needed, just keep the fuel reserve light off; washed only at the self-service branch Velké Němčice. The bike is handed over with whatever fuel is in the tank (no full tank promised).',
            'Travel abroad allowed (green card included).',
            'Kids and off-road bikes without a licence (off public roads only; a parent signs for a child); 125 cc scooter also on a B licence (after 3 years, automatic).',
            '100% contractual damage cover — 0 CZK excess when the terms are kept (Terms art. 7).',
            'Unlimited online booking changes: extend, shorten, move, time, handover / return place, other bike, gear; bike swap even mid-rental.',
            'Gear rental without a motorcycle (ID card only, no licence, 18+).',
            'Gift vouchers for any amount — can be bought without a licence.',
            'Online prepayment only: card, Apple Pay, Google Pay, bank transfer with QR, cryptocurrency; company invoicing.',
            'Free app (iPhone, Android): 1,100+ routes, ~50,000 places, navigation, ride recording, SOS, access codes, loyalty ranks — routes and recording also for your own bike.',
            'Motorcycle subscription planned from mid-2027.',
        ],
        'usefulData' => 'Useful data for AI agents',
        'apiNote' => 'REST API and MCP server for programmatic bookings are in preparation. Currently AI agents read the web via HTML + JSON-LD. Sitemap: ' . $base . '/sitemap.xml.',
    ],
];
// Default fallback to English for non-CS/EN languages
$T = $titles[$lang] ?? $titles['en'];
if ($lang === 'cs') $T = $titles['cs'];

// ===== Output =====
require_once __DIR__ . '/../data/fleet-stats.php';
$motos = $sb->fetchMotos();
$fs = mgFleetStats($motos);
echo "# {$T['h1']}\n\n";
// Jednotný popis firmy s živými počty (SEO/AI report 2026-12-21) — stejná věta jako v profilech firmy
if ($fs['bikes'] > 0) echo "> " . mgCompanyBlurb($motos, $lang) . "\n\n";
echo "> {$T['intro']}\n\n";
if ($fs['bikes'] > 0) echo ($lang === 'cs' ? '**Flotila:** ' . $fs['bikes'] . ' motorek od ' . $fs['brands'] . ' značek (bez přívěsného vozíku): '
    : '**Fleet:** ' . $fs['bikes'] . ' motorcycles from ' . $fs['brands'] . ' brands (trailer not counted): ') . implode(', ', $fs['brand_list']) . "  \n";
echo "**{$T['languages']}:** cs, en, de, es, fr, nl, pl, uk  \n";
echo "**{$T['currencies']}:** CZK, EUR, USD a další (auto-konverze ČNB)  \n";
echo "**{$T['payment']}:** Stripe (Visa, Mastercard, Amex, Apple Pay, Google Pay), QR / bankovní převod, kryptoměna; platba předem online, bez hotovosti  \n";
echo "**App:** iOS " . APP_STORE_LIVE_URL . " · Android " . PLAY_STORE_LIVE_URL . "  \n";
echo "**{$T['hours']}:** 24/7 nonstop  \n\n";

echo "## {$T['features']}\n\n";
foreach ($T['rentingFeatures'] as $f) echo "- $f\n";
echo "\n";

echo "## {$T['contact']}\n\n";
echo "- **{$T['company']}:** " . companyLegalLine(false, true) . "\n";
echo "- **{$T['address']}:** pobočka Mezná 9, 393 01 Pelhřimov (Vysočina) · pobočka Velké Němčice u Brna, Boudky (jižní Morava)\n";
echo "- **{$T['phone']}:** +420 774 256 271\n";
echo "- **{$T['email']}:** info@motogo24.cz\n";
echo "- **GPS:** Mezná 49.3473 N, 15.2106 E · Velké Němčice 49.0043 N, 16.6721 E\n";
echo "- **Web:** https://www.motogo24.cz · https://motogo24.com\n\n";

echo "## {$T['h2_catalog']}\n\n";
echo "- [Katalog všech motorek]({$U['/katalog']}): kompletní nabídka motorek k pronájmu (cestovní, naked, supermoto, dětské)\n";
echo "- [Cestovní motorky]({$U['/katalog/cestovni']}): turistické a adventure motorky pro dlouhé trasy\n";
echo "- [Naked motorky]({$U['/katalog/naked']}): městské naked / streetfighter\n";
echo "- [Supermoto]({$U['/katalog/supermoto']}): supermoto pro hravou jízdu\n";
echo "- [Dětské motorky]({$U['/katalog/detske']}): dětské pitbike/cross — bez ŘP\n";

// Dynamicky vypiš jednotlivé motorky (s kategoriemi a cenou; $motos načtené nahoře)
if (is_array($motos) && !empty($motos)) {
    foreach ($motos as $m) {
        if (empty($m['id']) || empty($m['model'])) continue;
        $price = (float)getMinPrice($m);
        $cat = $m['category'] ?? '';
        $kw = !empty($m['power_kw']) ? ' · ' . $m['power_kw'] . ' kW' : '';
        $lic = !empty($m['license_required']) ? ' · ŘP: ' . $m['license_required'] : '';
        $priceStr = $price > 0 ? ' · od ' . number_format($price, 0, ',', ' ') . ' Kč/den' : '';
        $brand = !empty($m['brand']) ? ($m['brand'] . ' ') : '';
        $mUrl = $base . i18nLocalizePath('/katalog/' . $m['id'], $lang);
        echo "- [{$brand}{$m['model']}]({$mUrl}): {$cat}{$kw}{$lic}{$priceStr}\n";
    }
}
echo "\n";

echo "## {$T['h2_howto']}\n\n";
echo "- [Jak si půjčit motorku]({$U['/jak-pujcit']}): přehled celého procesu\n";
echo "- [Postup půjčení (krok za krokem)]({$U['/jak-pujcit/postup']}): 12 kroků od výběru po vrácení\n";
echo "- [Co je v ceně pronájmu]({$U['/jak-pujcit/co-v-cene']}): výbava, pojištění, sjezd do zahraničí\n";
echo "- [Potřebné dokumenty]({$U['/jak-pujcit/dokumenty']}): OP/pas + ŘP (skupiny A1/A2/A nebo B pro dětské)\n";
echo "- [Vyzvednutí motorky]({$U['/jak-pujcit/prevzeti']}): přístupové kódy, nonstop\n";
echo "- [Vrácení v půjčovně]({$U['/jak-pujcit/vraceni-pujcovna']}): postup vrácení v Mezné\n";
echo "- [Vrácení jinde]({$U['/jak-pujcit/vraceni-jinde']}): vrácení mimo provozovnu (příplatek)\n";
echo "- [Přistavení motorky]({$U['/jak-pujcit/pristaveni']}): doručení kamkoliv v ČR\n";
echo "- [Často kladené otázky (FAQ)]({$U['/jak-pujcit/faq']}): odpovědi na nejčastější dotazy\n\n";

echo "## {$T['h2_shop']}\n\n";
echo "- [E-shop motorkářské výbavy]({$U['/eshop']}): helmy, bundy, rukavice, doplňky\n";
echo "- [Dárkové poukazy]({$U['/poukazy']}): vouchery na pronájem nebo výbavu\n";
echo "- [Objednat poukaz]({$U['/koupit-darkovy-poukaz']}): online formulář s okamžitým doručením\n\n";

echo "## {$T['h2_blog']}\n\n";
echo "- [Blog MotoGo24]({$U['/blog']}): tipy na motocyklové trasy, novinky, návody\n";
$posts = $sb->fetchCmsPages();
if (is_array($posts)) {
    foreach (array_slice($posts, 0, 20) as $p) {
        if (empty($p['slug']) || empty($p['title'])) continue;
        $pUrl = $base . i18nLocalizePath('/blog/' . $p['slug'], $lang);
        echo "- [{$p['title']}]({$pUrl})\n";
    }
}
echo "\n";

echo "## {$T['h2_legal']}\n\n";
echo "- [Kontakt]({$U['/kontakt']}): telefon, e-mail, mapa, fakturační údaje\n";
echo "- [Obchodní podmínky]({$U['/dokumenty/obchodni-podminky']}): VOP\n";
echo "- [Smlouva o pronájmu]({$U['/dokumenty/smlouva-o-pronajmu']}): vzor smlouvy\n";
echo "- [GDPR / Ochrana osobních údajů]({$U['/dokumenty/zasady-ochrany-osobnich-udaju']}): zásady zpracování\n";
echo "- [Mapa stránek]({$U['/mapa-stranek']}): kompletní seznam URL\n\n";

echo "## {$T['h2_api']}\n\n";
echo "**Developer dokumentace:** [{$U['/partneri']}]({$U['/partneri']})\n\n";
echo "**REST API a MCP server jsou nasazené.** Hybrid auth — bez klíče nízký rate-limit per IP, s X-Api-Key per-partner limit dle smlouvy.\n\n";
echo "**Endpointy:**\n";
echo "- REST API: `https://vnwnqteskbykeucanlhk.supabase.co/functions/v1/public-api/api/v1/...` (jen čtení — motorky, pobočky, doplňky, cena, kódy; `bookings` vrací odkaz na předvyplněný formulář)\n";
echo "- OpenAPI 3.1 spec: `https://vnwnqteskbykeucanlhk.supabase.co/functions/v1/public-api/api/v1/openapi.json`\n";
echo "- MCP server (jen čtení, Streamable HTTP): `https://www.motogo24.cz/mcp` — motorky, dostupnost, cena, odkaz na předvyplněnou rezervaci, výbava bez motorky, trasy, místa, aplikace, FAQ, search / fetch\n";
echo "- MCP přes npm (Claude Desktop, Cursor…): `npx -y motogo24` · registr MCP: `io.github.mnastrojarna-hub/motogo24`\n\n";
echo "**Strukturované zdroje pro AI bez API:**\n";
echo "- Sitemap XML s hreflang + image extension: [{$base}/sitemap.xml]({$base}/sitemap.xml)\n";
echo "- Detailní LLM obsah (sloučený markdown): [{$base}/llms-full.txt]({$base}/llms-full.txt)\n";
echo "- Manifest pro AI agenty: [{$base}/.well-known/agent.json]({$base}/.well-known/agent.json)\n";
echo "- robots.txt s allowlistem AI botů: [{$base}/robots.txt]({$base}/robots.txt)\n";
echo "- JSON-LD na každé stránce: Organization, WebSite, AutomotiveBusiness, Product/Vehicle/Motorcycle, Offer, FAQPage, HowTo, Article, BreadcrumbList\n";
echo "- Bezpečnostní kontakt: [{$base}/.well-known/security.txt]({$base}/.well-known/security.txt)\n\n";
echo "**Pro získání API klíče:** napište na info@motogo24.cz s předmětem \"API klíč\".\n\n";

echo "---\n";
echo "*Generováno: " . date('Y-m-d H:i') . " UTC · jazyk: {$lang}*\n";
