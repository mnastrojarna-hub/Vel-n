/* MotoGo24 — platba QR kódem / převodem: společný panel (dárkový poukaz, výpůjčka výbavy,
   doplatek úpravy rezervace). Konfigurace a texty: window.MG_BANKQR (bank-qr.php).
   Platební údaje přicházejí vždy ze serveru — tady se jen zobrazují a hlídá se stav. */
(function (w, d) {
  var CFG = w.MG_BANKQR || {}, T = CFG.T || {}, B = { T: T, cfg: CFG };
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }
  function tpl(s, p) {
    s = String(s || '');
    Object.keys(p || {}).forEach(function (k) { s = s.split('{' + k + '}').join(String(p[k])); });
    return s;
  }
  function money(v) {
    var n = Number(v) || 0, dec = Math.round(n * 100) % 100 ? 2 : 0;
    return n.toLocaleString('cs-CZ', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + ' Kč';
  }
  // „Objednávka {n} — …“ bez čísla → jen část za pomlčkou
  function sub(text, n) {
    if (n) return tpl(text, { n: n });
    var i = String(text || '').indexOf('—');
    var rest = i >= 0 ? text.slice(i + 1).trim() : tpl(text, { n: '' });
    return rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  B.esc = esc; B.tpl = tpl; B.money = money; B.sub = sub;

  function headers(token) {
    return { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: 'Bearer ' + (token || CFG.key) };
  }
  // Edge funkce → vždy objekt (+ _status); chyba sítě → {_status:0}
  B.edge = function (fn, body, token) {
    return fetch(CFG.url + '/functions/v1/' + fn, { method: 'POST', headers: headers(token), body: JSON.stringify(body || {}) })
      .then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) {
          j = j && typeof j === 'object' ? j : {};
          j._status = r.status;
          return j;
        });
      }).catch(function () { return { _status: 0 }; });
  };
  // RPC → {ok, status, data}; neexistující funkce (SQL ještě nenasazené) = ok:false
  B.rpc = function (fn, args, token) {
    return fetch(CFG.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: headers(token), body: JSON.stringify(args || {}) })
      .then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) { return { ok: r.ok, status: r.status, data: j }; });
      }).catch(function () { return { ok: false, status: 0, data: null }; });
  };

  B.picked = function (name, root) {
    var r = (root || d).querySelector('input[name="' + name + '"]:checked');
    if (r && r.closest && r.closest('[data-bq-choose][hidden]')) return 'card';
    return r && r.value === 'bank' ? 'bank' : 'card';
  };
  B.pickCard = function (name, root) {
    var r = (root || d).querySelector('input[name="' + name + '"][value="card"]');
    if (r) r.checked = true;
  };

  function row(label, value, copy, big) {
    return '<tr><td>' + esc(label) + '</td><td' + (big ? ' class="big"' : '') + '><span>' + esc(value) + '</span>' +
      (copy ? ' <button type="button" class="bq-copy" data-bq-copy="' + esc(copy) + '">' + esc(T.copy) + '</button>' : '') + '</td></tr>';
  }

  /* x = platební údaje ze serveru; o = {sub, mailed, onCard, onCancel, extra} */
  B.panelHtml = function (x, o) {
    o = o || {};
    var qr = x.qr_url || (x.spd ? 'https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=' + encodeURIComponent(x.spd) : '');
    var iban = String(x.iban || '').replace(/\s+/g, ''), ibanF = iban.replace(/(.{4})/g, '$1 ').trim();
    return '<section class="bq" data-bq>' +
      '<h2 class="bq-title">' + esc(T.title) + '</h2>' +
      (o.sub ? '<p class="bq-sub">' + esc(o.sub) + '</p>' : '') +
      '<div class="bq-body" data-bq-body>' +
        (qr ? '<figure class="bq-qr"><img src="' + esc(qr) + '" alt="QR" width="240" height="240"><figcaption>' + esc(T.qrHint) + '</figcaption></figure>' : '') +
        '<div class="bq-info"><table class="bq-tbl">' +
          row(T.amount, money(x.amount), '', true) +
          row(T.account, x.account || '', x.account || '') +
          row(T.vs, x.vs || '', x.vs || '') +
          (iban ? row('IBAN', ibanF, iban) : '') +
          (CFG.bic ? row('BIC / SWIFT', CFG.bic, '') : '') +
          row(T.bank, x.bank || 'Fio banka', '') +
        '</table>' +
        (x.deadline_text ? '<p class="bq-deadline">' + esc(x.deadline_text) + '</p>' : '') +
        '<p class="bq-note">' + esc(T.vsWarn) + ' ' + esc(T.instant) + '</p>' +
        (iban ? '<p class="bq-note">' + esc(T.foreign) + '</p>' : '') +
        (o.mailed ? '<p class="bq-note">' + esc(T.mailed) + '</p>' : '') +
        '</div>' +
      '</div>' +
      '<p class="bq-status" data-bq-status role="status"><span class="bq-spin" aria-hidden="true"></span><span>' + esc(T.waiting) + '</span></p>' +
      '<div class="bq-actions" data-bq-actions>' +
        (o.onCard ? '<button type="button" class="btn btndark" data-bq-card>' + esc(T.payCard) + '</button>' : '') +
        (o.onCancel ? '<button type="button" class="bq-linkbtn" data-bq-cancel>' + esc(T.cancelBtn) + '</button>' : '') +
        (o.extra || '') +
      '</div></section>';
  };

  /* Vykreslí panel do el. Vrací ovladač: done(kind, text, extraHtml) = konečný stav, stop() = konec hlídání. */
  B.mount = function (el, x, o) {
    o = o || {};
    el.innerHTML = B.panelHtml(x, o);
    var root = el.querySelector('[data-bq]'), stop = null;
    root.addEventListener('click', function (e) {
      var t = e.target, c = t.closest ? t.closest('[data-bq-copy]') : null;
      if (c) {
        var v = c.getAttribute('data-bq-copy'), ok = function () {
          c.textContent = T.copied;
          setTimeout(function () { c.textContent = T.copy; }, 1600);
        };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(ok, function () {});
        } catch (err) {}
        return;
      }
      if (t.closest && t.closest('[data-bq-card]') && o.onCard) return void o.onCard(ctl);
      if (t.closest && t.closest('[data-bq-cancel]') && o.onCancel) return void o.onCancel(ctl);
    });
    var ctl = {
      el: root,
      watch: function (fn) { stop = fn; },
      stop: function () { if (stop) { stop(); stop = null; } },
      done: function (kind, text, extraHtml) {
        ctl.stop();
        var body = root.querySelector('[data-bq-body]'), st = root.querySelector('[data-bq-status]'), ac = root.querySelector('[data-bq-actions]');
        if (body) body.hidden = true;
        st.className = 'bq-status bq-status--' + kind;
        st.innerHTML = '<span>' + esc(text) + '</span>';
        ac.innerHTML = extraHtml || '';
      }
    };
    try { root.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    return ctl;
  };

  /* Hlídání stavu: probe() → Promise(stav); onState(stav) vrátí true = konec. Skrytá záložka se neptá. */
  B.watch = function (probe, onState, opt) {
    opt = opt || {};
    var every = opt.every || 15000, until = Date.now() + (opt.max || 2 * 3600 * 1000), timer = null, dead = false, busy = false;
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

  /* Dialog s volbou „kartou / QR“ (úprava rezervace). Vrací Promise('card' | 'bank' | null). */
  B.ask = function (amount, note, warn) {
    return new Promise(function (resolve) {
      var ov = d.createElement('div');
      ov.className = 'bq-ov';
      ov.innerHTML = '<div class="bq-dlg" role="dialog" aria-modal="true" aria-label="' + esc(T.chooseTitle) + '">' +
        '<h2>' + esc(T.chooseTitle) + '</h2><p class="bq-dlg-amt">' + esc(money(amount)) + '</p>' +
        (warn ? '<p class="bq-dlg-warn" role="alert">' + esc(warn) + '</p>' : '') +
        '<button type="button" class="rez-pay-opt bq-dlg-opt" data-v="card"><span class="rez-pay-opt-body"><strong>' + esc(T.card) + '</strong><small>' + esc(T.cardNote) + '</small></span></button>' +
        (warn ? '' : '<button type="button" class="rez-pay-opt bq-dlg-opt" data-v="bank"><span class="rez-pay-opt-body"><strong>' + esc(T.qr) + '</strong><small>' + esc(note || '') + '</small></span></button>') +
        '<button type="button" class="bq-linkbtn" data-v="">' + esc(T.back) + '</button></div>';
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
  };

  /* Potvrzovací stránka (/potvrzeni?order_id=…&flow=qr): objednávka e-shopu / poukaz čeká na převod.
     true = panel převzal stránku; false = běžný postup stránky (zaplaceno / nic nečeká / nedostupné). */
  B.confirmOrder = function (el, orderId) {
    var n = '', voucher = false, subs = false;
    try {
      n = sessionStorage.getItem('mg_bq_order_' + orderId) || '';
      voucher = sessionStorage.getItem('mg_bq_kind_' + orderId) === 'voucher';
      subs = sessionStorage.getItem('mg_bq_kind_' + orderId) === 'subscription';
    } catch (e) {}
    /* objednávka předplatného (koupě, další rok, vyšší tarif, dluh): po zaplacení zpět do správy předplatného */
    function subDone() { location.replace('/moje-predplatne?zaplaceno=1'); return true; }
    return B.edge('qr-payment', { action: 'request', order_id: orderId, locale: CFG.lang }).then(function (x) {
      if (subs && x && x.success && x.status === 'paid') return subDone();
      if (!x || !x.success || !x.status || x.status === 'none' || x.status === 'paid' || !x.vs) return false;
      var box = d.createElement('div');
      box.className = 'confirm-page bq-confirm';
      el.innerHTML = '';
      el.appendChild(box);
      var ctl = B.mount(box, x, { sub: sub(voucher ? T.subVoucher : (T.subOrder || T.subVoucher), n), mailed: true });
      function paid() {
        if (subs) return subDone();
        var u = new URL(location.href);
        u.searchParams.delete('flow');
        location.replace(u.toString());
      }
      function apply(s) {
        if (s === 'paid') { paid(); return true; }
        if (s === 'cancelled') { ctl.done('bad', T.cancelled); return true; }
        return false;
      }
      if (apply(x.status)) return true;
      // „expired“: objednávku jde zaplatit i potom (platba se uzná) → údaje zůstávají, hlídá se dál
      ctl.watch(B.watch(function () {
        return B.rpc('get_bank_payment_request', { p_order_id: orderId });
      }, function (r) { return apply(r && r.data && r.data.status); }));
      return true;
    }).catch(function () { return false; });
  };

  /* Skrytá volba ([data-bq-gate]) se ukáže, až server platbu převodem pro objednávky umí. */
  function gate() {
    var els = d.querySelectorAll('[data-bq-choose][data-bq-gate]');
    if (!els.length) return;
    B.rpc('get_bank_payment_request', {}).then(function (r) {
      if (!r.ok) return;
      for (var i = 0; i < els.length; i++) els[i].removeAttribute('hidden');
    });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', gate); else gate();

  w.MGBankQR = B;
})(window, document);
