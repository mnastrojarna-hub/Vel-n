/* ===== MotoGo24 — Upravit rezervaci: výpůjčka výbavy — záložka „Přidat kus“ (2026-12-04) =====
 * Další DRUH výbavy, který ve výpůjčce ještě není (jeden kus od druhu; druhé kalhoty = další výpůjčka).
 * Dostupnost říká VÝHRADNĚ RPC get_gear_add_options(p_booking_id): chybí-li funkce (404 / PGRST202 —
 * SQL ještě není nasazené), vrátí-li editable:false nebo prázdné items, záložka se vůbec neukáže a
 * stránka se chová jako dosud. Cenu ukazuje server: customer_add_gear_item(…, p_dry_run:true).
 * Zápis / platba: pages-upravit-rezervaci-gearbk-addpay.js (A.apply / A.pay).
 */
(function () {
  var MG = window.MG;
  var ER = (MG && MG._editRez) ? MG._editRez : null;
  if (!ER || !ER._isGear) return;

  var A = ER._gearAdd = { opts: {}, missing: false, want: null };
  var ICO = { helmet: '⛑️', jacket: '🧥', pants: '👖', gloves: '🧤', boots: '🥾' };
  var ERR = { unauthenticated: 'addErrAuth', auth_required: 'addErrAuth', not_found: 'addErrNotFound', forbidden: 'addErrNotFound',
    not_editable: 'addErrNotEditable', wrong_status: 'addErrNotEditable', disabled: 'addErrDisabled', bad_item: 'addErrItem',
    already_has_item: 'addErrHas', bad_size: 'addErrSize', out_of_stock: 'addErrStock' };
  var RELOAD = { already_has_item: 1, out_of_stock: 1, not_editable: 1, disabled: 1 };

  function t(k, p) { return MG.t('editRez.gearbk.' + k, p).replace(' (UNI)', ''); } // kus bez velikostí
  function esc(v) { return ER._esc ? ER._esc(v) : String(v == null ? '' : v); }
  function tabEl() { return document.getElementById('edit-rez-tab-content'); }
  function still(b) { return ER.selectedBooking === b && ER.tab === 'gadd' && !!tabEl(); }
  function own(o, k) { return !!k && Object.prototype.hasOwnProperty.call(o, k); }
  A.t = t; A.esc = esc; A.tabEl = tabEl; A.still = still;

  /** Věta k odmítnutí serveru — nikdy holý kód. */
  A.errText = function (code, reason) {
    if (code === 'bad_size' && reason === 'self_service') return t('addErrSizeSs');
    return t(own(ERR, code) ? ERR[code] : 'addErrFailed');
  };
  A.label = function (key, fallback) { return ER._gearLabel(key, fallback); };

  /** RPC → vždy objekt; chyba spojení / chybějící funkce = {success:false, error:'failed', _net, _missing}. */
  A.rpc = function (name, args) {
    return Promise.resolve().then(function () { return window.sb.rpc(name, args); }).then(function (r) {
      if (r && r.error) {
        var e = r.error;
        return { success: false, error: 'failed', _net: true,
          _missing: e.code === 'PGRST202' || r.status === 404 || /could not find the function/i.test(String(e.message || '')) };
      }
      return (r && r.data && typeof r.data === 'object') ? r.data : { success: false, error: 'failed' };
    }, function () { return { success: false, error: 'failed', _net: true }; });
  };

  // ---- Dostupnost (jedna odpověď na rezervaci; po každém načtení rezervací znovu) ----
  A.load = function (b, force) {
    if (A.missing || ER._isMockMode || !window.sb || !b || !b.id) return Promise.resolve(null);
    var prev = A.opts[b.id];
    if (prev && !force) return prev.p;
    var c = A.opts[b.id] = { data: prev ? prev.data : null };
    c.p = A.rpc('get_gear_add_options', { p_booking_id: b.id }).then(function (d) {
      if (d._missing) A.missing = true;
      if (d._net) { if (A.opts[b.id] === c) delete A.opts[b.id]; return null; }
      c.data = (d.success === true && d.editable === true && Array.isArray(d.items) && d.items.length) ? d : null;
      return c.data;
    });
    return c.p;
  };
  A.avail = function (b) { var c = b && A.opts[b.id]; return !!(c && c.data); };
  ER._gearAddAvail = A.avail;

  var coreLoad = ER._loadBookings;
  ER._loadBookings = function () { A.opts = {}; return coreLoad.apply(this, arguments); };

  // Text „přidání zařídíme po telefonu“ platí jen tam, kde kus přidat samoobslužně nejde.
  var prevT = MG.t;
  MG.t = function (k) {
    if (k === 'editRez.gearbk.addItemNote' && A.avail(ER.selectedBooking)) return prevT.call(this, 'editRez.gearbk.addNoteOn');
    return prevT.apply(this, arguments);
  };

  // Odpověď přijde až po vykreslení detailu → záložku doplnit do lišty (bez překreslení rozdělané záložky).
  function reveal(b) {
    var want = A.want === b.id;
    if (want) A.want = null;
    if (ER.selectedBooking !== b || ER.view !== 'detail' || !A.avail(b)) return;
    if (want) { ER.tab = 'gadd'; return void ER._renderDetail(); }
    var nav = document.querySelector('#edit-rez-content .edit-rez-tabs');
    if (!nav || nav.querySelector('[data-tab="gadd"]')) return;
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'edit-rez-tab'; btn.setAttribute('data-tab', 'gadd');
    btn.textContent = t('tabAdd');
    btn.addEventListener('click', function () { ER.tab = 'gadd'; ER._renderDetail(); });
    nav.insertBefore(btn, nav.querySelector('[data-tab="docs"]') || nav.querySelector('[data-tab="cancel"]'));
    var notes = document.querySelectorAll('#edit-rez-tab-content .erez-gear-note');
    for (var i = 0; i < notes.length; i++) if (notes[i].querySelector('a[href^="tel:"]')) notes[i].innerHTML = t('addNoteOn');
  }
  var coreDetail = ER._renderDetail;
  ER._renderDetail = function () {
    var b = ER.selectedBooking, gear = ER._isGear(b);
    // návrat z platební brány (edit_tab=gadd): záložku otevřít, až server potvrdí, že přidat jde
    if (gear && ER.tab === 'gadd' && !A.avail(b)) A.want = b.id;
    var r = coreDetail.apply(this, arguments);
    if (gear && !A.avail(b)) A.load(b).then(function () { reveal(b); });
    return r;
  };

  // ---- Záložka ----
  function sizesOf(it) { return Array.isArray(it.sizes) && it.sizes.length ? it.sizes : [{ size: 'UNI', available: true }]; }
  var WHY = { out_of_stock: 'addWhyStock', self_service: 'addWhySs', other: 'addWhyOther' };
  function whyKey(reason) { return own(WHY, reason) ? reason : 'other'; }
  /** Důvody nedostupných velikostí vypsané pod výběrem (na dotyku se nápověda tlačítka neukáže). */
  function whyHtml(it) {
    var g = { out_of_stock: [], self_service: [], other: [] };
    sizesOf(it).forEach(function (s) { if (s.available === false) g[whyKey(s.reason)].push(s.size); });
    var out = Object.keys(g).filter(function (k) { return g[k].length; }).map(function (k) {
      return esc(t(WHY[k], { sizes: g[k].join(', ') }));
    });
    return out.length ? '<p class="muted erez-gadd-why">ⓘ ' + out.join(' · ') + '</p>' : '';
  }
  function calcRow(lbl, val, cls) {
    return '<div class="erez-loc-calc-row erez-gadd-row' + (cls ? ' ' + cls : '') + '"><span>' + lbl + '</span><strong>' + val + '</strong></div>';
  }
  /** Cena před potvrzením — čísla jen ze serveru (dry run). */
  function quoteHtml(q, tiered) {
    var sur = Number(q.surcharge || 0), due = Number(q.amount_due || 0), paid = q.mode === 'paid';
    var notes = [];
    if (q.forms_set) notes.push(t('addSetNote', { set: esc(A.label(q.set_key, q.set_label)) }));
    if (!(sur > 0)) notes.push(t('addFreeNote'));
    else if (Number(q.charged_days) < Number(q.days)) notes.push(t('addRunningNote'));
    if (!paid) notes.push(t('addUnpaidNote'));
    else if (q.payment_required) notes.push(t('addPaidNote'));
    var add = Number(q.added_per_day || 0);
    // stupňovaný ceník: bez „ceny za den“ (průměr by mátl), jen doplatek a nová cena
    return calcRow(esc(A.label(q.key, q.label)) + (q.size && q.size !== 'UNI' ? ' <span class="muted">' + esc(q.size) + '</span>' : ''), tiered ? esc(sur > 0 ? '+' + MG.formatPrice(sur) : t('addNoCharge')) : esc(add > 0 ? t('addPerDay', { price: MG.formatPrice(add) }) : t('addNoCharge'))) +
      (tiered ? '' : calcRow(t('addRowPerDay'), MG.formatPrice(Number(q.old_per_day || 0)) + ' → ' + MG.formatPrice(Number(q.new_per_day || 0)))) +
      calcRow(t(paid ? 'addRowSurcharge' : 'addRowIncrease') + (add > 0 && !tiered ? ' <span class="muted">(' + MG._dayLabel(Number(q.charged_days || q.days || 0)) + ' × ' +
        MG.formatPrice(add) + ')</span>' : ''), '<span data-gadd-sur>' + MG.formatPrice(sur) + '</span>', 'erez-gadd-sur') +
      calcRow(t('addRowTotal'), '<span data-gadd-total>' + MG.formatPrice(Number(q.new_total || 0)) + '</span>') +
      '<div class="muted erez-gadd-notes">' + notes.join(' ') + '</div>' +
      (q.payment_required && ER._cardNote ? ER._cardNote(due) : '');
  }

  ER._renderGearAddTab = async function () {
    var b = ER.selectedBooking, el = tabEl();
    if (!b || !el) return;
    el.innerHTML = '<h3>' + t('addTitle') + '</h3><p class="muted">' + MG.t('editRez.loading') + '</p>';
    var res = await Promise.all([A.load(b), ER._gearPricesLoad()]);
    if (!still(b)) return;
    var o = res[0];
    if (!o) { ER.tab = 'detail'; return ER._renderDetail(); }
    // st.q: null | 'loading' | výsledek dry runu; st.msg = věta po odmítnutí (výpočet ceny, zápis, platba)
    var st = { key: null, size: null, q: null, msg: '' }, seq = 0;
    var ui = ER._resumeUiTab === 'gadd' ? ER._resumeUi : null;
    if (ER._resumeUiTab === 'gadd') { ER._resumeUiTab = null; ER._resumeUi = null; }
    if (A.flash && A.flash.id === b.id) st.msg = A.flash.msg; // věta z platební části (výpůjčka se mezitím změnila)
    A.flash = null;

    function item(k) { return (o.items || []).filter(function (i) { return i.key === k; })[0] || null; }
    function pickKind(k) {
      var it = item(k);
      st.key = it ? k : null; st.size = null; st.q = null;
      if (!it) return;
      var free = sizesOf(it).filter(function (s) { return s.available !== false; });
      if (free.length === 1 && sizesOf(it).length === 1) pickSize(free[0].size);
    }
    function pickSize(s) {
      st.size = s; st.q = 'loading';
      var n = ++seq, key = st.key;
      A.rpc('customer_add_gear_item', { p_booking_id: b.id, p_key: key, p_size: s, p_dry_run: true }).then(function (d) {
        if (n !== seq || !still(b)) return;
        if (d && d.success === true) { st.q = d; return draw(); }
        var code = (d && d.error) || 'failed';
        st.q = null; st.size = null; st.msg = A.errText(code, d && d.reason);
        if (RELOAD[code]) return reload();
        draw();
      });
    }
    /** Nabídka se změnila (kus už ve výpůjčce je, velikost došla…) → načíst znovu, hlášku nechat. */
    function reload() {
      return A.load(b, true).then(function (d) {
        if (!still(b)) return;
        if (!d) { el.innerHTML = '<h3>' + t('addTitle') + '</h3><div class="error" role="alert">' + esc(st.msg || t('addErrNotEditable')) + '</div>'; return; }
        o = d;
        var it = item(st.key);
        if (!it) st.key = null;
        if (!it || !sizesOf(it).some(function (s) { return s.size === st.size && s.available !== false; })) { st.size = null; st.q = null; }
        draw();
      });
    }
    function summary() {
      var q = st.q;
      if (!st.key) return { html: '<span class="muted">' + t('addPickKind') + '</span>', ok: false };
      if (!st.size) {
        var any = sizesOf(item(st.key)).some(function (s) { return s.available !== false; });
        return { html: '<span class="muted">' + t(any ? 'addPickSize' : 'addNoSize') + '</span>', ok: false };
      }
      if (!q || q === 'loading') return { html: '<span class="muted">' + MG.t('editRez.loading') + '</span>', ok: false };
      return { html: quoteHtml(q, ER._gearTiered(b)), ok: true };
    }
    function draw() {
      var it = st.key ? item(st.key) : null, sum = summary(), q = sum.ok ? st.q : null;
      el.innerHTML = '<h3>' + t('addTitle') + '</h3><p>' + t('addIntro') + '</p>' +
        (o.self_service ? '<p class="muted erez-gear-ss">ⓘ ' + t('ssLimits') + '</p>' : '') +
        '<div class="erez-gadd-kinds">' + (o.items || []).map(function (i) {
          var add = Number(i.added_per_day || 0), sur = Number(i.surcharge || 0), tiered = ER._gearTiered(b) && i.surcharge != null;
          return '<button type="button" class="erez-gadd-kind' + (st.key === i.key ? ' active' : '') + '" data-k="' + esc(i.key) + '" aria-pressed="' + (st.key === i.key) + '">' +
            '<span aria-hidden="true">' + (ICO[i.key] || '•') + '</span> ' + esc(A.label(i.key, i.label)) +
            ' <span class="muted">' + esc(tiered && sur > 0 ? '+' + MG.formatPrice(sur) : !tiered && add > 0 ? t('addPerDay', { price: MG.formatPrice(add) }) : t('addNoCharge')) + '</span></button>';
        }).join('') + '</div>' +
        (it && !(sizesOf(it).length === 1 && sizesOf(it)[0].size === 'UNI') ? '<div class="erez-gsz-row"><div class="erez-gsz-label">' + t('addSizeLabel') + '</div><div class="erez-gsz-chips">' + sizesOf(it).map(function (s) {
          var off = s.available === false;
          return '<button type="button" class="size-chip erez-gadd-size' + (st.size === s.size ? ' active' : '') + '" data-s="' + esc(s.size) + '"' +
            (off ? ' disabled title="' + esc(t(WHY[whyKey(s.reason)], { sizes: s.size })) + '"' : '') + '>' + esc(s.size) + '</button>';
        }).join('') + '</div></div>' + whyHtml(it) : '') +
        (st.msg ? '<div class="error erez-gadd-msg" role="alert">' + esc(st.msg) + '</div>' : '') +
        '<div class="edit-rez-price-summary" aria-live="polite">' + sum.html + '</div>' +
        '<button type="button" class="btn btngreen" id="erez-gadd-cta"' + (sum.ok ? '' : ' disabled') + '>' +
        esc(q && q.payment_required ? t('addCtaPay', { amount: MG.formatPrice(Number(q.amount_due || 0)) }) : t('addCta')) + '</button>';
      el.querySelectorAll('.erez-gadd-kind').forEach(function (btn) {
        btn.addEventListener('click', function () { st.msg = ''; pickKind(btn.getAttribute('data-k')); draw(); });
      });
      el.querySelectorAll('.erez-gadd-size').forEach(function (btn) {
        btn.addEventListener('click', function () { if (btn.disabled) return; st.msg = ''; pickSize(btn.getAttribute('data-s')); draw(); });
      });
      document.getElementById('erez-gadd-cta').addEventListener('click', function () {
        var cur = st.q;
        if (ER.busy || !summary().ok || !A.confirm) return;
        st.msg = '';
        A.confirm(b, cur, ctl);
      });
    }
    // Co smí platební část udělat se záložkou: hláška, nová cena, nová nabídka.
    var ctl = {
      message: function (m) { st.msg = m || ''; if (still(b)) draw(); },
      quote: function (q) { st.q = q; if (still(b)) draw(); },
      requote: function () { if (st.key && st.size) pickSize(st.size); if (still(b)) draw(); },
      state: function () { return { key: st.key, size: st.size }; },
      reload: function () { return reload(); }
    };

    if (ui && item(ui.key)) {
      pickKind(ui.key);
      if (ui.size && sizesOf(item(ui.key)).some(function (s) { return s.size === ui.size && s.available !== false; }) && st.size !== ui.size) pickSize(ui.size);
    } else if ((o.items || []).length === 1) pickKind(o.items[0].key);
    draw();
  };
})();
