/* MotoGo24 — rezervace motorky (/rezervace): platba kryptoměnou.
   1) K volbě „online / QR“ (MG._rezPayMethodHtml, pages-rezervace-scan.js) přidá skrytou třetí volbu
      „Kryptoměnou“; odkryje ji js/crypto-pay.js, až server potvrdí zapnuté mince.
   2) MG._rezSubmitPayment při volbě crypto zavolá C.rezStart (háček ve scan.js): zvolená metoda →
      edge crypto-payment {create, booking_id, asset} → panel. Dál STEJNĚ jako QR: „Pokračovat“ =
      /rezervace?resume=<id> (fáze dokladů, pay_channel 'crypto'), pak /potvrzeni?flow=cryptodocs. */
(function (w, d) {
  var C = w.MGCryptoPay, MG = w.MG;
  if (!C || !MG) return;
  var T = C.T, esc = C.esc;

  var orig = MG._rezPayMethodHtml;
  if (typeof orig === 'function') {
    MG._rezPayMethodHtml = function () {
      var h = String(orig.apply(this, arguments) || '');
      if (h.slice(-6) !== '</div>') return h;
      return h.slice(0, -6) + '<div class="cp-opt" data-cp-gate data-cp-name="rez-pay-method" data-cp-kind="booking" hidden>' +
        '<label class="rez-pay-opt"><input type="radio" name="rez-pay-method" value="crypto"><span class="rez-pay-opt-body"><strong>' +
        esc(T.opt) + '</strong><small data-cp-note>' + esc(T.noteBooking) + '</small></span></label>' +
        '<div class="cp-assets" data-cp-assets hidden></div></div></div>';
    };
  }

  function resumeUrl(id) { return '/rezervace?resume=' + encodeURIComponent(id); }
  function unlock(btn) {
    if (btn) { btn.disabled = false; btn.textContent = MG.t ? MG.t('rez.cta.continuePay') : ''; }
  }

  C.rezStart = function (id, amount, btn) {
    var asset = C.picked('rez-pay-method');
    if (!asset) { alert(T.pickFirst); return unlock(btn); }
    try { w.sb.rpc('set_web_booking_chosen_method', { p_booking_id: id, p_method: 'crypto' }).then(function () {}, function () {}); } catch (e) {}
    C.create({ booking_id: id, asset: asset }).then(function (x) {
      if (x && (x.error === 'already_paid' || x.code === 'already_paid')) { location.href = resumeUrl(id); return; }
      if (!C.okReq(x)) {
        if (C.isUnavailable(x) || !x._status || x._status >= 500 || x._status === 404) C.pickCard('rez-pay-method');
        alert(C.errText(x));
        return unlock(btn);
      }
      MG._rez = MG._rez || {};
      MG._rez._paymentDone = true;
      MG._rez._payChannel = 'crypto';
      try { sessionStorage.removeItem('mg_rez_form'); sessionStorage.removeItem('mg_rez_started_at'); } catch (e) {}
      C.remember(id, x.request_id);
      show(id, x);
    });
  };

  function show(id, x) {
    var wrap = d.getElementById('rez-form') || d.querySelector('.rez-wrap') || d.body;
    var n = String(x.booking_number || id.slice(-8)).toUpperCase();
    var next = '<a class="btn btngreen" href="' + esc(resumeUrl(id)) + '">' + esc(T.continue) + '</a>';
    var back = '<button type="button" class="btn btndark" data-cp-back>&#8592; ' + esc(T.back) + '</button>';
    wrap.innerHTML = '<div class="rez-crypto-pay"></div>';
    var ctl = C.mount(wrap.firstChild, x, {
      sub: C.tpl(T.subBooking, { n: n }),
      extra: next,
      onOther: function (c) {
        c.stop();
        C.cancel(x.request_id).then(function () {
          try { w.sb.rpc('set_web_booking_chosen_method', { p_booking_id: id, p_method: 'card' }).then(function () {}, function () {}); } catch (e) {}
          if (typeof MG._rezBackToPayment === 'function') MG._rezBackToPayment(); else location.href = resumeUrl(id);
        });
      }
    });
    wrap.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-cp-back]') : null;
      if (!b) return;
      ctl.stop();
      if (typeof MG._rezBackToPayment === 'function') MG._rezBackToPayment(); else location.href = resumeUrl(id);
    });
    ctl.follow(x.request_id, {
      paid: function () { location.href = resumeUrl(id); return true; },
      retryHtml: back, extraHtml: next
    });
    try { w.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
  }
})(window, document);
