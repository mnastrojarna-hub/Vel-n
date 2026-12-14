/* MotoGo24 — Úprava rezervace: doplatek QR kódem / převodem (2026-12-03).
   Všechny záložky úprav (termín, prodloužení, výměna motorky, výbava) spouštějí doplatek stejným
   voláním process-payment {type:'extension', mode:'checkout'}. Tenhle skript to volání zachytí,
   zeptá se „kartou / QR“ a při QR přidá pay_method:'bank'. Stránka se pak načte s ?bank_pay=<id>
   a nahoře ukáže platební údaje (js/bank-qr.js); stav hlídá RPC get_bank_payment_request.
   Stejně se chytá doplatek dnů navíc u výpůjčky z předplatného (type 'subscription_extra', P13 B4).
   Dokud databázová část není nasazená (RPC neexistuje), nic se neptá a platí se kartou jako dosud. */
(function (w, d) {
  var B = w.MGBankQR, CFG = w.MOTOGO_CONFIG || {};
  if (!B || !w.fetch || !w.Response) return;
  var T = B.T, native = w.fetch, KEY = 'mg_bank_pay';

  function json(body, status) {
    return new w.Response(JSON.stringify(body), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
  }
  function tokenOf(init) {
    var h = (init && init.headers) || {};
    return String(h.Authorization || h.authorization || '').replace(/^Bearer\s+/i, '');
  }
  function pageUrl(id) {
    var lp = new URLSearchParams(location.search).get('lang');
    return location.origin + location.pathname + '?bank_pay=' + encodeURIComponent(id) + (lp ? '&lang=' + encodeURIComponent(lp) : '');
  }
  function remember(id) { try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); } catch (e) {} }

  w.fetch = function (input, init) {
    var self = this, args = arguments, url = typeof input === 'string' ? input : (input && input.url) || '';
    function card() { return native.apply(self, args); }
    if (url.indexOf('/functions/v1/process-payment') < 0 || !init || typeof init.body !== 'string') return card();
    var body = null;
    try { body = JSON.parse(init.body); } catch (e) {}
    if (!body || (body.type !== 'extension' && body.type !== 'subscription_extra') || body.mode !== 'checkout' || body.pay_method || !body.booking_id || !(Number(body.amount) > 1)) return card();
    var token = tokenOf(init);

    function bank() {
      var b2 = Object.assign({}, body, { pay_method: 'bank', locale: body.locale || CFG.LANG || B.cfg.lang });
      return native.call(self, url, Object.assign({}, init, { body: JSON.stringify(b2) })).then(function (resp) {
        return resp.clone().json().catch(function () { return null; }).then(function (j) {
          if (j && j.success && j.pay_method === 'bank') {
            remember(body.booking_id);
            try { localStorage.removeItem('editRez_pending_' + body.booking_id); } catch (e) {} // změnu po zaplacení zapíše server
            return json({ success: true, checkout_url: pageUrl(body.booking_id) });
          }
          if (j && j.code === 'bank_unavailable') return choose(T.unavailable);
          return resp; // chyby ověření, prominutý doplatek… → beze změny původnímu kódu stránky
        });
      });
    }
    function choose(warn) {
      return B.ask(body.amount, T.qrNoteEdit, warn).then(function (v) {
        if (v === 'card') return card();
        if (v === 'bank') return bank();
        return json({ success: false, code: 'pay_not_started', error: T.notStarted }, 400);
      });
    }
    return B.rpc('get_bank_payment_request', { p_booking_id: body.booking_id }, token).then(function (r) {
      return r.ok && r.data && !r.data.error ? choose('') : card();
    }, card);
  };

  /* ---- panel čekající platby (po zvolení QR, po obnovení stránky, z jiného zařízení) ---- */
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
  function host() {
    var el = d.getElementById('bq-top');
    if (el) return el;
    el = d.createElement('div'); el.id = 'bq-top'; el.className = 'bq-top';
    var main = d.getElementById('content') || d.querySelector('main') || d.body;
    main.insertBefore(el, main.firstChild);
    return el;
  }
  function detailBtn(id) {
    return '<a class="btn btngreen" href="' + B.esc(location.pathname + '?edit_booking=' + encodeURIComponent(id)) + '">' + B.esc(T.showBooking) + '</a>';
  }
  function show(id, explicit) {
    session().then(function (token) {
      if (!token) return; // nepřihlášený: po přihlášení se stránka načte znovu a panel se ukáže
      B.edge('qr-payment', { action: 'request', booking_id: id, locale: CFG.LANG || B.cfg.lang }, token).then(function (x) {
        if (!x || !x.success || !x.status || x.status === 'none' || !x.vs) return remember('');
        if (x.status !== 'pending' && !explicit) return remember(''); // starý vyřízený požadavek neukazovat pořád
        var n = String(x.booking_number || id.slice(-8)).toUpperCase();
        var ctl = B.mount(host(), x, {
          sub: B.sub(T.subEdit, n), mailed: true,
          onCancel: function (c) {
            B.rpc('cancel_bank_payment_request', { p_request_id: x.request_id }, token).then(function () {
              remember(''); c.done('bad', T.cancelled, detailBtn(id));
            });
          }
        });
        function apply(s, reason) {
          if (s === 'pending') return false;
          remember('');
          if (s === 'paid') ctl.done('ok', T.paidEdit, detailBtn(id));
          else if (s === 'failed') ctl.done('bad', T.failed, detailBtn(id));
          else if (s === 'expired') ctl.done('bad', T.expired, detailBtn(id));
          else ctl.done('bad', T.cancelled, detailBtn(id));
          return true;
        }
        if (apply(x.status)) return;
        ctl.watch(B.watch(function () {
          return B.rpc('get_bank_payment_request', { p_booking_id: id }, token);
        }, function (r) { return !!(r && r.data && r.data.status) && apply(r.data.status); }, { every: 10000, max: 70 * 60 * 1000 }));
      });
    });
  }
  function start() {
    var q = new URLSearchParams(location.search).get('bank_pay'), saved = '';
    try { saved = localStorage.getItem(KEY) || ''; } catch (e) {}
    var id = q || saved;
    if (/^[0-9a-f-]{36}$/i.test(id)) show(id, !!q);
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
})(window, document);
