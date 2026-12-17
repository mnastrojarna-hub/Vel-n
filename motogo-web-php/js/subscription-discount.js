/* MotoGo24 Předplatné — slevový kód / dárkový poukaz při koupi a zrušení nezaplacené objednávky (2026-12-17).
   Stejné zacházení jako u rezervace a koupě poukazu: zaškrtávátko → pole + „Uplatnit“ → řádky uplatněných kódů
   s „Odebrat“; platnost, výši slevy i rozpis splátek určuje VÝHRADNĚ server (RPC subscription_quote — stejný výpočet
   použije koupě). Pole se ukáže jen když nabídka říká `discount_codes: true`; tlačítko „Zrušit objednávku“ jen když
   Moje předplatné vrací `can_cancel_pending` — bez nasazeného SQL se na webu nic nemění.
   API: S.dc.html(offer) · S.dc.mount(root, ctx) · S.dc.list() · S.dc.refuse(x) · S.dcMineRows(m) · S.cancelPending… */
(function (w) {
  var S = w.MGSub;
  if (!S) return;
  var esc = S.esc, codes = [], tryCode = '', quote = null, note = '', noteBad = false, open = false, qN = 0, qT = 0, ctx = null;

  function errText(o) {
    var b = (o && o.invalid && o.invalid[0]) || o || {}, e = b.error || (o && (o.error || o.code)) || '';
    var k = S.T['dc_e_' + e] != null ? 'dc_e_' + e : (S.T['e_' + e] != null ? 'e_' + e : 'dc_e_generic');
    return S.t(k, { min: S.money(Number(b.min || (o && o.params && o.params.min) || (o && o.min) || 0)), code: b.code || (o && o.bad_code) || '' });
  }
  function key() { return ctx ? [ctx.plan().code, ctx.billing(), ctx.method()].join('|') : ''; }
  function row(l, v) { return '<tr><th scope="row">' + esc(l) + '</th><td>' + esc(v) + '</td></tr>'; }
  /* splátky se stejnou částkou jdou na jeden řádek: „3.–12. splátka: 4 490 Kč“ */
  function schedHtml(s) {
    var out = [], i = 0, j;
    while (i < s.length) {
      j = i;
      while (j + 1 < s.length && Number(s[j + 1].amount) === Number(s[i].amount)) j++;
      out.push('<li>' + esc(S.t(i === j ? 'dc_sched_one' : 'dc_sched_range', { from: s[i].seq, to: s[j].seq, price: S.money(s[i].amount) })) + '</li>');
      i = j + 1;
    }
    return '<ul class="sub-dc-sched">' + out.join('') + '</ul>';
  }
  function totalHtml() {
    var p = ctx.plan(), an = ctx.billing() === 'annual';
    var q = quote && codes.length && quote._key === key() ? quote : null;
    if (!q) return '<p class="sub-total">' + esc(S.t('buy_total', { price: S.money(an ? p.annual_price : p.monthly_price) })) + '</p>';
    var first = Number(q.first_amount) || 0;
    return '<table class="sub-kv sub-dc-sum">' + row(S.t(an ? 'dc_list_annual' : 'dc_list_monthly'), S.money(q.list_price)) +
      (q.codes || []).map(function (c) { return row(S.t('dc_line', { code: c.code }), '−' + S.money(c.amount)); }).join('') +
      row(S.t('dc_after'), S.money(q.total)) + '</table>' +
      (an ? '' : '<p class="sub-note">' + esc(S.t('dc_sched_title')) + '</p>' + schedHtml(q.schedule || [])) +
      '<p class="sub-total">' + esc(S.t('buy_total', { price: S.money(first) })) + '</p>' +
      (first <= 0 ? '<p class="sub-note">' + esc(S.t(an ? 'dc_free_annual' : 'dc_free_monthly')) + '</p>' : '');
  }
  function paint() {
    if (!ctx) return;
    var r = ctx.root, msg = r.querySelector('[data-dc-msg]'), tot = r.querySelector('[data-dc-total]');
    if (msg) {
      var ls = (quote && quote.codes) || [];
      var lines = codes.map(function (c) {
        var x = ls.filter(function (y) { return String(y.code).toUpperCase() === c; })[0];
        return '<span class="sub-ok">' + esc(S.t('dc_line', { code: c }) + (x ? ': −' + S.money(x.amount) : '')) +
          ' <button type="button" class="sub-dc-del" data-dc-del="' + esc(c) + '">' + esc(S.t('dc_remove')) + '</button></span>';
      });
      var n = note ? '<span class="' + (noteBad ? 'sub-err' : 'sub-note') + '">' + esc(note) + '</span>' : '';
      msg.hidden = !lines.length && !n;
      msg.innerHTML = lines.join('<br>') + (lines.length && n ? '<br>' : '') + n;
    }
    if (tot) tot.innerHTML = totalHtml();
  }
  function say(t, bad) { note = t || ''; noteBad = !!bad; paint(); }
  function requote() {
    var list = codes.concat(tryCode ? [tryCode] : []), n = ++qN, k = key();
    clearTimeout(qT);
    if (!list.length) { quote = null; paint(); return; }
    if (tryCode) say(S.t('dc_wait'));
    qT = setTimeout(function () {
      S.rpc('subscription_quote', { p_plan: ctx.plan().code, p_billing: ctx.billing(), p_pay_channel: ctx.method(), p_codes: list, p_source: 'web' }).then(function (r) {
        if (n !== qN) return;
        var o = r.data || {};
        if (r.missing) { codes = []; tryCode = ''; quote = null; return say(S.t('e_discount_unsupported'), true); }
        if (!r.ok && !o.error) { tryCode = ''; return say(S.t('e_network'), true); }
        if (o.bad_code) {   // server řekl, který kód neplatí a proč → odebrat ho a přepočítat se zbylými
          var c = String(o.bad_code).toUpperCase();
          if (o.error === 'rate_limited') { tryCode = ''; return say(errText(o), true); }   // příliš mnoho pokusů: už ověřené kódy zůstávají
          codes = codes.filter(function (x) { return x !== c; });
          if (tryCode === c) tryCode = '';
          say(errText(o), true); return requote();
        }
        if (!o.success) { tryCode = ''; quote = null; return say(errText(o), true); }
        if (tryCode) { codes.push(tryCode); tryCode = ''; }
        o._key = k; quote = o;
        if (note === S.t('dc_wait')) note = '';
        paint();
      });
    }, 300);
  }
  function apply() {
    var inp = ctx.root.querySelector('[data-dc-input]'), c = String((inp && inp.value) || '').trim().toUpperCase();
    if (!c) return;
    if (codes.indexOf(c) >= 0) return say(S.t('dc_dup'), true);
    inp.value = ''; note = ''; tryCode = c; requote();
  }

  S.dc = {
    /* pole pro kód + místo pro částky; bez podpory serveru jen částka jako dřív */
    html: function (offer) {
      var on = !!(offer && offer.discount_codes === true);
      return (on ? '<div class="sub-dc"><label class="sub-check"><input type="checkbox" data-dc-on' + (open ? ' checked' : '') + '> <span>' + esc(S.t('dc_toggle')) + '</span></label>' +
        '<div data-dc-box' + (open ? '' : ' hidden') + '><div class="sub-dc-row"><input type="text" data-dc-input autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" aria-label="' +
        esc(S.t('dc_placeholder')) + '" placeholder="' + esc(S.t('dc_placeholder')) + '"> <button type="button" class="btn btndark" data-dc-apply>' + esc(S.t('dc_apply')) + '</button></div>' +
        '<p class="sub-note">' + esc(S.t('dc_note', { months: (offer && offer.period_months) || 12 })) + '</p></div><div class="sub-dc-msg" data-dc-msg hidden></div></div>' : '') +
        '<div data-dc-total></div>';
    },
    /* ctx = { root, plan(), billing(), method() } — volá se po každém vykreslení formuláře (tarif / platba se mohly změnit) */
    mount: function (root, c) {
      ctx = { root: root, plan: c.plan, billing: c.billing, method: c.method };
      var on = root.querySelector('[data-dc-on]'), box = root.querySelector('[data-dc-box]'), inp = root.querySelector('[data-dc-input]');
      if (on) on.addEventListener('change', function () {
        open = on.checked; box.hidden = !open;
        if (open) { try { inp.focus(); } catch (e) {} } else if (codes.length || tryCode) { codes = []; tryCode = ''; note = ''; requote(); }
      });
      var ap = root.querySelector('[data-dc-apply]');
      if (ap) ap.addEventListener('click', apply);
      if (inp) inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); apply(); } });
      var msg = root.querySelector('[data-dc-msg]');
      if (msg) msg.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-dc-del]');
        if (!b) return;
        codes = codes.filter(function (x) { return x !== b.getAttribute('data-dc-del'); }); note = ''; requote();
      });
      paint();
      if (codes.length && !(quote && quote._key === key())) requote();   // jiný tarif / platba → sleva se počítá znovu
    },
    requote: function () { if (ctx && codes.length) requote(); },
    list: function () { return codes.slice(); },
    /* aktuální nabídka odpovídá tomu, co zákazník vidí (kódy ověřené pro zvolený tarif a platbu) */
    ready: function () { return !codes.length || !!(quote && quote._key === key() && !tryCode); },
    /* koupě odmítla kód (mezitím vyčerpaný apod.) → odebrat ho, ukázat důvod u pole; true = vyřízeno tady */
    refuse: function (x) {
      if (!x || !(x.bad_code || /^(code_|voucher_|slevomat_|multiple_percent|min_order|discount_unsupported)/.test(String(x.error || x.code || '')))) return false;
      if (x.bad_code) { var c = String(x.bad_code).toUpperCase(); codes = codes.filter(function (y) { return y !== c; }); }
      else if (String(x.error || x.code) === 'discount_unsupported') { codes = []; quote = null; }
      say(errText(x), true);
      if (ctx) { requote(); try { ctx.root.querySelector('[data-dc-msg]').scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {} }
      return true;
    }
  };

  /* Moje předplatné: řádky tabulky s uplatněným kódem (jen když server vrací `discount`) */
  S.dcMineRows = function (m) {
    var x = m && m.discount;
    if (!x || !(x.codes || []).length) return '';
    var names = x.codes.map(function (c) { return c.code; }).join(', ');
    return row(S.t('dc_my_title'), S.t('dc_my_line', { codes: names, price: S.money(x.total) }) +
      (x.ended_by_upgrade ? ' ' + S.t('dc_my_ended') : (x.active && Number(x.remaining) > 0 ? ' ' + S.t('dc_my_left', { price: S.money(x.remaining) }) : '')));
  };

  /* Nezaplacená objednávka: „Zrušit objednávku“ s potvrzením (Moje předplatné i stránka koupě) */
  S.cancelPendingHtml = function (m) {
    return m && m.status === 'pending' && m.can_cancel_pending === true
      ? '<button type="button" class="btn btndark" data-cancel-pending>' + esc(S.t('cp_button')) + '</button>' : '';
  };
  S.cancelPendingBind = function (root, m, done) {
    root.querySelectorAll('[data-cancel-pending]').forEach(function (b) {
      b.addEventListener('click', function () {
        S.confirm(S.t('cp_title'), S.t('cp_text', { plan: m.plan_name || '' }), S.t('cp_yes')).then(function (y) {
          if (!y || b.disabled) return;
          S.busy(b, true, S.t('working'));
          S.edge('subscription-checkout', { action: 'cancel_pending', subscription_id: m.id, locale: S.cfg.lang || 'cs' }).then(function (x) {
            if (x && x.success) return done ? done(x) : (w.location.href = '/predplatne');
            S.busy(b, false);
            var c = S.code(x);
            if (c === 'auth_required') return S.refusalDialog(x, 'manage');
            /* mezitím zaplaceno → ukázat předplatné; jinak důvod (rozjetá platba: za kolik minut zkusit znovu) */
            if (c === 'already_paid' || c === 'no_pending') {
              S.alert(S.t(c === 'no_pending' ? 'e_no_pending' : 'cp_paid'));
              if (S.mgRender) S.mgRender(); else b.hidden = true;
              return;
            }
            S.alert(c === 'payment_in_progress' ? S.t('cp_in_progress', { minutes: (x.params && x.params.minutes) || x.minutes || 10 })
              : (S.T['e_' + c] != null && c !== 'unknown' ? S.msg(x) : S.t('cp_failed')));
          });
        });
      });
    });
  };
})(window);
