/* MotoGo24 Předplatné — akce ve správě předplatného (P3 §1.5): začít čerpat hned, vyšší tarif, tarif pro další
   období, automatické obnovení, karta (Stripe portál), dlužné částky, další rok převodem / kryptem, přechod na
   měsíční platbu (subscription-manage-more.js), odstoupení do 14 dnů. Rozhoduje a počítá server (RPC předplatného,
   edge subscription-checkout); každé „nejde“ = důvod + další krok (S.refusalHtml). Platební panel je inline (blok
   [data-sub-pay] se přesouvá). Jednorázové platby (dluh, zbývající cena, další rok, vyšší tarif) jdou kartou,
   převodem / QR i kryptoměnou (P13 A5) — S.payOnce; starší server u předplatného na kartě = jen karta jako dosud. */
(function (w, d) {
  var S = w.MGSub;
  if (!S) return;
  var esc = S.esc;

  function card(id, title, text, body) {
    return '<section class="sub-card sub-act" id="' + id + '"><h2>' + esc(title) + '</h2>' + (text ? '<p>' + esc(text) + '</p>' : '') + body +
      '<div data-panel></div></section>';
  }
  function btn(act, label, cls) { return '<button type="button" class="btn ' + (cls || 'btngreen-small') + '" data-a="' + act + '">' + esc(label) + '</button>'; }
  function planOpts(list, sel) {
    return list.map(function (p) { return '<option value="' + esc(p.code) + '"' + (p.code === sel ? ' selected' : '') + '>' + esc(S.planName(p)) + ' · ' + esc(S.money(p.monthly_price)) + ' ' + esc(S.t('per_month')) + '</option>'; }).join('');
  }
  function nextPrice(m, offer) {
    var pm = Number(m.next_price_monthly || m.monthly_price) || 0, months = (offer && offer.period_months) || 12, pct = Number(offer && offer.annual_discount_pct) || 0;
    return (m.next_billing || m.billing) === 'annual' ? Math.round(pm * months * (1 - pct / 100)) : pm;
  }

  S.mgActionsHtml = function (m, offer) {
    var plans = (offer && offer.plans) || [], h = '', act = m.status === 'active', rn = m.renewal || {};
    if (m.can_start_now) h += card('sub-start', S.t('a_start_title'), S.t('a_start_text', { date: S.date(m.usable_from) }), btn('startnow', S.t('b_startnow')));
    var up = plans.filter(function (p) { return Number(p.monthly_price) > Number(m.monthly_price); });
    if (m.can_upgrade && up.length) {
      h += card('sub-upgrade', S.t('a_up_title'), S.t('a_up_text'), '<label class="sub-field"><span>' + esc(S.t('a_plan')) + '</span><select data-f="up">' + planOpts(up) + '</select></label>' + btn('upquote', S.t('b_up_quote')));
    }
    if (m.can_change_next_plan && plans.length) {
      h += card('sub-next', S.t('a_next_title'), S.t('a_next_text', { date: S.date(m.ends_at) }),
        '<label class="sub-field"><span>' + esc(S.t('a_plan')) + '</span><select data-f="np">' + planOpts(plans, m.next_plan_code || m.plan_code) + '</select></label>' +
        '<label class="sub-field"><span>' + esc(S.t('m_billing')) + '</span><select data-f="nb"><option value="monthly"' + ((m.next_billing || m.billing) === 'monthly' ? ' selected' : '') + '>' +
        esc(S.t('bill_monthly')) + '</option><option value="annual"' + ((m.next_billing || m.billing) === 'annual' ? ' selected' : '') + '>' + esc(S.t('bill_annual', { pct: offer.annual_discount_pct })) + '</option></select></label>' +
        btn('nextplan', S.t('b_save')));
    }
    if (act || m.status === 'suspended') {
      var info = '';
      var toCard = m.next_pay_channel === 'card' && m.pay_channel !== 'card', annualNext = (m.next_billing || m.billing) === 'annual';
      if (rn.will_renew && toCard) info = S.t('a_renew_card_monthly', { date: S.date(rn.charge_date || m.ends_at), price: S.money(nextPrice(m, offer)) });
      else if (rn.will_renew && m.pay_channel === 'card') info = S.t(m.billing === 'annual' ? 'a_renew_card_annual' : 'a_renew_card_monthly', { date: S.date(rn.charge_date), price: S.money(nextPrice(m, offer)) });
      else if (rn.will_renew) info = S.t('a_renew_other', { date: S.date(m.ends_at) });
      else if (m.auto_renew && !rn.sales_active) info = S.t('a_renew_closed', { date: S.date(m.ends_at) });
      else info = S.t('a_renew_off', { date: S.date(m.ends_at) });
      var b = btn('renew', S.t(m.auto_renew ? 'b_renew_off' : 'b_renew_on'), m.auto_renew ? 'btndark' : 'btngreen-small');
      if (rn.will_renew && !rn.paid_at && !toCard && !m.admin_suspended && (m.pay_channel !== 'card' || (S.payAny(m) && annualNext))) b += ' ' + btn('payyear', S.t('b_pay_year'));
      if (rn.paid_at) info += ' ' + S.t('a_renew_paid', { date: S.date(rn.paid_at) });
      h += card('sub-renew', S.t('a_renew_title'), S.t('m_auto_renew') + ': ' + S.t(m.auto_renew ? 'yes' : 'no') + '. ' + info, b);
    }
    if (m.pay_channel === 'card' && ['active', 'suspended', 'defaulted'].indexOf(m.status) >= 0) {
      h += card('sub-cardupd', S.t('a_card_title'), S.t('a_card_text'), btn('portal', S.t('b_card')));
    }
    if (m.admin_suspended === true) {
      /* pozastaveno obsluhou: platba ho nerozběhne — žádné tlačítko k platbě, vysvětlení je v přehledu */
    } else if (m.status === 'defaulted' && Number(m.debt_open) > 0) {
      h += card('sub-debt', S.t('a_debt_title'), S.t('a_debt_acc', { price: S.money(m.debt_open) }), btn('payacc', S.t('b_pay_now')));
    } else if (m.overdue_since) {
      h += card('sub-debt', S.t('a_debt_title'), S.t('a_debt_inst', { date: S.date(m.overdue_since), price: S.money(m.debt_open || m.monthly_price) }), btn('paydue', S.t('b_pay_now')));
    }
    if (S.mgMoreHtml) h += S.mgMoreHtml(m, offer);
    var wd = m.withdrawal || {};
    if (wd.can_withdraw) h += card('sub-withdraw', S.t('a_wd_title', { date: S.date(wd.until) }), S.t('a_wd_text'), btn('wdquote', S.t('b_wd_quote'), 'btndark'));
    return h;
  };

  function edgeAct(action, extra, b) {
    S.busy(b, true, S.t('working'));
    return S.edge('subscription-checkout', Object.assign({ action: action, source: 'web', locale: S.cfg.lang || 'cs', origin: w.location.origin,
      return_url: w.location.origin + '/moje-predplatne', success_url: w.location.origin + '/moje-predplatne?vitejte=1', cancel_url: w.location.href }, extra || {}))
      .then(function (x) {
        if (S.payDone(x, null)) return;
        S.busy(b, false);
        if (x && x.success) { S.mgRender(); return; }
        S.payFail(x, b);
      });
  }
  S.mgEdge = edgeAct;
  /* Jednorázová platba: volba způsobu (karta / QR / krypto), nebo rovnou karta u staršího serveru. */
  function oneOff(sec, spec, b, intro) {
    var m = S._mg.m;
    spec.subId = m.id;
    if (!S.payAny(m) && !intro) return S.payOnce(spec, { method: 'card', asset: '' }, b);
    payPanel(sec, S.t(S.payAny(m) ? 'b_continue_pay' : 'b_pay_card'), function (pick, g) { S.payOnce(spec, pick, g); }, !S.payAny(m));
    if (intro) sec.querySelector('[data-panel]').insertAdjacentHTML('afterbegin', '<p>' + esc(intro) + '</p>');
  }
  function payPanel(sec, label, onGo, cardOnly) {
    var p = sec.querySelector('[data-panel]');
    S.payHide();
    p.innerHTML = '';
    if (!cardOnly) S.payBox(p);
    p.insertAdjacentHTML('beforeend', '<div class="sub-btns"><button type="button" class="btn btngreen" data-go>' + esc(label) + '</button>' +
      '<button type="button" class="btn btndark" data-x>' + esc(S.t('b_back')) + '</button></div>');
    p.querySelector('[data-x]').onclick = function (e) { e.stopPropagation(); S.payHide(); p.innerHTML = ''; };
    p.querySelector('[data-go]').onclick = function (e) { e.stopPropagation(); onGo(S.payPicked(), e.currentTarget); };
    try { p.scrollIntoView({ block: 'nearest' }); } catch (e) {}
  }
  S.mgPayPanel = payPanel;
  function bookingsList(list) {
    return '<ul class="sub-blist">' + (list || []).map(function (b) { return '<li>' + esc(S.date(b.start_date)) + ' – ' + esc(S.date(b.end_date)) + '</li>'; }).join('') + '</ul>';
  }
  /* RPC s potvrzením dotčených rezervací (confirm_required + bookings) */
  function confirmRpc(fn, args, title, b) {
    S.busy(b, true, S.t('working'));
    return S.rpc(fn, args).then(function (r) {
      var x = r.data || {};
      S.busy(b, false);
      if (r.ok && x.success) return S.mgRender();
      if (x.error === 'confirm_required') {
        return S.confirm(title, S.t('a_confirm_bookings'), S.t('b_confirm'), bookingsList(x.bookings)).then(function (y) {
          if (y) return confirmRpc(fn, Object.assign({}, args, { p_confirm: true }), title, b);
        });
      }
      S.refusalDialog(r.missing ? { error: 'unavailable' } : x, 'manage', { retry: function () { if (b && d.body.contains(b)) b.click(); } });
    });
  }

  S.mgBind = function (root, m0, offer0) {
    S._mg = { m: m0, offer: offer0 };
    if (root._subBound) return;
    root._subBound = true;
    root.addEventListener('click', function (e) {
      var m = S._mg.m, b = e.target.closest ? e.target.closest('[data-a]') : null;
      if (!b || !root.contains(b)) return;
      var a = b.getAttribute('data-a'), sec = b.closest('.sub-act'), f = function (n) { var x = sec.querySelector('[data-f="' + n + '"]'); return x ? x.value : ''; };
      if (a === 'startnow') return S.startNow().then(function (ok) { if (ok) S.mgRender(); });
      if (a === 'renew') return confirmRpc('subscription_set_auto_renew', { p_on: !m.auto_renew, p_confirm: false }, S.t('a_renew_title'), b);
      if (a === 'nextplan') return confirmRpc('subscription_set_next_plan', { p_plan: f('np'), p_billing: f('nb'), p_confirm: false }, S.t('a_next_title'), b);
      if (a === 'portal') return edgeAct('portal', {}, b);
      if (a === 'paydue') return oneOff(sec, { action: 'pay', purpose: 'installments' }, b);
      if (a === 'payacc') return oneOff(sec, { action: 'pay', purpose: 'accelerated' }, b);
      if (a === 'payyear') return oneOff(sec, { action: 'pay', purpose: 'renewal' }, b, m.pay_channel === 'card' ? S.t('a_renew_prepay') : S.t('a_renew_pay_any'));
      if (S.mgMoreAct && S.mgMoreAct(a, b, sec, m)) return;
      if (a === 'upquote') {
        var plan = f('up');
        S.busy(b, true, S.t('working'));
        return S.rpc('subscription_upgrade_quote', { p_plan: plan }).then(function (r) {
          var x = r.data || {}, p = sec.querySelector('[data-panel]');
          S.busy(b, false);
          if (!r.ok || !x.success) { p.innerHTML = S.refusalHtml(r.missing ? { error: 'unavailable' } : x, 'manage'); S.bindActs(p, x, { back: function () { p.innerHTML = ''; }, retry: function () { b.click(); } }); return; }
          /* exact:false (předplatné na kartě): částka je odhad, skutečnou určí server až při platbě — bez počtu dní */
          var txt = S.t(x.exact === false ? 'a_up_quote_est' : 'a_up_quote', { plan: x.plan_name, price: S.money(x.amount), days: S.days(x.days_left), monthly: S.money(x.monthly_price) });
          if (Number(x.discount_lost) > 0 && S.T.dc_up_lost != null) txt += ' ' + S.t('dc_up_lost', { price: S.money(x.discount_lost) });
          oneOff(sec, { action: 'upgrade', plan: plan }, b, txt);
        });
      }
      if (a === 'wdquote') {
        S.busy(b, true, S.t('working'));
        return S.rpc('subscription_withdraw_quote', {}).then(function (r) {
          var x = r.data || {}, p = sec.querySelector('[data-panel]');
          S.busy(b, false);
          if (!r.ok || !x.success) { p.innerHTML = S.refusalHtml(r.missing ? { error: 'unavailable' } : x, 'manage'); S.bindActs(p, x, { back: function () { p.innerHTML = ''; }, retry: function () { b.click(); } }); return; }
          p.innerHTML = '<p>' + esc(S.t('a_wd_quote', { paid: S.money(x.paid), used: S.days(x.used_days), period: S.days(x.period_days),
            part: S.money(x.used_part), refund: S.money(x.refund), until: S.date(x.until) })) + '</p>' +
            (x.cancel_bookings ? '<p>' + esc(S.t('a_wd_bookings', { n: x.cancel_bookings })) + '</p>' : '') +
            (x.needs_bank_account ? '<label class="sub-field"><span>' + esc(S.t('a_wd_account')) + '</span><input type="text" data-f="acc" autocomplete="off" placeholder="123456789/0100"></label>' : '') +
            (x.needs_crypto_address ? '<p class="sub-note">' + esc(S.t('a_wd_crypto')) + '</p>' : '') +
            '<p class="sub-err" data-e hidden></p>' + btn('wdgo', S.t('b_wd_confirm'), 'btnred') + ' ' + btn('wdback', S.t('b_back'), 'btndark');
          p.querySelector('[data-a="wdback"]').onclick = function (ev) { ev.stopPropagation(); p.innerHTML = ''; };
          p.querySelector('[data-a="wdgo"]').onclick = function (ev) {
            ev.stopPropagation();
            var acc = (p.querySelector('[data-f="acc"]') || {}).value || '', g = ev.currentTarget, er = p.querySelector('[data-e]');
            if (x.needs_bank_account && !/^(\d{0,6}-)?\d{2,10}\/\d{4}$|^[A-Z]{2}\d{2}[A-Z0-9 ]{10,30}$/i.test(acc.trim())) { er.textContent = S.t('a_wd_account_bad'); er.hidden = false; return; }
            S.busy(g, true, S.t('working'));
            S.rpc('subscription_withdraw', { p_bank_account: acc.trim() || null }).then(function (r2) {
              var y = r2.data || {};
              S.busy(g, false);
              if (r2.ok && y.success) { S.alert(S.t('a_wd_done', { refund: S.money(y.refund) })); return S.mgRender(); }
              if (S.code(y) === 'auth_required') return S.refusalDialog(y, 'manage');
              er.textContent = S.msg(y); er.hidden = false;
            });
          };
        });
      }
    });
  };
})(window, document);
