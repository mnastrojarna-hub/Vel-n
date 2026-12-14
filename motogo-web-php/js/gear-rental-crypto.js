/* MotoGo24 — Půjčení výbavy: platba kryptoměnou (2026-12-14), obdoba gear-rental-qr.js.
   Volba „Kryptoměnou“ je ve formuláři (cryptoPayOptionHtml, name=gr-pay); po založení výpůjčky se jde
   na ?resume=<id>&flow=crypto&asset=<mince>. Tam (a kdykoli později u nezaplacené výpůjčky) tlačítko
   „Zaplatit kryptoměnou“ → edge crypto-payment {create, booking_id, asset} → panel js/crypto-pay-panel.js;
   stav hlídá get_crypto_payment_request, zaplacení potvrdí get_web_gear_booking. */
(function () {
  var G = window.MGGR, C = window.MGCryptoPay;
  if (!G || !C) return;
  var T = C.T, PAID = ['paid', 'partial_refund', 'refund_pending'];

  G.cryptoPicked = function () { return C.picked('gr-pay'); };

  function params() { return new URLSearchParams(location.search); }
  function flow(asset) {
    try {
      var u = new URL(location.href);
      if (asset) { u.searchParams.set('flow', 'crypto'); u.searchParams.set('asset', asset); }
      else { u.searchParams.delete('flow'); u.searchParams.delete('asset'); }
      history.replaceState(null, '', u.toString());
    } catch (e) {}
  }

  function open(box, o, asset, btn, err) {
    var lbl = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span>' + C.esc(G.T.processing) + '</span>'; }
    if (err) err.hidden = true;
    C.create({ booking_id: o.id, asset: asset }).then(function (x) {
      if (x && (x.error === 'already_paid' || x.code === 'already_paid')) { flow(''); return G.resumeView(o.id, false); }
      if (!C.okReq(x)) {
        flow('');
        if (btn) { btn.disabled = false; btn.innerHTML = lbl; }
        if (err) { err.textContent = C.errText(x); err.hidden = false; }
        return;
      }
      flow(asset);
      C.remember(o.id, x.request_id);
      var ctl = C.mount(box, x, {
        sub: C.sub(T.subGear, x.booking_number || ''),
        onOther: function (c) {
          c.stop();
          C.cancel(x.request_id).then(function () { flow(''); G.resumeView(o.id, false); });
        }
      });
      var retry = '<button type="button" class="btn btndark" data-cp-again>' + C.esc(T.retry) + '</button>';
      box.addEventListener('click', function (e) {
        if (e.target.closest && e.target.closest('[data-cp-again]')) { ctl.stop(); flow(''); G.resumeView(o.id, false); }
      });
      ctl.follow(x.request_id, {
        retryHtml: retry,
        paid: function () {
          G.rpc('get_web_gear_booking', { p_booking_id: o.id, p_session_id: null }).then(function (r) {
            if (r && !r.error && PAID.indexOf(r.payment_status) < 0) ctl.done('ok', T.paid);
            else { flow(''); G.resumeView(o.id, false); }
          }, function () { flow(''); G.resumeView(o.id, false); });
          return true;
        }
      });
    });
  }

  function start(box, o, btn, err, asset) {
    if (asset) return open(box, o, asset, btn, err);
    C.ask(null, [], '').then(function (v) {
      if (v && v.indexOf('crypto:') === 0) open(box, o, v.slice(7), btn, err);
    });
  }

  // Volá payView (gear-rental-done.js) po vykreslení nezaplacené výpůjčky.
  G.cryptoAttach = function (box, o) {
    var pay = G.q('[data-gr-pay]', box), err = G.q('[data-gr-perr]', box);
    if (!pay || !o || !o.id) return;
    var p = params(), want = p.get('flow') === 'crypto', asset = /^[a-z0-9_]{2,20}$/.test(p.get('asset') || '') ? p.get('asset') : '';
    C.options().then(function (opt) {
      if (!opt.enabled && !want) return;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn btndark gr-qr-btn'; b.setAttribute('data-gr-crypto', '');
      b.innerHTML = '<span>' + C.esc(T.payBtn) + '</span>';
      var wrap = document.createElement('p');
      wrap.className = 'gr-ok-btns'; wrap.appendChild(b);
      var after = G.q('[data-gr-qr]', box);
      after = after ? after.parentNode : pay;
      after.parentNode.insertBefore(wrap, after.nextSibling);
      b.addEventListener('click', function () { start(box, o, b, err, ''); });
      if (want) start(box, o, b, err, asset);
    });
  };
})();
