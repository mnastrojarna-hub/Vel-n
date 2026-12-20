<?php
// ===== MotoGo24 Web PHP — Supabase REST API klient =====

require_once __DIR__ . '/config.php';

class SupabaseClient {
    private $url;
    private $key;
    private $cacheDir;
    // Cache TTL pro public web. SEO crawlery (Seobility, Googlebot) hlásily
    // 'slow response time' ~1.2s na variantách s URL parametry (?currency=…
    // ?lang=…) — každá kombinace musí prvně udělat 3-4 PostgREST requesty,
    // než si to file-cache schová. 30 min TTL drasticky snižuje cache-miss rate
    // a stejně admin režim cache obchází (isCmsAdmin → cacheGet vrací null),
    // takže Velín po uložení vidí změny okamžitě. Běžný návštěvník dostane
    // změnu max za 30 min, což je pro relativně staticky obsah dostačující.
    private $cacheTtl = 1800; // 30 minut

    public function __construct() {
        $this->url = SUPABASE_URL;
        $this->key = SUPABASE_ANON_KEY;
        // Preferuj project-local cache (funguje i bez /tmp write perms),
        // fallback na system temp.
        $candidates = [__DIR__ . '/.cache', sys_get_temp_dir() . '/motogo_cache'];
        $this->cacheDir = null;
        foreach ($candidates as $dir) {
            if (is_dir($dir) && is_writable($dir)) { $this->cacheDir = $dir; break; }
            if (!is_dir($dir) && @mkdir($dir, 0755, true) && is_writable($dir)) { $this->cacheDir = $dir; break; }
        }
        // pokud oba selžou, cache se vypne (is_null check v cacheGet/Set)
    }

    /**
     * Detekce admin režimu (cookie `mg_cms_admin=1` nastavená index.php po
     * ověření tokenu). V admin režimu se cache obchází, aby admin viděl
     * okamžitě své uložené změny z Velínu (běžní návštěvníci dál čtou cache,
     * která se přirozeně obnoví po `cacheTtl`).
     */
    private function isCmsAdmin() {
        return mgCmsAdminValid();
    }

    /**
     * Čte z file cache. Vrací null pokud cache neexistuje nebo expiroval.
     * V admin režimu vrací vždy null → admin čte čerstvá data ze Supabase.
     */
    private function cacheGet($key) {
        if (!$this->cacheDir) return null;
        $file = $this->cacheDir . '/' . md5($key) . '.json';
        if ($this->isCmsAdmin()) {
            // Admin režim — čte čerstvá data ze Supabase. Navíc zneplatníme
            // případnou starou cache, aby běžný návštěvník hned po vypnutí
            // adminu viděl admin změny (jinak by čekal až do vypršení TTL).
            if (file_exists($file)) @unlink($file);
            return null;
        }
        if (!file_exists($file)) return null;
        if (filemtime($file) < time() - $this->cacheTtl) {
            @unlink($file);
            return null;
        }
        $data = @file_get_contents($file);
        return $data !== false ? json_decode($data, true) : null;
    }

    /**
     * Zapíše do file cache. V admin režimu nezapisuje a místo toho zneplatní
     * případnou starou cache (viz cacheGet) — admin čte čerstvá data ze
     * Supabase a po vypnutí adminu uvidí běžný návštěvník změny okamžitě,
     * ne až po vypršení TTL.
     */
    private function cacheSet($key, $data) {
        if (!$this->cacheDir) return;
        $file = $this->cacheDir . '/' . md5($key) . '.json';
        if ($this->isCmsAdmin()) {
            if (file_exists($file)) @unlink($file);
            return;
        }
        @file_put_contents($file, json_encode($data), LOCK_EX);
    }

    /**
     * Obecný GET dotaz na Supabase REST API.
     * @param string $table Název tabulky
     * @param string $select SELECT klauzule (default '*')
     * @param array $filters Pole filtrů ['column=eq.value', ...]
     * @param string|null $order ORDER klauzule (např. 'model.asc')
     * @return array Vrací pole výsledků
     */
    public function query($table, $select = '*', $filters = [], $order = null) {
        $params = ['select' => $select];
        if ($order) {
            $params['order'] = $order;
        }

        $queryString = http_build_query($params);
        // Filtry přidáme ručně (Supabase REST API formát)
        foreach ($filters as $filter) {
            $queryString .= '&' . $filter;
        }

        $url = $this->url . '/rest/v1/' . $table . '?' . $queryString;
        return $this->_get($url);
    }

    /**
     * Volání RPC funkce.
     * @param string $function Název funkce
     * @param array $params Parametry funkce
     * @return mixed Výsledek
     */
    public function rpc($function, $params = []) {
        $url = $this->url . '/rest/v1/rpc/' . $function;
        return $this->_post($url, $params);
    }

    /**
     * RPC vracející SKALÁR (text/number/boolean), např. get_document_translation.
     * rpc() vrací vždy pole — JSON skalár (`"<h1>…"`) by zahodil na [] (tak web
     * nikdy neukázal přeložený dokument). Vrací dekódovanou hodnotu, při chybě
     * nebo SQL NULL vrací null.
     */
    public function rpcScalar($function, $params = []) {
        $res = $this->_request($this->url . '/rest/v1/rpc/' . $function, $params);
        if ($res['code'] < 200 || $res['code'] >= 300 || $res['body'] === '') return null;
        return json_decode($res['body'], true);
    }

