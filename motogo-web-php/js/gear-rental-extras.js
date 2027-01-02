/* MotoGo24 — Půjčení výbavy: doplňková výbava (nepromoky, páteřák, tankvaky, síť, zámek; 2027-01-02).
   Nabízí se JEN to, co má vybraná pobočka v termínu opravdu volné (RPC get_gear_extras); prázdná odpověď nebo
   chybějící RPC = sekce se vůbec neukáže. Výběr jde do objednávky ve stejném p_items (key, size, qty). */
(function () {
  var G = window.MGGR, X = window.MGGearTier;
  if (!G || !X) return;
  var T = G.T, esc = G.esc, tpl = G.tpl, key = '', timer = 0;
  var st = G.extras = { list: [], sel: {} }; // sel: 'klíč|velikost' → počet

  function item(k) { return st.list.filter(function (i) { return i.key === k; })[0] || null; }
  function label(i) { var t = (i.translations || {})[G.C.lang]; return (t && t.label) || i.label || i.key; }
  function desc(i) { var t = (i.translations || {})[G.C.lang]; return (t && t.description) || (G.C.lang === 'cs' ? i.description : '') || ''; }
  function slots(i) { return i.sizes && i.sizes.length ? i.sizes.map(function (s) { return { size: s.size, max: Math.min(G.num(s.free), G.num(i.max_qty)) }; }) : [{ size: '', max: G.num(i.max_qty) }]; }
  function count(i) { return slots(i).reduce(function (n, s) { return n + (st.sel[i.key + '|' + s.size] || 0); }, 0); }

  G.extrasArg = function () {
    return Object.keys(st.sel).filter(function (k) { return st.sel[k] > 0; }).map(function (k) {
      var p = k.split('|');
      return { key: p[0], size: p[1] || null, qty: st.sel[k] };
    });
  };
  G.extrasLines = function (d) {
    return G.extrasArg().map(function (a) {
      var i = item(a.key);
      return i ? { label: label(i), note: [a.size, a.qty > 1 ? a.qty + '×' : ''].filter(Boolean).join(' · '),
        total: a.qty * X.tier(i.price_first, i.price_next, i.price_long, d) } : null;
    }).filter(Boolean);
  };
  G.extrasLabel = function (k) { var i = item(k); return i ? label(i) : ''; };

  function render() {
    var box = G.q('#gr-sx');
    if (!box) return;
    box.hidden = !st.list.length;
    var host = G.q('[data-gr-extras]', box);
    host.innerHTML = st.list.map(function (i) {
      var n = count(i), full = n >= G.num(i.max_qty);
      return '<div class="gr-it gr-x' + (n ? ' is-on' : '') + '"><div class="gr-x-h"><span class="gr-it-n">' + esc(label(i)) + (desc(i) ? ' <small>' + esc(desc(i)) + '</small>' : '') + '</span>' +
        '<span class="gr-it-p">' + G.priceLabel({ p: i.price_first, n: i.price_next, l: i.price_long }) + '</span></div>' +
        slots(i).map(function (s) {
          var id = i.key + '|' + s.size, q = st.sel[id] || 0;
          return '<div class="gr-x-q">' + (s.size ? '<span class="gr-x-s">' + esc(s.size) + '</span>' : '') +
            '<button type="button" data-x="' + esc(id) + '" data-d="-1" aria-label="' + esc(tpl(T.extras_less, { item: label(i) })) + '"' + (q ? '' : ' disabled') + '>−</button><b aria-live="polite">' + q + '</b>' +
            '<button type="button" data-x="' + esc(id) + '" data-d="1" aria-label="' + esc(tpl(T.extras_more, { item: label(i) })) + '"' + (q >= s.max || full ? ' disabled' : '') + '>+</button></div>';
        }).join('') + '</div>';
    }).join('');
  }
  G.renderExtras = render;

  /** Pobočka / termín se změnily → znovu načíst volné doplňky; co už volné není, z výběru zmizí. */
  G.loadExtras = function (force) {
    var S = G.S, k = S && S.branch && S.start ? [S.branch, S.start, S.end || S.start].join('|') : '';
    if (k === key && !force) return;
    key = k;
    clearTimeout(timer);
    if (!k) { st.list = []; st.sel = {}; return render(); }
    timer = setTimeout(function () {
      G.rpc('get_gear_extras', { p_branch_id: S.branch, p_start: S.start, p_end: S.end || S.start }).then(function (o) {
        if (k !== key) return;
        st.list = o && o.success && Array.isArray(o.items) ? o.items : [];
        var keep = {};
        st.list.forEach(function (i) {
          var left = G.num(i.max_qty);
          slots(i).forEach(function (s) {
            var id = i.key + '|' + s.size, q = Math.min(st.sel[id] || 0, s.max, left);
            if (q > 0) { keep[id] = q; left -= q; }
          });
        });
        st.sel = keep;
        render(); G.renderSum(); if (G.live) G.live();
      }).catch(function () {});
    }, 200);
  };

  var host = G.q('[data-gr-extras]');
  if (host) host.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-x]');
    if (!b || b.disabled) return;
    var id = b.getAttribute('data-x'), dir = b.getAttribute('data-d');
    st.sel[id] = Math.max(0, (st.sel[id] || 0) + Number(dir));
    render(); G.renderSum(); if (G.live) G.live();
    try { host.querySelector('[data-x="' + id + '"][data-d="' + dir + '"]:not([disabled])').focus(); } catch (e) {}
  });
})();
