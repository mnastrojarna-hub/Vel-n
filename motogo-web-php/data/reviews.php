<?php
// ===== MotoGo24 — skutečné recenze pro landing v2 (renderLpReviews v landing-trust.php) =====
// JEN ověřené veřejné recenze — nic nevymýšlet ani neupravovat. Ověřeno 2026-10-10:
// Google Mezná 5,0 / 53 hodnocení (2026-12-21: 55; Velké Němčice vlastní profil 5,0 / 1) — texty dodal majitel z profilu
// (Google ukazuje jen „před X týdny“ → `date` = rok-měsíc, zobrazí se jako měsíc/rok;
// „…“ = text na Google zkrácený); Firmy.cz / Mapy.com 5,0 / 12 (všechny 5★);
// Facebook „Doporučuje 100 % (16 recenzí)“ (FB nemá hvězdy). `lang` = jazyk originálu
// (výchozí cs; originál v jiném jazyce se nepřekládá).
// `text` = originál (CS). Překlady: lang/v2/<lang>/reviews.php → pages.landing.common.reviews_tr[<id>]
// (na webu označeny „přeloženo“); bez překladu se ukáže originál.
// Autor zkrácen na jméno + iniciálu příjmení. Aktualizovat při změně počtů.

function lpReviewsData() {
    return [
        // Souhrny = JEDEN záznam na dvojici pobočka × zdroj (branch = slug pobočky, null = celá firma).
        // `verified` = den, kdy byl počet skutečně přečten z profilu (měnit JEN po novém ověření).
        // `main` = hodnocení do akčního panelu na stránkách bez určené pobočky (Mezná, výslovně označená).
        'aggregates' => [
            ['source' => 'google', 'branch' => 'mezna', 'main' => true, 'label' => 'Google', 'rating' => 5.0, 'count' => 55, 'verified' => '2026-12-21',
                'url' => 'https://www.google.com/maps/place/?q=place_id:ChIJ39gMJ3tkeUYRSZ5i-T6w1_o'],
            ['source' => 'google', 'branch' => 'velke-nemcice', 'label' => 'Google', 'rating' => 5.0, 'count' => 1, 'verified' => '2026-12-21',
                'url' => 'https://www.google.com/maps/place/MotoGo24+%E2%80%93+p%C5%AFj%C4%8Dovna+motorek/@49.0050177,16.6720304,17z/data=!3m1!4b1!4m6!3m5!1s0x4712c77384443e11:0xb017631484dc4ce4!8m2!3d49.0050177!4d16.6720304!16s%2Fg%2F11p1tds925'],
            ['source' => 'firmy', 'branch' => 'mezna', 'label' => 'Firmy.cz', 'rating' => 5.0, 'count' => 12, 'verified' => '2026-10-10', 'url' => 'https://www.firmy.cz/detail/14009052-motogo24-mezna.html'],
            ['source' => 'facebook', 'branch' => null, 'label' => 'Facebook', 'recommend' => 100, 'count' => 16, 'verified' => '2026-10-10', 'url' => 'https://www.facebook.com/61581614672839/reviews'],
        ],
        'items' => [
            ['id' => 'karel-s-google', 'source' => 'Google', 'author' => 'Karel Š.', 'rating' => 5, 'date' => '2026-10',
                'text' => 'Super, měl jsem na 1 den půjčenou RVM 500, vše proběhlo online, bez kauce, motorka byla ráno připravená, večer jsem vrátil, bez omezení kilometrů a super domluva s majitelem ;) Doporučuju'],
            ['id' => 'libor-j-google', 'source' => 'Google', 'author' => 'Libor J.', 'rating' => 5, 'date' => '2026-09',
                'text' => 'Vyjímečné služby mezi motopůjčovnami, nejsme motorkáři, nemáme vybavení. Objednali jsme motorku v aplikaci, přijeli jsme, motorka byla připravená, …'],
            ['id' => 'jirka-s-google', 'source' => 'Google', 'author' => 'Jirka S.', 'rating' => 5, 'date' => '2026-09',
                'text' => 'Plus: časová flexibilita, přátelský přístup, skvěle připravený stroj, bez nutnosti zálohy, mobilní aplikace …'],
            ['id' => 'zdenek-r-google', 'source' => 'Google', 'author' => 'Zdeněk R.', 'rating' => 5, 'date' => '2026-09',
                'text' => 'Doporucuji velmi, pujcil jsem si na doporuceni Triumph Tiger 1200 Explorer, rychly a pohodlny proces rezervace, placeni a vyzvednuti motorky, stejne tak pri vraceni potesila vyborna kava :-)'],
            ['id' => 'lenka-g-google', 'source' => 'Google', 'author' => 'Lenka G.', 'rating' => 5, 'date' => '2026-09',
                'text' => 'Skvělý lidský přístup! Pokud uvažujete půjčit motorku na zkoušku pro dítě, neuděláte zde chybu. Milé a přátelské jednání po celou dobu. Rozhodně doporučuji 🙂'],
            ['id' => 'jaroslav-j-google', 'source' => 'Google', 'author' => 'Jaroslav J.', 'rating' => 5, 'date' => '2026-08',
                'text' => 'Jedním slovem ÚŽASNÉ. Vřele doporučuji. Po letech jsem dostal možnost vrátit se do mládí kdy jsem jezdil docela dost. Bezvadný servis od objednání motorky, její půjčení včetně vybavení a vrácení. Majitelé vstřícní a ochotní. 👍'],
            ['id' => 'laza-google', 'source' => 'Google', 'author' => 'Laza', 'rating' => 5, 'date' => '2026-08',
                'text' => 'Skvělá zkušenost se zapůjčením, motorku jsem měl na 2 dny i s vozíkem. Motorky jsou udržované, obsluha velice příjemná a ochotná. Pán co mi moto předával mi to pomohl i naložit a zajistit. Za mě skvělá zkušenost a určitě mohu jen doporučit.'],
            ['id' => 'romana-k-google', 'source' => 'Google', 'author' => 'Romana K.', 'rating' => 5, 'date' => '2026-08',
                'text' => 'Děkujeme za fajnový výlet. Měli jsme s manželem půjčené BMX GS 1200 a já veškeré vybavení na motorku. Skvělý servis, domluva, pěkné prostředí. Moc doporučujeme a ještě se někdy vrátíme :-).'],
            ['id' => 'daniel-h-google', 'source' => 'Google', 'author' => 'Daniel H.', 'rating' => 5, 'date' => '2026-07',
                'text' => 'Absolutní motorkářský ráj – doporučuji všemi deseti! Hledal jsem spolehlivou půjčovnu na výlet a tahle volba byla trefa do černého. Od prvního kontaktu až po vrácení mašiny naprosto bezchybný zážitek.'],
            ['id' => 'martin-k-google', 'source' => 'Google', 'author' => 'Martin K.', 'rating' => 5, 'date' => '2026-09',
                'text' => 'Jednoduchá rezervace, nízká cena, krásná lokalita pro vyjížďku. Rychlé předání a ochotný personál.'],
            ['id' => 'waseem-s-google', 'source' => 'Google', 'author' => 'Waseem S.', 'rating' => 5, 'date' => '2026-06', 'lang' => 'en',
                'text' => 'This guy is extremely kind and generous. I would recommend everyone to rent from …'],
            ['id' => 'zdenek-firmy', 'source' => 'Firmy.cz', 'author' => 'Zdeneks 59', 'rating' => 5, 'date' => '2026-08-06',
                'text' => 'Perfektní půjčovna! Super jednání, žádná kauce, nemusíte řešit mytí motorky a vybavení vám půjčí zdarma. Rychlé, poctivé a bez starostí. Nelze nic vytknout.'],
            ['id' => 'petr-c-firmy', 'source' => 'Firmy.cz', 'author' => 'Petr C.', 'rating' => 5, 'date' => '2026-06-30',
                'text' => 'Skvělá zkušenost. Oceňuji hlavně přátelský a vstřícný přístup, všechno proběhlo naprosto bez problémů. Motorka byla připravená v domluvený čas a navíc s plnou nádrží, takže jsem mohl hned vyrazit. Předání bylo rychlé a bez zbytečného zdržování, stejně tak vrácení, které bylo možné kdykoli, klidně i v noci. Velké plus bylo také to, že nebylo potřeba před vrácením dotankovat – člověk tak nemusí řešit zbytečné starosti.'],
            ['id' => 'marian-l-fb', 'source' => 'Facebook', 'author' => 'Marián L.', 'recommends' => true, 'date' => '2026-08-30',
                'text' => '… Vše jsem jednoduše řešil pomocí aplikace, ceny a podmínky půjčení nejlepší ze všech, které jsem našel. Po příchodu do půjčovny mě přivítala sympatická a velmi milá paní majitelka. Se vším mě obeznámila, ochotně odpověděla na moje dotazy (techn. záležitosti…). Motorka a příslušenství již bylo připravené. Návrat stroje do půjčovny proběhl také naprosto v pořádku. … Velká spokojenost s přístupem a také s motorkou.'],
            ['id' => 'hancl-firmy', 'source' => 'Firmy.cz', 'author' => 'Hancl M.', 'rating' => 5, 'date' => '2026-08-17',
                'text' => 'Motorka byla připravena na dohodnutý čas. Veškerá komunikace již od začátku fungovala na 100%. … Při předání stroje vše majitelka vysvětlila. … Další co oceňuji to, když se objeví jakýkoliv problém, stačí zavolat. Výborná technická podpora. … Co jsem mi velice líbilo, že stroj můžete vrátit večer. Pěkně a přehledně vytvořený web i aplikace. Tuto půjčovnu doporučuji 10/10.'],
            ['id' => 'strdyna-firmy', 'source' => 'Firmy.cz', 'author' => 'Strdyna', 'rating' => 5, 'date' => '2026-07-30',
                'text' => 'Poprvé jsem se rozhodl půjčit si cesťák pro lepší pohodlí ve dvou a jsem maximálně spokojený! … Motorka (Benelli TRK 502 x) čekala v dobrém technickém stavu, umytá, s plnou nádrží připravená na vyjížďku, hned vedle jsem si zaparkoval auto, kde mohlo zůstat na oploceném parkovišti přes víkend. Skvělý přístup paní majitelky a vrácení bez problému, i s nabídkou kávy na cestu domů.'],
            ['id' => 'jan-r-fb', 'source' => 'Facebook', 'author' => 'Jan R.', 'recommends' => true, 'date' => '2026-09-29',
                'text' => 'Je to prostě úžasná firma a parta lidí, kteří motorky milují. Mohu všem, jenom doporučit. Náramně jsem si to užil. Široký výběr motorek a oblečení, které si v pohodě vyzkoušíte. Milí a vstřícný přístup. Prostě paráda. Moc děkuji.'],
        ],
    ];
}

