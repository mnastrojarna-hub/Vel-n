/* ===== MotoGo24 — interaktivní mapa poboček (/pobocky, data/branch-map.php) =====
   Leaflet se načte až při doscrollování k mapě. Seznam poboček vedle mapy funguje i bez
   JS (odkazy); s JS: klik na pobočku = přiblížení na mapě, hledání podle názvu/adresy,
   „Najít nejbližší“ (poloha prohlížeče jen lokálně, nikam se neodesílá).
   Dlaždice Mapy.com (na retině 256@2x) + povinné logo Mapy.com; cfg.f = pobočka, na kterou
   se mapa na SEO stránce pobočky rovnou přiblíží a otevře její bublinu. */
(function () {
  var box = document.getElementById('brm-map'), dataEl = document.getElementById('brm-data');
  if (!box || !dataEl) return;
  var cfg; try { cfg = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var B = cfg.b || [], T = cfg.t || {}, map = null, marks = [], loading = false;
  var list = document.querySelector('.brm-list'), msg = document.querySelector('.brm-msg');
  var items = list ? list.querySelectorAll('.brm-item') : [];

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function popup(i) {
    var li = list ? list.querySelector('.brm-item[data-i="' + i + '"]') : null;
    return '<div class="brm-pop">' + (li ? li.innerHTML.replace(/<button[^>]*>(.*?)<\/button>/, '<strong>$1</strong>') : esc(B[i].name)) + '</div>';
  }

  function pin(i, on) {
    var b = B[i];
    return window.L.divIcon({ className: 'brm-pin' + (b.self ? ' brm-pin--self' : '') + (on ? ' brm-pin--on' : ''), html: '<span></span>', iconSize: [34, 44], iconAnchor: [17, 44], popupAnchor: [0, -40] });
  }

  function init() {
    if (map || !window.L) return;
    var L = window.L, hd = (window.devicePixelRatio || 1) > 1;
    map = L.map(box, { scrollWheelZoom: false, zoomSnap: 0.5, minZoom: 6, maxBounds: [[47.6, 10.8], [52.0, 20.2]] });
    L.tileLayer('https://api.mapy.com/v1/maptiles/basic/' + (hd ? '256@2x' : '256') + '/{z}/{x}/{y}?apikey=' + encodeURIComponent(cfg.k || ''), {
      maxZoom: 19, attribution: '<a href="https://api.mapy.com/copyright" target="_blank" rel="noopener">&copy; Seznam.cz a.s. a další</a>'
    }).addTo(map);
    var Logo = L.Control.extend({ options: { position: 'bottomleft' }, onAdd: function () {
      var a = L.DomUtil.create('a', 'brm-mapy'); a.href = 'https://mapy.com/'; a.target = '_blank'; a.rel = 'noopener';
      a.innerHTML = '<img src="https://api.mapy.com/img/api/logo.svg" alt="Mapy.com" width="90" height="24">';
      L.DomEvent.disableClickPropagation(a); return a;
    } });
    new Logo().addTo(map);
    map.fitBounds([[48.55, 12.09], [51.06, 18.86]]);
    box.addEventListener('click', function () { map.scrollWheelZoom.enable(); });
    box.addEventListener('mouseleave', function () { map.scrollWheelZoom.disable(); });
    B.forEach(function (b, i) {
      var m = L.marker([b.lat, b.lng], { icon: pin(i, i === cfg.f), title: b.name, alt: b.name, riseOnHover: true }).addTo(map)
        .bindPopup(popup(i), { maxWidth: 290, autoPanPadding: [16, 16], className: 'brm-popup' });
      m.bindTooltip(b.name, { permanent: true, direction: 'bottom', offset: [0, 2], className: 'brm-label' });
      m.on('click', function () { mark(i); });
      marks.push(m);
    });
    if (cfg.f >= 0 && B[cfg.f]) show(cfg.f, 10, 0);
  }

  function load() {
    if (loading) return; loading = true;
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = cfg.lf + 'leaflet.css'; document.head.appendChild(css);
    var s = document.createElement('script'); s.src = cfg.lf + 'leaflet.js'; s.async = true; s.onload = init; document.head.appendChild(s);
  }

  function mark(i) {
    for (var k = 0; k < items.length; k++) items[k].classList.toggle('is-active', +items[k].getAttribute('data-i') === i);
    for (var m = 0; m < marks.length; m++) marks[m].setIcon(pin(m, m === i));
  }

  function show(i, z, dur) {
    mark(i);
    if (!map) { cfg.f = i; load(); return; }
    z = z || 13;
    map.closePopup();
    map.once('moveend', function () { marks[i].openPopup(); });
    // střed mapy pod značkou, aby se nad ní vešla bublina s pobočkou
    var c = map.unproject(map.project([B[i].lat, B[i].lng], z).subtract([0, 120]), z);
    if (dur === 0) map.setView(c, z, { animate: false }); else map.flyTo(c, z, { duration: 0.8 });
  }

  for (var k = 0; k < items.length; k++) (function (i) {
    var btn = items[i].querySelector('.brm-name');
    if (btn) btn.addEventListener('click', function () { show(i); if (window.innerWidth < 900) box.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
  })(+items[k].getAttribute('data-i'));

  var q = document.querySelector('.brm-search');
  if (q) q.addEventListener('input', function () {
    var v = q.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(), hit = 0, last = -1;
    for (var k = 0; k < items.length; k++) {
      var i = +items[k].getAttribute('data-i'), b = B[i];
      var t = (b.name + ' ' + b.addr).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      var ok = !v || t.indexOf(v) >= 0;
      items[k].hidden = !ok; if (ok) { hit++; last = i; }
    }
    if (msg) msg.textContent = hit ? '' : (T.none || '');
    if (v && hit === 1) show(last);
  });

  function km(a, b, c, d) {
    var r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2);
    return 12742 * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y));
  }

  var near = document.querySelector('.brm-near');
  if (near) near.addEventListener('click', function () {
    if (!navigator.geolocation) { if (msg) msg.textContent = T.geo_err; return; }
    navigator.geolocation.getCurrentPosition(function (p) {
      var la = p.coords.latitude, lo = p.coords.longitude, best = -1, bd = 1e9, arr = [];
      for (var k = 0; k < items.length; k++) {
        var i = +items[k].getAttribute('data-i'), d = km(la, lo, B[i].lat, B[i].lng);
        var el = items[k].querySelector('.brm-dist');
        if (el) { el.hidden = false; el.textContent = (T.away || '{km} km').replace('{km}', Math.round(d)); }
        arr.push([d, items[k]]);
        if (d < bd) { bd = d; best = i; }
      }
      arr.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (x) { list.appendChild(x[1]); });
      if (msg) msg.textContent = '';
      if (best >= 0) show(best);
    }, function () { if (msg) msg.textContent = T.geo_err; }, { timeout: 10000, maximumAge: 600000 });
  });

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (en) { if (en[0].isIntersecting) { io.disconnect(); load(); } }, { rootMargin: '300px' });
    io.observe(box);
  } else load();
})();
