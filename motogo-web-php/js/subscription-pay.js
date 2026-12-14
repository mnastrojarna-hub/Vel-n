/* MotoGo24 Předplatné — platba (koupě, vyšší tarif, další rok, dlužné částky).
   Karta = zabezpečená stránka Stripe (URL vrací edge). Převod / QR a kryptoměna = objednávka předplatného
   (subscription_create_order) zaplacená stejně jako objednávka e-shopu (process-payment type 'shop'):
   platební údaje (účet, VS, částka, adresa, kurz) vrací VŽDY server a ukáže je potvrzovací stránka.
   Volba způsobu = serverem vykreslený blok [data-sub-pay] (bankQrChooserHtml + cryptoPayOptionHtml). */
(function (w, d) {
  var S = w.MGSub;
  if (!S) return;

  /* Přesune volbu „kartou / QR / kryptem“ do el a ukáže ji (jen roční platby a objednávky). */
  S.payBox = function (el) {
    var box = d.querySelector('[data-sub-pay]');
    if (!box || !el) return null;
    el.appendChild(box);
    box.hidden = false;
    return box;
  };
  S.payHide = function () { var box = d.querySelector('[data-sub-pay]'); if (box) { box.hidden = true; d.body.appendChild(box); } };
  S.payPicked = function () {
    var box = d.querySelector('[data-sub-pay]');
    if (!box || box.hidden) return { method: 'card', asset: '' };
    var C = w.MGCryptoPay, B = w.MGBankQR;
    var a = C ? C.picked('sub-pay', box) : '';
    if (a) return { method: 'crypto', asset: a };
    if (B && B.picked('sub-pay', box) === 'bank') return { method: 'bank', asset: '' };
    return { method: 'card', asset: '' };
  };

  function go(url) { w.location.href = url; return true; }
  /* Odpověď edge / process-payment → přesměrování; true = vyřízeno. */
  S.payDone = function (x, pick) {
    if (!x) return false;
    var url = x.checkout_url || x.pay_url || x.url || x.portal_url;
    if (url) return go(url);
    if (x.pay_method === 'bank' && x.confirm_url) {
      try { sessionStorage.setItem('mg_bq_order_' + x.order_id, x.order_number || ''); } catch (e) {}
      return go(x.confirm_url);
    }
    if (x.pay_method === 'crypto' && x.order_id && w.MGCryptoPay) {
      return w.MGCryptoPay.orderDone(Object.assign({ success: true }, x), 'subscription', 'sub-pay', d);
    }
    if (x.order_id && pick && pick.method !== 'card' && !x.paid) { S.payOrder(x.order_id, pick, x.amount); return true; }
    return false;
  };

  /* Zaplacení objednávky předplatného (převod / krypto / karta) stejnou cestou jako objednávka e-shopu. */
  S.payOrder = function (orderId, pick, amount, btn) {
    pick = pick || S.payPicked();
    return S.session().then(function (ses) {
      var body = {
        type: 'shop', kind: 'subscription', source: 'web', order_id: orderId, amount: Number(amount) || undefined, currency: 'czk',
        customer_email: ses && ses.user ? ses.user.email : undefined, origin: w.location.origin, locale: S.cfg.lang || 'cs',
        success_url: w.location.origin + '/moje-predplatne?vitejte=1', cancel_url: w.location.href,
        pay_method: pick.method === 'card' ? undefined : pick.method, asset: pick.asset || undefined
      };
      return S.edge('process-payment', body).then(function (x) {
        if (S.payDone(x, null)) return true;
        S.busy(btn, false);
        if (pick.method === 'crypto' && w.MGCryptoPay && w.MGCryptoPay.isUnavailable(x)) {
          w.MGCryptoPay.pickCard('sub-pay', d);
          S.alert(w.MGCryptoPay.errText(x));
          return false;
        }
        if (pick.method === 'bank' && x && (x.code === 'bank_unavailable' || x.code === 'bank_not_allowed') && w.MGBankQR) {
          w.MGBankQR.pickCard('sub-pay', d);
          S.alert(w.MGBankQR.T.unavailable || S.t('e_pay'));
          return false;
        }
        S.alert(S.payErr(x));
        return false;
      });
    });
  };
  S.payErr = function (x) {
    var c = S.code(x);
    if (c === 'payment_in_progress' || c === 'duplicate_request') return S.t('e_payment_in_progress', { minutes: (x.params && x.params.minutes) || 10 });
    if (S.T['e_' + c] != null) return S.msg(x);
    return S.t('e_pay');
  };

  /* Objednávka předplatného přes RPC a hned platba. purpose: annual / renewal / upgrade / accelerated / installments. */
  S.orderAndPay = function (subId, purpose, plan, pick, btn) {
    pick = pick || S.payPicked();
    S.busy(btn, true, S.t('working'));
    return S.rpc('subscription_create_order', {
      p_id: subId, p_purpose: purpose, p_plan: plan || null, p_payment_method: pick.method === 'crypto' ? 'crypto' : 'bank'
    }).then(function (r) {
      var x = r.data || {};
      if (!r.ok || !x.success || !x.order_id) { S.busy(btn, false); S.alert(r.missing ? S.t('e_unavailable') : S.msg(x)); return false; }
      return S.payOrder(x.order_id, pick, x.amount, btn);
    });
  };
})(window, document);
