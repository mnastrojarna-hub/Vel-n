/* MotoGo24 Předplatné — náhled smlouvy (/podminky-predplatneho): smlouva je vždy na jméno zákazníka. Přihlášenému
   doplní do náhledu jeho údaje z účtu (jméno, datum narození, adresa, e-mail, telefon, doklad totožnosti a řidičský
   průkaz — stejné údaje jako nájemní smlouva) ve stejném tvaru, v jakém je
   server propíše do smlouvy (edge _shared/subscription/contract.ts). Nepřihlášený vidí „doplníme při uzavření“. */
(function (w, d) {
  var S = w.MGSub, els = d.querySelectorAll('[data-sub-me]');
  if (!S || !els.length) return;
  function czDate(iso) {
    var p = String(iso || '').slice(0, 10).split('-');
    return p.length === 3 ? (+p[2]) + '. ' + (+p[1]) + '. ' + p[0] : '';
  }
  function dayOr(v) { return czDate(v) || String(v || '').trim(); }
  S.session().then(function (ses) {
    if (!ses || !ses.user || !w.sb) return;
    return w.sb.from('profiles').select('full_name, date_of_birth, street, city, zip, country, email, phone, id_number, license_number, license_expiry, license_group, id_verified_until, passport_verified_until').eq('id', ses.user.id).maybeSingle()
      .then(function (r) {
        var p = (r && r.data) || {};
        var v = {
          customer_name: p.full_name, customer_birth_date: czDate(p.date_of_birth), customer_email: p.email || ses.user.email,
          customer_phone: p.phone, customer_address: [p.street, p.city, p.zip, p.country].filter(Boolean).join(', '),
          customer_dob: czDate(p.date_of_birth), customer_id_number: p.id_number,
          customer_id_expiry: czDate(p.id_verified_until || p.passport_verified_until), customer_license: p.license_number,
          customer_license_expiry: dayOr(p.license_expiry),
          customer_license_group: Array.isArray(p.license_group) ? p.license_group.join(', ') : p.license_group
        };
        els.forEach(function (el) { var k = el.getAttribute('data-sub-me'); if (v[k]) el.textContent = v[k]; });
        var n = d.querySelector('[data-sub-me-note]'), txt = S.t('id_preview_mine', { plan: n ? n.getAttribute('data-plan') : '' });
        if (n && txt !== 'id_preview_mine') n.textContent = txt;
      }, function () {});
  });
})(window, document);
