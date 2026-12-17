/* MotoGo24 Předplatné — záložka „Termín a motorka“ v /upravit-rezervaci (P10 §1, P11a 3.4–3.5).
   Přesun, prodloužení, zkrácení i jiná motorka jdou samoobslužně přes subscription_change_booking
   (rozjetá výpůjčka: výměna motorky přes subscription_swap_moto). Nejdřív vždy suchý běh — server
   řekne, jestli je změna zdarma, kolik se vrací, nebo kolik dní navíc se doplácí (ceník, bez slev).
   Doplatek jde dnešní cestou „extension“ (process-payment) s payment_type 'subscription_extra' — kartou,
   převodem / QR i kryptoměnou (volbu způsobu přidají pages-upravit-rezervaci-bank.js / -crypto.js, P13 B4).
   Rezervace založená přes limit tarifu (subscription-booking-extra.js) sem přijde s ?sub_end=… — konec se
   předvyplní a kontrola se spustí sama, zákazník jen zvolí způsob platby. */
(function (w, d) {
  var S = w.MGSub;
  if (!S) return;
  var motosP = null;
  function motos() {
    if (!motosP) {
      motosP = Promise.resolve(w.sb ? w.sb.from('motorcycles').select('id,brand,model').eq('status', 'active').order('model') : null)
        .then(function (r) { return r && r.data || []; }, function () { return []; });
    }
    return motosP;
  }
  function today() { return S.iso(new Date()); }
  /* Požadovaný konec z rezervačního formuláře (dny navíc): adresa, nebo uložený požadavek pro tuhle rezervaci. */
  /* adresu stránka po načtení čistí (history.replaceState) → parametr si přečíst hned při načtení skriptu */
  var URL_END = '';
  try { URL_END = new URLSearchParams(location.search).get('sub_end') || ''; } catch (x) {}
  function wanted(b, en) {
    var v = URL_END, e = null;
    try { e = JSON.parse(sessionStorage.getItem('mg_sub_extra') || 'null'); } catch (x) {}
    var mine = e && e.booking === b.id && Date.now() - (e.at || 0) < 864e5;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) v = mine ? e.end : '';
    if (v && v <= en) { if (mine) try { sessionStorage.removeItem('mg_sub_extra'); } catch (x) {} return ''; }
    return v;
  }
  function back(b, tab) { location.href = '/upravit-rezervaci?edit_booking=' + encodeURIComponent(b.id) + '&edit_tab=' + (tab || 'detail'); }

  S.editTerm = function (box, b) {
    var active = b.status === 'active', st = S.iso(b.start_date), en = S.iso(b.end_date), min = today();
    box.innerHTML = '<h3>' + S.esc(S.t('ed_title')) + '</h3><p class="sub-note">' + S.esc(S.t(active ? 'ed_help_active' : 'ed_help')) + '</p>' +
      '<div class="sub-edit-form">' +
      '<label class="sub-field">' + S.esc(S.t('ed_start')) + '<input type="date" data-f="start" value="' + st + '" min="' + (st < min ? st : min) + '"' + (active ? ' disabled' : '') + '></label>' +
      '<label class="sub-field">' + S.esc(S.t('ed_end')) + '<input type="date" data-f="end" value="' + en + '" min="' + min + '"></label>' +
      '<label class="sub-field">' + S.esc(S.t('ed_moto')) + '<select data-f="moto"><option value="' + S.esc(b.moto_id || '') + '">' + S.esc(S.t('loading')) + '</option></select></label>' +
      (active ? '<label class="sub-field" data-swapdate hidden>' + S.esc(S.t('ed_swap_date')) + '<input type="date" data-f="swap" value="' + min + '" min="' + min + '" max="' + en + '"></label>' : '') +
      '</div><div class="sub-btns"><button type="button" class="btn btngreen-small" data-a="check">' + S.esc(S.t('ed_check')) + '</button></div>' +
      '<div class="sub-edit-out" aria-live="polite"></div>';
    var q = function (s) { return box.querySelector(s); }, out = q('.sub-edit-out'), sel = q('[data-f="moto"]');
    motos().then(function (list) {
      var cur = b.moto_id, has = false;
      sel.innerHTML = list.map(function (m) {
        if (m.id === cur) has = true;
        return '<option value="' + S.esc(m.id) + '"' + (m.id === cur ? ' selected' : '') + '>' + S.esc(((m.brand ? m.brand + ' ' : '') + (m.model || '')).trim()) + '</option>';
      }).join('');
      if (!has && cur) sel.insertAdjacentHTML('afterbegin', '<option value="' + S.esc(cur) + '" selected>—</option>');
    });
    if (active) sel.addEventListener('change', function () { q('[data-swapdate]').hidden = sel.value === b.moto_id; });
    var want = b.status === 'reserved' && S._subEndOff !== b.id ? wanted(b, en) : '';

    function vals() {
      return { start: active ? st : q('[data-f="start"]').value, end: q('[data-f="end"]').value, moto: sel.value,
        swap: active && q('[data-f="swap"]') ? q('[data-f="swap"]').value : '' };
    }
    function call(v, dry) {
      if (active && v.moto && v.moto !== b.moto_id) {
        return S.rpc('subscription_swap_moto', { p_booking_id: b.id, p_new_moto_id: v.moto, p_swap_date: v.swap || min, p_dry_run: dry })
          .then(function (r) { r.swap = true; return r; });
      }
      return S.rpc('subscription_change_booking', {
        p_booking_id: b.id, p_new_start: v.start !== st ? v.start : null, p_new_end: v.end !== en ? v.end : null,
        p_new_moto_id: v.moto && v.moto !== b.moto_id ? v.moto : null, p_dry_run: dry
      });
    }
    var curX = null;
    function refuse(x) {
      curX = x;
      out.innerHTML = intro + S.refusalHtml(x, 'edit');
    }
    function addDays(iso, n) { var p = iso.split('-'); return S.iso(new Date(+p[0], +p[1] - 1, +p[2] + n)); }
    var ACT = {
      from: function () {
        var np = curX && curX.next_possible_date, fs = q('[data-f="start"]'), fe = q('[data-f="end"]');
        if (!np || active) return;
        var len = Math.round((new Date(fe.value) - new Date(fs.value)) / 864e5);
        fs.value = S.iso(np); fe.value = addDays(S.iso(np), len > 0 ? len : 0);
        run();
      },
      change: function () { out.innerHTML = ''; var f = q(active ? '[data-f="end"]' : '[data-f="start"]'); if (f) f.focus(); },
      back: function () { S._subEndOff = b.id; intro = ''; out.innerHTML = ''; },
      retry: function () { run(); },
      newregular: function () { var v = vals(); location.href = '/rezervace?moto=' + encodeURIComponent(v.moto || b.moto_id || '') + '&start=' + v.start + '&end=' + v.end; }
    };
    S.bindActs(out, null, ACT);

    var lastV = null, lastX = null, intro = '';
    function run() {
      var v = vals();
      if (!v.start || !v.end || v.end < v.start) return refuse({ error: 'invalid_range' });
      if (active && v.moto !== b.moto_id && v.end !== en) return refuse({ error: 'one_at_time' });
      if (v.start === st && v.end === en && v.moto === b.moto_id) { out.innerHTML = '<p class="sub-note">' + S.esc(S.t('ed_nochange')) + '</p>'; return; }
      var btn = q('[data-a="check"]');
      S.busy(btn, true, S.t('working'));
      call(v, true).then(function (r) {
        S.busy(btn, false);
        var x = r.data || {};
        if (r.missing) return refuse({ error: 'unavailable' });
        if (!r.ok || x.success === false || x.error) return refuse(x);
        lastV = v; lastX = x;
        var n = Number(x.extra_payable_days != null ? x.extra_payable_days : x.extra_days) || 0, pay = Number(x.net_diff != null ? x.net_diff : x.net) || 0, ref = Number(x.refund_amount) || 0;
        var h = '';
        if (x.mode === 'split') h += '<p class="sub-note">' + S.esc(S.t('ed_swap_split', { date: S.date(x.b_start || v.swap) })) + '</p>';
        var mn = S.edit && S.edit.mine ? S.edit.mine() : null, mx = Number(x.limit_days) || Number(mn && mn.params && mn.params.max_rental_days) || 0, pln = x.plan_name || (mn && mn.plan_name) || '';
        var sw = S.stornoWhy ? S.stornoWhy(x) : '';
        var wv = Number(x.extra_waived) || 0, lp = Number(x.list_price) || 0;
        var more = (mx > 0 && n > 0 ? '<p class="sub-note">' + S.esc(S.t('w_limit', { plan: pln, days: S.days(mx) })) + '</p>' : '') +
          (wv > 0 ? '<p class="sub-note">' + S.esc(S.t('w_extra_waived', { n: S.days(wv) })) + '</p>' : '');
        if (x.payment_required && pay > 0) {
          h += '<p>' + S.esc(S.t('ed_extra', { n: S.days(n), price: S.money(pay) })) + '</p>' + more + '<div class="sub-btns">' +
            '<button type="button" class="btn btngreen-small" data-a="pay">' + S.esc(S.t('ed_pay_extra', { n: S.days(n), price: S.money(pay) })) + '</button>' +
            (n > 0 && S.cfg.sales ? '<a class="btn btngreen-small" href="/moje-predplatne#sub-upgrade">' + S.esc(S.t('b_upgrade')) + '</a>' : '') +
            '<button type="button" class="btn btndark" data-sub-act="back">' + S.esc(S.t('b_back')) + '</button></div>';
        } else {
          h += '<p class="sub-ok">' + S.esc(S.t('ed_free')) + '</p>' + (lp > 0 && pln && !x.mode ? '<p class="sub-note">' + S.esc(S.t('w_list', { price: S.money(lp), plan: pln })) + '</p>' : '') + more + (ref > 0 ? '<p>' + S.esc(S.t('ed_refund', { price: S.money(ref) })) + (sw ? ' ' + S.esc(sw) : '') + '</p>' : (sw && x.storno_reason === 'no_refund' && Number(x.extra_price_old) > 0 ? '<p class="sub-note">' + S.esc(sw) + '</p>' : '')) +
            (x.conditional ? '<p class="sub-note">' + S.esc(S.t('m_conditional', { date: S.date(x.conditional_until || '') })) + '</p>' : '') +
            '<div class="sub-btns"><button type="button" class="btn btngreen-small" data-a="save">' + S.esc(S.t('ed_save')) + '</button>' +
            '<button type="button" class="btn btndark" data-sub-act="back">' + S.esc(S.t('b_back')) + '</button></div>';
        }
        out.innerHTML = intro + h;
      });
    }
    function save(btn) {
      S.busy(btn, true, S.t('working'));
      call(lastV, false).then(function (r) {
        var x = r.data || {};
        if (!r.ok || x.success === false || x.error) { S.busy(btn, false); return refuse(x); }
        if (x.payment_required) { S.busy(btn, false); lastX = x; return pay(btn); }
        out.innerHTML = '<p class="sub-ok">' + S.esc(S.t('ed_done')) + '</p>';
        setTimeout(function () { back(b); }, 900);
      });
    }
    function pay(btn) {
      var v = lastV, x = lastX, amt = Number(x.net_diff != null ? x.net_diff : x.net) || 0;
      /* kontrakt process-payment (sub-extra.ts): jen _sub_change {s,e,m} nebo _sub_swap {m,d} — částku určí server */
      var change = (active && v.moto && v.moto !== b.moto_id)
        ? { _sub_swap: { m: v.moto, d: v.swap || min } }
        : { _sub_change: { s: v.start !== st ? v.start : null, e: v.end !== en ? v.end : null, m: v.moto !== b.moto_id ? v.moto : null } };
      S.busy(btn, true, S.t('working'));
      S.edge('process-payment', {
        type: 'subscription_extra', mode: 'checkout', booking_id: b.id, amount: amt, change: change, locale: S.cfg.lang || 'cs',
        success_url: location.origin + '/upravit-rezervaci?paid_booking=' + b.id,
        cancel_url: location.origin + '/upravit-rezervaci?edit_booking=' + b.id + '&edit_tab=sub'
      }).then(function (j) {
        var u = j.checkout_url || j.pay_url || j.url;
        if (u) { location.href = u; return; }
        /* process-payment: kód change_not_applicable nese skutečný důvod (pravidlo předplatného) v reason */
        if (j.reason && (j.code === 'change_not_applicable' || !j.code) && S.T['e_' + j.reason] != null) j = Object.assign({}, j, { code: j.reason, error: j.reason });
        S.busy(btn, false);
        if (S.code(j) === 'pay_not_started') return; // zákazník zavřel volbu způsobu platby — nabídka zůstává
        if (j.already_paid || j.success === true) return back(b);
        refuse(S.code(j) ? j : { error: 'pay' });
      });
    }
    if (want) {
      /* dny navíc z rezervačního formuláře: konec předvyplnit a kontrolu spustit hned (i po překreslení
         záložky; přestane, jakmile zákazník sám klikne na kontrolu nebo Zpět) */
      q('[data-f="end"]').value = want;
      intro = '<p class="sub-note">' + S.esc(S.t('ed_extra_auto', { date: S.date(en), end: S.date(want) })) + '</p>';
      run();
    }
    /* záložka se může vykreslit vícekrát do téhož prvku — poslouchat jednou, vždy s aktuálními funkcemi */
    box._subTerm = { run: function () { S._subEndOff = b.id; intro = ''; run(); }, save: save, pay: pay };
    if (box._subTermBound) return;
    box._subTermBound = true;
    box.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-a]') : null;
      if (!t || !box.contains(t)) return;
      var a = t.getAttribute('data-a');
      var h = box._subTerm || {};
      if (a === 'check') h.run();
      else if (a === 'save') h.save(t);
      else if (a === 'pay') h.pay(t);
    });
  };
})(window, document);
