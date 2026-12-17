/* MotoGo24 Předplatné — náhled smlouvy (/podminky-predplatneho): smlouva je vždy na jméno zákazníka. Přihlášenému
   doplní do náhledu jeho údaje z účtu (jméno, datum narození, adresa, e-mail, telefon) ve stejném tvaru, v jakém je
   server propíše do smlouvy (edge _shared/subscription/contract.ts). Nepřihlášený vidí „doplníme při uzavření“. */
(function (w, d) {
  var S = w.MGSub, els = d.querySelectorAll('[data-sub-me]');
  if (!S || !els.length) return;
  function czDate(iso) {
    var p = String(iso || '').slice(0, 10).split('-');
    return p.length === 3 ? (+p[2]) + '. ' + (+p[1]) + '. ' + p[0] : '';
  }
  S.session().then(function (ses) {
    if (!ses || !ses.user || !w.sb) return;
    return w.sb.from('profiles').select('full_name, date_of_birth, street, city, zip, country, email, phone').eq('id', ses.user.id).maybeSingle()
      .then(function (r) {
        var p = (r && r.data) || {};
        var v = {
          customer_name: p.full_name, customer_birth_date: czDate(p.date_of_birth), customer_email: p.email || ses.user.email,
          customer_phone: p.phone, customer_address: [p.street, p.city, p.zip, p.country].filter(Boolean).join(', ')
        };
        els.forEach(function (el) { var k = el.getAttribute('data-sub-me'); if (v[k]) el.textContent = v[k]; });
        var n = d.querySelector('[data-sub-me-note]'), txt = S.t('id_preview_mine', { plan: n ? n.getAttribute('data-plan') : '' });
        if (n && txt !== 'id_preview_mine') n.textContent = txt;
      }, function () {});
  });
})(window, document);