    /**
     * Existuje sloupec? (PostgREST vrací 400 / 42703 pro neznámý sloupec.) Výsledek
     * se cachuje jako ostatní data. Slouží k toleranci kódu před/po migraci
     * (např. translation_src z 20261011_i18n_customer_language.sql).
     */
    public function hasColumn($table, $column) {
        $key = 'col_' . $table . '.' . $column;
        $cached = $this->cacheGet($key);
        if ($cached !== null) return !empty($cached['v']);
        $res = $this->_request($this->url . '/rest/v1/' . $table . '?select=' . rawurlencode($column) . '&limit=1');
        $ok = ($res['code'] >= 200 && $res['code'] < 300);
        // Cachujeme jen jednoznačnou odpověď (2xx / 400) — výpadek sítě ne.
        if ($ok || $res['code'] === 400) $this->cacheSet($key, ['v' => $ok]);
        return $ok;
    }

    /**
     * Jeden HTTP požadavek na Supabase REST (GET, nebo POST když $data !== null).
     * @return array{code:int, body:string} code 0 = síťová chyba / curl chybí
     */
    private function _request($url, $data = null) {
        if (!function_exists('curl_init')) {
            @error_log('[MotoGo24] curl extension nedostupné');
            return ['code' => 0, 'body' => ''];
        }
        try {
            $headers = [
                'apikey: ' . $this->key,
                'Authorization: Bearer ' . $this->key,
                'Accept: application/json',
            ];
            $opts = [
                CURLOPT_URL => $url,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 8,
                CURLOPT_CONNECTTIMEOUT => 3,
            ];
            if ($data !== null) {
                $opts[CURLOPT_POST] = true;
                $opts[CURLOPT_POSTFIELDS] = json_encode($data);
                $headers[] = 'Content-Type: application/json';
            }
            $opts[CURLOPT_HTTPHEADER] = $headers;
            $ch = curl_init();
            curl_setopt_array($ch, $opts);
            $response = curl_exec($ch);
            $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            return ['code' => $httpCode, 'body' => is_string($response) ? $response : ''];
        } catch (\Throwable $e) {
            @error_log('[MotoGo24] request failed: ' . $e->getMessage());
        }
        return ['code' => 0, 'body' => ''];
    }

