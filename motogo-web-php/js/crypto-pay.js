/* MotoGo24 — platba kryptoměnou: jádro (volba mince, panel, hlídání stavu). Konfigurace a texty:
   window.MG_CRYPTOPAY (crypto-pay.php). Adresa, částka v minci, kurz a platnost přicházejí VŽDY ze
   serveru (edge crypto-payment / process-payment, RPC get_crypto_payment_request); QR se kreslí
   lokálně z matice od serveru (žádná cizí služba). Volba je skrytá, dokud RPC
   get_crypto_payment_options('web') nevrátí zapnuté mince (chybí-li RPC = skryto). */
(function (w, d) {
  var CFG = w.MG_CRYPTOPAY || {}, T = CFG.T || {}, L = CFG.logos || {}, C = { T: T, cfg: CFG };
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  // Zobrazení mincí (síť a desetinná místa jen pro text; částku vždy určuje server)
  var A = {
    btc: { sym: 'BTC', name: 'Bitcoin', net: 'Bitcoin', logo: 'btc', dec: 6, uri: 1 },
    ltc: { sym: 'LTC', name: 'Litecoin', net: 'Litecoin', logo: 'ltc', dec: 5, uri: 1 },
    dgb: { sym: 'DGB', name: 'DigiByte', net: 'DigiByte', logo: 'dgb', dec: 2, uri: 1 },
    usdt_trc20: { sym: 'USDT', name: 'Tether (USDT)', net: 'TRON (TRC-20)', logo: 'usdt', dec: 2 },
    usdt_erc20: { sym: 'USDT', name: 'Tether (USDT)', net: 'Ethereum (ERC-20)', logo: 'usdt', dec: 2 },
    usdc_erc20: { sym: 'USDC', name: 'USD Coin (USDC)', net: 'Ethereum (ERC-20)', logo: 'usdc', dec: 2 }
  };
  var BAD = { crypto_unavailable: 1, crypto_not_allowed: 1, asset_disabled: 1, rate_stale: 1, crypto_disabled: 1, not_enabled: 1 };
  var LOW = { amount_too_low: 1, below_minimum: 1, too_low: 1 };
  // Strop zakládání požadavků (429) a souběžně zakládaný požadavek na tutéž platbu (409) — server 20261214d*
  var MANY = { too_many_requests: 1, rate_limited: 1 }, CONFLICT = 'request_conflict';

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
  function dur(min) {
    min = Math.max(0, Math.round(Number(min) || 0));
    var h = Math.floor(min / 60), m = min % 60;
    return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min';
  }
  function sub(text, n) {
    if (n) return tpl(text, { n: n });
    var i = String(text || '').indexOf('—');
    var rest = i >= 0 ? text.slice(i + 1).trim() : tpl(text, { n: '' });
    return rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  C.esc = esc; C.tpl = tpl; C.money = money; C.dur = dur; C.sub = sub;

  C.info = function (code) {
    var a = A[code] || { sym: String(code || '').toUpperCase(), name: String(code || '').toUpperCase(), net: '', logo: '' };
    return { code: code, sym: a.sym, name: a.name, net: a.net, netLabel: a.net ? tpl(T.netLabel, { net: a.net }) : '', logo: L[a.logo] || '', dec: a.dec || 8, uri: !!a.uri };
  };
  C.amountText = function (x) {
    var v = x.amount_crypto, i = C.info(x.asset);
    if (typeof v === 'number' && isFinite(v) && Number(v.toFixed(i.dec)) === v) v = v.toFixed(i.dec);
    return String(v == null ? '' : v);
  };

  function headers(token) {
    return { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: 'Bearer ' + (token || CFG.key) };
  }
  C.edge = function (fn, body, token) {
    return fetch(CFG.url + '/functions/v1/' + fn, { method: 'POST', headers: headers(token), body: JSON.stringify(body || {}) })
      .then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) {
          j = j && typeof j === 'object' ? j : {};
          j._status = r.status;
          return j;
        });
      }).catch(function () { return { _status: 0 }; });
  };
  C.rpc = function (fn, args, token) {
    return fetch(CFG.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: headers(token), body: JSON.stringify(args || {}) })
      .then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) { return { ok: r.ok, status: r.status, data: j }; });
      }).catch(function () { return { ok: false, status: 0, data: null }; });
  };
  // Požadavek na platbu (crypto-payment create / request): platný = má adresu a částku
  C.okReq = function (x) { return !!(x && !x.error && x.address && x.amount_crypto != null); };
  function codeOf(x) { return x && (x.code || x.error); }
  C.isTooMany = function (x) { var c = codeOf(x); return !!(x && ((c && MANY[c]) || x._status === 429)); };
  C.isConflict = function (x) { return codeOf(x) === CONFLICT; };
  C.errText = function (x) {
    var c = codeOf(x);
    if (c && LOW[c]) return T.tooLow;
    if (C.isConflict(x)) return T.conflict || T.error;
    if (C.isTooMany(x)) return T.tooMany || T.unavailable;
    if (!x || !x._status || x._status === 404 || x._status === 503 || (c && BAD[c])) return T.unavailable;
    return T.error;
  };
  /* true = krypto teď nejde (nedostupné, pod minimem, strop požadavků, souběh) → stránka ukáže C.errText a nabídne jinou platbu */
  C.isUnavailable = function (x) { var c = codeOf(x); return !!(c && (BAD[c] || LOW[c] || MANY[c] || c === CONFLICT)); };
  /* Otevřený (čekající / zachycený) požadavek téže platby — po `request_conflict` se ukáže místo chyby. */
  C.openReq = function (x, asset) {
    return C.okReq(x) && (x.status === 'detected' || (x.status === 'pending' && (!asset || x.asset === asset)));
  };
  C.create = function (body, token) {
    var b = Object.assign({ action: 'create', source: 'web', locale: CFG.lang }, body);
    return C.edge('crypto-payment', b, token).then(function (x) {
      if (!C.isConflict(x) || !b.booking_id) return x;
      // jiný požadavek na tutéž platbu se právě založil → ukázat ten; není-li, zkusit jednou znovu
      return C.edge('crypto-payment', { action: 'request', booking_id: b.booking_id, locale: b.locale }, token).then(function (e) {
        if (C.openReq(e, b.asset) && (!e.kind || e.kind === (b.mode === 'surcharge' ? 'surcharge' : 'booking'))) return e;
        return new Promise(function (ok) { setTimeout(ok, 1200); }).then(function () { return C.edge('crypto-payment', b, token); });
      });
    });
  };
  /* Množství mince jako text (číslo z RPC bez exponentu, řetězec beze změny). */
  C.coinText = function (v) {
    if (typeof v === 'number' && isFinite(v)) return v.toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
    return String(v == null ? '' : v);
  };
  C.cancel = function (requestId, token) {
    if (!requestId) return Promise.resolve(null);
    return C.edge('crypto-payment', { action: 'cancel', request_id: requestId }, token);
  };
  // request_id podle rezervace (potvrzovací stránka se pak ptá na stav i bez přihlášení)
  C.remember = function (bookingId, requestId) {
    try { if (requestId) localStorage.setItem('mg_cp_req_' + bookingId, requestId); else localStorage.removeItem('mg_cp_req_' + bookingId); } catch (e) {}
  };
  C.recall = function (bookingId) { try { return localStorage.getItem('mg_cp_req_' + bookingId) || ''; } catch (e) { return ''; } };
  C.status = function (requestId) {
    return C.rpc('get_crypto_payment_request', { p_request_id: requestId }).then(function (r) { return r.ok && r.data ? r.data : null; });
  };

  /* ---- Nabídka (jednou za stránku) ---- */
  var opts = null;
  C.options = function () {
    if (!opts) {
      opts = CFG.on === false ? Promise.resolve({ enabled: false, assets: [] })
        : C.rpc('get_crypto_payment_options', { p_source: 'web' }).then(function (r) {
          var o = r.ok && r.data && typeof r.data === 'object' ? r.data : {};
          var list = (o.assets || []).filter(function (a) { return a && a.asset; });
          return { enabled: !!o.enabled && list.length > 0, assets: list, qb: Number(o.quote_minutes_booking) || 180, qo: Number(o.quote_minutes_other) || 1440 };
        });
    }
    return opts;
  };

  /* ---- Volba „Kryptoměnou“ + dlaždice mincí ---- */
  C.tilesHtml = function (name, list) {
    return '<div class="cp-tiles-title">' + esc(T.pickAsset) + '</div><div class="cp-tiles" role="radiogroup" aria-label="' + esc(T.pickAsset) + '">' +
      list.map(function (a, i) {
        var f = C.info(a.asset);
        return '<label class="cp-tile"><input type="radio" name="' + esc(name) + '-asset" value="' + esc(a.asset) + '"' + (i ? '' : ' checked') + '>' +
          '<span class="cp-tile-body">' + (f.logo ? '<img src="' + esc(f.logo) + '" alt="" width="28" height="28">' : '') +
          '<span><strong>' + esc(f.sym) + '</strong><small' + (a.asset.indexOf('_') > 0 ? ' class="cp-net-strong"' : '') + '>' + esc(f.netLabel || f.name) + '</small></span></span></label>';
      }).join('') + '</div>';
  };
  function resumeId() {
    var m = /[?&]resume=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:&|$)/i.exec(w.location ? String(w.location.search || '') : '');
    return m ? m[1] : '';
  }
  function sync(box) {
    var r = box.querySelector('input[value="crypto"]'), as = box.querySelector('[data-cp-assets]');
    if (as) as.hidden = !(r && r.checked);
  }
  C.gate = function () {
    var els = d.querySelectorAll('[data-cp-gate][hidden]:not([data-cp-busy])');
    if (!els.length) return;
    Array.prototype.forEach.call(els, function (el) { el.setAttribute('data-cp-busy', ''); });
    C.options().then(function (o) {
      if (!o.enabled) return;
      Array.prototype.forEach.call(els, function (el) {
        var name = el.getAttribute('data-cp-name'), host = el.previousElementSibling;
        // vlastní řádek ve společné volbě „kartou / QR“ (stejné name), jinak zůstane, kde je
        if (host && host.matches && host.matches('[data-bq-choose]')) host.appendChild(el);
        var note = el.querySelector('[data-cp-note]');
        if (note) {
          var raw = note.textContent, isBk = el.getAttribute('data-cp-kind') === 'booking';
          note.textContent = tpl(raw, { time: dur(isBk ? o.qb : o.qo) });
          // rozpracovaná rezervace (návrat přes ?resume=) už mohla krypto požadavek mít → server řekne SKUTEČNÉ držení
          var bid = isBk ? (el.getAttribute('data-cp-booking') || resumeId()) : '';
          if (bid) C.edge('crypto-payment', { action: 'options', source: 'web', booking_id: bid }).then(function (x) {
            var m = x && Number(x.hold_minutes);
            if (m > 0 && m < o.qb) note.textContent = tpl(raw, { time: dur(m) });
          });
        }
        var as = el.querySelector('[data-cp-assets]');
        if (as) as.innerHTML = C.tilesHtml(name, o.assets);
        var scope = el.parentNode || d;
        scope.addEventListener('change', function (e) { if (e.target && e.target.name === name) sync(el); });
        el.removeAttribute('hidden');
        sync(el);
      });
    });
  };
  /* Vybraná mince ('btc' …), když je zvolena volba „Kryptoměnou“; jinak ''. */
  C.picked = function (name, root) {
    var r = (root || d).querySelector('input[name="' + name + '"][value="crypto"]:checked');
    if (!r || (r.closest && r.closest('[hidden]'))) return '';
    var box = r.closest ? r.closest('[data-cp-gate]') : null, a = box && box.querySelector('input[name="' + name + '-asset"]:checked');
    return a ? a.value : '';
  };
  C.pickCard = function (name, root) {
    var r = (root || d).querySelector('input[name="' + name + '"][value="card"],input[name="' + name + '"][value="online"]');
    if (r) { r.checked = true; try { r.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {} }
  };

  // Volby vznikající až v JS (rezervace) — hlídat přidané uzly
  function boot() {
    C.gate();
    if (w.MutationObserver) {
      var t = null;
      new MutationObserver(function () { clearTimeout(t); t = setTimeout(C.gate, 60); }).observe(d.body, { childList: true, subtree: true });
    }
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot); else boot();

  /* Potvrzovací stránka po odeslání objednávky e-shopu / poukazu s pay_method:'crypto'. */
  C.confirmUrl = function (orderId) { return location.origin + '/potvrzeni?order_id=' + encodeURIComponent(orderId) + '&flow=crypto'; };
  /* Odpověď process-payment u e-shopu / poukazu: true = vyřízeno (přesměrování nebo návrat ke kartě). */
  C.orderDone = function (data, kind, name, root, reset) {
    if (data && data.success && data.pay_method === 'crypto' && data.order_id) {
      try {
        sessionStorage.setItem('mg_cp_order_' + data.order_id, data.order_number || '');
        sessionStorage.setItem('mg_cp_kind_' + data.order_id, kind || 'order');
      } catch (e) {}
      location.href = C.confirmUrl(data.order_id);
      return true;
    }
    if (data && C.isUnavailable(data)) {
      C.pickCard(name, root);
      alert(C.errText(data));
      if (reset) reset();
      return true;
    }
    return false;
  };

  w.MGCryptoPay = C;
})(window, document);
