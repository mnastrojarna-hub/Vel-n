/* MotoGo24 — klik na reklamu pro měření zaplacených rezervací (Google Ads).
   Identifikátor kliku (gclid / gbraid / wbraid) se uloží JEN se souhlasem s marketingovými cookies
   (cookie mg_adclick, 90 dní). Na stránce potvrzení se připojí k rezervaci (RPC mkt_attach_click);
   Googlu ho spolu se zaplacenou částkou posílá až server. Bez souhlasu se neukládá ani neposílá nic,
   po odvolání souhlasu se cookie smaže. */
(function () {
  var NAME = 'mg_adclick', KINDS = ['gclid', 'gbraid', 'wbraid'], OK = /^[A-Za-z0-9_-]{20,400}$/;
  function cookie(n) { var m = ('; ' + document.cookie).split('; ' + n + '='); return m.length < 2 ? '' : decodeURIComponent(m.pop().split(';').shift()); }
  function consent() { try { return JSON.parse(cookie('mg_cookie_consent') || 'null'); } catch (e) { return null; } }
  var q = null, found = null;
  try { q = new URLSearchParams(location.search); } catch (e) {}
  if (q) for (var i = 0; i < KINDS.length; i++) {
    var v = q.get(KINDS[i]);
    if (v && OK.test(v)) { found = KINDS[i] + '.' + v + '.' + Math.floor(Date.now() / 1000); break; }
  }
  function drop() { document.cookie = NAME + '=;path=/;max-age=0;samesite=Lax'; }
  function store() {
    var c = consent();
    if (c && !c.marketing && cookie(NAME)) drop();
    if (!found || !c || !c.marketing) return;
    document.cookie = NAME + '=' + encodeURIComponent(found) + ';path=/;max-age=7776000;samesite=Lax' + (location.protocol === 'https:' ? ';secure' : '');
  }
  function attach() {
    var c = consent(), raw = cookie(NAME), id = q && q.get('booking_id'), cfg = window.MOTOGO_CONFIG || {};
    if (!c || !c.marketing || !raw || !id || !/^[0-9a-f-]{36}$/i.test(id) || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY || !window.fetch) return;
    var p = raw.split('.'), key = 'mg_adclick_sent_' + id;
    if (p.length !== 3 || KINDS.indexOf(p[0]) < 0 || !OK.test(p[1])) return;
    try { if (sessionStorage.getItem(key)) return; } catch (e) {}
    fetch(cfg.SUPABASE_URL + '/rest/v1/rpc/mkt_attach_click', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + cfg.SUPABASE_ANON_KEY },
      body: JSON.stringify({ p_booking_id: id, p_kind: p[0], p_click_id: p[1], p_clicked_at: new Date(Number(p[2]) * 1000).toISOString() })
    }).then(function (r) { if (r.ok) { try { sessionStorage.setItem(key, '1'); } catch (e) {} } }).catch(function () {});
  }
  /* Odkaz na aplikaci v Google Play ponese označení kampaně z adresy této stránky (nic se neukládá).
     Aplikace si ho přečte jen se souhlasem uživatele s marketingem a připojí ho k rezervaci z aplikace. */
  function playLinks() {
    if (!q) return;
    var ok = /^[A-Za-z0-9._ -]{1,80}$/, s = (q.get('utm_source') || '').toLowerCase(), m = (q.get('utm_medium') || '').toLowerCase(), c = q.get('utm_campaign') || '';
    if (!ok.test(s) && found) { s = 'google'; m = 'cpc'; }
    if (!ok.test(s)) return;
    var ref = 'utm_source=' + encodeURIComponent(s) + (ok.test(m) ? '&utm_medium=' + encodeURIComponent(m) : '') + (ok.test(c) ? '&utm_campaign=' + encodeURIComponent(c) : '');
    var links = document.querySelectorAll('a[href*="play.google.com/store/apps/details"]');
    for (var i = 0; i < links.length; i++) {
      var h = links[i].getAttribute('href') || '';
      if (h.indexOf('id=com.motogo24.app') >= 0 && h.indexOf('referrer=') < 0) links[i].setAttribute('href', h + '&referrer=' + encodeURIComponent(ref));
    }
  }
  function run() {
    store(); attach(); playLinks();
    document.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('[data-consent-action]')) setTimeout(function () { store(); attach(); }, 200);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