    /**
     * GET request s curl.
     */
    private function _get($url) {
        if (!function_exists('curl_init')) {
            @error_log('[MotoGo24] curl extension nedostupné');
            return [];
        }
        try {
            $ch = curl_init();
            curl_setopt_array($ch, [
                CURLOPT_URL => $url,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_HTTPHEADER => [
                    'apikey: ' . $this->key,
                    'Authorization: Bearer ' . $this->key,
                    'Accept: application/json',
                ],
                CURLOPT_TIMEOUT => 8,
                CURLOPT_CONNECTTIMEOUT => 3,
            ]);
            $response = curl_exec($ch);
            $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);

            if ($httpCode >= 200 && $httpCode < 300 && $response) {
                $decoded = json_decode($response, true);
                return is_array($decoded) ? $decoded : [];
            }
        } catch (\Throwable $e) {
            @error_log('[MotoGo24] GET failed: ' . $e->getMessage());
        }
        return [];
    }

    /**
     * POST request s curl.
     */
    private function _post($url, $data = []) {
        if (!function_exists('curl_init')) {
            @error_log('[MotoGo24] curl extension nedostupné');
            return [];
        }
        try {
            $ch = curl_init();
            curl_setopt_array($ch, [
                CURLOPT_URL => $url,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => json_encode($data),
                CURLOPT_HTTPHEADER => [
                    'apikey: ' . $this->key,
                    'Authorization: Bearer ' . $this->key,
                    'Content-Type: application/json',
                    'Accept: application/json',
                ],
                CURLOPT_TIMEOUT => 8,
                CURLOPT_CONNECTTIMEOUT => 3,
            ]);
            $response = curl_exec($ch);
            $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);

            if ($httpCode >= 200 && $httpCode < 300 && $response) {
                $decoded = json_decode($response, true);
                return is_array($decoded) ? $decoded : [];
            }
        } catch (\Throwable $e) {
            @error_log('[MotoGo24] POST failed: ' . $e->getMessage());
        }
        return [];
    }

    // ===== MOTORKY =====
    public function fetchMotos() {
        // Technické údaje (barva, motor, převodovka, palivo, brzdy, popisky fotek) jsou ve Velínu
        // jen česky → na cizojazyčné stránce je přeloží i18n_moto_specs.php (cache drží češtinu).
        // Chybí-li soubor (neúplný upload), motorky se ukážou s českými údaji — nikdy fatal error.
        if (is_file(__DIR__ . '/i18n_moto_specs.php')) require_once __DIR__ . '/i18n_moto_specs.php';
        $loc = function ($m) { return function_exists('mgLocalizeMotos') ? mgLocalizeMotos($m) : $m; };
        $cached = $this->cacheGet('motos');
        if ($cached !== null) return $loc($cached);
        // active + maintenance: motorka v servisu zůstává v katalogu — servisní
        // dny blokuje kalendář detailu/rezervace (get_moto_booked_dates vrací
        // status='service'), ostatní volné dny jdou rezervovat. unavailable /
        // retired se v katalogu nezobrazují.
        // Pořadí: ruční `sort_order` (1-X nastavené ve Velíně) má přednost, neočíslované
        // (NULL) se řadí za ně dle modelu (nullslast). Řídí výběr stroje v rezervaci,
        // katalog i pořadí fotek/videí v hero banneru na home.
        $data = $this->query(
            'motorcycles',
            // Výčet veřejných sloupců místo `*` (audit 2026-12-20): VIN, nákupní cena, servis, STK
            // a box se do webu nenačítají a v DB půjdou pro anon skrýt. Nový sloupec čtený webem doplnit SEM.
            'id,brand,model,category,color,year,status,branch_id,is_trailer,sort_order,spz,mileage,'
            . 'engine_cc,engine_type,power_kw,power_hp,torque_nm,top_speed_kmh,weight_kg,seat_height_mm,'
            . 'seats_count,fuel_tank_l,fuel_type,fuel_consumption_l100km,transmission,drivetrain,brake_type,'
            . 'has_abs,has_asc,license_required,license_groups,description,features,ideal_usage,suitable_for,'
            . 'short_desc_fields,image_url,images,image_alts,videos,manual_url,manual_external_url,'
            . 'min_rental_days,max_rental_days,price_mon,price_tue,price_wed,price_thu,price_fri,price_sat,'
            . 'price_sun,price_weekday,price_weekend,deposit_amount,translations,unavailable_until,'
            . 'created_at,updated_at,branches(name,address,city,is_open,type)',
            ['status=in.(active,maintenance)'],
            'sort_order.asc.nullslast,model.asc'
        );

        // Trvale zavřená pobočka (branches.is_open = false) na webu vůbec není —
        // a s ní ani její motorky: stejně je nelze zarezervovat v žádném termínu
        // (DB `branch_is_closed`, migrace 20260920d_branch_closures.sql), takže
        // by v katalogu jen visely s natrvalo obsazeným kalendářem a nesly název
        // pobočky, která se zobrazovat nemá. Kus BEZ pobočky (branch_id NULL)
        // zůstává. Sezónní zavření (od–do, `branch_closures`) kusy NESKRÝVÁ —
        // blokují se jen dotčené dny v kalendáři.
        if (is_array($data)) {
            $data = array_values(array_filter($data, function ($m) {
                $br = $m['branches'] ?? null;
                return !(is_array($br) && array_key_exists('is_open', $br) && $br['is_open'] === false);
            }));
        }

        // Sjednotit s nejbližším volným datem (RPC bypassuje RLS na bookings).
        // Pokud RPC chybí nebo selže, motorky se zobrazí bez data → fallback "Dostupné dnes".
        if (!empty($data)) {
            $avail = $this->rpc('get_motos_availability_status', []);
            if (is_array($avail) && !empty($avail)) {
                $byId = [];
                foreach ($avail as $row) {
                    if (!empty($row['moto_id'])) {
                        $byId[$row['moto_id']] = $row['next_available_date'] ?? null;
                    }
                }
                foreach ($data as &$m) {
                    $mid = $m['id'] ?? null;
                    if ($mid && array_key_exists($mid, $byId)) {
                        $m['next_available_date'] = $byId[$mid];
                        // NULL z RPC = v horizontu 400 dní NENÍ volný den (např.
                        // trvale zavřená pobočka). Bez tohoto příznaku by karta
                        // prázdné datum vyložila jako „Dostupné dnes" — přesný
                        // opak pravdy (nález 2026-09-21).
                        $m['available_unknown'] = ($byId[$mid] === null);
                    }
                }
                unset($m);
            }
        }

        $this->cacheSet('motos', $data);
        return $loc($data);
    }

    // ===== DENNÍ CENY =====
    public function fetchMotoPrices($motoId) {
        $result = $this->query(
            'motorcycles',
            'price_mon,price_tue,price_wed,price_thu,price_fri,price_sat,price_sun,price_weekday,price_weekend',
            ['id=eq.' . $motoId]
        );
        return $result ? ($result[0] ?? null) : null;
    }

    // ===== DOSTUPNOST (RPC — bypasses RLS safely) =====
    public function fetchMotoBookings($motoId) {
        return $this->rpc('get_moto_booked_dates', ['p_moto_id' => $motoId]);
    }

    // ===== APP SETTINGS =====
    /**
     * Feature flag z `feature_flags` (Velín → Web CMS → Feature flags).
     * Vrací true jen když řádek existuje a `enabled = true`; chybějící
     * řádek / chyba = false (bezpečný default = funkce vypnutá).
     */
    public function fetchFeatureFlag($key) {
        $cacheKey = 'flag_' . $key;
        $cached = $this->cacheGet($cacheKey);
        if ($cached !== null) return !empty($cached['v']);
        $result = $this->query('feature_flags', 'enabled', ['key=eq.' . $key]);
        $v = is_array($result) && !empty($result[0]['enabled']);
        $this->cacheSet($cacheKey, ['v' => $v]);
        return $v;
    }

    /**
     * Flag s náhradním klíčem: řádek `$key` rozhoduje, když existuje; jinak platí `$fallbackKey`
     * (chybí-li oba = vypnuto). Použití: e-shop na webu `eshop_visible_web` ← původní `eshop_visible`
     * (do nasazení SQL s novým řádkem se web chová jako dřív).
     */
    public function fetchFeatureFlagOr($key, $fallbackKey) {
        $cacheKey = 'flag2_' . $key . '_' . $fallbackKey;
        $cached = $this->cacheGet($cacheKey);
        if ($cached !== null) return !empty($cached['v']);
        $rows = $this->query('feature_flags', 'key,enabled', ['key=in.(' . $key . ',' . $fallbackKey . ')']);
        $by = [];
        foreach ((array)$rows as $r) if (is_array($r) && isset($r['key'])) $by[$r['key']] = !empty($r['enabled']);
        $v = array_key_exists($key, $by) ? $by[$key] : ($by[$fallbackKey] ?? false);
        $this->cacheSet($cacheKey, ['v' => $v]);
        return $v;
    }

    public function fetchSetting($key) {
        $cacheKey = 'setting_' . $key;
        $cached = $this->cacheGet($cacheKey);
        if ($cached !== null) return $cached['v'] ?? null;

        $result = $this->query('app_settings', 'value', ['key=eq.' . $key]);
        if (!$result || !isset($result[0]['value'])) {
            $this->cacheSet($cacheKey, ['v' => null]);
            return null;
        }
        $v = $result[0]['value'];
        if (is_string($v)) {
            $decoded = json_decode($v, true);
            $v = ($decoded !== null) ? $decoded : $v;
        }
        $this->cacheSet($cacheKey, ['v' => $v]);
        return $v;
    }

    /**
     * Načte CMS konfiguraci stránky (site.<page>) s fallback na defaults.
     * Defaults se rekurzivně mergují s jazykovým overlay a DB hodnotami.
     *
     * Pořadí merge (pozdější přepisuje dřívější):
     *   1) $defaults (CS — z PHP / data/*.php)
     *   2) jazykový overlay z dictionary: t('pages.<page>') (z lang/pages_<lang>.php)
     *   3) DB pages_overlay (app_settings.pages_overlay.<page>.<lang>) — auto-překlad z Velínu
     *   4) DB 'site.<page>' (CS overlay z app_settings) — LEGACY seed (žádné UI ve Velíně)
     *   5) DB 'site.<page>.<lang>' (per-language overlay z app_settings) — LEGACY
     *   6) cms_variables (web.<page>.*) — Velín CMS, HIGHEST PRIORITY
     *
     * Pozn: cms_variables (krok 6) je nejvyšší priorita protože je to jediný
     * overlay s reálným editor UI ve Velíně (CMS → Texty webu). Když admin
     * uloží `web.kontakt.outro.title` ve Velíně, MUSÍ to přebít cokoli ze
     * statického seed `app_settings.site.kontakt`. Před opravou 2026-05-17
     * byla priorita opačná → Velín úpravy se neprojevily, pokud existoval
     * `site.<page>` v app_settings.
     *
     * @param string $page Slug stránky (např. 'home', 'pujcovna', 'jak_pujcit_cena')
     * @param array $defaults Výchozí obsah v CS
     * @return array Finální obsah pro stránku v aktuálním jazyce
     */
    public function siteContent($page, $defaults = []) {
        $merged = $defaults;
        $lang = function_exists('i18nDetectLanguage') ? i18nDetectLanguage() : 'cs';

        // 1) Jazykový overlay z dictionary souboru (lang/pages_<lang>.php) — pro non-CS jazyky
        if ($lang && $lang !== 'cs' && function_exists('t')) {
            $langOverlay = t('pages.' . $page);
            if (is_array($langOverlay)) {
                $merged = self::deepMerge($merged, $langOverlay);
            }
        }

        // 2) DB pages_overlay (app_settings.pages_overlay.<page>.<lang>)
        // Auto-překlad spuštěný z Velínu přes edge fn `translate-pages-master`.
        if ($lang && $lang !== 'cs') {
            $pagesOverlay = $this->fetchSetting('pages_overlay.' . $page . '.' . $lang);
            if (is_array($pagesOverlay) && !empty($pagesOverlay)) {
                $merged = self::deepMerge($merged, $pagesOverlay);
            }
        }

        // 3) Legacy CS DB override z app_settings (žádný editor UI — historický seed)
        $db = $this->fetchSetting('site.' . $page);
        if (is_array($db) && !empty($db)) {
            $merged = self::deepMerge($merged, $db);
        }

        // 4) Legacy per-language DB override (např. site.home.en)
        if ($lang && $lang !== 'cs') {
            $dbLang = $this->fetchSetting('site.' . $page . '.' . $lang);
            if (is_array($dbLang) && !empty($dbLang)) {
                $merged = self::deepMerge($merged, $dbLang);
            }
        }

        // 5) Velín CMS overlay (cms_variables, klíče web.<page>.<path…>) — HIGHEST PRIORITY
        // Toto je jediný overlay s reálným editor UI ve Velíně, takže musí
        // přebít legacy seedy z app_settings. cmsDeepMerge mergeuje po prvcích
        // (zachová listy v defaultech, jen přepíše skalární hodnoty).
        $cmsOverlay = $this->fetchWebTexts($page, $lang);
        if (is_array($cmsOverlay) && !empty($cmsOverlay)) {
            $merged = self::cmsDeepMerge($merged, $cmsOverlay);
        }

        return $merged;
    }

    /**
     * Načte CMS texty z `cms_variables` pro danou stránku (klíče tvaru `web.<page>.<path>`).
     * Klíč se rozsekne podle teček a složí se do vnořeného pole, takže
     * `web.home.hero.title` → `['hero' => ['title' => 'hodnota']]`.
     * Per-language overlay se bere z JSONB sloupce `translations` (`{lang: {value: '…'}}`).
     *
     * @param string $page Slug stránky bez prefixu `web.`
     * @param string|null $lang Cílový jazyk (default: aktuální detekovaný)
     * @return array Vnořené pole textů (prázdné pokud nic nenalezeno)
     */
    public function fetchWebTexts($page, $lang = null) {
        if (!$page) return [];
        $lang = $lang ?: 'cs';
        $cacheKey = 'webtexts_' . $page . '_' . $lang;
        $cached = $this->cacheGet($cacheKey);
        if ($cached !== null) return $cached;

        $prefix = 'web.' . $page . '.';
        // PostgREST: like.web.<page>.* — `*` je wildcard
        // Řazení dle klíče je nutné: starý „plochý“ klíč (web.kontakt.seo) pak přijde PŘED vnořenými
        // (web.kontakt.seo.title) a setNested ho přepíše polem. Bez řazení záleželo na pořadí řádků
        // v DB — plochý klíč mohl vnořené hodnoty z Velínu zahodit a stránka spadla na výchozí texty.
        $rows = $this->query(
            'cms_variables',
            'key,value,translations',
            ['key=like.' . $prefix . '*'],
            'key.asc'
        );

        $out = [];
        foreach ((array)$rows as $row) {
            $key = $row['key'] ?? '';
            if (strpos($key, $prefix) !== 0) continue;
            $tail = substr($key, strlen($prefix));
            if ($tail === '') continue;

            // Vyber hodnotu — preferuj překlad pokud existuje a není prázdný
            $val = $row['value'] ?? null;
            if ($lang !== 'cs') {
                // Pro cizí jazyk hledáme překlad v JSONB sloupci `translations`
                // (struktura {lang: {value: '…'}} nebo {lang: '…'} ).
                $cand = null;
                if (!empty($row['translations']) && is_array($row['translations'])) {
                    $tr = $row['translations'];
                    if (isset($tr[$lang])) {
                        $cand = (is_array($tr[$lang]) && isset($tr[$lang]['value'])) ? $tr[$lang]['value'] : $tr[$lang];
                    }
                }
                // KLÍČOVÉ: pokud překlad pro tento jazyk chybí (auto-překlad ještě
                // neproběhl, nebo selhal edge fn `translate-content`), klíč VŮBEC
                // nezařazujeme do overlay — ať se text vezme z `pages_overlay`
                // (tlačítko „Přeložit vše naráz") nebo statického `lang/pages_<lang>.php`.
                // Jinak by `cmsDeepMerge` přepsal hezký překlad ČESKÝM textem
                // hned po uložení v Velínu (reportovaný bug s hero bannerem).
                if (!is_string($cand) || $cand === '') {
                    // Výjimka: odkaz (klíč *.href) je jazykově nezávislý — slug
                    // lokalizuje až i18nLocalizeHrefs(). Bez ní platil starý
                    // auto-překlad (hero „RESERVA“ vedlo v ES/EN/DE/… na /jak-pujcit).
                    if (substr($tail, -5) !== '.href' || !is_string($val) || $val === '') continue;
                    $cand = $val;
                }
                $val = $cand;
            }
            // jsonb sloupec se vrací buď jako primitiva (string/number) nebo jako pole
            if (is_string($val) || is_numeric($val) || is_bool($val) || $val === null || is_array($val)) {
                self::setNested($out, explode('.', $tail), $val);
            }
        }

        $this->cacheSet($cacheKey, $out);
        return $out;
    }

    /**
     * Hluboký merge zachovávající listy: rekurzivně mergeuje i numericky indexované
     * prvky (na rozdíl od `deepMerge`, který listy nahrazuje celé). Použito pro CMS overlay,
     * aby admin mohl editovat jednotlivé prvky pole (např. signposts[2].title).
     *
     * Strukturní guard: pokud default ($a / $a[$k]) je strukturní pole (kontejner pro
     * `items`/`buttons`/`steps`...) a overlay přichází jako skalár (string z `cms_variables`),
     * znamená to, že byl uložen klíč na nesprávné úrovni (např. `web.pujcovna.benefits` místo
     * `web.pujcovna.benefits.title`). Bez ochrany by foreach pak hodil TypeError a stránka 500.
     * V tomto případě default zachováme — tj. ignorujeme korupted overlay.
     */
    private static function cmsDeepMerge($a, $b) {
        if (!is_array($a)) return $b;
        if (!is_array($b)) {
            @error_log('[MotoGo24] cmsDeepMerge: ignoruji skalární overlay přes strukturní default');
            return $a;
        }
        $out = $a;
        foreach ($b as $k => $v) {
            if (isset($a[$k]) && is_array($a[$k]) && !is_array($v)) {
                @error_log('[MotoGo24] cmsDeepMerge: ignoruji skalární overlay pro klíč ' . $k . ' (default je pole)');
                continue;
            }
            $out[$k] = (isset($a[$k]) && is_array($a[$k]) && is_array($v))
                ? self::cmsDeepMerge($a[$k], $v)
                : $v;
        }
        return $out;
    }

    /** Zapíše hodnotu do vnořeného pole podle pole klíčů. */
    private static function setNested(&$arr, $path, $val) {
        $node = &$arr;
        foreach ($path as $i => $k) {
            if ($i === count($path) - 1) {
                $node[$k] = $val;
                return;
            }
            if (!isset($node[$k]) || !is_array($node[$k])) {
                $node[$k] = [];
            }
            $node = &$node[$k];
        }
    }

    /**
     * Rekurzivní merge 2 polí — klíč z $b přepíše klíč z $a.
     * Asociativní pole se mergují, číselná (seznamy) se přepisují celé.
     */
    private static function deepMerge($a, $b) {
        if (!is_array($a)) return $b;
        if (!is_array($b)) return $b;
        if (self::isList($b)) return $b;
        $out = $a;
        foreach ($b as $k => $v) {
            $out[$k] = (isset($a[$k]) && is_array($a[$k]) && is_array($v))
                ? self::deepMerge($a[$k], $v)
                : $v;
        }
        return $out;
    }

    /** Bezpečný list-check (nepoužívá range(), které má edge-case na prázdném poli). */
    private static function isList($arr) {
        if (!is_array($arr)) return false;
        if (function_exists('array_is_list')) return array_is_list($arr);
        if (empty($arr)) return true;
        $i = 0;
        foreach ($arr as $k => $_) {
            if ($k !== $i++) return false;
        }
        return true;
    }

    // ===== POBOČKY =====
    // Vrací jen pobočky, kam zákazník reálně může (is_open = true).
    // Trvale zavřená pobočka (Velín → Pobočky → přepínač ZAVŘENÁ) se na webu
    // NEZOBRAZUJE vůbec — její motorky navíc nejdou zarezervovat v žádném
    // termínu (DB `branch_is_closed`, migrace 20260920d_branch_closures.sql).
    // Sezónní zavření (od–do, tabulka `branch_closures`) pobočku NESKRÝVÁ —
    // ta zůstává vidět a blokují se jen dotčené dny v kalendáři.
    public function fetchBranches($includeClosed = false) {
        $key = $includeClosed ? 'branches_all' : 'branches';
        $cached = $this->cacheGet($key);
        if ($cached !== null) return $cached;
        $filters = $includeClosed ? [] : ['is_open=eq.true'];
        $data = $this->query('branches', '*', $filters, 'name.asc');
        $this->cacheSet($key, $data);
        return $data;
    }

    // ===== CMS PAGES =====
    // Bez cache — blog/CMS musí reagovat okamžitě po uložení/smazání ve Velínu.
    public function fetchCmsPage($slug) {
        $result = $this->query('cms_pages', '*', ['slug=eq.' . $slug, 'published=eq.true']);
        return $result ? ($result[0] ?? null) : null;
    }

    // ===== DOCUMENT TEMPLATES (Velín → Smluvní texty) =====
    // Zdroj pravdy pro veřejné dokumenty/návody (VOP, smlouva, GDPR, protokoly).
    // Vrací nejnovější aktivní verzi šablony pro daný `type`.
    // translation_src = {lang: sha1 českého zdroje, ze kterého překlad vznikl} — sloupec
    // přidává migrace 20261011_i18n_customer_language.sql; do té doby se nečte (žádný
    // překlad pak není prokazatelně čerstvý → web ukáže závaznou českou verzi).
    public function fetchDocumentTemplate($type) {
        $src = $this->hasColumn('document_templates', 'translation_src') ? ',translation_src' : '';
        $result = $this->query(
            'document_templates',
            'id,type,name,content_html,version,updated_at,name_translations' . $src,
            ['type=eq.' . $type, 'active=eq.true'],
            'version.desc'
        );
        return $result ? ($result[0] ?? null) : null;
    }

    /**
     * Mapa type → name_translations ({lang: "<přeložený název>"}) pro všechny aktivní
     * smluvní šablony. Pro výpis karet na /jak-pujcit/dokumenty v jazyce návštěvníka.
     * Vrací [] když sloupec ještě neexistuje (graceful degradace na i18n názvy).
     * Hodnoty, které jsou jen český název uložený jako „překlad“, se vyřadí
     * (docNameTranslation) → volající použije i18n název doc.title.<type>.
     */
    public function fetchDocTemplateNameTranslations() {
        $rows = $this->query('document_templates', 'type,name,name_translations,active', ['active=eq.true'], 'version.desc');
        if (!is_array($rows)) return [];
        $out = [];
        foreach ($rows as $r) {
            $t = $r['type'] ?? null;
            if ($t === null || isset($out[$t])) continue;
            $nt = $r['name_translations'] ?? null;
            if (is_string($nt)) { $d = json_decode($nt, true); $nt = is_array($d) ? $d : null; }
            if (!is_array($nt)) continue;
            $clean = [];
            foreach ($nt as $lng => $v) {
                $v = self::docNameTranslation($v, $r['name'] ?? '');
                if ($v !== '') $clean[$lng] = $v;
            }
            $out[$t] = $clean;
        }
        return $out;
    }

    /**
     * Přeložený název dokumentu, nebo '' když je to ve skutečnosti český text
     * (shodný s českým názvem nebo s českými znaky — translate-document při
     * neúplné odpovědi modelu ukládal zdrojový název jako „překlad“).
     */
    public static function docNameTranslation($value, $czName) {
        if (!is_string($value)) return '';
        $v = trim($value);
        if ($v === '') return '';
        if (is_string($czName) && mb_strtolower(trim($czName), 'UTF-8') === mb_strtolower($v, 'UTF-8')) return '';
        if (preg_match('/[ěščřžůťďňýĚŠČŘŽŮŤĎŇÝ]/u', $v)) return '';
        return $v;
    }

    /**
     * Je překlad dokumentu do $lang čerstvý? Jen když translation_src[$lang] == sha1
     * aktuálního českého zdroje (document_templates: content_html; custom_documents:
     * content_html . '|' . pdf_path) — stejná podmínka jako SQL get_document_translation.
     * Chybějící sloupec / otisk = zastaralý (česká verze se od překladu mohla změnit).
     */
    public static function docTranslationFresh($translationSrc, $lang, $sourceText) {
        if (is_string($translationSrc)) { $d = json_decode($translationSrc, true); $translationSrc = is_array($d) ? $d : null; }
        if (!is_array($translationSrc) || !is_string($sourceText) || !is_string($lang)) return false;
        $fp = $translationSrc[$lang] ?? null;
        return is_string($fp) && $fp !== '' && hash_equals(sha1($sourceText), strtolower(trim($fp)));
    }

    /** custom_documents: ponechá v `translations` jen čerstvé jazyky (viz docTranslationFresh). */
    private static function freshCustomTranslations(array $row) {
        $tr = $row['translations'] ?? null;
        if (is_string($tr)) { $d = json_decode($tr, true); $tr = is_array($d) ? $d : null; }
        if (!is_array($tr)) return $row;
        $srcText = (string)($row['content_html'] ?? '') . '|' . (string)($row['pdf_path'] ?? '');
        $fresh = [];
        foreach ($tr as $lng => $v) {
            if (self::docTranslationFresh($row['translation_src'] ?? null, (string)$lng, $srcText)) {
                $fresh[$lng] = $v;
            } elseif (is_array($v)) {
                // Zastaralý překlad: obsah ne (závazná je čeština), ale název a popis dokumentu ano —
                // nejsou závazné a jinak by výpis i nadpis cizí stránky zůstaly česky.
                $meta = [];
                foreach (['title', 'description'] as $f) {
                    $t = self::docNameTranslation($v[$f] ?? null, (string)($row[$f] ?? ''));
                    if ($t !== '') $meta[$f] = $t;
                }
                if ($meta) $fresh[$lng] = $meta;
            }
        }
        $row['translations'] = $fresh;
        return $row;
    }

    /**
     * Vlastní dokumenty vytvořené ve Velíně (tabulka `custom_documents`).
     * Pro výpis na webu „Dokumenty a návody" — jen aktivní a označené `show_on_web`.
     * Vrací [] pokud tabulka ještě neexistuje (graceful degradace).
     * `translations` obsahují jen čerstvé překlady (zastaralé → česká verze / PDF).
     */
    public function fetchCustomDocuments() {
        $src = $this->hasColumn('custom_documents', 'translation_src') ? ',translation_src' : '';
        $rows = $this->query(
            'custom_documents',
            'id,title,slug,description,kind,content_html,pdf_path,sort_order,translations' . $src,
            ['active=eq.true', 'show_on_web=eq.true'],
            'sort_order.asc,title.asc'
        );
        if (!is_array($rows)) return [];
        foreach ($rows as $i => $r) {
            if (!is_array($r)) continue;
            $r = self::freshCustomTranslations($r);
            unset($r['content_html']); // jen pro otisk — výpis ho nepotřebuje
            $rows[$i] = $r;
        }
        return $rows;
    }

    /** Jeden vlastní dokument podle slugu (jen aktivní); `translations` jen čerstvé. */
    public function fetchCustomDocument($slug) {
        $src = $this->hasColumn('custom_documents', 'translation_src') ? ',translation_src' : '';
        $rows = $this->query(
            'custom_documents',
            'id,title,slug,description,kind,content_html,pdf_path,version,updated_at,translations' . $src,
            ['slug=eq.' . $slug, 'active=eq.true'],
            'version.desc'
        );
        $row = is_array($rows) ? ($rows[0] ?? null) : null;
        return is_array($row) ? self::freshCustomTranslations($row) : null;
    }

    public function fetchCmsPages($tag = null) {
        $filters = ['published=eq.true'];
        if ($tag) {
            // PostgREST array contains: tag s mezerami / diakritikou musí být
            // v uvozovkách a celé URL-encodované, jinak ho parser rozsekne na
            // víc elementů a filtr vrátí 0 řádků.
            $filters[] = 'tags=cs.' . rawurlencode('{"' . $tag . '"}');
        }
        return $this->query('cms_pages', '*', $filters, 'created_at.desc');
    }

    // ===== FAQ =====
    /**
     * Načte FAQ položky z `faq_items` (jen published) seřazené podle kategorie a sort_order.
     * Bez cache — admin chce změny ve Velíně vidět hned (jak u blogu).
     *
     * @param array $opts ['featured_only' => bool, 'limit' => int, 'category_key' => string]
     * @return array Pole řádků (id, category_key, category_label, question, answer,
     *               sort_order, featured_home, translations)
     */
    public function fetchFaqItems($opts = []) {
        $filters = ['published=eq.true'];
        if (!empty($opts['featured_only'])) $filters[] = 'featured_home=eq.true';
        if (!empty($opts['category_key'])) $filters[] = 'category_key=eq.' . $opts['category_key'];
        $rows = $this->query('faq_items', '*', $filters, 'category_key.asc,sort_order.asc');
        if (!empty($opts['limit']) && is_array($rows)) {
            $rows = array_slice($rows, 0, (int)$opts['limit']);
        }
        return $rows ?: [];
    }

    // ===== PRODUKTY =====
    public function fetchProducts() {
        $cached = $this->cacheGet('products_active');
        if ($cached !== null) return $cached;
        $data = $this->query('products', '*', ['is_active=eq.true'], 'sort_order.asc');
        $this->cacheSet('products_active', $data);
        return $data;
    }

    public function fetchProduct($id) {
        if (!$id) return null;
        $cacheKey = 'product_' . $id;
        $cached = $this->cacheGet($cacheKey);
        if ($cached !== null) return $cached;
        $result = $this->query('products', '*', ['id=eq.' . $id]);
        $data = $result ? ($result[0] ?? null) : null;
        if ($data) $this->cacheSet($cacheKey, $data);
        return $data;
    }

    // ===== EXTRAS CATALOG =====
    public function fetchExtras() {
        return $this->query('extras_catalog', '*', [], 'name.asc');
    }

    // ===== REVIEWS (veřejné recenze na web) =====
    public function fetchPublicReviews($limit = 6) {
        $cached = $this->cacheGet('reviews_public_' . $limit);
        if ($cached !== null) return $cached;
        // Bez závislosti na konkrétní struktuře: vezmeme všechny, order by created_at desc
        $data = $this->query(
            'reviews',
            'id,rating,comment,author_name,created_at',
            [],
            'created_at.desc'
        );
        if (!is_array($data)) $data = [];
        // Pouze s textem
        $data = array_values(array_filter($data, function ($r) {
            return !empty($r['comment']) && strlen(trim($r['comment'])) > 10;
        }));
        if ($limit > 0) $data = array_slice($data, 0, $limit);
        $this->cacheSet('reviews_public_' . $limit, $data);
        return $data;
    }
}