/** Slug pobočky podle branches.id (souhrny recenzí jsou vedené po pobočkách). */
function lpReviewBranchSlug($branchId) {
    $m = ['11111111-1111-1111-1111-111111111111' => 'mezna', '22222222-2222-2222-2222-222222222222' => 'velke-nemcice'];
    return $m[(string)$branchId] ?? null;
}

/** Název pobočky u hodnocení v jazyce stránky. */
function lpReviewBranchName($slug, $lang) {
    $n = [
        'mezna' => ['cs' => 'Mezná u Pelhřimova', 'en' => 'Mezná near Pelhřimov', 'de' => 'Mezná bei Pelhřimov', 'es' => 'Mezná (Pelhřimov)',
            'fr' => 'Mezná près de Pelhřimov', 'nl' => 'Mezná bij Pelhřimov', 'pl' => 'Mezná koło Pelhřimova', 'uk' => 'Мезна біля Пельгржимова'],
        'velke-nemcice' => ['cs' => 'Velké Němčice u Brna', 'en' => 'Velké Němčice near Brno', 'de' => 'Velké Němčice bei Brünn', 'es' => 'Velké Němčice (Brno)',
            'fr' => 'Velké Němčice près de Brno', 'nl' => 'Velké Němčice bij Brno', 'pl' => 'Velké Němčice koło Brna', 'uk' => 'Велке Немчіце біля Брно'],
    ];
    return isset($n[$slug]) ? ($n[$slug][$lang] ?? $n[$slug]['en']) : '';
}

