/* ===== MotoGo24 — interaktivní mapa poboček (/pobocky, data/branch-map.php) =====
   Leaflet se načte až při doscrollování k mapě. Seznam poboček vedle mapy funguje i bez
   JS (odkazy); s JS: klik na pobočku = přiblížení na mapě, hledání podle názvu/adresy,
   „Najít nejbližší“ (poloha prohlížeče jen lokálně, nikam se neodesílá). */
(function () {
  var box = document.getElementById('brm-map'), dataEl = document.getElementById('brm-data');
  if (!box || !dataEl) return;
  var cfg; try { cfg = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var B = cfg.b || [], T = cfg.t || {}, map = null, marks = [], loading = false;
  var list = document.querySelector('.brm-list'), msg = document.querySelector('.brm-msg');
  var items = list ? list.querySelectorAll('.brm-item') : [];

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function popup(i) {
    var li = items[i];
    return '<div class="brm-pop">' + (li ? li.innerHTML.replace(/<button[^>]*>(.*?)<\/button>/, '<strong>$1</strong>') : esc(B[i].name)) + '</div>';
  }

  function init() {
    if (map || !window.L) return;
    var L = window.L;
    map = L.map(box, { scrollWheelZoom: false, zoomSnap: 0.5, minZoom: 6, maxBounds: [[47.6, 10.8], [52.0, 20.2]] });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(map);
    map.fitBounds([[48.55, 12.09], [51.06, 18.86]]);
    box.addEventListener('click', function () { map.scrollWheelZoom.enable(); });
    box.addEventListener('mouseleave', function () { map.scrollWheelZoom.disable(); });
    B.forEach(function (b, i) {
      var icon = L.divIcon({ className: 'brm-pin' + (b.self ? ' brm-pin--self' : ''), html: '<span></span>', iconSize: [30, 40], iconAnchor: [15, 40], popupAnchor: [0, -36] });
      var m = L.marker([b.lat, b.lng], { icon: icon, title: b.name, alt: b.name }).addTo(map).bindPopup(popup(i), { maxWidth: 280, autoPanPadding: [16, 16] });
      m.bindTooltip(b.name, { direction: 'top', offset: [0, -38] });
      m.on('click', function () { mark(i); });
      marks.push(m);
    });
  }

  function load() {
    if (loading) return; loading = true;
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = cfg.lf + 'leaflet.css'; document.head.appendChild(css);
    var s = document.createElement('script'); s.src = cfg.lf + 'leaflet.js'; s.async = true; s.onload = init; document.head.appendChild(s);
  }

  function mark(i) {
    for (var k = 0; k < items.length; k++) items[k].classList.toggle('is-active', k === i);
  }

  function show(i) {
    mark(i);
    if (!map) { load(); return; }
    map.closePopup();
    map.once('moveend', function () { marks[i].openPopup(); });
    // střed mapy pod značkou, aby se nad ní vešla bublina s pobočkou
    var c = map.unproject(map.project([B[i].lat, B[i].lng], 12).subtract([0, 110]), 12);
    map.flyTo(c, 12, { duration: 0.8 });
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
