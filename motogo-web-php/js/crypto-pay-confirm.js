/* MotoGo24 — potvrzovací stránka (/potvrzeni) u platby kryptoměnou (háčky v pages-potvrzeni.js):
   ?order_id=…&flow=crypto        objednávka e-shopu / dárkový poukaz čeká na platbu → C.confirmOrder
   ?booking_id=…&flow=cryptodocs  rezervace motorky po dokladech čeká na platbu   → C.confirmBooking
   Obě vrací Promise(true = stránku převzal panel; false = běžný postup stránky). */
(function (w, d) {
  var C = w.MGCryptoPay;
  if (!C) return;
  var T = C.T;

  // Údaje požadavku: edge (s QR) → záloha RPC (bez QR). Nic = null.
  function load(q) {
    return C.edge('crypto-payment', Object.assign({ action: 'request', locale: C.cfg.lang }, q)).then(function (x) {
      if (C.okReq(x) || (x && x.status === 'paid')) return x;
      var a = q.request_id ? { p_request_id: q.request_id } : q.order_id ? { p_order_id: q.order_id } : null;
      if (!a) return null;
      return C.rpc('get_crypto_payment_request', a).then(function (r) { return r.ok && r.data && !r.data.error ? r.data : null; });
    }).catch(function () { return null; });
  }

  C.confirmOrder = function (el, orderId) {
    var n = '', voucher = false, subs = false;
    try {
      n = sessionStorage.getItem('mg_cp_order_' + orderId) || '';
      voucher = sessionStorage.getItem('mg_cp_kind_' + orderId) === 'voucher';
      subs = sessionStorage.getItem('mg_cp_kind_' + orderId) === 'subscription';
    } catch (e) {}
    /* objednávka předplatného: po zaplacení zpět do správy předplatného (ne potvrzení e-shopu) */
    function subDone() { location.replace('/moje-predplatne?zaplaceno=1'); return true; }
    return load({ order_id: orderId }).then(function (x) {
      if (subs && x && x.status === 'paid') return subDone();
      if (!x || !x.status || x.status === 'none' || x.status === 'paid' || !x.address) return false;
      var box = d.createElement('div');
      box.className = 'confirm-page cp-confirm';
      el.innerHTML = '';
      el.appendChild(box);
      var ctl = C.mount(box, x, { sub: C.sub(voucher ? T.subVoucher : T.subOrder, n || x.order_number || '') });
      ctl.follow(x.request_id, {
        lateOk: true, // objednávku / poukaz jde zaplatit i po vypršení kurzu (platba se uzná)
        probe: function () {
          return C.rpc('get_crypto_payment_request', x.request_id ? { p_request_id: x.request_id } : { p_order_id: orderId })
            .then(function (r) { return r.ok ? r.data : null; });
        },
        paid: function () {
          if (subs) return subDone();
          var u = new URL(location.href);
          u.searchParams.delete('flow');
          location.replace(u.toString());
          return true;
        }
      });
      return true;
    }).catch(function () { return false; });
  };

  function booking(id) {
    if (!w.sb || !w.sb.rpc) return Promise.resolve(null);
    return w.sb.rpc('get_web_booking_confirmation', { p_booking_id: id })
      .then(function (r) { return r && r.data && !r.data.error ? r.data : null; }, function () { return null; });
  }
  function isPaid(v) { return !!v && ['paid', 'partial_refund', 'refund_pending'].indexOf(v.payment_status) >= 0; }

  /* h = {wait(v) → HTML souhrnu „čekáme na platbu“, paid(v) → běžné potvrzení} */
  C.confirmBooking = function (el, id, h) {
    if (!id) return Promise.resolve(false);
    return booking(id).then(function (v) {
      if (isPaid(v)) { h.paid(v); return true; }
      el.innerHTML = '<div data-cp-host></div>' + h.wait(v || { id: id });
      var li = el.querySelectorAll('.confirm-next ol li');
      if (li[0]) li[0].textContent = T.docsPayInfo;
      if (li[1]) li[1].textContent = T.docsEmailInfo;
      var host = el.querySelector('[data-cp-host]'), rid = C.recall(id);
      function finish() {
        return booking(id).then(function (b) {
          if (isPaid(b)) { h.paid(b); return true; }
          return false;
        });
      }
      return load(rid ? { request_id: rid } : { booking_id: id }).then(function (x) {
        if (x && x.status === 'paid') return finish().then(function () { return true; });
        if (!x || !x.address || x.status === 'none') {
          // údaje požadavku nejsou k dispozici (jiné zařízení bez přihlášení) → jen hlídat zaplacení
          C.watch(function () { return finish(); }, function (ok) { return ok === true; });
          return true;
        }
        var ctl = C.mount(host, x, { sub: C.tpl(T.subBooking, { n: String(x.booking_number || id.slice(-8)).toUpperCase() }) });
        ctl.follow(x.request_id, {
          probe: function () { return x.request_id ? C.status(x.request_id) : null; },
          paid: function () {
            finish().then(function (ok) { if (!ok) ctl.done('ok', T.paid); });
            return true;
          }
        });
        return true;
      });
    }).catch(function () { return false; });
  };
})(window, document);