/** „ověřeno 21. 12. 2026“ v jazyce stránky ('' bez data). */
function lpReviewVerified($ymd, $lang) {
    $ts = $ymd ? strtotime($ymd) : false;
    if (!$ts) return '';
    $w = ['cs' => 'ověřeno {d}', 'en' => 'verified {d}', 'de' => 'geprüft am {d}', 'es' => 'verificado el {d}', 'fr' => 'vérifié le {d}',
        'nl' => 'gecontroleerd op {d}', 'pl' => 'zweryfikowano {d}', 'uk' => 'перевірено {d}'];
    $d = date($lang === 'cs' ? 'j. n. Y' : ($lang === 'en' ? 'j M Y' : 'd.m.Y'), $ts);
    return str_replace('{d}', $d, $w[$lang] ?? $w['en']);
}

/** Počet hodnocení: šablona {n} + jednotné číslo pro 1 tam, kde šablona počítá s množným. */
function lpReviewCount($tpl, $n, $lang) {
    $one = ['en' => '1 review', 'de' => '1 Bewertung', 'es' => '1 reseña', 'fr' => '1 avis', 'nl' => '1 review'];
    if ((int)$n === 1 && isset($one[$lang]) && preg_match('/^\{n\}\s/u', $tpl)) return $one[$lang];
    return str_replace('{n}', (string)(int)$n, $tpl);
}

