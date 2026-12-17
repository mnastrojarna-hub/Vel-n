/* MotoGo24 Předplatné — ztracená vazba platební karty (P13 F-K, FK1). Načítá se po subscription-manage-more.js
   a PŘED subscription-manage.js.
   get_my_subscription.needs_card === true → výrazný blok „Platební karta už není připojená“ + „Zadat kartu znovu“
   → edge subscription-checkout {action:'rebind_card'} → checkout_url | url (zadání karty na stránce Stripe),
   návrat ?karta=ok|zrusena. Stav po návratu potvrzuje VŽDY server (needs_card=false), web se jen dotazuje.
   Klíč chybí / false → nic se neukáže (dnešní chování). Starší edge (akce neexistuje) → klidná hláška + znovu. */
(function (w, d) {
  var S = w.MGSub;
  if (!S) return;
  var esc = S.esc, note = null, going = false, timer = null;

  (function () {
    var q = new URLSearchParams(w.location.search), k = q.get('karta');
    if (k === 'ok') note = { k: 'rt_card_ok', wait: true, n: 0 };
    else if (k === 'zrusena') note = { k: 'rt_card_cancel', warn: true };
    if (k === null) return;
    q.delete('karta');
    var s = q.toString();
    try { w.history.replaceState(null, '', w.location.pathname + (s ? '?' + s : '') + w.location.hash); } catch (e) {}
  })();

  function line(k, warn) { return '<p class="' + (warn ? 'sub-note sub-warnline' : 'sub-ok') + '" role="status">' + esc(S.t(k)) + '</p>'; }
  function waiting() { return !!(note && note.wait); }

  function blockHtml(m) {
    return '<section class="sub-card sub-warn sub-act sub-needcard" id="sub-card" role="alert"><h2>' + esc(S.t('nc_title')) + '</h2><p>' +
      esc(m.paid_until ? S.t('nc_text', { date: S.date(m.paid_until) }) : S.t('nc_text0')) + '</p>' +
      '<button type="button" class="btn btngreen" data-a="rebind">' + esc(S.t('b_rebind_card')) + '</button><div data-panel></div></section>';
  }

  /* Řádky a blok nad přehledem (m = get_my_subscription). */
  var prevNote = S.mgNoteHtml;
  S.mgNoteHtml = function (m) {
    var h = prevNote ? prevNote(m) : '';
    if (!m || !m.has_subscription || !('needs_card' in m)) return h;
    var need = m.needs_card === true;
    if (note && note.wait && !need) note = { k: 'rt_card_done' };            // server kartu potvrdil
    if (note && !(note.k === 'rt_card_cancel' && !need)) h += line(note.k, note.warn);
    /* po návratu z platební stránky se blok neukazuje, dokud se čeká na potvrzení (jinak by šla karta zadat dvakrát) */
    if (need && !waiting()) h += blockHtml(m);
    return h;
  };

  /* Po návratu: dotazovat se, dokud server vazbu karty nepotvrdí; když potvrzení nepřijde, blok se vrátí. */
  var prevWatch = S.mgWatch;
  S.mgWatch = function (m) {
    if (prevWatch) prevWatch(m);
    clearTimeout(timer);
    if (!waiting() || !m || !m.has_subscription) return;
    if (m.needs_card !== true) { note = { k: 'rt_card_done' }; return; }
    note.n++;
    if (note.n > 24) { note = { k: 'rt_card_slow', warn: true }; S.mgRender(); return; }
    timer = setTimeout(function () { S.mgRender(); }, note.n < 8 ? 4000 : 10000);
  };

  var prevAct = S.mgMoreAct;
  S.mgMoreAct = function (a, b, sec, m) {
    if (a !== 'rebind') return prevAct ? prevAct(a, b, sec, m) : false;
    if (going) return true;                                                   // dvojklik: jedno volání
    var p = sec.querySelector('[data-panel]'), o = w.location.origin;
    function clear() { p.innerHTML = ''; }
    clear();
    going = true;
    S.busy(b, true, S.t('working'));
    S.edge('subscription-checkout', {
      action: 'rebind_card', source: 'web', locale: S.cfg.lang || 'cs', origin: o,
      success_url: o + '/moje-predplatne?karta=ok', cancel_url: o + '/moje-predplatne?karta=zrusena'
    }).then(function (x) {
      going = false;
      var url = x && x.success !== false && (x.checkout_url || x.url);
      if (url) { w.location.href = url; return; }                            // tlačítko zůstává zamčené do odchodu
      S.busy(b, false);
      var c = S.code(x);
      /* karta je mezitím zase připojená → žádná chyba, jen čerstvý stav (počká se, až ho server propíše) */
      if (c === 'card_active' || (x && x.success)) { note = { k: 'rt_card_ok', wait: true, n: 0 }; return S.mgRender(); }
      if (c === 'wrong_status') x = { error: 'rebind_wrong_status' };
      else if (['auth_required', 'network', 'server', 'not_monthly', 'sub_none', 'sub_ended'].indexOf(c) < 0) x = { error: 'rebind_unavailable' };
      p.innerHTML = S.refusalHtml(x, 'manage');
      S.bindActs(p, x, {
        back: function () { clear(); if (c === 'sub_none' || c === 'sub_ended') S.mgRender(); },
        retry: function () { clear(); b.click(); },
        reload: function () { S.mgRender(); }
      });
    });
    return true;
  };
  /* Zpět z platební stránky (stránka z paměti prohlížeče): tlačítko odemknout, stav načte správa sama. */
  S.onShow(function () { going = false; });
})(window, document);
