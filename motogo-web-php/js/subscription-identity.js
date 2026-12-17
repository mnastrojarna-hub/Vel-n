/* MotoGo24 Předplatné — smluvní strana při koupi (/predplatne/koupit). Smlouva o předplatném je vždy na jméno zákazníka,
   stejně jako smlouva o výpůjčce: před potvrzením musí být vyplněné jméno, adresa, telefon a datum narození (stejné
   povinné údaje jako u rezervace motorky). Údaje se uloží k účtu (profiles) a server je propíše do smlouvy při uzavření
   (edge _shared/subscription/contract.ts). Načítá se PŘED subscription-buy.js; bez tohoto souboru koupě funguje jako dřív. */
(function (w) {
  var S = w.MGSub;
  if (!S) return;
  var esc = S.esc;
  var COLS = 'full_name, date_of_birth, phone, street, city, zip, country, email';
  var F = [['full_name', 'id_name', 'text', 'name'], ['phone', 'id_phone', 'tel', 'tel'], ['street', 'id_street', 'text', 'street-address'],
    ['city', 'id_city', 'text', 'address-level2'], ['zip', 'id_zip', 'text', 'postal-code'], ['country', 'id_country', 'text', 'country-name']];
  var t = function (k, p) { var v = S.t(k, p); return v === k ? '' : v; };

  function czDate(iso) {
    var p = String(iso || '').slice(0, 10).split('-');
    return p.length === 3 ? (+p[2]) + '. ' + (+p[1]) + '. ' + p[0] : '';
  }
  function ok(k, v) {
    v = String(v || '').trim();
    if (k === 'full_name') return v.length >= 3 && /[^\s\d]/.test(v);
    if (k === 'street') return v.length >= 3;
    if (k === 'city' || k === 'country') return v.length >= 2;
    if (k === 'phone') return (v.match(/\d/g) || []).length >= 9;
    return v.length > 0;
  }

  S.identity = {
    load: function (uid) {
      return w.sb.from('profiles').select(COLS).eq('id', uid).maybeSingle().then(function (r) { return r && r.data; }, function () { return null; });
    },
    /* Karta „Smluvní strana“ — předvyplněná z účtu, upravitelná (jako formulář rezervace); datum narození jen když chybí. */
    html: function (prof, ses, needDob) {
      var p = prof || {};
      var mail = p.email || (ses && ses.user && ses.user.email) || '';
      return '<section class="sub-card" data-sub-identity><h2>' + esc(t('id_title')) + '</h2><p class="sub-note">' + esc(t('id_help')) + '</p>' +
        F.map(function (f) {
          var val = p[f[0]] || (f[0] === 'country' ? t('id_country_default') : '');
          return '<label class="sub-field"><span>' + esc(t(f[1])) + '</span><input type="' + f[2] + '" name="id_' + f[0] + '" value="' + esc(val) +
            '" autocomplete="' + f[3] + '" required></label>';
        }).join('') +
        (needDob ? '<label class="sub-field"><span>' + esc(S.t('buy_dob')) + '</span><input type="date" name="dob" required></label>'
          : '<p class="sub-note">' + esc(t('id_dob')) + ': ' + esc(czDate(p.date_of_birth)) + '</p>') +
        '<p class="sub-note">' + esc(t('id_email')) + ': ' + esc(mail) + '</p></section>';
    },
    /* Ověří vyplnění; vrací { error } nebo { patch } (jen změněné údaje k uložení). */
    read: function (root, prof) {
      var p = prof || {}, patch = {}, bad = [];
      F.forEach(function (f) {
        var i = root.querySelector('[name="id_' + f[0] + '"]');
        if (!i) return;
        var v = String(i.value || '').trim();
        if (!ok(f[0], v)) { bad.push(t(f[1])); return; }
        if (v !== String(p[f[0]] || '')) patch[f[0]] = v;
      });
      return bad.length ? { error: t('id_err', { fields: bad.join(', ') }) } : { patch: patch };
    },
    save: function (uid, patch) {
      if (!patch || !Object.keys(patch).length) return Promise.resolve(true);
      return w.sb.from('profiles').update(patch).eq('id', uid).then(function (r) { return !(r && r.error); }, function () { return false; });
    }
  };
})(window);
