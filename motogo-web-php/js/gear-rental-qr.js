/* MotoGo24 — Půjčení výbavy: platba QR kódem / převodem (2026-12-03).
   Volba „kartou / QR“ je ve formuláři (bankQrChooserHtml, name=gr-pay); po založení výpůjčky se
   s QR jde na ?resume=<id>&flow=qr. Tam (a kdykoli později u nezaplacené výpůjčky) tlačítko
   „Zaplatit QR kódem / převodem“ → edge qr-payment {booking_id} (opakované volání vrací stejný VS
   a nic znovu neposílá) → panel js/bank-qr.js; stav hlídá get_web_gear_booking. */
(function () {
  var G = window.MGGR, B = window.MGBankQR;
  if (!G || !B) return;
  var T = B.T, PAID = ['paid', 'partial_refund', 'refund_pending'];

  G.qrPicked = function () { return B.picked('gr-pay') === 'bank'; };

  function flow(on) {
    try {
      var u = new URL(location.href);
      if (on) u.searchParams.set('flow', 'qr'); else u.searchParams.delete('flow');
      history.replaceState(null, '', u.toString());
    } catch (e) {}
  }
  function wantsQr() { return new URLSearchParams(location.search).get('flow') === 'qr'; }

  function open(box, o, btn, err) {
    var lbl = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span>' + B.esc(G.T.processing) + '</span>'; }
    if (err) err.hidden = true;
    B.edge('qr-payment', { booking_id: o.id, locale: G.C.lang }).then(function (x) {
      if (x && x.error === 'already_paid') { flow(false); return G.resumeView(o.id, false); }
      if (!x || !x.success || !x.vs) {
        flow(false);
        if (btn) { btn.disabled = false; btn.innerHTML = lbl; }
        if (err) { err.textContent = x && x._status === 503 ? T.unavailable : T.error; err.hidden = false; }
        return;
      }
      flow(true);
      var ctl = B.mount(box, x, {
        sub: B.sub(T.subGear, x.booking_number || ''), mailed: true,
        onCard: function (c) { c.stop(); flow(false); G.resumeView(o.id, false); }
      });
      ctl.watch(B.watch(function () {
        return G.rpc('get_web_gear_booking', { p_booking_id: o.id, p_session_id: null });
      }, function (r) {
        if (!r || r.error) return false;
        if (PAID.indexOf(r.payment_status) >= 0 || r.status === 'cancelled' || r.status === 'completed') {
          flow(false); G.resumeView(o.id, false); return true;
        }
        return false;
      }));
    });
  }

  // Volá payView (gear-rental-done.js) po vykreslení nezaplacené výpůjčky.
  G.qrAttach = function (box, o) {
    var pay = G.q('[data-gr-pay]', box), err = G.q('[data-gr-perr]', box);
    if (!pay || !o || !o.id) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btndark gr-qr-btn'; b.setAttribute('data-gr-qr', '');
    b.innerHTML = '<span>' + B.esc(T.payBtn) + '</span>';
    var p = document.createElement('p');
    p.className = 'gr-ok-btns'; p.appendChild(b);
    pay.parentNode.insertBefore(p, pay.nextSibling);
    b.addEventListener('click', function () { open(box, o, b, err); });
    if (wantsQr()) open(box, o, b, err);
  };
})();
