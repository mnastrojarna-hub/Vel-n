/* MotoGo24 Předplatné — akce ve správě předplatného (P3 §1.5): začít čerpat hned, vyšší tarif, tarif pro další
   období, automatické obnovení, karta (Stripe portál), dlužné částky, další rok převodem / kryptem, přechod na
   měsíční platbu, odstoupení do 14 dnů. Rozhoduje a počítá server (RPC předplatného, edge subscription-manage);
   každé „nejde“ = důvod + další krok (S.refusalHtml). Platební panel je inline (blok [data-sub-pay] se přesouvá). */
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
    return list.map(function (p) { return '<option value="' + esc(p.code) + '"' + (p.code === sel ? ' selected' : '') + '>' + esc(p.name) + ' · ' + esc(S.money(p.monthly_price)) + ' ' + esc(S.t('per_month')) + '</option>'; }).join('');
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
      if (rn.will_renew && m.pay_channel === 'card') info = S.t(m.billing === 'annual' ? 'a_renew_card_annual' : 'a_renew_card_monthly', { date: S.date(rn.charge_date), price: S.money(nextPrice(m, offer)) });
      else if (rn.will_renew) info = S.t('a_renew_other', { date: S.date(m.ends_at) });
      else if (m.auto_renew && !rn.sales_active) info = S.t('a_renew_closed', { date: S.date(m.ends_at) });
      else info = S.t('a_renew_off', { date: S.date(m.ends_at) });
      var b = btn('renew', S.t(m.auto_renew ? 'b_renew_off' : 'b_renew_on'), m.auto_renew ? 'btndark' : 'btngreen-small');
      if (rn.will_renew && m.pay_channel !== 'card' && !rn.paid_at) b += ' ' + btn('payyear', S.t('b_pay_year'));
      if (m.billing === 'annual' && m.pay_channel !== 'card' && rn.sales_active) b += ' ' + btn('monthly', S.t('b_to_monthly'), 'btndark');
      h += card('sub-renew', S.t('a_renew_title'), S.t('m_auto_renew') + ': ' + S.t(m.auto_renew ? 'yes' : 'no') + '. ' + info, b);
    }
    if (m.pay_channel === 'card' && ['active', 'suspended', 'defaulted'].indexOf(m.status) >= 0) {
      h += card('sub-cardupd', S.t('a_card_title'), S.t('a_card_text'), btn('portal', S.t('b_card')));
    }
    if (m.status === 'defaulted' && Number(m.debt_open) > 0) {
      h += card('sub-debt', S.t('a_debt_title'), S.t('a_debt_acc', { price: S.money(m.debt_open) }), btn('payacc', S.t('b_pay_now')));
    } else if (m.overdue_since) {
      h += card('sub-debt', S.t('a_debt_title'), S.t('a_debt_inst', { date: S.date(m.overdue_since), price: S.money(m.debt_open || m.monthly_price) }), btn('paydue', S.t('b_pay_now')));
    }
    var wd = m.withdrawal || {};
    if (wd.can_withdraw) h += card('sub-withdraw', S.t('a_wd_title', { date: S.date(wd.until) }), S.t('a_wd_text'), btn('wdquote', S.t('b_wd_quote'), 'btndark'));
    return h;
  };

  function edgeAct(action, extra, b) {
    S.busy(b, true, S.t('working'));
    return S.edge('subscription-manage', Object.assign({ action: action, source: 'web', locale: S.cfg.lang || 'cs', origin: w.location.origin,
      return_url: w.location.origin + '/moje-predplatne', success_url: w.location.origin + '/moje-predplatne?vitejte=1', cancel_url: w.location.href }, extra || {}))
      .then(function (x) {
        if (S.payDone(x, null)) return;
        S.busy(b, false);
        if (x && x.success) { S.mgRender(); return; }
        S.alert(!x._status || x._status === 404 ? S.t('e_unavailable') : S.payErr(x));
      });
  }
  function payPanel(sec, label, onGo, cardOnly) {
    var p = sec.querySelector('[data-panel]');
    S.payHide();
    p.innerHTML = '';
    if (!cardOnly) S.payBox(p);
    p.insertAdjacentHTML('beforeend', '<button type="button" class="btn btngreen" data-go>' + esc(label) + '</button>');
    p.querySelector('[data-go]').onclick = function (e) { onGo(S.payPicked(), e.currentTarget); };
  }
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
      S.refusalDialog(r.missing ? { error: 'unavailable' } : x, 'manage');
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
      if (a === 'paydue') return edgeAct('pay_due', {}, b);
      if (a === 'monthly') return edgeAct('switch_to_monthly', {}, b);
      if (a === 'payyear') return payPanel(sec, S.t('b_continue_pay'), function (pick, g) { S.orderAndPay(m.id, 'renewal', null, pick, g); });
      if (a === 'payacc') {
        return payPanel(sec, S.t('b_continue_pay'), function (pick, g) {
          if (pick.method === 'card' && m.pay_channel === 'card') return edgeAct('pay_accelerated', {}, g);
          S.orderAndPay(m.id, 'accelerated', null, pick, g);
        });
      }
      if (a === 'upquote') {
        var plan = f('up');
        S.busy(b, true, S.t('working'));
        return S.rpc('subscription_upgrade_quote', { p_plan: plan }).then(function (r) {
          var x = r.data || {}, p = sec.querySelector('[data-panel]');
          S.busy(b, false);
          if (!r.ok || !x.success) { p.innerHTML = S.refusalHtml(r.missing ? { error: 'unavailable' } : x, 'manage'); S.bindActs(p, x, { back: function () { p.innerHTML = ''; } }); return; }
          var txt = S.t('a_up_quote', { plan: x.plan_name, price: S.money(x.amount), days: S.days(x.days_left), monthly: S.money(x.monthly_price) });
          if (x.via === 'stripe') {
            p.innerHTML = '<p>' + esc(txt) + '</p>' + btn('upcard', S.t('b_pay_card'));
            p.querySelector('[data-a="upcard"]').onclick = function (ev) { ev.stopPropagation(); edgeAct('upgrade', { plan: plan }, ev.currentTarget); };
          } else {
            payPanel(sec, S.t('b_continue_pay'), function (pick, g) {
              if (pick.method === 'card') return edgeAct('upgrade', { plan: plan, pay_method: 'card' }, g);
              S.orderAndPay(m.id, 'upgrade', plan, pick, g);
            });
            p.insertAdjacentHTML('afterbegin', '<p>' + esc(txt) + '</p>');
          }
        });
      }
      if (a === 'wdquote') {
        S.busy(b, true, S.t('working'));
        return S.rpc('subscription_withdraw_quote', {}).then(function (r) {
          var x = r.data || {}, p = sec.querySelector('[data-panel]');
          S.busy(b, false);
          if (!r.ok || !x.success) { p.innerHTML = S.refusalHtml(r.missing ? { error: 'unavailable' } : x, 'manage'); S.bindActs(p, x, { back: function () { p.innerHTML = ''; } }); return; }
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
              er.textContent = S.msg(y); er.hidden = false;
            });
          };
        });
      }
    });
  };
})(window, document);
