/* MotoGo24 — platba kryptoměnou: panel s platebními údaji, QR (inline SVG z matice od serveru),
   odpočet platnosti kurzu, hlídání stavu (get_crypto_payment_request) a dialog volby mince.
   Doplňuje window.MGCryptoPay (js/crypto-pay.js). */
(function (w, d) {
  var C = w.MGCryptoPay;
  if (!C) return;
  var T = C.T, esc = C.esc, tpl = C.tpl;

  /* Matice QR ze serveru (řádky '0101…' nebo pole 0/1) → SVG. Bez matice nic (údaje jsou i textem). */
  C.qrSvg = function (q) {
    var m = Array.isArray(q) ? q : (q && (q.matrix || q.rows || q.modules)) || null;
    if (!Array.isArray(m) || !m.length) return '';
    var n = m.length, p = '', b = 4;
    for (var y = 0; y < n; y++) {
      var row = m[y];
      for (var x = 0; x < row.length; x++) {
        var v = row[x];
        if (v === '1' || v === 1 || v === true) p += 'M' + (x + b) + ' ' + (y + b) + 'h1v1h-1z';
      }
    }
    var s = n + 2 * b;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + s + ' ' + s + '" width="240" height="240" shape-rendering="crispEdges" role="img" aria-label="QR">' +
      '<rect width="' + s + '" height="' + s + '" fill="#fff"/><path d="' + p + '" fill="#000"/></svg>';
  };

  function row(label, value, copy, cls) {
    return '<tr><td>' + esc(label) + '</td><td' + (cls ? ' class="' + cls + '"' : '') + '><span>' + esc(value) + '</span>' +
      (copy ? ' <button type="button" class="cp-copy" data-cp-copy="' + esc(copy) + '">' + esc(T.copy) + '</button>' : '') + '</td></tr>';
  }
  function left(ms) {
    var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? h + ' h ' + (m < 10 ? '0' : '') + m + ' min' : m + ' min ' + (s % 60) + ' s';
  }

  /* x = údaje ze serveru; o = {sub, mailed, onOther(ctl), extra} */
  C.panelHtml = function (x, o) {
    o = o || {};
    var f = C.info(x.asset), amt = C.amountText(x), qr = C.qrSvg(x.qr || x.qr_matrix);
    var rate = x.rate_czk != null ? tpl(T.rate, { czk: C.money(x.amount_czk), sym: f.sym, rate: C.money(x.rate_czk) }) : '';
    return '<section class="cp" data-cp>' +
      '<h2 class="cp-title">' + esc(T.title) + '</h2>' + (o.sub ? '<p class="cp-sub">' + esc(o.sub) + '</p>' : '') +
      '<div class="cp-body" data-cp-body>' +
        (qr ? '<figure class="cp-qr">' + qr + '<figcaption>' + esc(T.qrHint) + '</figcaption></figure>' : '') +
        '<div class="cp-info"><p class="cp-coin">' + (f.logo ? '<img src="' + esc(f.logo) + '" alt="" width="28" height="28">' : '') +
          '<strong>' + esc(f.name) + '</strong><span class="cp-net">' + esc(f.netLabel) + '</span></p>' +
          '<table class="cp-tbl">' + row(T.amount, amt + ' ' + f.sym, amt, 'big') + row(T.address, x.address, x.address, 'cp-addr') +
          row(T.network, f.net || f.name, '') + '</table>' +
          (rate ? '<p class="cp-rate">' + esc(rate) + '</p>' : '') +
          (x.expires_at ? '<p class="cp-deadline" data-cp-timer></p>' : '') +
          (f.uri && x.pay_uri ? '<p><a class="btn btngreen cp-wallet" href="' + esc(x.pay_uri) + '">' + esc(T.openWallet) + '</a></p>' : '') +
          '<ul class="cp-warn"><li>' + esc(T.warnExact) + '</li><li><strong>' + esc(tpl(T.warnNetwork, { net: f.net || f.name })) + '</strong></li><li>' + esc(T.warnExchange) + '</li></ul>' +
          (o.mailed !== false ? '<p class="cp-note">' + esc(T.mailed) + '</p>' : '') +
        '</div></div>' +
      '<p class="cp-status" data-cp-status role="status"><span class="cp-spin" aria-hidden="true"></span><span>' + esc(T.waiting) + '</span></p>' +
      '<div class="cp-actions" data-cp-actions>' +
        (o.onOther ? '<button type="button" class="cp-linkbtn" data-cp-other>' + esc(T.payOther) + '</button>' : '') + (o.extra || '') +
      '</div></section>';
  };

  /* Vykreslí panel; vrací ovladač {status, done, watch, stop, follow}. */
  C.mount = function (el, x, o) {
    o = o || {};
    el.innerHTML = C.panelHtml(x, o);
    var root = el.querySelector('[data-cp]'), stops = [], tm = root.querySelector('[data-cp-timer]');
    var st = root.querySelector('[data-cp-status]'), until = Date.parse(x.expires_at || '');
    root.addEventListener('click', function (e) {
      var t = e.target, c = t.closest ? t.closest('[data-cp-copy]') : null;
      if (c) {
        var v = c.getAttribute('data-cp-copy');
        try {
          navigator.clipboard.writeText(v).then(function () {
            c.textContent = T.copied;
            setTimeout(function () { c.textContent = T.copy; }, 1600);
          }, function () {});
        } catch (err) {}
        return;
      }
      if (t.closest && t.closest('[data-cp-other]') && o.onOther) o.onOther(ctl);
    });
    function tick() {
      if (!tm || !isFinite(until)) return;
      var ms = until - Date.now();
      tm.textContent = ms > 0 ? tpl(T.validFor, { time: left(ms) }) : T.validExpired;
      if (ms <= 0) tm.classList.add('cp-deadline--over'); else tm.classList.remove('cp-deadline--over');
    }
    if (tm) { tick(); var iv = setInterval(tick, 1000); stops.push(function () { clearInterval(iv); }); }
    var ctl = {
      el: root,
      watch: function (fn) { stops.push(fn); },
      stop: function () { while (stops.length) try { stops.pop()(); } catch (e) {} },
      status: function (kind, text, spin) {
        st.className = 'cp-status' + (kind ? ' cp-status--' + kind : '');
        st.innerHTML = (spin ? '<span class="cp-spin" aria-hidden="true"></span>' : '') + '<span>' + esc(text) + '</span>';
      },
      done: function (kind, text, extraHtml) {
        ctl.stop();
        var body = root.querySelector('[data-cp-body]'), ac = root.querySelector('[data-cp-actions]');
        if (body && kind !== 'warn') body.hidden = true;
        if (tm) tm.hidden = true;
        ctl.status(kind, text, false);
        ac.innerHTML = extraHtml || '';
      },
      /* Hlídání stavu požadavku. h = {paid(r) → true když stránku převzal, end(stav), lateOk, paidText, failedText,
         retryHtml, extraHtml, probe(), opt} */
      follow: function (requestId, h) {
        h = h || {};
        function apply(r) {
          var fin = step(r);
          if (fin && h.end) h.end(r.status);
          return fin;
        }
        var seen = 'pending';
        function step(r) {
          var s = r && r.status;
          if (!s || s === 'none') return false;
          // lhůta vždy podle serveru (držení termínu může být kratší než platnost kurzu)
          var u = Date.parse(r.expires_at || '');
          if (isFinite(u) && u !== until) { until = u; tick(); }
          if (s === 'pending') {
            // převod zmizel ze sítě (nahrazen / zahozen) → zpět do čekání i s odpočtem
            if (seen !== 'pending') { if (tm) tm.hidden = false; ctl.status('', T.waiting, true); }
            seen = s;
            return false;
          }
          if (tm && seen === 'detected' && s !== 'detected') tm.hidden = false;
          seen = s;
          if (s === 'detected') {
            if (tm) tm.hidden = true;
            var p = { c: r.confirmations || 0, n: r.min_confirmations || x.min_confirmations || '?' };
            // pending_crypto = viděno v síti, zatím nepotvrzeno (starší server pole nevrací → dnešní text)
            if (T.seen && Number(r.pending_crypto) > 0) {
              p.amount = C.coinText(r.pending_crypto) + ' ' + C.info(r.asset || x.asset).sym;
              ctl.status('', tpl(T.seen, p), true);
            } else ctl.status('', tpl(T.detected, p), true);
            return false;
          }
          if (s === 'paid') {
            if (h.paid && h.paid(r) === true) { ctl.stop(); return true; }
            ctl.done('ok', h.paidText || T.paid, h.extraHtml);
            return true;
          }
          if (s === 'expired') {
            if (h.lateOk) { ctl.status('warn', T.expiredOrder, true); return false; }
            ctl.done('bad', T.expiredBooking, (h.retryHtml || '') + (h.extraHtml || ''));
            return true;
          }
          if (s === 'review') { ctl.done('warn', T.review + ' ' + T.contact, h.extraHtml); return true; }
          if (s === 'failed') { ctl.done('bad', (h.failedText || T.failed) + ' ' + T.contact, h.extraHtml); return true; }
          ctl.done('bad', T.cancelled, (h.retryHtml || '') + (h.extraHtml || ''));
          return true;
        }
        if (apply(x)) return;
        ctl.watch(C.watch(function () { return h.probe ? h.probe() : C.status(requestId); }, apply, h.opt));
      }
    };
    try { root.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    return ctl;
  };

  /* Pravidelné dotazy: probe() → Promise(stav); onState(stav) === true = konec. Skrytá záložka se neptá. */
  C.watch = function (probe, onState, opt) {
    opt = opt || {};
    var every = opt.every || 15000, until = Date.now() + (opt.max || 30 * 3600 * 1000), timer = null, dead = false, busy = false;
    function tick() {
      if (dead || busy) return;
      if (Date.now() > until) return stop();
      if (d.hidden) return;
      busy = true;
      Promise.resolve().then(probe).then(function (s) {
        busy = false;
        if (!dead && onState(s) === true) stop();
      }, function () { busy = false; });
    }
    function vis() { if (!d.hidden) tick(); }
    function stop() { dead = true; clearInterval(timer); d.removeEventListener('visibilitychange', vis); }
    timer = setInterval(tick, every);
    d.addEventListener('visibilitychange', vis);
    return stop;
  };

  /* Dialog: volba mince (případně i karty / převodu). choices = [{v, title, note}] navíc před mincemi.
     Vrací Promise('card' | 'bank' | 'crypto:<mince>' | null). */
  C.ask = function (amount, choices, warn) {
    return C.options().then(function (o) {
      return new Promise(function (resolve) {
        var ov = d.createElement('div');
        ov.className = 'cp-ov';
        ov.innerHTML = '<div class="cp-dlg" role="dialog" aria-modal="true" aria-label="' + esc(T.chooseTitle) + '">' +
          '<h2>' + esc(T.chooseTitle) + '</h2>' + (amount ? '<p class="cp-dlg-amt">' + esc(C.money(amount)) + '</p>' : '') +
          (warn ? '<p class="cp-dlg-warn" role="alert">' + esc(warn) + '</p>' : '') +
          (choices || []).map(function (c) {
            return '<button type="button" class="rez-pay-opt cp-dlg-opt" data-v="' + esc(c.v) + '"><span class="rez-pay-opt-body"><strong>' + esc(c.title) + '</strong><small>' + esc(c.note || '') + '</small></span></button>';
          }).join('') +
          (o.enabled ? '<div class="cp-dlg-sec"><strong>' + esc(T.opt) + '</strong><small>' + esc(T.noteEdit) + '</small></div><div class="cp-tiles cp-dlg-tiles">' +
            o.assets.map(function (a) {
              var f = C.info(a.asset);
              return '<button type="button" class="cp-tile cp-tile-btn" data-v="crypto:' + esc(a.asset) + '"><span class="cp-tile-body">' +
                (f.logo ? '<img src="' + esc(f.logo) + '" alt="" width="28" height="28">' : '') + '<span><strong>' + esc(f.sym) + '</strong><small>' + esc(f.netLabel || f.name) + '</small></span></span></button>';
            }).join('') + '</div>' : '') +
          '<button type="button" class="cp-linkbtn" data-v="">' + esc(T.back) + '</button></div>';
        function close(v) { d.removeEventListener('keydown', key); if (ov.parentNode) ov.parentNode.removeChild(ov); resolve(v || null); }
        function key(e) { if (e.key === 'Escape') close(null); }
        ov.addEventListener('click', function (e) {
          if (e.target === ov) return close(null);
          var b = e.target.closest ? e.target.closest('[data-v]') : null;
          if (b) close(b.getAttribute('data-v'));
        });
        d.addEventListener('keydown', key);
        d.body.appendChild(ov);
        var first = ov.querySelector('[data-v]');
        if (first) try { first.focus(); } catch (e) {}
      });
    });
  };
})(window, document);
