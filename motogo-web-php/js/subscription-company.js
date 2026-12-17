/* MotoGo24 Předplatné — fakturace na firmu při koupi (/predplatne/koupit). Sjednocení plateb 2026-12-18.
   Pole se ukáže jen když ho server ohlásí (get_subscription_offer → company_invoice; SQL 20261219f + přepínač
   checkout_parity_web). Smlouva zůstává na jméno zákazníka, firma jde jen na doklady: údaje se uloží k účtu
   (RPC set_my_billing_company → profiles) a generate-invoice je odtud bere. Odškrtnutí u uložené firmy = smazat
   (p_clear), další doklady pak na jméno. Načítá se PŘED subscription-buy.js; bez tohoto souboru koupě funguje jako dřív. */
(function (w) {
  var S = w.MGSub;
  if (!S) return;
  var esc = S.esc;
  var t = function (k) { var v = S.t(k); return v === k ? '' : v; };
  var F = [['company_name', 'co_name', 'organization'], ['ico', 'co_ico', 'off'], ['dic', 'co_dic', 'off'], ['company_address', 'co_address', 'street-address']];
  var cur = null; // uložené údaje (get_my_billing_company)

  function on(o) { var c = o && o.company_invoice; return c === true || !!(c && c.enabled === true); }
  function clean(v) { return String(v || '').replace(/\s+/g, ''); }

  S.co = {
    on: on,
    load: function () {
      if (!w.sb || !w.sb.rpc) return Promise.resolve(null);
      return w.sb.rpc('get_my_billing_company').then(function (r) {
        cur = r && !r.error && r.data && r.data.success ? r.data : null; return cur;
      }, function () { cur = null; return null; });
    },
    html: function (o) {
      if (!on(o)) return '';
      var has = !!(cur && cur.has_company);
      return '<section class="sub-card" data-sub-co><h2>' + esc(t('co_title')) + '</h2>' +
        '<label class="sub-check"><input type="checkbox" name="co_on"' + (has ? ' checked' : '') + '> <span>' + esc(t('co_toggle')) + '</span></label>' +
        '<div data-co-fields' + (has ? '' : ' hidden') + '><p class="sub-note">' + esc(t('co_note')) + '</p>' +
        F.map(function (f) {
          return '<label class="sub-field"><span>' + esc(t(f[1])) + '</span><input type="text" name="co_' + f[0] + '" autocomplete="' + f[2] +
            '" value="' + esc((cur && cur[f[0]]) || '') + '"></label>';
        }).join('') + '</div></section>';
    },
    mount: function (root) {
      var cb = root.querySelector('[name="co_on"]'), box = root.querySelector('[data-co-fields]');
      if (cb && box) cb.addEventListener('change', function () { box.hidden = !cb.checked; });
    },
    /* {skip} nic se nemění | {clear} smazat uloženou firmu | {data} uložit | {error} text chyby */
    read: function (root) {
      var cb = root.querySelector('[name="co_on"]');
      if (!cb) return { skip: true };
      if (!cb.checked) return cur && cur.has_company ? { clear: true } : { skip: true };
      var v = function (n) { var i = root.querySelector('[name="co_' + n + '"]'); return i ? String(i.value || '').trim() : ''; };
      var d = { company_name: v('company_name'), ico: clean(v('ico')), dic: clean(v('dic')).toUpperCase(), company_address: v('company_address') };
      if (!d.company_name && !d.ico) return { error: t('co_err_fill') };
      if (d.ico && !/^[0-9A-Za-z-]{4,16}$/.test(d.ico)) return { error: t('co_err_ico') };
      if (d.dic && !/^[A-Z0-9-]{4,20}$/.test(d.dic)) return { error: t('co_err_dic') };
      return { data: d };
    },
    /* Promise<true | text chyby>; server prázdnou hodnotou údaj nepřepíše → smazané pole = nejdřív p_clear */
    save: function (r) {
      if (!r || r.skip) return Promise.resolve(true);
      var call = function (args) { return w.sb.rpc('set_my_billing_company', args).then(function (x) { return !!(x && !x.error && x.data && x.data.success); }, function () { return false; }); };
      if (r.clear) return call({ p_clear: true }).then(function (ok) { return ok || t('co_err_save'); });
      var d = r.data, lost = cur && cur.has_company && F.some(function (f) { return cur[f[0]] && !d[f[0]]; });
      var first = lost ? call({ p_clear: true }) : Promise.resolve(true);
      return first.then(function (ok) {
        if (!ok) return t('co_err_save');
        return call({ p_company_name: d.company_name || null, p_ico: d.ico || null, p_dic: d.dic || null, p_company_address: d.company_address || null })
          .then(function (ok2) { return ok2 || t('co_err_save'); });
      });
    }
  };
})(window);
