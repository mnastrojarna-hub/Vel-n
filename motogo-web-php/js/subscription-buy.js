/* MotoGo24 Předplatné — koupě (/predplatne/koupit). Tarif → přihlášení / registrace → 18+ → předsmluvní
   informace → smluvní strana (jméno, adresa, telefon — js/subscription-identity.js) → souhlasy → „Objednat a zaplatit“ → edge subscription-checkout (karta: Stripe; ročně i převod / QR
   a kryptoměna). Částky a ceny vrací server (nabídka get_subscription_offer, objednávka, Stripe). */
(function (w, d) {
  var S = w.MGSub, root = d.getElementById('sub-buy');
  if (!S || !root) return;
  var esc = S.esc, st = { plan: root.getAttribute('data-plan'), billing: root.getAttribute('data-billing') || 'monthly' };

  function plan() { return (st.offer.plans || []).filter(function (p) { return p.code === st.plan; })[0] || st.offer.plans[0]; }
  function endDate(months) {
    var t = new Date(); t.setMonth(t.getMonth() + months); t.setDate(t.getDate() - 1);
    return S.date(S.iso(t));
  }
  function plansHtml() {
    return '<fieldset class="sub-card"><legend>' + esc(S.t('buy_plan')) + '</legend><div class="sub-choice">' +
      st.offer.plans.map(function (p) {
        var dis = p.sold_out ? ' disabled' : '';
        return '<label class="sub-opt"><input type="radio" name="sub-plan" value="' + esc(p.code) + '"' + (p.code === st.plan ? ' checked' : '') + dis + '>' +
          '<span><strong>' + esc(S.planName(p)) + '</strong><small>' + esc(S.money(p.monthly_price)) + ' ' + esc(S.t('per_month')) +
          (p.sold_out ? ' · ' + esc(S.t('sold_out')) : '') + '</small></span></label>';
      }).join('') + '</div><div class="sub-choice">' +
      ['monthly', 'annual'].map(function (b) {
        return '<label class="sub-opt"><input type="radio" name="sub-bill" value="' + b + '"' + (b === st.billing ? ' checked' : '') + '><span><strong>' +
          esc(S.t('bill_' + b, { pct: st.offer.annual_discount_pct })) + '</strong></span></label>';
      }).join('') + '</div></fieldset>';
  }
  function infoHtml() {
    var p = plan(), o = st.offer, m = o.period_months || 12, wd = o.withdrawal_days || 14, an = st.billing === 'annual';
    var li = [
      S.t('pc_plan', { plan: S.planName(p), days: S.days(p.max_rental_days), pause: S.days(p.pause_days), future: p.max_future_bookings, future_l: S.upcoming(p.max_future_bookings),
        branches: S.t(p.staffed_branches ? 'br_all' : 'br_self'), km: S.money(p.delivery_km_rate) }),
      an ? S.t('pc_price_annual', { price: S.money(p.annual_price), months: m, pct: o.annual_discount_pct, saving: S.money(p.annual_saving) })
        : S.t('pc_price_monthly', { price: S.money(p.monthly_price), months: m, total: S.money(p.monthly_total) }),
      S.t('pc_period', { months: m, end: endDate(m) }),
      S.t(an ? 'pc_renew_annual' : 'pc_renew_card'),
      S.t('pc_commit', { months: m }),
      S.t('pc_withdraw', { withdraw: wd })
    ];
    var href = root.getAttribute('data-contract') === '1'
      ? '/podminky-predplatneho?tarif=' + encodeURIComponent(p.code) + '&platba=' + st.billing : '/dokumenty/obchodni-podminky';
    return '<section class="sub-card"><h2>' + esc(S.t('pc_title')) + '</h2><ul class="sub-pc">' +
      li.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      '<p><a href="' + href + '" target="_blank" rel="noopener">' + esc(S.t('pc_contract')) + '</a></p></section>';
  }
  function formHtml() {
    var p = plan(), o = st.offer, wd = o.withdrawal_days || 14, an = st.billing === 'annual';
    var dob = st.needDob && !S.identity ? '<label class="sub-field"><span>' + esc(S.t('buy_dob')) + '</span><input type="date" name="dob" required></label>' : '';
    return '<section class="sub-card"><h2>' + esc(S.t('buy_consents')) + '</h2>' + dob +
      '<label class="sub-check"><input type="checkbox" name="c_contract"> <span>' + esc(S.t('c_contract')) + '</span></label>' +
      '<label class="sub-check"><input type="checkbox" name="c_early"> <span>' + esc(S.t('c_early', { withdraw: wd })) + '</span></label>' +
      '<p class="sub-note">' + esc(S.t('c_early_note', { first: wd + 1 })) + '</p>' +
      (an ? '' : '<label class="sub-check"><input type="checkbox" name="c_card"> <span>' + esc(S.t('c_card', { price: S.money(p.monthly_price), months: o.period_months || 12 })) + '</span></label>') +
      '<h3>' + esc(S.t('pay_title')) + '</h3>' + (an ? '<div data-paywrap></div>' : '<p class="sub-note">' + esc(S.t('pay_monthly_card')) + '</p>') +
      '<p class="sub-err" data-err hidden></p>' +
      /* slevový kód / poukaz (js/subscription-discount.js) — pole jen když ho server umí; částky pak počítá server */
      (S.dc ? S.dc.html(o) : '<p class="sub-total">' + esc(S.t('buy_total', { price: S.money(an ? p.annual_price : p.monthly_price) })) + '</p>') +
      '<button type="button" class="btn btngreen" data-submit>' + esc(S.t('buy_submit')) + '</button></section>';
  }
  function render() {
    S.payHide();
    var keep = {}; // rozepsané údaje smluvní strany přežijí změnu tarifu / platby
    root.querySelectorAll('[data-sub-identity] input,[data-sub-co] input').forEach(function (i) { keep[i.name] = i.type === 'checkbox' ? i.checked : i.value; });
    root.innerHTML = S.userBar(st.ses) + plansHtml() + infoHtml() + (S.identity ? S.identity.html(st.prof, st.ses, st.needDob) : '') +
      (S.co ? S.co.html(st.offer) : '') + formHtml(); /* firma na dokladech (js/subscription-company.js) */
    root.querySelectorAll('[data-sub-identity] input,[data-sub-co] input').forEach(function (i) {
      if (keep[i.name] == null) return; if (i.type === 'checkbox') i.checked = keep[i.name]; else i.value = keep[i.name];
    });
    if (S.co) { var cb = root.querySelector('[name="co_on"]'), cf = root.querySelector('[data-co-fields]'); if (cb && cf) cf.hidden = !cb.checked; S.co.mount(root); }
    var pw = root.querySelector('[data-paywrap]');
    if (pw) S.payBox(pw);
    root.querySelectorAll('input[name="sub-plan"],input[name="sub-bill"]').forEach(function (i) {
      i.addEventListener('change', function () {
        if (i.name === 'sub-plan') st.plan = i.value; else st.billing = i.value;
        render();
      });
    });
    root.querySelector('[data-submit]').addEventListener('click', submit);
    if (S.dc) S.dc.mount(root, { plan: plan, billing: function () { return st.billing; }, method: function () { return st.billing === 'annual' ? S.payPicked().method : 'card'; } });
    if (S.aiPrefill) try { S.aiPrefill(root); } catch (e) {} /* údaje z AI chatu (js/ai-prefill.js) */
  }
  /* jiný způsob platby (karta má nejnižší částku 15 Kč, převod ne) → sleva se přepočítá */
  root.addEventListener('change', function (ev) { if (S.dc && ev.target.closest && ev.target.closest('[data-sub-pay]')) S.dc.requote(); });
  function fail(text) {
    var e = root.querySelector('[data-err]');
    if (e) { e.textContent = text; e.hidden = false; try { e.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (x) {} }
  }
  function submit(ev) {
    var btn = ev.currentTarget, q = function (n) { return root.querySelector('[name="' + n + '"]'); }, an = st.billing === 'annual';
    var err = root.querySelector('[data-err]'); if (err) err.hidden = true;
    // smlouva je na jméno zákazníka: jméno, adresa, telefon a datum narození musí být vyplněné (jako u rezervace motorky)
    var idr = S.identity ? S.identity.read(root, st.prof) : { patch: {} };
    if (idr.error) return fail(idr.error);
    var co = S.co ? S.co.read(root) : { skip: true }, coErr = '';
    if (co.error) return fail(co.error);
    if (!q('c_contract').checked) return fail(S.t('buy_err_contract'));
    if (!an && !(q('c_card') && q('c_card').checked)) return fail(S.t('buy_err_card'));
    if (S.dc && !S.dc.ready()) return fail(S.t('dc_wait'));
    var codes = S.dc ? S.dc.list() : [];
    var patch = idr.patch;
    if (st.needDob) {
      var v = q('dob') && q('dob').value;
      if (!v) return fail(S.t('buy_err_dob'));
      if (age(v) < 18) return fail(S.t('e_underage'));
      patch.date_of_birth = v;
    }
    var pre = S.identity ? S.identity.save(st.ses.user.id, patch)
      : (st.needDob ? w.sb.from('profiles').update({ date_of_birth: patch.date_of_birth }).eq('id', st.ses.user.id).then(function (r) { return !(r && r.error); }, function () { return false; }) : Promise.resolve(true));
    if (S.co) pre = pre.then(function (ok) {
      if (!ok) return false;
      return S.co.save(co).then(function (r) { if (r !== true) { coErr = r; return false; } return true; });
    });
    var pick = an ? S.payPicked() : { method: 'card', asset: '' };
    if (btn.disabled) return; // dvojklik
    S._paying = false;
    S.busy(btn, true, S.t('working'));
    pre.then(function (ok) {
      if (!ok) { S.busy(btn, false); return fail(coErr || S.msg({})); }
      st.prof = Object.assign({}, st.prof || {}, patch);
      if (patch.date_of_birth) st.needDob = false;
      return S.edge('subscription-checkout', {
        action: 'buy', plan: st.plan, billing: st.billing, pay_method: pick.method, asset: pick.asset || undefined, source: 'web', locale: S.cfg.lang || 'cs',
        codes: codes.length ? codes : undefined,
        consents: { contract: true, terms: true, early_start: !!q('c_early').checked, monthly_card: !an },
        origin: w.location.origin, success_url: w.location.origin + '/moje-predplatne?vitejte=1', cancel_url: w.location.href
      }).then(function (x) {
        /* sleva pokryla celou roční cenu → předplatné běží hned, nic se neplatí */
        if (x && x.success && x.free) { w.location.href = '/moje-predplatne?vitejte=1'; return; }
        if (S.payDone(x, pick, btn)) return;
        if (x && x.success && (x.subscription_id || x.paid)) { w.location.href = '/moje-predplatne?vitejte=1'; return; }
        S.busy(btn, false);
        var c = S.code(x);
        if (c === 'auth_required') return S.refusalDialog(x, 'manage');
        if (S.dc && S.dc.refuse(x)) return;
        if (pick.method === 'crypto' && w.MGCryptoPay && w.MGCryptoPay.isUnavailable(x)) { w.MGCryptoPay.pickCard('sub-pay', d); return fail(w.MGCryptoPay.errText(x)); }
        if (c === 'method_unavailable' && w.MGBankQR) w.MGBankQR.pickCard('sub-pay', d);
        fail(S.T['e_' + c] != null ? S.msg(x) : S.payErr(x));
      });
    });
  }
  function age(iso) {
    var b = new Date(iso), n = new Date(), a = n.getFullYear() - b.getFullYear();
    if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
    return a;
  }

  S.offer().then(function (o) {
    st.offer = o;
    if (!o || !o.plans || !o.plans.length) { root.innerHTML = '<p class="sub-err">' + esc(S.t('e_unavailable')) + '</p>'; return; }
    if (!plan() || st.plan !== plan().code) st.plan = plan().code;
    var authEl = root;
    return S.auth(authEl, { signup: true, intro: '<p class="sub-note">' + esc(S.t('buy_need_account')) + '</p>' }).then(function (ses) {
      st.ses = ses;
      return Promise.all([S.offer(true), S.mine(true), S.identity ? S.identity.load(ses.user.id) :
        w.sb.from('profiles').select('date_of_birth').eq('id', ses.user.id).maybeSingle().then(function (r) { return r && r.data; }, function () { return null; }),
        S.co ? S.co.load() : null]);
    }).then(function (r) {
      st.offer = r[0] || st.offer;
      var mine = r[1], prof = r[2];
      st.prof = prof || {};
      if (!st.offer.sales_open) {
        root.innerHTML = S.userBar(st.ses) + '<div class="sub-card"><p>' + esc(S.t('buy_closed')) + '</p><p><a class="btn btngreen-small" href="/moje-predplatne">' +
          esc(S.t('b_manage')) + '</a></p></div>';
        return;
      }
      if (mine && mine.has_subscription && mine.status !== 'pending') {
        root.innerHTML = S.userBar(st.ses) + '<div class="sub-card"><p>' + esc(S.t('buy_already', { plan: mine.plan_name })) + '</p><p><a class="btn btngreen-small" href="/moje-predplatne">' +
          esc(S.t('b_manage')) + '</a></p></div>';
        return;
      }
      st.needDob = !(prof && prof.date_of_birth);
      if (prof && prof.date_of_birth && age(prof.date_of_birth) < 18) {
        root.innerHTML = S.userBar(st.ses) + '<div class="sub-card"><p class="sub-err">' + esc(S.t('e_underage')) + '</p></div>';
        return;
      }
      render();
      if (mine && mine.status === 'pending') {
        root.insertAdjacentHTML('afterbegin', '<p class="sub-note" data-pending-note>' + esc(S.t('buy_pending_note')) + ' ' + (S.cancelPendingHtml ? S.cancelPendingHtml(mine) : '') + '</p>');
        /* zrušená nezaplacená objednávka → zákazník zůstává u výběru tarifu na této stránce */
        if (S.cancelPendingBind) S.cancelPendingBind(root, mine, function () {
          var n = root.querySelector('[data-pending-note]');
          if (n) { n.className = 'sub-ok'; n.setAttribute('role', 'status'); n.textContent = S.t('cp_done'); try { n.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {} }
        });
      }
    });
  });
})(window, document);
