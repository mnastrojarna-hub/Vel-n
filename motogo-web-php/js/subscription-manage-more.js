/* MotoGo24 Předplatné — správa předplatného, doplněk P13 (2026-12-14). Načítá se PŘED subscription-manage.js.
   - „Přejít na měsíční platbu“ (A4/B3): karta jen když get_my_subscription.can_switch_monthly; edge
     subscription-checkout {action:'switch_monthly'} → checkout_url (zadání karty), návrat ?mesicne=ok|zruseno.
   - hlášky po návratu z platby (?zaplaceno, ?platba=zrusena, ?purchase=ok, ?vitejte) a hlídání, až platbu
     potvrdí server (stránka se obnoví sama, nic nezůstane „viset“);
   - obnovené předplatné po pozdní platbě (A2/C2: revived_at) a platba, kterou obnovit nešlo (last.not_revived);
     ukončené předplatné s otevřenou platbou jde zaplatit i potom (last.open_orders / last.revive).
   Chybí-li na serveru nové klíče / akce, nic z toho se neukáže a správa se chová jako dosud. */
(function (w, d) {
  var S = w.MGSub;
  if (!S) return;
  var esc = S.esc;

  function btn(act, label) { return '<button type="button" class="btn btngreen-small" data-a="' + act + '">' + esc(label) + '</button>'; }

  S.mgMoreHtml = function (m) {
    if (m.can_switch_monthly !== true) return '';
    return '<section class="sub-card sub-act" id="sub-monthly"><h2>' + esc(S.t('a_mon_title')) + '</h2><p>' +
      esc(S.t('a_mon_text', { price: S.money(m.next_price_monthly || m.monthly_price), date: S.date(m.ends_at) })) + '</p>' +
      btn('tomonthly', S.t('b_to_monthly')) + '<div data-panel></div></section>';
  };

  S.mgMoreAct = function (a, b, sec) {
    if (a !== 'tomonthly') return false;
    var p = sec.querySelector('[data-panel]'), o = w.location.origin;
    function clear() { p.innerHTML = ''; }
    clear();
    S.busy(b, true, S.t('working'));
    S.edge('subscription-checkout', {
      action: 'switch_monthly', source: 'web', locale: S.cfg.lang || 'cs', origin: o,
      success_url: o + '/moje-predplatne?mesicne=ok', cancel_url: o + '/moje-predplatne?mesicne=zruseno'
    }).then(function (x) {
      if (x && x.success && x.checkout_url) { w.location.href = x.checkout_url; return; }
      S.busy(b, false);
      if (x && x.success) return S.mgRender();
      var c = S.code(x);
      if (c === 'wrong_status') x = { error: 'switch_wrong_status' };
      p.innerHTML = S.refusalHtml(x, 'manage');
      S.bindActs(p, x, { back: clear, retry: function () { clear(); b.click(); }, reload: function () { S.mgRender(); } });
    });
    return true;
  };

  /* ---- hlášky po návratu + hlídání potvrzení ---- */
  var q = new URLSearchParams(w.location.search), note = null, watchT = null;
  (function () {
    var root = d.getElementById('sub-manage');
    if (q.get('mesicne') === 'ok') note = { k: 'rt_monthly_ok', wait: function (m) { return m.next_pay_channel === 'card' || m.can_switch_monthly === false; }, done: 'rt_monthly_done' };
    else if (q.get('mesicne') === 'zruseno') note = { k: 'rt_monthly_cancel', warn: true };
    else if (q.get('zaplaceno')) note = { k: 'rt_paid', wait: function (m) { return !m.overdue_since && !(m.open_orders || []).length && m.status === 'active'; }, done: 'rt_paid_done' };
    else if (q.get('platba') === 'zrusena') note = { k: 'rt_pay_cancel', warn: true };
    else if (q.get('purchase') === 'ok' && root) root.setAttribute('data-welcome', '1');
    if ((q.get('purchase') === 'ok' || q.get('vitejte')) && !note) note = { k: '', wait: function (m) { return m.status !== 'pending'; }, done: '' };
    /* parametr z adresy pryč: obnovení stránky ani Zpět hlášku neopakují */
    var drop = ['mesicne', 'zaplaceno', 'platba', 'purchase', 'sub'], had = false;
    drop.forEach(function (k) { if (q.has(k)) { q.delete(k); had = true; } });
    if (had && w.history && w.history.replaceState) {
      var s = q.toString();
      try { w.history.replaceState(null, '', w.location.pathname + (s ? '?' + s : '') + w.location.hash); } catch (e) {}
    }
  })();

  function days(iso) { var t = Date.parse(iso); return isNaN(t) ? 9999 : (Date.now() - t) / 864e5; }
  /* Řádky nad přehledem (m = get_my_subscription). */
  S.mgNoteHtml = function (m) {
    var h = '';
    if (note && note.k && m && m.has_subscription) {
      var ok = note.wait ? note.wait(m) : true;
      h += '<p class="' + (note.warn ? 'sub-note sub-warnline' : 'sub-ok') + '" role="status">' + esc(S.t(ok && note.done ? note.done : note.k, note.p)) + '</p>';
    }
    if (m && m.has_subscription && m.revived_at && days(m.revived_at) <= 30) {
      h += '<p class="sub-ok" role="status">' + esc(S.t('rv_ok', { date: S.date(m.ends_at) })) + '</p>';
    }
    return h;
  };
  /* Hláška po platbě provedené bez odchodu ze stránky (doplatek vyššího tarifu stržený z uložené karty). */
  S.mgSetNote = function (n) { note = n; };
  /* Po návratu z platby: stav potvrzuje server (webhook / banka) — dotazovat se, dokud se nepropíše. */
  S.mgWatch = function (m) {
    clearTimeout(watchT);
    if (!note || !note.wait || !m || !m.has_subscription || note.wait(m)) { if (note && note.wait && m && m.has_subscription) note.wait = null; return; }
    note.n = (note.n || 0) + 1;
    if (note.n > 24) { note.wait = null; return; }
    watchT = setTimeout(function () { S.mgRender(); }, note.n < 8 ? 4000 : 10000);
  };

  /* ---- ukončené předplatné: pozdní platba ---- */
  S.mgNoneMore = function (m) {
    var l = m && m.last, h = '';
    if (!l) return '';
    var nr = l.not_revived;
    if (nr) {
      var why = S.nrReason(nr);
      h += '<section class="sub-card sub-warn"><h2>' + esc(S.t('rv_no_title')) + '</h2><p>' +
        esc(S.t(Number(nr.refund_amount) > 0 ? 'rv_no_refund' : 'rv_no', { price: S.money(nr.refund_amount) }) + (why ? ' ' + why : '')) + '</p></section>';
    }
    /* dluh ukončeného předplatného: úhrada ho jen uzavře, předplatné neobnoví (P12c §4 last.debt) */
    var db = l.debt;
    if (l.id && db && db.purpose && Number(db.amount) > 0 && !(l.open_orders || []).length) {
      h += '<section class="sub-card sub-act" id="sub-debt"><h2>' + esc(S.t('rv_debt_title')) + '</h2><p>' + esc(S.t('rv_debt_text', { price: S.money(db.amount) })) + '</p>' +
        btn('lastdebt', S.t('b_pay_now')) + '<div data-panel></div></section>';
    }
    var rv = l.revive;
    if (l.id && rv && rv.purpose && Number(rv.amount) > 0 && !(l.open_orders || []).length) {
      h += '<section class="sub-card sub-act" id="sub-revive"><h2>' + esc(S.t('rv_pay_title')) + '</h2><p>' + esc(S.t('rv_pay_text', { price: S.money(rv.amount) })) + '</p>' +
        btn('revive', S.t('b_pay_now')) + '<div data-panel></div></section>';
    }
    return h;
  };
  S.mgNoneBind = function (root, m) {
    var l = m && m.last;
    if (!l) return;
    [['revive', l.revive], ['lastdebt', l.debt]].forEach(function (a) {
      var b = root.querySelector('[data-a="' + a[0] + '"]');
      if (!b || !a[1]) return;
      b.onclick = function () {
        S.mgPayPanel(b.closest('.sub-act'), S.t('b_continue_pay'), function (pick, g) { S.orderAndPay(l.id, a[1].purpose, null, pick, g); });
      };
    });
  };
})(window, document);
