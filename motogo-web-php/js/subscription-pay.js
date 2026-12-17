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
  S.payDone = function (x, pick, btn) {
    if (!x) return false;
    var url = x.checkout_url || x.pay_url || x.url || x.portal_url;
    if (url) return go(url);
    if (x.pay_method === 'bank' && x.confirm_url) {
      try {
        sessionStorage.setItem('mg_bq_order_' + x.order_id, x.order_number || '');
        sessionStorage.setItem('mg_bq_kind_' + x.order_id, 'subscription'); // po zaplacení zpět do správy předplatného
      } catch (e) {}
      return go(x.confirm_url);
    }
    if (x.pay_method === 'crypto' && x.order_id && w.MGCryptoPay) {
      return w.MGCryptoPay.orderDone(Object.assign({ success: true }, x), 'subscription', 'sub-pay', d, function () { S._paying = false; S.busy(btn, false); });
    }
    /* edge vrátil jen objednávku (bez platebních údajů) → zaplatit ji cestou objednávky; tlačítko se při chybě odemkne */
    if (x.success !== false && x.order_id && pick && !x.paid) { S.payOrder(x.order_id, pick, x.amount, btn); return true; }
    return false;
  };

  /* Zaplacení objednávky předplatného (převod / krypto / karta) stejnou cestou jako objednávka e-shopu. */
  S.payOrder = function (orderId, pick, amount, btn) {
    pick = pick || S.payPicked();
    if (S._paying) return Promise.resolve(false); // dvojklik / druhé tlačítko: jedna platba v jednu chvíli
    S._paying = true;
    S.busy(btn, true, S.t('working'));
    return S.session().then(function (ses) {
      var body = {
        type: 'shop', kind: 'subscription', source: 'web', order_id: orderId, amount: Number(amount) || undefined, currency: 'czk',
        customer_email: ses && ses.user ? ses.user.email : undefined, origin: w.location.origin, locale: S.cfg.lang || 'cs',
        success_url: w.location.origin + '/moje-predplatne?vitejte=1', cancel_url: w.location.href,
        pay_method: pick.method === 'card' ? undefined : pick.method, asset: pick.asset || undefined
      };
      return S.edge('process-payment', body).then(function (x) {
        S._paying = false;
        if (S.payDone(x, null)) return true;
        S.busy(btn, false);
        /* objednávka zaplacená mezitím (jiné zařízení, připsaný převod) → rovnou čerstvý stav */
        if (x && (x.already_paid || x.paid || S.code(x) === 'already_paid')) { if (S.mgRender) S.mgRender(); else w.location.href = '/moje-predplatne'; return true; }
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
        S.payFail(x, btn);
        return false;
      });
    });
  };
  /* Nezdařené zahájení platby: důvod + další krok (znovu / přihlásit / obnovit) — nikdy slepá ulička. */
  S.payFail = function (x, btn) {
    var c = S.code(x);
    if (c === 'pay_not_started') return;
    if (S.T['e_' + c] != null && S.btnFor(c).length) return S.refusalDialog(x, 'manage', { retry: function () { if (btn && d.body.contains(btn)) btn.click(); } });
    S.alert(S.payErr(x));
  };
  S.payErr = function (x) {
    var c = S.code(x);
    if (c === 'payment_in_progress') return S.t('e_payment_in_progress', { minutes: (x.params && x.params.minutes) || 10 });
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
      if (!r.ok || !x.success || !x.order_id) { S.busy(btn, false); S.payFail(r.missing ? { error: 'unavailable' } : x, btn); return false; }
      S.busy(btn, false);
      return S.payOrder(x.order_id, pick, x.amount, btn);
    });
  };

  /* P13 B5: server přijímá u jednorázových plateb (dluh, zbývající cena, další rok, vyšší tarif) kartu, převod
     i kryptoměnu vždy — pozná se podle nových klíčů v get_my_subscription. Starší server: předplatné na kartě
     platí jednorázové platby jen kartou (jako dosud). */
  S.payAny = function (m) {
    return !!m && (m.pay_channel !== 'card' || 'next_pay_channel' in m || 'can_switch_monthly' in m || 'free_cancel' in m);
  };
  /* Jednorázová platba přes edge subscription-checkout. spec = {action:'pay'|'upgrade', purpose, plan, subId}.
     Karta bez uloženého Stripe předplatného / starší edge → objednávka (subscription_create_order) zaplacená
     kartou stejně jako objednávka e-shopu. */
  var FALLBACK = ['no_card', 'nothing_to_pay', 'stale', 'unavailable', 'use_card'];
  S.payOnce = function (spec, pick, btn) {
    pick = pick || S.payPicked();
    if (S._paying) return Promise.resolve(false);
    S._paying = true;
    S.busy(btn, true, S.t('working'));
    var o = w.location.origin;
    return S.edge('subscription-checkout', {
      action: spec.action, purpose: spec.purpose || undefined, plan: spec.plan || undefined, pay_method: pick.method, asset: pick.asset || undefined,
      source: 'web', locale: S.cfg.lang || 'cs', origin: o, return_url: o + '/moje-predplatne',
      success_url: o + '/moje-predplatne?zaplaceno=1', cancel_url: o + '/moje-predplatne?platba=zrusena'
    }).then(function (x) {
      S._paying = false;
      if (S.payDone(x, pick, btn)) return true;
      S.busy(btn, false);
      /* karta uložená u předplatného: edge strhl doklad Stripe hned (invoice_status) a vrací skutečně účtovanou částku */
      if (x && x.success && x.via === 'stripe' && x.invoice_status && x.invoice_status !== 'paid') { S.payFail({ error: 'upgrade_not_charged' }, btn); return false; }
      if (x && x.success) {
        if (spec.action === 'upgrade' && x.invoice_status === 'paid' && S.mgSetNote) {
          var q = x.quote || {}, pc = q.plan_code || spec.plan;
          S.mgSetNote({ k: 'rt_up_paid', done: 'rt_up_done', p: { price: S.money(x.amount != null ? x.amount : q.amount), plan: q.plan_name || String(pc || '').toUpperCase() },
            wait: function (m) { return !pc || m.plan_code === pc; } });
        }
        if (S.mgRender) S.mgRender();
        return true;
      }
      var c = S.code(x), purpose = spec.action === 'upgrade' ? 'upgrade' : spec.purpose;
      if (spec.subId && purpose && (FALLBACK.indexOf(c) >= 0 && (pick.method === 'card' || c === 'unavailable'))) {
        return S.orderAndPay(spec.subId, purpose, spec.plan || null, pick, btn);
      }
      if (pick.method === 'crypto' && w.MGCryptoPay && w.MGCryptoPay.isUnavailable(x)) { w.MGCryptoPay.pickCard('sub-pay', d); S.alert(w.MGCryptoPay.errText(x)); return false; }
      S.payFail(x, btn);
      return false;
    });
  };
})(window, document);