// ===== HELPER FUNKCE =====

/**
 * Vypočítá cenu pronájmu dle denních cen (inkluzivní start+end).
 */
function calcPrice($moto, $startDate, $endDate) {
    if (!$moto || !$startDate || !$endDate) return 0;
    $days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    $total = 0;
    $d = new DateTime($startDate);
    $end = new DateTime($endDate);
    while ($d <= $end) {
        $dayName = $days[(int)$d->format('w')];
        $key = 'price_' . $dayName;
        $price = $moto[$key] ?? $moto['price_weekday'] ?? 0;
        $total += (float)$price;
        $d->modify('+1 day');
    }
    return $total;
}

/**
 * Formátuje datum do D.M.YYYY.
 */
function formatDate($iso) {
    if (!$iso) return '';
    $d = new DateTime($iso);
    return (int)$d->format('j') . '.' . (int)$d->format('n') . '.' . $d->format('Y');
}

/**
 * Formátuje cenu (vstup vždy v CZK z DB) ve zvolené měně zákazníka.
 * Deleguje na money() z i18n_currency.php — stejný výstup jako historický
 * "1 500 Kč" pro CZK, jinak konvertuje přes aktuální ČNB kurz.
 */
function formatPrice($n) {
    if ($n === null || $n === '') return '';
    if (function_exists('money')) return money($n);
    return number_format((float)$n, 0, ',', ' ') . ' Kč';
}

/**
 * Vrací minimální denní cenu motorky.
 */
function getMinPrice($m) {
    $prices = array_filter([
        $m['price_mon'] ?? 0,
        $m['price_tue'] ?? 0,
        $m['price_wed'] ?? 0,
        $m['price_thu'] ?? 0,
        $m['price_fri'] ?? 0,
        $m['price_sat'] ?? 0,
        $m['price_sun'] ?? 0,
        $m['price_weekday'] ?? 0,
    ], function($p) { return $p && $p > 0; });
    return $prices ? min($prices) : 0;
}
