/* MotoGo24 Předplatné — jádro webu (window.MGSub). Konfigurace a texty: window.MG_SUB (subscription.php).
   Ceny, parametry a rozhodnutí vrací VŽDY server (RPC předplatného / edge); tady se jen zobrazují.
   Chybějící RPC (SQL ještě nenasazené) = missing → volající nic nového neukáže.
   Každé zamítnutí = důvod + jak postupovat + tlačítko na další krok + „Zpět“ (P10 §5, R28). */
(function (w, d) {
  var CFG = w.MG_SUB || {}, T = CFG.T || {}, S = { T: T, cfg: CFG };
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }
  function tpl(s, p) {
    s = String(s == null ? '' : s);
    Object.keys(p || {}).forEach(function (k) { s = s.split('{' + k + '}').join(p[k] == null ? '' : String(p[k])); });
    return s;
  }
  S.esc = esc; S.tpl = tpl;
  S.t = function (k, p) { return tpl(T[k] != null ? T[k] : k, p); };
  S.money = function (v) {
    var n = Number(v) || 0;
    if (w.MG && typeof w.MG.formatPrice === 'function') { try { var f = w.MG.formatPrice(n); if (f) return f; } catch (e) {} }
    return Math.round(n).toLocaleString('cs-CZ') + ' Kč';
  };
  S.date = function (iso) {
    if (!iso) return '';
    var p = String(iso).slice(0, 10).split('-');
    if (p.length < 3) return String(iso);
    try { return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString(CFG.lang || 'cs', { day: 'numeric', month: 'numeric', year: 'numeric' }); }
    catch (e) { return +p[2] + '. ' + +p[1] + '. ' + p[0]; }
  };
  /* tvar množného čísla 1 / 2 / 5 podle jazyka (stejná pravidla jako subPluralCat v PHP) */
  S.plural = function (n) {
    n = Math.abs(Math.round(Number(n) || 0));
    var l = CFG.lang || 'cs', m10 = n % 10, m100 = n % 100, few = m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14);
    if (l === 'cs') return n === 1 ? 1 : (n >= 2 && n <= 4 ? 2 : 5);
    if (l === 'pl') return n === 1 ? 1 : (few ? 2 : 5);
    if (l === 'uk') return m10 === 1 && m100 !== 11 ? 1 : (few ? 2 : 5);
    if (l === 'fr') return n <= 1 ? 1 : 5;
    return n === 1 ? 1 : 5;
  };
  S.days = function (n) { n = Number(n) || 0; return S.t('d' + S.plural(n), { n: n }); };
  /* „3 nadcházející rezervace“ (klíče fu1 / fu2 / fu5) */
  S.upcoming = function (n) { n = Number(n) || 0; return S.t('fu' + S.plural(n), { n: n }); };
  /* název tarifu v jazyce stránky (translations.<jazyk>.name z Velínu), jinak název tarifu */
  S.planName = function (p) {
    var tr = p && p.translations && p.translations[CFG.lang || 'cs'], n = tr && typeof tr.name === 'string' ? tr.name.trim() : '';
    return n || (p && p.name) || '';
  };
  S.iso = function (v) {
    if (!v) return '';
    if (typeof v === 'string') return v.slice(0, 10);
    return v.getFullYear() + '-' + String(v.getMonth() + 1).padStart(2, '0') + '-' + String(v.getDate()).padStart(2, '0');
  };

  /* ---- Server ---- */
  S.token = function () {
    if (w.sb && w.sb.auth) {
      return w.sb.auth.getSession().then(function (r) { return r && r.data && r.data.session ? r.data.session.access_token : ''; }, function () { return ''; });
    }
    return Promise.resolve('');
  };
  S.session = function () {
    if (!w.sb || !w.sb.auth) return Promise.resolve(null);
    return w.sb.auth.getSession().then(function (r) { return r && r.data ? r.data.session : null; }, function () { return null; });
  };
  function hdr(tok) { return { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: 'Bearer ' + (tok || CFG.key) }; }
  /* fetch s časovým limitem (pomalé / visící spojení nesmí nechat tlačítko navždy „Pracuji…“). */
  function fetchT(url, opt, ms) {
    var ac = w.AbortController ? new w.AbortController() : null, timer = null;
    if (ac) { opt.signal = ac.signal; timer = setTimeout(function () { try { ac.abort(); } catch (e) {} }, ms); }
    return fetch(url, opt).then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
  }
  /* Čtení (get_*, *_quote, *_check_*) se při výpadku spojení jednou zopakuje samo; zápisy nikdy (nic se nezdvojí). */
  var READ = /^(get_|subscription_check_|subscription_delivery_|subscription_upgrade_quote$|subscription_withdraw_quote$)/;
  S.rpc = function (fn, args) {
    var tries = READ.test(fn) ? 2 : 1;
    function once(tok) {
      return fetchT(CFG.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: hdr(tok), body: JSON.stringify(args || {}) }, 20000)
        .then(function (r) {
          return r.json().catch(function () { return null; }).then(function (j) {
            var miss = r.status === 404 || !!(j && j.code === 'PGRST202');
            var x = { ok: r.ok && !miss, status: r.status, data: j, missing: miss };
            /* vypršelé přihlášení: jednotný kód, ať každé místo nabídne „Přihlásit se znovu“ */
            if (r.status === 401 || (j && (j.code === 'PGRST301' || j.error === 'not_authenticated' || j.error === 'auth_required'))) { x.ok = false; x.data = { error: 'auth_required' }; }
            return x;
          });
        }, function () {
          if (--tries > 0) return once(tok);
          return { ok: false, status: 0, data: { error: 'network' }, missing: false };
        });
    }
    return S.token().then(once).catch(function () { return { ok: false, status: 0, data: { error: 'network' }, missing: false }; });
  };
  /* Kódy serveru se stejným významem pro zákazníka → jeden text a jeden další krok. */
  var ALIAS = {};
  [['auth_required', 'unauthenticated not_authenticated'], ['unavailable', 'subscription_unavailable unknown_action'],
    ['server', 'internal_error invalid_json stripe_customer_failed validation_unavailable payment_uncertain free_confirm_failed'],
    ['payment_in_progress', 'duplicate_request'], ['not_found', 'order_not_found booking_not_found'],
    ['stale', 'stale_booking amount_mismatch price_outdated change_not_applicable free_mismatch invalid_amount rounding_unavailable invalid_input invalid_type invalid_currency missing_order_id missing_booking_id paid_mismatch upgrade_amount_mismatch already_annual'],
    ['already_paid', 'no_payment_needed duplicate'], ['wrong_status', 'not_active'],
    ['no_card', 'no_card_subscription stripe_subscription_missing no_stripe_customer'],
    ['method_unavailable', 'bank_unavailable bank_not_allowed crypto_unavailable'],
    ['sub_not_revived', 'withdrawn other_subscription plan_gone already_rejected'],
    /* kódy obecných RPC rezervací a obsluhy, které se k zákazníkovi dostanou jen výjimečně — vždy srozumitelná věta */
    ['stale', 'missing_inputs order_changed note_required not_pending'],
    ['server', 'server_error apply_failed cancel_failed method_not_allowed'], ['not_found', 'missing_user_id crypto_refund_not_found'],
    ['forbidden', 'not_owner not_authorized'],
    ['wrong_status', 'already_linked not_web_booking booking_rejected daily_limit_reached full_verification_required'],
    ['sub_moto_unavailable', 'moto_overlap overlap new_moto_unavailable'], ['sub_license', 'license_insufficient']
  ].forEach(function (a) { a[1].split(' ').forEach(function (k) { ALIAS[k] = a[0]; }); });
  S.edge = function (fn, body) {
    return S.token().then(function (tok) {
      return fetchT(CFG.url + '/functions/v1/' + fn, { method: 'POST', headers: hdr(tok), body: JSON.stringify(body || {}) }, 30000)
        .then(function (r) {
          return r.json().catch(function () { return null; }).then(function (j) {
            j = j && typeof j === 'object' ? j : {};
            j._status = r.status;
            if (r.status === 401 && !j.code) j.code = 'auth_required';
            if (r.status === 404 && !j.error && !j.code) j.code = 'unavailable';
            return j;
          });
        });
    }).catch(function () { return { _status: 0, success: false, code: 'network' }; });
  };
  var offerP = null, mineP = null;
  /* Nabídka s přihlášením (testovací účet vidí prodej i při vypnutém přepínači); jinak ze stránky. */
  S.offer = function (fresh) {
    if (!offerP || fresh) {
      offerP = S.rpc('get_subscription_offer', { p_source: 'web' }).then(function (r) {
        return r.ok && r.data && r.data.plans ? r.data : (CFG.offer || null);
      });
    }
    return offerP;
  };
  S.mine = function (fresh) {
    if (!mineP || fresh) {
      mineP = S.session().then(function (s) {
        if (!s) return null;
        return S.rpc('get_my_subscription', { p_source: 'web' }).then(function (r) {
          return r.ok && r.data && !r.data.error ? r.data : null;
        });
      });
    }
    return mineP;
  };
  S.statusLabel = function (s) { return S.t('st_' + s); };

  /* ---- Hlášky pravidel ---- */
  S.code = function (x) {
    var c = x ? (x.code || x.error || '') : '';
    /* platba, kterou nešlo použít: kód je v `error`, v `code` / `reason` je jen důvod (P12c §2) */
    if (x && x.error === 'sub_not_revived') c = x.error;
    c = typeof c === 'string' ? c : '';
    return ALIAS[c] || c;
  };
  /* Věta s důvodem, proč platbu nešlo použít (withdrawn, auto_renew_off, …); '' = důvod neznáme. */
  S.nrReason = function (x) {
    var r = '';
    [x && x.reason, x && x.code, x && x.error].forEach(function (k) { if (!r && typeof k === 'string' && T['nr_' + k] != null) r = S.t('nr_' + k); });
    return r;
  };
  S.params = function (x) {
    var p = Object.assign({}, (x && x.params) || {});
    var np = x && x.next_possible_date;
    if (np && !p.date) p.date = np;
    Object.keys(p).forEach(function (k) {
      if (typeof p[k] === 'string' && /^\d{4}-\d{2}-\d{2}/.test(p[k])) p[k] = S.date(p[k]);
    });
    if (p.extra_price != null) p.extra_price = S.money(p.extra_price);
    if (p.max_days != null) p.max_days_l = S.days(p.max_days);
    if (p.pause_days != null) p.pause_l = S.days(p.pause_days);
    if (p.extra_days != null) p.extra_l = S.days(p.extra_days);
    if (p.days != null) p.days_l = S.days(p.days);
    if (p.max != null) p.max_l = S.upcoming(p.max);
    if (!p.plan_name && p.plan) p.plan_name = p.plan;
    if (Number(p.debt_open) > 0) p.debt = S.money(p.debt_open);
    return p;
  };
  /* První text ze seznamu klíčů, pro který server poslal všechna fakta ({klíče}); jinak '' . */
  S.pick = function (keys, p) {
    for (var i = 0; i < keys.length; i++) {
      var s = T[keys[i]], ok = s != null;
      if (ok) (String(s).match(/\{[a-z_0-9]+\}/gi) || []).forEach(function (m) { var v = p[m.slice(1, -1)]; if (v == null || v === '') ok = false; });
      if (ok) return tpl(s, p);
    }
    return '';
  };
  S.msg = function (x) {
    var c = S.code(x), k = 'e_' + c, r = c === 'sub_not_revived' ? S.nrReason(x) : '', p = S.params(x);
    /* věta s fakty ze serveru (tarif, limit, datum, částka) → dnešní věta → věta bez údaje, který server neposlal */
    /* stav rezervace lidsky: zrušená / skončená / nezaplacená / vrácená platba / potvrzená / probíhá */
    if (c === 'wrong_status' && p.payment_status && !p.reason) {
      p.reason = ['cancelled', 'completed'].indexOf(p.status) >= 0 ? p.status : (['unpaid', 'refunded'].indexOf(p.payment_status) >= 0 ? p.payment_status : p.status);
    }
    var s = S.pick([k + '_' + (typeof p.reason === 'string' ? p.reason : '-'), k + '_f', k, k + '_0'], p);
    if (!s && T[k] != null) s = S.t(k, p).replace(/\s*\{[a-z_0-9]+\}/gi, '');
    /* neznámý / nový kód: nikdy holý kód ani prázdno — co se nestalo a co dál (znovu, kontakt) */
    return (s || S.t('e_unknown', CFG.contact || {})) + (r ? ' ' + r : '');
  };
  /* Tlačítka podle kódu. ctx: booking | edit | manage. */
  var BTN = {
    sub_pause: ['from', 'regular'], sub_pause_between: ['from', 'regular'], sub_max_future: ['mybookings'],
    sub_too_long: ['shorten', 'upgrade', 'regular'], sub_branch: ['upgrade', 'regular'],
    sub_moto_unavailable: ['change'], sub_conflict: ['change'], sub_license: ['change'], invalid_range: ['change'],
    sub_payment_overdue: ['pay'], sub_card_failed: ['pay'], sub_not_started: ['startnow', 'regular'],
    sub_outside_validity: ['renew', 'regular'], sub_ended: ['buy', 'regular'], sub_none: ['buy', 'regular'],
    sub_pending: ['manage', 'regular'], self_service_no_delivery: ['pickup', 'regular'], outside_cz: ['pickup', 'regular'],
    payment_in_progress: ['retry'], sales_closed: ['manage'],
    auth_required: ['login'], network: ['retry'], server: ['retry'], unavailable: ['reload'], not_found: ['reload'], wrong_status: ['manage'],
    monthly_card_only: ['tomonthly'], not_annual: ['reload'], already_monthly: ['reload'], switch_wrong_status: ['renew'], sub_not_revived: ['buy', 'regular'],
    nothing_to_pay: ['reload'], no_debt: ['reload'], use_card: ['pay'], no_card: ['pay'], stale: ['reload'], already_paid: ['reload'],
    booking_cancelled: ['mybookings'], sub_change_not_allowed: ['change'], sub_use_subscription_change: ['change'], method_unavailable: ['retry'], below_minimum: ['retry'],
    not_monthly: ['reload'], rebind_wrong_status: ['reload'], rebind_unavailable: ['retry'],
    early_start_blocked: ['manage'], customer_overlap: ['change'], active_subscription: ['manage'], card_active: ['reload'],
    needs_card: ['rebind_card'], auto_renew_off: ['renew'], delivery_payment_required: ['mybookings'], upgrade_not_charged: ['retry'],
    amount_too_low: ['reload'], payment_required: ['topay'], email_exists: ['login'], email_mismatch: ['login'], not_paid: ['mybookings'], renewal_already_paid: ['reload'], price_changed: ['reload'], not_in_conflict: ['reload'],
    length_mismatch: ['change'], not_a_shortening: ['change'], past_date: ['change'], term_started: ['change'], invalid_location: ['change'], location_requires_route: ['change']
  };
  var LINK = { mybookings: '/upravit-rezervaci', upgrade: '/moje-predplatne#sub-upgrade', pay: '/moje-predplatne#sub-debt', renew: '/moje-predplatne#sub-renew',
    buy: '/predplatne', manage: '/moje-predplatne', tomonthly: '/moje-predplatne#sub-monthly', rebind_card: '/moje-predplatne#sub-card' };
  S.btnFor = function (c) { return (BTN[c] || []).slice(); };
  S.refusalHtml = function (x, ctx, extra) {
    var c = S.code(x), p = S.params(x), list = (BTN[c] || (T['e_' + c] == null ? ['reload'] : [])).slice(), rp = (x && x.params) || {};
    if (c === 'sub_too_long' && S.extraOk && Number(rp.extra_days) > 0 && Number(rp.extra_price) > 0 && Number(rp.max_days) >= 1) list.unshift('extra');
    if (ctx === 'booking' && list.indexOf('regular') < 0) list.push('regular');
    if (ctx !== 'booking') list = list.filter(function (a) { return a !== 'regular' && a !== 'shorten'; });
    if (ctx === 'edit' && c !== 'sub_two_steps' && ['auth_required', 'network', 'server', 'unavailable'].indexOf(c) < 0) list.push('newregular');
    if (ctx === 'manage') list = list.filter(function (a) { return a !== 'manage'; });
    if (ctx !== 'booking' && c === 'sub_too_long') list = list.filter(function (a) { return a !== 'extra'; });
    if (list.indexOf('buy') >= 0 && !CFG.sales) list.splice(list.indexOf('buy'), 1);
    if (list.indexOf('from') >= 0 && !(x && x.next_possible_date)) list.splice(list.indexOf('from'), 1);
    var lp = x && x.list_price != null ? S.money(x.list_price) : '';
    var b = list.map(function (a) {
      var lbl = S.t('b_' + a, { date: p.date || '', days: p.max_days_l || '', price: a === 'extra' ? (p.extra_price || '') : lp, n: p.extra_l || '' });
      if (a === 'regular' && !lp) lbl = S.t('b_regular0');
      if (LINK[a]) return '<a class="btn btngreen-small" href="' + LINK[a] + '">' + esc(lbl) + '</a>';
      return '<button type="button" class="btn ' + (a === 'regular' || a === 'newregular' ? 'btndark' : 'btngreen-small') + '" data-sub-act="' + a + '">' + esc(lbl) + '</button>';
    }).join('');
    var how = T['h_' + c] != null ? S.t('h_' + c, p) : '';
    return '<div class="sub-refusal" role="alert"><p class="sub-why">' + esc(S.msg(x)) + '</p>' + (how ? '<p class="sub-how">' + esc(how) + '</p>' : '') +
      (extra || '') + '<div class="sub-btns">' + b + '<button type="button" class="btn btndark" data-sub-act="back">' + esc(S.t('b_back')) + '</button></div></div>';
  };
  /* Klik na tlačítka zamítnutí → handlers[akce](x); „Začít čerpat hned“ obslouží jádro samo. */
  S.bindActs = function (el, x, handlers) {
    el.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-sub-act]') : null;
      if (!b || !el.contains(b)) return;
      var a = b.getAttribute('data-sub-act');
      if (a === 'startnow' && !(handlers && handlers.startnow)) {
        S.startNow().then(function (ok) { if (ok && handlers && handlers.retry) handlers.retry(); });
        return;
      }
      if (handlers && handlers[a]) return handlers[a](x, b);
      /* výchozí chování tlačítek, která nepotřebují znalost stránky */
      if (a === 'login' || a === 'reload' || a === 'topay') { if (handlers && handlers._close) handlers._close(); S.relogin(a === 'login'); }
    });
  };
  /* Vypršelé přihlášení / zastaralá stránka: obnovit — stránky předplatného i úprava rezervace po načtení
     samy ukážou přihlášení a vrátí zákazníka tam, kde byl (adresa se nemění). */
  S.relogin = function (signOut) {
    var go = function () { w.location.reload(); };
    if (signOut && w.sb && w.sb.auth) { try { return w.sb.auth.signOut().then(go, go); } catch (e) {} }
    go();
  };
  S.startNow = function () {
    return S.confirm(S.t('startnow_title'), S.t('startnow_text'), S.t('b_startnow')).then(function (yes) {
      if (!yes) return false;
      return S.rpc('subscription_start_now', {}).then(function (r) {
        var x = r.data || {};
        if (r.ok && (x.success || x.error === 'already_started')) { S.mine(true); return true; }
        S.alert(S.msg(x));
        return false;
      });
    });
  };

  /* ---- Dialogy (bez cizích knihoven) ---- */
  S.dialog = function (html) {
    var o = d.createElement('div');
    o.className = 'sub-dlg';
    o.innerHTML = '<div class="sub-dlg-box" role="dialog" aria-modal="true">' + html + '</div>';
    d.body.appendChild(o);
    var close = function () { if (o.parentNode) o.parentNode.removeChild(o); };
    o.addEventListener('click', function (e) { if (e.target === o) close(); });
    d.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); d.removeEventListener('keydown', k); } });
    var f = o.querySelector('button,a,input');
    if (f) { try { f.focus(); } catch (e) {} }
    return { el: o.firstChild, close: close };
  };
  S.confirm = function (title, text, yes, list) {
    return new Promise(function (res) {
      var dl = S.dialog('<h3>' + esc(title) + '</h3><p>' + esc(text) + '</p>' + (list || '') + '<div class="sub-btns">' +
        '<button type="button" class="btn btngreen-small" data-y>' + esc(yes || S.t('b_confirm')) + '</button>' +
        '<button type="button" class="btn btndark" data-n>' + esc(S.t('b_back')) + '</button></div>');
      dl.el.querySelector('[data-y]').onclick = function () { dl.close(); res(true); };
      dl.el.querySelector('[data-n]').onclick = function () { dl.close(); res(false); };
    });
  };
  S.alert = function (text) {
    var dl = S.dialog('<p>' + esc(text) + '</p><div class="sub-btns"><button type="button" class="btn btndark" data-n>' + esc(S.t('b_back')) + '</button></div>');
    dl.el.querySelector('[data-n]').onclick = dl.close;
  };
  S.refusalDialog = function (x, ctx, handlers) {
    var dl = S.dialog(S.refusalHtml(x, ctx));
    S.bindActs(dl.el, x, Object.assign({ back: dl.close }, handlers || {}, {
      _close: dl.close
    }));
    /* odkaz na část téže stránky (#sub-debt, #sub-card, …) okno také zavře, jinak by zůstalo přes cíl */
    dl.el.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-sub-act], .sub-btns a[href]'); if (b && b.getAttribute('data-sub-act') !== 'startnow') dl.close(); });
    return dl;
  };
  var busyList = [];
  S.busy = function (btn, on, text) {
    if (!btn) return;
    if (on) { if (btn.disabled && btn._t != null) return; btn._t = btn.textContent; btn.disabled = true; if (text) btn.textContent = text; busyList.push(btn); }
    else { btn.disabled = false; if (btn._t != null) btn.textContent = btn._t; btn._t = null; }
  };
  /* Návrat tlačítkem Zpět z platební brány (stránka z paměti prohlížeče): tlačítka zase fungují a stránka
     si načte čerstvý stav (S.onShow), aby nic nezůstalo viset na „Pracuji…“. */
  var showCb = [];
  S.onShow = function (fn) { showCb.push(fn); };
  w.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    busyList.splice(0).forEach(function (b) { S.busy(b, false); });
    S._paying = false;
    showCb.forEach(function (fn) { try { fn(); } catch (x) {} });
  });

  w.MGSub = S;
})(window, document);
