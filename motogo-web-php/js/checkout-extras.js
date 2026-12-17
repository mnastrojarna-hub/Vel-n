/* MotoGo24 — pokladna e-shopu: slevový kód / dárkový poukaz a firemní údaje (sjednocení plateb 2026-12).
   Načte se JEN když je server ohlásí (pages/checkout.php: get_payment_capabilities('web') → codes.shop,
   company_invoice.shop) — bez toho pokladna běží jako dřív a tenhle soubor na stránce není.
   Platnost kódů a výši slevy určuje VŽDY server: náhled quote_shop_discount(p_base, p_codes), zápis na
   objednávku set_shop_order_codes(p_order_id, p_codes) hned po jejím založení (platba pak strhává
   shop_orders.total). Dárkový poukaz se uplatní celý. Firma: set_shop_order_company.
   Rozhraní pro js/checkout.js: MGCheckoutExtras.totals(zboží, doprava, překreslit) → {discount,total},
   .check() → text chyby před založením objednávky, .apply(orderId) → {error[,drop]} | {free,url} | {},
   .discount() pro js/card-rounding.js. */
(function () {
  'use strict';
  var C = window.MG_CHECKOUT_X || {}, T = C.T || {};
  if (!C.codes && !C.company) return;
  var codes = [], quote = null, quoteBase = -1, base = 0, seq = 0, timer = 0, busy = false;
  var redraw = null, applied = {}, coApplied = {}, btnLabel = null;
  var $ = function (s) { return document.querySelector(s); };
  function money(n) { return Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' Kč'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function rpc(fn, args) {
    if (!window.sb || typeof window.sb.rpc !== 'function') return Promise.reject(new Error('init'));
    return Promise.resolve(window.sb.rpc(fn, args)).then(function (r) {
      if (r && r.error) throw new Error(r.error.message || 'rpc');
      return (r && r.data) || {};
    });
  }
  /* Text k odmítnutému kódu: přeložený podle kódu chyby, jinak hláška serveru (jen česky), jinak obecný. */
  function codeErr(o) {
    var b = (o && o.invalid && o.invalid[0]) || o || {}, e = b.error;
    if (o && o.error === 'below_minimum') return T.belowMin;
    if (o && o.error === 'codes_not_available') return T.off;
    if (e === 'min_order') return String(T.min || '').replace('{min}', money(b.min));
    if (e === 'multiple_percent') return T.pct;
    if (e === 'not_applicable') return T.moto;
    if (e === 'voucher_in_use') return T.inUse;
    if (e === 'slevomat_not_allowed') return T.slevomat;
    if (e === 'rate_limited') return T.rate;
    if (e === 'code_invalid') return T.bad;
    return (C.cs && (b.message || (o && o.message))) || T.bad;
  }
  function lines() { return (quote && quoteBase === base && quote.discount_codes) || []; }
  function discount() { return codes.length && quote && quoteBase === base ? Math.min(Number(quote.discount) || 0, base) : 0; }
  function say(text, bad) {
    var m = $('[data-cx-msg]');
    if (m) m.innerHTML = text ? '<span style="color:' + (bad ? '#c00' : '#4a6b5a') + '">' + esc(text) + '</span>' : '';
  }
  function render() {
    var box = $('[data-cx-chips]'), ls = lines(), rest = [];
    if (box) box.innerHTML = codes.map(function (c) {
      var d = ls.filter(function (x) { return String(x.code).toUpperCase() === c; })[0];
      if (d && d.kind === 'voucher' && Number(d.value) > Number(d.amount)) {
        rest.push(String(T.rest || '').replace('{code}', c).replace('{rest}', money(Number(d.value) - Number(d.amount))));
      }
      return '<div style="display:inline-flex;align-items:center;gap:.4rem;background:#dcfce7;padding:.3rem .7rem;border-radius:20px;margin:0 .5rem .5rem 0;font-size:.85rem"><strong>'
        + esc(c) + '</strong>' + (d ? ' −' + esc(money(d.amount)) : '')
        + ' <span role="button" tabindex="0" style="cursor:pointer;color:#c00" data-cx-del="' + esc(c) + '" aria-label="' + esc(T.remove) + '">✕</span></div>';
    }).join('');
    var w = $('[data-cx-rest]');
    if (w) { w.textContent = rest.join(' '); w.hidden = !rest.length; }
    if (redraw) redraw();
  }
  /* Náhled slevy ze serveru. tryCode = právě zadávaný kód (přidá se, jen když ho server přijme). */
  function requote(tryCode) {
    var list = codes.concat(tryCode ? [tryCode] : []), n = ++seq, b = base;
    clearTimeout(timer);
    if (!list.length) { quote = null; busy = false; render(); return; }
    busy = true;
    if (tryCode) say(T.wait);
    timer = setTimeout(function () {
      rpc('quote_shop_discount', { p_base: b, p_codes: list }).then(function (o) {
        if (n !== seq) return;
        busy = false;
        if (o.error === 'codes_not_available') { codes = []; quote = null; say(T.off, true); return render(); }
        var bad = (o.invalid || []).map(function (x) { return String(x.code || '').toUpperCase(); });
        if (bad.length) {                       /* odmítnuté kódy pryč, zbytek přepočítat */
          codes = codes.filter(function (c) { return bad.indexOf(c) < 0; });
          say(codeErr(o), true);
          return requote(tryCode && bad.indexOf(tryCode) < 0 ? tryCode : '');
        }
        if (o.error === 'below_minimum') {       /* po slevě by zbylo 0–15 Kč: poslední kód se nepřijme */
          if (!tryCode) codes.pop();
          say(T.belowMin, true);
          return requote('');
        }
        if (tryCode) { codes.push(tryCode); say(''); }
        quote = o; quoteBase = b;
        render();
      }).catch(function () {
        if (n !== seq) return;
        busy = false; quote = null;
        if (tryCode) say(T.quoteErr || T.bad, true);
        render();
      });
    }, tryCode ? 0 : 250);
  }
  function add() {
    var inp = $('#co-code'), c = String((inp && inp.value) || '').trim().toUpperCase();
    if (!c) return say(T.enter, true);
    if (codes.indexOf(c) >= 0) return say(T.dup, true);
    inp.value = '';
    requote(c);
  }
  function del(c) { codes = codes.filter(function (x) { return x !== c; }); say(''); requote(''); }

  function company() {
    var on = $('#co-company-toggle');
    if (!C.company || !on || !on.checked) return null;
    var v = function (id) { var e = $(id); return e ? String(e.value || '').trim() : ''; };
    return { name: v('#co-company-name'), ico: v('#co-company-ico'), dic: v('#co-company-dic') };
  }

  window.MGCheckoutExtras = {
    discount: discount,
    /* volá překreslení součtů v checkout.js; při změně základu (doprava) si vyžádá nový náhled */
    totals: function (subtotal, shipping, cb) {
      if (cb) redraw = cb;
      var b = Math.round(((Number(subtotal) || 0) + (Number(shipping) || 0)) * 100) / 100;
      if (b !== base) { base = b; if (codes.length) requote(''); }
      var d = discount(), total = Math.max(base - d, 0), row = $('[data-checkout-discount-row]'), dd = $('[data-checkout-discount]');
      if (row) row.hidden = !(d > 0);
      if (dd) dd.textContent = '−' + money(d);
      var free = d > 0 && total === 0, note = $('[data-cx-free]'), btn = $('[data-checkout-submit]');
      if (note) note.hidden = !free;
      if (btn && !btn.disabled) {
        if (btnLabel === null) btnLabel = btn.textContent;
        btn.textContent = free ? (T.freeBtn || btnLabel) : btnLabel;
      }
      return { discount: d, total: total };
    },
    check: function () {
      if (busy) return T.busy;
      var co = company();
      if (co && !co.name && !co.ico) return T.coErr;
      return null;
    },
    apply: function (orderId) {
      var co = company(), list = codes.slice();
      var step = Promise.resolve(null);
      if (co || coApplied[orderId]) {
        step = rpc('set_shop_order_company', { p_order_id: orderId, p_company_name: co ? co.name || null : null,
          p_ico: co ? co.ico || null : null, p_dic: co ? co.dic || null : null }).then(function (o) {
          if (o.success) { coApplied[orderId] = !!co; return null; }
          if (o.error === 'bad_ico') return { error: T.coErrIco };
          if (o.error === 'bad_dic') return { error: T.coErrDic };
          return { error: T.coErrSave, drop: o.error === 'wrong_status' || o.error === 'not_found' };
        }, function () { return { error: T.coErrSave }; });
      }
      return step.then(function (res) {
        if (res || (!list.length && !applied[orderId])) return res || {};
        return rpc('set_shop_order_codes', { p_order_id: orderId, p_codes: list }).then(function (o) {
          if (o.success) {
            applied[orderId] = list.length > 0;
            if (o.auto_confirmed) return { free: true, url: location.origin + '/potvrzeni?order_id=' + encodeURIComponent(orderId) };
            return {};
          }
          if (o.error === 'codes_not_available') { codes = []; quote = null; render(); say(T.off, true); return { error: T.off }; }
          if (o.error === 'bad_code' || o.error === 'below_minimum') {
            var bad = (o.invalid || (o.code ? [{ code: o.code }] : [])).map(function (x) { return String(x.code || '').toUpperCase(); });
            if (o.error === 'below_minimum' && !bad.length) bad = codes.slice(-1);
            codes = codes.filter(function (c) { return bad.indexOf(c) < 0; });
            var txt = codeErr(o);
            requote(''); say(txt, true);
            return { error: txt };
          }
          return { error: T.generic, drop: true };       /* objednávka už nečeká na platbu / nepatří nám */
        }, function () { return { error: T.generic }; });
      });
    }
  };

  function init() {
    var ap = $('[data-cx-apply]'), inp = $('#co-code'), chips = $('[data-cx-chips]'), on = $('#co-company-toggle');
    if (ap) ap.addEventListener('click', add);
    if (inp) inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); add(); } });
    if (chips) {
      var onDel = function (ev) {
        var t = ev.target && ev.target.closest ? ev.target.closest('[data-cx-del]') : null;
        if (!t || (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ')) return;
        ev.preventDefault(); del(t.getAttribute('data-cx-del'));
      };
      chips.addEventListener('click', onDel);
      chips.addEventListener('keydown', onDel);
    }
    if (on) on.addEventListener('change', function () {
      var f = $('#co-company-fields');
      if (f) f.hidden = !on.checked;
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
