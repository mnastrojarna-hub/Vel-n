/* MotoGo24 — Úprava rezervace: doplatek kryptoměnou (2026-12-14). Načítá se ZA pages-upravit-rezervaci-bank.js.
   Doplatky všech záložek (termín, prodloužení, výměna motorky, výbava, „Přidat kus“) jdou voláním
   process-payment {type:'extension', mode:'checkout'} (dny navíc z předplatného: type 'subscription_extra'). Když server nabízí kryptoměny, tenhle skript to
   volání zachytí dřív než bankovní, zeptá se „kartou / QR / kryptoměnou“ (dialog crypto-pay-panel.js) a:
   karta → původní volání (pay_method:'card', bankovní skript pak nic neptá; server ji bere jako dosud),
   převod → pay_method:'bank' (stejně jako bank.js → ?bank_pay=), krypto → pay_method:'crypto' + asset
   → ?crypto_pay=<id> a panel nahoře (stav get_crypto_payment_request). Bez nabídky beze změny. */
(function (w, d) {
  var C = w.MGCryptoPay, B = w.MGBankQR, CFG = w.MOTOGO_CONFIG || {};
  if (!C || !w.fetch || !w.Response) return;
  var T = C.T, prev = w.fetch, KEY = 'mg_crypto_pay';

  function json(body, status) {
    return new w.Response(JSON.stringify(body), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
  }
  function tokenOf(init) {
    var h = (init && init.headers) || {};
    return String(h.Authorization || h.authorization || '').replace(/^Bearer\s+/i, '');
  }
  function pageUrl(param, id) {
    var lp = new URLSearchParams(location.search).get('lang');
    return location.origin + location.pathname + '?' + param + '=' + encodeURIComponent(id) + (lp ? '&lang=' + encodeURIComponent(lp) : '');
  }
  function store(k, id) { try { if (id) localStorage.setItem(k, id); else localStorage.removeItem(k); } catch (e) {} }
  function dropPending(id) { try { localStorage.removeItem('editRez_pending_' + id); } catch (e) {} } // změnu po zaplacení zapíše server
  function lang() { return CFG.LANG || C.cfg.lang; }

  w.fetch = function (input, init) {
    var self = this, args = arguments, url = typeof input === 'string' ? input : (input && input.url) || '';
    function pass() { return prev.apply(self, args); }
    if (url.indexOf('/functions/v1/process-payment') < 0 || !init || typeof init.body !== 'string') return pass();
    var body = null;
    try { body = JSON.parse(init.body); } catch (e) {}
    if (!body || (body.type !== 'extension' && body.type !== 'subscription_extra') || body.mode !== 'checkout' || body.pay_method || !body.booking_id || !(Number(body.amount) > 1)) return pass();
    var token = tokenOf(init), bankOk = false;

    function send(extra) {
      return prev.call(self, url, Object.assign({}, init, { body: JSON.stringify(Object.assign({}, body, extra)) }));
    }
    function read(resp) { return resp.clone().json().catch(function () { return null; }); }
    function bank() {
      return send({ pay_method: 'bank', locale: body.locale || lang() }).then(function (resp) {
        return read(resp).then(function (j) {
          if (j && j.success && j.pay_method === 'bank') {
            store('mg_bank_pay', body.booking_id); dropPending(body.booking_id);
            return json({ success: true, checkout_url: pageUrl('bank_pay', body.booking_id) });
          }
          if (j && j.code === 'bank_unavailable') { bankOk = false; return choose(B.T.unavailable); }
          return resp;
        });
      });
    }
    function crypto(asset) {
      return send({ pay_method: 'crypto', asset: asset, locale: body.locale || lang() }).then(function (resp) {
        return read(resp).then(function (j) {
          if (j && j.success && j.pay_method === 'crypto') {
            store(KEY, body.booking_id); dropPending(body.booking_id);
            if (j.request_id) C.remember(body.booking_id, j.request_id);
            return json({ success: true, checkout_url: pageUrl('crypto_pay', body.booking_id) });
          }
          // jiný požadavek na tentýž doplatek už čeká (druhá záložka, dvojí klepnutí) → ukázat ten místo chyby
          if (j && C.isConflict(j)) {
            return C.edge('crypto-payment', { action: 'request', booking_id: body.booking_id, locale: lang() }, token).then(function (x) {
              if (!C.openReq(x, asset) || (x.kind && x.kind !== 'booking_change') || Math.abs(Number(x.amount_czk) - Number(body.amount)) >= 0.5) return choose(C.errText(j));
              store(KEY, body.booking_id); dropPending(body.booking_id);
              if (x.request_id) C.remember(body.booking_id, x.request_id);
              return json({ success: true, checkout_url: pageUrl('crypto_pay', body.booking_id) });
            }, function () { return choose(C.errText(j)); });
          }
          // nedostupné / strop požadavků (too_many_requests) → důvod + znovu volba (karta, převod, později krypto)
          if (j && (C.isUnavailable(j) || resp.status === 429)) return choose(C.errText(Object.assign({ _status: resp.status }, j)));
          return resp; // chyby ověření, prominutý doplatek… → beze změny původnímu kódu stránky
        });
      });
    }
    function choose(warn) {
      var list = [{ v: 'card', title: B ? B.T.card : T.payOther, note: B ? B.T.cardNote : '' }];
      if (bankOk && B) list.push({ v: 'bank', title: B.T.qr, note: B.T.qrNoteEdit });
      return C.ask(body.amount, list, warn).then(function (v) {
        if (v === 'card') return send({ pay_method: 'card' });
        if (v === 'bank') return bank();
        if (v && v.indexOf('crypto:') === 0) return crypto(v.slice(7));
        return json({ success: false, code: 'pay_not_started', error: T.notStarted }, 400);
      });
    }
    return C.options().then(function (o) {
      if (!o.enabled) return pass();
      var probe = B ? B.rpc('get_bank_payment_request', { p_booking_id: body.booking_id }, token) : Promise.resolve(null);
      return probe.then(function (r) { bankOk = !!(r && r.ok && r.data && !r.data.error); return choose(''); });
    }, pass);
  };

  /* ---- panel čekající platby (po volbě, po obnovení stránky, z jiného zařízení) ---- */
  function session() {
    return new Promise(function (ok) {
      var n = 0;
      (function wait() {
        if (w.sb && w.sb.auth) {
          return w.sb.auth.getSession().then(function (r) { ok((r && r.data && r.data.session && r.data.session.access_token) || ''); }, function () { ok(''); });
        }
        if (++n > 60) return ok('');
        setTimeout(wait, 150);
      })();
    });
  }
  function load(id, token) {
    var rid = C.recall(id);
    return C.edge('crypto-payment', { action: 'request', request_id: rid || undefined, booking_id: id, locale: lang() }, token).then(function (x) {
      if (C.okReq(x)) return x;
      return C.rpc('get_crypto_payment_request', rid ? { p_request_id: rid } : { p_booking_id: id }, token)
        .then(function (r) { return r.ok && r.data && !r.data.error ? r.data : null; });
    });
  }
  function host() {
    var el = d.getElementById('cp-top');
    if (el) return el;
    el = d.createElement('div'); el.id = 'cp-top'; el.className = 'cp-top';
    var main = d.getElementById('content') || d.querySelector('main') || d.body;
    main.insertBefore(el, main.firstChild);
    return el;
  }
  function detailBtn(id) {
    return '<a class="btn btngreen" href="' + C.esc(location.pathname + '?edit_booking=' + encodeURIComponent(id)) + '">' + C.esc(B ? B.T.showBooking : T.continue) + '</a>';
  }
  function show(id, explicit) {
    session().then(function (token) {
      if (!token) return; // nepřihlášený: po přihlášení se stránka načte znovu a panel se ukáže
      load(id, token).then(function (x) {
        if (!x || !x.address || !x.status || x.status === 'none') return store(KEY, '');
        if (['pending', 'detected'].indexOf(x.status) < 0 && !explicit) return store(KEY, '');
        var n = String(x.booking_number || id.slice(-8)).toUpperCase();
        var ctl = C.mount(host(), x, {
          sub: C.tpl(T.subEdit, { n: n }),
          onOther: function (c) {
            C.cancel(x.request_id, token).then(function () { store(KEY, ''); c.done('bad', T.cancelled, detailBtn(id)); });
          }
        });
        ctl.follow(x.request_id, {
          paidText: T.paidEdit, failedText: T.failedEdit, extraHtml: detailBtn(id), opt: { every: 10000 },
          end: function () { store(KEY, ''); C.remember(id, ''); }
        });
      });
    });
  }

  /* „Přidat kus“ u NEzaplacené výpůjčky: čeká-li krypto platba na starou částku, nabídnout novou. */
  C.gearAddCheck = function (id, el, total) {
    session().then(function (token) {
      if (!token) return;
      C.rpc('get_crypto_payment_request', { p_booking_id: id }, token).then(function (r) {
        var x = r && r.ok ? r.data : null;
        if (!x || x.status !== 'pending' || !el || !d.body.contains(el)) return;
        if (Math.abs(Number(x.amount_czk) - Number(total)) < 0.5) return;
        var p = d.createElement('div');
        p.className = 'erez-gadd-qr';
        p.innerHTML = '<p class="erez-gadd-qrnote" role="status">' + C.esc(T.amountChanged) + '</p><a class="btn btngreen" href="/pujceni-obleceni?resume=' +
          encodeURIComponent(id) + '&flow=crypto&asset=' + encodeURIComponent(x.asset || '') + '">' + C.esc(T.payBtn) + '</a>';
        el.appendChild(p);
      });
    });
  };

  function start() {
    var q = new URLSearchParams(location.search).get('crypto_pay'), saved = '';
    try { saved = localStorage.getItem(KEY) || ''; } catch (e) {}
    var id = q || saved;
    if (/^[0-9a-f-]{36}$/i.test(id)) show(id, !!q);
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
})(window, document);
