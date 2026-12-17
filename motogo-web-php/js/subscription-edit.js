/* MotoGo24 Předplatné — háčky do /upravit-rezervaci (P3 web, P10 samoobsluha, P11a 3.4).
   Bez RPC předplatného (SQL nenasazené) ani bez výpůjček z předplatného stránka zůstává beze změny.
   - výpůjčka z předplatného: místo „Přesunout / Prodloužit / Zkrátit / Změnit motorku“ jedna záložka
     „Termín a motorka“ (subscription-edit-term.js) — změny zdarma, dny navíc přes doplatek;
   - staré RPC úprav: „sub_two_steps“ (termín i místo najednou) provede klient ve dvou krocích sám;
   - každé zamítnutí pravidlem předplatného = důvod + jak dál + tlačítko + Zpět (místo holé chyby). */
(function (w, d) {
  var S = w.MGSub, MG = w.MG;
  if (!S || !MG || !MG._editRez) return;
  var E = MG._editRez, ids = {}, info = {}, bds = {}, loaded = null, ready = false, mine = null;
  var HIDE = ['move', 'extend', 'shorten', 'moto', 'swap'];
  var TERM = ['p_new_start', 'p_new_end', 'p_new_moto_id', 'p_new_pickup_time'];
  var LOC = ['p_new_pickup_method', 'p_new_pickup_address', 'p_new_pickup_lat', 'p_new_pickup_lng', 'p_new_pickup_fee',
    'p_new_return_method', 'p_new_return_address', 'p_new_return_lat', 'p_new_return_lng', 'p_new_return_fee'];

  S.isSubBooking = function (b) { return !!(b && (b.subscription_id || ids[b.id])); };
  S.edit = { ids: ids, mine: function () { return mine; } };

  /* Které výpůjčky jsou z předplatného (sloupec bez SQL neexistuje → prázdná množina). */
  function load() {
    if (loaded) return loaded;
    loaded = S.session().then(function (ses) {
      if (!ses || !w.sb) return false;
      var q = w.sb.from('bookings').select('id,subscription_id').not('subscription_id', 'is', null);
      /* údaje pro rozpis „proč zdarma / proč se platí“ — zvlášť, ať chybějící sloupec nerozbije rozpoznání výpůjček */
      var q2 = w.sb.from('bookings').select('id,subscription_extra_days,subscription_extra_paid,subscription_extra_waived,delivery_fee').not('subscription_id', 'is', null);
      return Promise.all([
        Promise.resolve(q2).then(function (r) { (r && r.data || []).forEach(function (x) { info[x.id] = x; }); }, function () {}),
        Promise.resolve(q).then(function (r) { (r && r.data || []).forEach(function (x) { ids[x.id] = x.subscription_id; }); }, function () {}),
        S.mine().then(function (m) { mine = m; }, function () {})
      ]).then(function () { ready = true; return true; });
    }, function () { return false; });
    return loaded;
  }

  /* ---- sb.rpc: zachycení kódů pravidel + dva kroky ---- */
  var last = null;
  function isRule(c) { return c && (/^sub_/.test(c) || ['active_start_locked', 'active_moto_locked', 'active_pickup_time_locked', 'trailer_staffed_only', 'subscription_change_only_via_rpc', 'subscription_forbidden', 'sales_closed'].indexOf(c) >= 0); }
  function wrapRpc() {
    if (!w.sb || w.sb._subWrapped || typeof w.sb.rpc !== 'function') return;
    var orig = w.sb.rpc.bind(w.sb);
    w.sb._subWrapped = true;
    w.sb.rpc = function (fn, args, opts) {
      var p = Promise.resolve(orig(fn, args, opts));
      if (fn === 'apply_booking_changes' || fn === 'apply_booking_change_light') {
        p = p.then(function (r) {
          if (!(r && r.data && r.data.error === 'sub_two_steps')) return r;
          var a1 = Object.assign({}, args), a2 = Object.assign({}, args);
          LOC.forEach(function (k) { if (k in a1) a1[k] = null; });
          TERM.forEach(function (k) { if (k in a2) a2[k] = null; });
          return Promise.resolve(orig(fn, a1, opts)).then(function (r1) {
            var x = r1 && r1.data;
            if (!x || x.success === false || x.error || x.payment_required) return r1;
            return orig(fn, a2, opts);
          });
        });
      }
      return p.then(function (r) {
        var x = r && r.data, c = x && typeof x === 'object' ? (x.error || (x.success === false && x.code)) : '';
        if (isRule(c)) last = { x: x, at: Date.now() };
        return r;
      });
    };
  }

  /* Chyba úpravy: zamítnutí pravidlem předplatného jako dialog s dalším krokem. */
  var showErr = E._showError;
  E._showError = function (msg) {
    var l = last;
    last = null;
    if (l && Date.now() - l.at < 4000 && S.T['e_' + S.code(l.x)] != null &&
        (S.isSubBooking(E.selectedBooking) || /^sub_/.test(S.code(l.x)))) {
      var b = E.selectedBooking;
      S.refusalDialog(l.x, 'edit', {
        change: function () { if (b && S.isSubBooking(b)) { E.tab = 'sub'; E._renderDetail(); } },
        newregular: function () { location.href = '/rezervace' + (b && b.moto_id ? '?moto=' + encodeURIComponent(b.moto_id) : ''); }
      });
      return;
    }
    return showErr.apply(this, arguments);
  };

  /* ---- Seznam: karta předplatného + štítek u výpůjček ---- */
  function card() {
    if (mine && mine.has_subscription) {
      return '<section class="edit-rez-card sub-edit-card"><div class="sub-edit-row"><div><strong>' + S.esc(mine.plan_name || '') + '</strong> · ' +
        '<span class="sub-pill sub-st-' + S.esc(mine.status) + '">' + S.esc(S.statusLabel(mine.status)) + '</span>' +
        (mine.ends_at ? '<div class="sub-note">' + S.esc(S.t('m_period')) + ': ' + S.esc(S.date(mine.starts_at)) + ' – ' + S.esc(S.date(mine.ends_at)) + '</div>' : '') +
        '</div><a class="btn btngreen-small" href="/moje-predplatne">' + S.esc(S.t('b_manage')) + '</a></div></section>';
    }
    if (S.cfg.sales) {
      return '<section class="edit-rez-card sub-edit-card"><div class="sub-edit-row"><div>' + S.esc(S.t('ed_promo')) + '</div>' +
        '<a class="btn btngreen-small" href="/predplatne">' + S.esc(S.t('b_buy')) + '</a></div></section>';
    }
    return '';
  }
  function decorateList() {
    var root = d.getElementById('edit-rez-content');
    if (!root || !root.querySelector('.edit-rez-filters, .edit-rez-booking-list, .edit-rez-empty')) return;
    var html = card();
    if (html && !root.querySelector('.sub-edit-card')) root.insertAdjacentHTML('afterbegin', html);
    root.querySelectorAll('.edit-rez-booking[data-id]').forEach(function (el) {
      if (!ids[el.getAttribute('data-id')] || el.querySelector('.sub-badge')) return;
      var pr = el.querySelector('.erez-row-price');
      var badge = '<span class="sub-pill sub-badge">' + S.esc(S.t('ed_badge')) + '</span>';
      if (pr) pr.innerHTML = badge; else el.insertAdjacentHTML('beforeend', badge);
    });
  }
  var renderList = E._renderList;
  E._renderList = function () {
    var r = renderList.apply(this, arguments);
    wrapRpc();
    load().then(function (ok) { if (ok) decorateList(); });
    return r;
  };

  /* Rozpis výpůjčky z předplatného: každá položka říká, proč je zdarma / proč se platí (částky z řádku rezervace). */
  function whyHtml(b) {
    /* rozpis ze serveru (každý řádek s důvodem a tarifem); starší server → složení z řádku rezervace jako dřív */
    var bd = bds[b.id] && S.bdHtml ? S.bdHtml(bds[b.id]) : '';
    if (bd) return bd + (mine && mine.has_subscription && ids[b.id] === mine.id && mine.free_cancel === true && ['pending', 'reserved'].indexOf(b.status) >= 0 ? '<p class="sub-note">' + S.esc(S.t('w_cancel')) + '</p>' : '');
    var i = info[b.id] || {}, own = mine && mine.has_subscription && ids[b.id] === mine.id, plan = own ? (mine.plan_name || '') : '';
    var x = Number(i.subscription_extra_days) || 0, wv = Math.min(Number(i.subscription_extra_waived) || 0, x), paid = Number(i.subscription_extra_paid) || 0, dl = Number(i.delivery_fee) || 0;
    var h = '<ul class="sub-why-list"><li>' + S.esc(S.t('w_rent', { plan: plan })) + '</li><li>' + S.esc(S.t('w_gear')) + '</li>';
    if (x - wv > 0) h += '<li>' + S.esc(S.t('w_extra_paid', { n: S.days(x - wv), price: S.money(paid) })) + '</li>';
    if (wv > 0) h += '<li>' + S.esc(S.t('w_extra_waived', { n: S.days(wv) })) + '</li>';
    if (dl > 0) h += '<li>' + S.esc(S.t('w_delivery_paid', { price: S.money(dl) })) + '</li>';
    if (own && mine.free_cancel === true && ['pending', 'reserved'].indexOf(b.status) >= 0) h += '<li>' + S.esc(S.t('w_cancel')) + '</li>';
    return h + '</ul>';
  }

  /* ---- Detail: rozpis ceny + vlastní záložka ---- */
  if (typeof E._priceBreakdownHtml === 'function') {
    var pb = E._priceBreakdownHtml;
    E._priceBreakdownHtml = function (b) {
      var h = pb.apply(this, arguments);
      return S.isSubBooking(b) ? '<p class="sub-note sub-ok">' + S.esc(S.t('ed_paid_by')) + '</p>' + whyHtml(b) + h : h;
    };
  }
  var renderDetail = E._renderDetail;
  E._renderDetail = function () {
    wrapRpc();
    var b = E.selectedBooking;
    /* tarif a položky rozpisu se načítají jednou; po načtení se detail (jen záložka Detail) dokreslí */
    if (b && S.isSubBooking(b) && (!ready || bds[b.id] === undefined)) {
      var first = !ready;
      bds[b.id] = bds[b.id] || null;
      Promise.all([load(), S.breakdown ? S.breakdown(b.id) : null]).then(function (r) {
        var c = E.selectedBooking;
        if (r[1]) bds[b.id] = r[1];
        if ((first ? r[0] : r[1]) && c && c.id === b.id && (!E.tab || E.tab === 'detail')) try { E._renderDetail(); } catch (e) {}
      });
    }
    if (!b || !S.isSubBooking(b)) {
      var r0 = renderDetail.apply(this, arguments);
      if (b && !loaded) load().then(function (ok) { if (ok && S.isSubBooking(E.selectedBooking)) E._renderDetail(); });
      return r0;
    }
    var want = E.tab, ours = want === 'sub' || HIDE.indexOf(want) >= 0;
    if (ours) E.tab = 'detail';
    var r = renderDetail.apply(this, arguments);
    var nav = d.querySelector('#edit-rez-content .edit-rez-tabs');
    if (!nav) return r;
    var had = false;
    HIDE.forEach(function (k) { var t = nav.querySelector('.edit-rez-tab[data-tab="' + k + '"]'); if (t) { had = true; t.parentNode.removeChild(t); } });
    var ok = b.status === 'reserved' || b.status === 'active';
    if (had || ok) {
      var btn = d.createElement('button');
      btn.type = 'button';
      btn.className = 'edit-rez-tab' + (ours ? ' active' : '');
      btn.setAttribute('data-tab', 'sub');
      btn.textContent = S.t('ed_tab');
      var first = nav.querySelector('.edit-rez-tab[data-tab="detail"]');
      nav.insertBefore(btn, first ? first.nextSibling : nav.firstChild);
      btn.addEventListener('click', function () { E.tab = 'sub'; E._renderDetail(); });
    }
    if (ours) {
      E.tab = 'sub';
      nav.querySelectorAll('.edit-rez-tab').forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-tab') === 'sub'); });
      var box = d.getElementById('edit-rez-tab-content');
      if (box && S.editTerm) S.editTerm(box, b);
    }
    return r;
  };

  /* Záložku „Výměna“ (pages-upravit-rezervaci-swap.js) vkládá MutationObserver — u předplatného ji
     skryje — nahrazuje ji „Termín a motorka“ (výměna od dne přes subscription_swap_moto). */
  (function watch() {
    var app = d.getElementById('edit-rez-app');
    if (!app || !w.MutationObserver) { if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', watch); return; }
    new MutationObserver(function () {
      if (!S.isSubBooking(E.selectedBooking)) return;
      // jen skrýt (odebrání by observer výměny vložil znovu → smyčka)
      app.querySelectorAll('.edit-rez-tabs .edit-rez-tab[data-tab="swap"]').forEach(function (t) { if (!t.hidden) t.hidden = true; });
    }).observe(app, { childList: true, subtree: true });
  })();

  if (w.sb && w.sb.auth && w.sb.auth.onAuthStateChange) {
    try { w.sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') { loaded = null; ready = false; mine = null; Object.keys(ids).forEach(function (k) { delete ids[k]; }); } }); } catch (e) {}
  }
  wrapRpc();
})(window, document);
