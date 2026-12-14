/* MotoGo24 — stránka /vratka-krypto: zákazník zadá adresu pro vrácení platby v kryptoměně.
   edge crypto-payment {action:'refund_get', token} → co vracíme; {action:'refund_set', token, address,
   address2} → uložení (shodu obou polí a formát adresy pro danou síť ověřuje server). Texty MG_CRYPTOREF. */
(function (w, d) {
  var C = w.MGCryptoPay, R = w.MG_CRYPTOREF || {};
  var box = d.getElementById('cp-ref');
  if (!C || !box) return;
  var token = box.getAttribute('data-token') || '', esc = C.esc, tpl = C.tpl;
  if (!token) return;

  function err(text) { return '<p class="cp-err" role="alert">' + esc(text) + '</p>'; }
  function notFound() { box.innerHTML = err(R.refNotFound + ' ' + C.T.contact); }
  function note(text, kind) { return '<p class="cp-status' + (kind ? ' cp-status--' + kind : '') + '">' + esc(text) + '</p>'; }
  /* Odpověď není rozhodnutí serveru o odkazu (strop volání, výpadek) → neříkat „odkaz neplatí“. */
  function busy(r) { return !r || !r._status || r._status === 429 || r._status >= 500 || r.error === 'rate_limited'; }
  function busyText(r) { return r && (r._status === 429 || r.error === 'rate_limited') ? (R.refTooMany || C.T.error) : C.T.error + ' ' + C.T.contact; }

  function what(x) {
    /* server vrací target 'booking' | 'shop_order' (objednávka e-shopu, poukaz, předplatné); 'order' = starší tvar */
    var order = x.target === 'shop_order' || x.target === 'order', bk = !x.target || x.target === 'booking';
    var n = x.booking_number || x.booking_ref || (bk ? x.number_masked : '') || '';
    if (n) return tpl(R.refBooking, { n: String(n).toUpperCase() });
    var o = x.order_number || (order ? x.number_masked : '');
    if (o) return tpl(R.refOrder, { n: o });
    return R.refPayment;
  }

  function render(x) {
    var f = C.info(x.asset), net = f.net || f.name;
    var amount = C.amountText(x) + ' ' + f.sym;
    var head = '<p class="cp-coin">' + (f.logo ? '<img src="' + esc(f.logo) + '" alt="" width="28" height="28">' : '') +
      '<strong>' + esc(f.name) + '</strong><span class="cp-net">' + esc(f.netLabel) + '</span></p>' +
      '<p><strong>' + esc(tpl(R.refLead, { amount: amount, what: what(x) })) + '</strong></p>';
    if (x.status === 'cancelled' && R.refCancelled) {
      box.innerHTML = head + note(R.refCancelled + ' ' + C.T.contact, 'warn');
      return;
    }
    if (x.status === 'sent' || x.status === 'done' || x.status === 'cancelled') {
      box.innerHTML = head + '<p class="cp-status cp-status--ok">' + esc(R.refSent) + '</p>';
      return;
    }
    var cur = x.address || x.address_masked || (x.address_set ? '•••' : '');
    // odkaz z e-mailu má platnost (60 dní) — po ní adresu měnit nejde, nový odkaz pošle obsluha
    function expired() {
      box.innerHTML = head + note((cur ? tpl(R.refExpiredSet, { a: cur }) : R.refExpired) + ' ' + C.T.contact, 'warn');
    }
    if (x.token_expired === true && R.refExpired) return expired();
    box.innerHTML = head + '<p>' + esc(tpl(R.refHow, { net: net })) + '</p>' +
      (cur ? '<p class="cp-status">' + esc(tpl(R.refCurrent, { a: cur })) + '</p>' : '') +
      '<form data-cp-form novalidate>' +
      '<label for="cp-a1">' + esc(tpl(R.refAddr, { net: net })) + '</label>' +
      '<input type="text" id="cp-a1" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="120" required>' +
      '<label for="cp-a2">' + esc(R.refAddr2) + '</label>' +
      '<input type="text" id="cp-a2" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="120" required>' +
      '<label class="cp-check"><input type="checkbox" id="cp-ok"> <span>' + esc(tpl(R.refConfirm, { net: net })) + '</span></label>' +
      '<div data-cp-msg></div>' +
      '<p><button type="submit" class="btn btngreen">' + esc(R.refSubmit) + '</button></p></form>';
    var form = box.querySelector('[data-cp-form]'), msg = box.querySelector('[data-cp-msg]');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var a1 = d.getElementById('cp-a1').value.trim(), a2 = d.getElementById('cp-a2').value.trim();
      if (!a1 || a1 !== a2) { msg.innerHTML = err(R.refMismatch); return; }
      if (!d.getElementById('cp-ok').checked) { msg.innerHTML = err(R.refNeedConfirm); return; }
      var btn = form.querySelector('button');
      btn.disabled = true;
      msg.innerHTML = '';
      C.edge('crypto-payment', { action: 'refund_set', token: token, address: a1, address2: a2 }).then(function (r) {
        btn.disabled = false;
        var c = r && (r.code || r.error);
        if (r && r.success) {
          var saved = '<p class="cp-status cp-status--ok">' + esc(R.refSaved) + '</p>';
          // adresa 0x… bez kontrolního zápisu velikosti písmen: uložená, ale překlep nejde poznat → zkontrolovat
          if (r.warning === 'no_checksum' && R.refNoChecksum) {
            var now = Object.assign({}, x, r);
            box.innerHTML = head + saved + note(tpl(R.refNoChecksum, { a: r.address_masked || a1 }), 'warn') +
              '<p><button type="button" class="btn btndark" data-cp-change>' + esc(R.refChange) + '</button></p>';
            box.querySelector('[data-cp-change]').addEventListener('click', function () { render(now); });
            return;
          }
          box.innerHTML = head + saved;
          return;
        }
        if (c === 'mismatch' || c === 'address_mismatch') msg.innerHTML = err(R.refMismatch);
        else if (c === 'own_address' && R.refOwn) msg.innerHTML = err(R.refOwn);
        else if (c === 'bad_address' || c === 'invalid_address' || c === 'wrong_network' || c === 'bad_format' || c === 'bad_checksum' || c === 'empty' || c === 'own_address') msg.innerHTML = err(tpl(R.refBad, { net: net }));
        else if ((c === 'token_expired' || (r && r._status === 410)) && R.refExpired) expired();
        else if (c === 'wrong_status' && r.status === 'cancelled' && R.refCancelled) box.innerHTML = head + note(R.refCancelled + ' ' + C.T.contact, 'warn');
        else if (c === 'wrong_status' || c === 'already_sent') { box.innerHTML = head + '<p class="cp-status cp-status--ok">' + esc(R.refSent) + '</p>'; }
        else if (c === 'not_found' || c === 'invalid_token') notFound();
        else if (busy(r)) msg.innerHTML = err(busyText(r));
        else msg.innerHTML = err(C.T.error + ' ' + C.T.contact);
      });
    });
  }

  C.edge('crypto-payment', { action: 'refund_get', token: token }).then(function (x) {
    if (x && !x.error && x.asset && x.amount_crypto != null) return render(x);
    if (busy(x)) { box.innerHTML = err(busyText(x)); return; }
    notFound();
  });
})(window, document);
