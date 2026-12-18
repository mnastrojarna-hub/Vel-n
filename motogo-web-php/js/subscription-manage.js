/* MotoGo24 Předplatné — Spravovat předplatné (/moje-predplatne): přehled z get_my_subscription('web').
   Akce (vyšší tarif, obnovení, odstoupení, platby …) vykresluje a obsluhuje subscription-manage-actions.js
   (S.mgActionsHtml / S.mgBind). Funguje i při vypnutém prodeji — stávající předplatitel spravuje vše. */
(function (w, d) {
  var S = w.MGSub, root = d.getElementById('sub-manage');
  if (!S || !root) return;
  var esc = S.esc;

  function row(label, value) {
    return value === '' || value == null ? '' : '<tr><th scope="row">' + esc(label) + '</th><td>' + esc(value) + '</td></tr>';
  }
  function bookingsHtml(m) {
    var b = m.bookings || [];
    if (!b.length) return '<p class="sub-note">' + esc(S.t('m_no_bookings')) + ' <a href="/rezervace">' + esc(S.t('b_book')) + '</a></p>';
    return '<ul class="sub-blist">' + b.map(function (x) {
      var conf = x.conflict ? '<div class="sub-refusal"><p class="sub-why">' + esc(S.t('m_conflict')) + '</p><div class="sub-btns">' +
        '<a class="btn btngreen-small" href="/upravit-rezervaci?edit_booking=' + esc(x.id) + '">' + esc(S.t('b_move')) + '</a>' +
        '<button type="button" class="btn btndark" data-conflict-cancel="' + esc(x.id) + '">' + esc(S.t('b_cancel_free')) + '</button>' +
        '<button type="button" class="btn btndark" data-conflict-regular="' + esc(x.id) + '">' + esc(S.t('b_regular0')) + '</button></div></div>' : '';
      return '<li><a href="/upravit-rezervaci?edit_booking=' + esc(x.id) + '"><strong>' + esc(S.date(x.start_date)) + ' – ' + esc(S.date(x.end_date)) + '</strong> · ' +
        esc(S.t('bs_' + x.status)) + '</a>' + ' · ' + esc((S.rowWhy && S.rowWhy(x)) || S.t('w_booking_free')) + (x.extra_days ? ' · ' + esc(S.t('m_extra_days', { n: S.days(x.extra_days) })) : '') +
        (Number(x.extra_waived) > 0 ? ' · ' + esc(S.t('w_extra_waived', { n: S.days(x.extra_waived) })) : '') +
        (x.conditional ? '<br><small>' + esc(S.t('m_conditional', { date: S.date(m.ends_at) })) + '</small>' : '') + conf + '</li>';
    }).join('') + '</ul>';
  }
  function paymentsHtml(m) {
    var p = m.payments || [];
    if (!p.length) return '';
    return '<details class="sub-card"><summary>' + esc(S.t('m_payments')) + '</summary><table class="sub-kv">' + p.map(function (x) {
      /* stav jiný než „zaplaceno“ (failed / refunded / void / pending) se píše vždy, i když platba má datum */
      var st = x.status || (x.paid_at ? 'paid' : 'pending'), dt = x.paid_at ? S.date(x.paid_at) : '';
      if (S.T['ps_' + st] == null) st = x.paid_at ? 'paid' : 'pending';
      return '<tr><th scope="row">' + esc(S.t('pk_' + x.kind)) + (x.seq ? ' ' + esc(x.seq) : '') + '</th><td>' + esc(S.money(x.amount)) + ' · ' +
        esc(st === 'paid' ? (dt || S.t('ps_paid')) : (dt ? dt + ' · ' : '') + S.t('ps_' + st)) + '</td></tr>';
    }).join('') + '</table><p><a href="/upravit-rezervaci">' + esc(S.t('m_docs')) + '</a></p></details>';
  }
  function ordersHtml(m) {
    var o = m.open_orders || [];
    if (!o.length) return '';
    return '<section class="sub-card sub-warn"><h2>' + esc(S.t('m_open_orders')) + '</h2>' + o.map(function (x) {
      return '<p>' + esc(S.T['op_' + x.purpose] != null ? S.t('op_' + x.purpose) : S.t('m_open_orders')) + ' · ' + esc(x.order_number || '') + ' · <strong>' + esc(S.money(x.amount)) + '</strong> ' +
        (m.admin_suspended === true ? '' : '<button type="button" class="btn btngreen-small" data-pay-order="' + esc(x.order_id) + '" data-amount="' + esc(x.amount) + '">' + esc(S.t('b_pay_now')) + '</button>') + '</p>';
    }).join('') + '<div data-order-pay></div></section>';
  }
  function overview(m, offer) {
    var bill = S.t('bill_' + m.billing, { pct: offer && offer.annual_discount_pct }) + ' · ' + S.t('ch_' + m.pay_channel);
    var today = S.iso(new Date()), nextLbl = '';
    if (m.status === 'active') {
      nextLbl = m.next_possible_date ? (m.next_possible_date <= today ? S.t('m_ride_now') : S.date(m.next_possible_date)) : S.t('m_next_none');
    }
    var usage = m.usage || {};
    var contract = root.getAttribute('data-contract') === '1'
      ? '<p><a href="/podminky-predplatneho?tarif=' + encodeURIComponent(m.plan_code) + '&platba=' + esc(m.billing) + '" target="_blank" rel="noopener">' + esc(S.t('m_contract')) + '</a></p>' : '';
    return '<section class="sub-card sub-summary"><h2>' + esc(m.plan_name) + ' <span class="sub-pill sub-pill--' + esc(m.status) + '">' + esc(S.statusLabel(m.status)) + '</span></h2>' +
      '<table class="sub-kv">' +
      row(S.t('m_number'), m.number) + row(S.t('m_billing'), bill) +
      row(S.t('m_period'), m.starts_at ? S.date(m.starts_at) + ' – ' + S.date(m.ends_at) : '') +
      row(S.t('m_paid_until'), m.paid_until ? S.date(m.paid_until) : '') +
      row(S.t('m_next_installment'), m.next_installment_date ? S.date(m.next_installment_date) + ' · ' + S.money(m.next_installment_amount != null ? m.next_installment_amount : m.monthly_price) : '') +
      (S.dcMineRows ? S.dcMineRows(m) : '') +
      row(S.t('m_usable_from'), m.usable_from && m.usable_from > today ? S.date(m.usable_from) : '') +
      row(S.t('m_next_ride'), nextLbl) +
      row(S.t('m_auto_renew'), S.t(m.auto_renew ? 'yes' : 'no')) +
      row(S.t('m_next_plan'), m.next_plan_code && m.next_plan_code !== m.plan_code ? String(m.next_plan_code).toUpperCase() : '') +
      row(S.t('m_next_billing'), m.next_pay_channel === 'card' && m.pay_channel !== 'card' ? S.t('bill_monthly') + ' · ' + S.t('ch_card') : '') +
      row(S.t('m_free_cancel'), m.free_cancel === true ? S.t('m_free_cancel_yes') : '') +
      row(S.t('m_rides'), usage.rides_period != null ? String(usage.rides_period) : '') +
      row(S.t('m_value'), usage.list_value_period ? S.money(usage.list_value_period) : '') +
      row(S.t('m_debt'), Number(m.debt_open) > 0 ? S.money(m.debt_open) : '') +
      '</table>' + (m.admin_suspended === true ? '<p class="sub-note sub-warnline" id="sub-admin-suspended" role="status">' + esc(S.t('m_admin_suspended', S.cfg.contact || {})) + '</p>'
        : m.overdue_since ? '<p class="sub-err">' + esc(S.msg({ code: 'sub_payment_overdue', params: { overdue_since: m.overdue_since, debt_open: m.debt_open } })) + ' <a href="#sub-debt">' + esc(S.t('b_pay_now')) + '</a></p>' : '') + contract +
      '<p><a class="btn btngreen-small" href="/rezervace">' + esc(S.t('b_book')) + '</a></p>' +
      /* nezaplacená objednávka: zákazník ji může sám zrušit a objednat znovu (js/subscription-discount.js) */
      (S.cancelPendingHtml && S.cancelPendingHtml(m) ? '<p class="sub-note">' + esc(S.t('cp_note')) + '</p><p>' + S.cancelPendingHtml(m) + '</p>' : '') + '</section>' +
      '<section class="sub-card"><h2>' + esc(S.t('m_bookings')) + '</h2>' + bookingsHtml(m) + '</section>' +
      ordersHtml(m) + (S.mgActionsHtml ? S.mgActionsHtml(m, offer) : '') + paymentsHtml(m);
  }
  function noneHtml(m, offer) {
    var last = m && m.last ? '<p>' + esc(S.t('m_last', { plan: m.last.plan_name, status: S.statusLabel(m.last.status), date: S.date(m.last.ended_at) })) + '</p>' : '';
    var buy = offer && offer.sales_open ? '<a class="btn btngreen" href="/predplatne">' + esc(S.t('b_buy')) + '</a>' : '<span class="sub-note">' + esc(S.t('buy_closed')) + '</span>';
    var lo = m && m.last && (m.last.open_orders || []).length ? ordersHtml(m.last).replace('</h2>', '</h2><p>' + esc(S.t('rv_orders')) + '</p>') : '';
    return (S.mgNoneMore ? S.mgNoneMore(m) : '') + lo + '<section class="sub-card"><h2>' + esc(S.t('m_none')) + '</h2>' + last + '<p>' + buy + '</p></section>';
  }

  var seq = 0;
  S.mgRender = function () {
    var my = ++seq;
    return Promise.all([S.mine(true), S.offer(true), S.session()]).then(function (r) {
      var m = r[0], offer = r[1];
      if (my !== seq) return; // novější načtení už běží
      if (!r[2]) return w.location.reload(); // odhlášeno mezitím (jiná záložka, vypršelo) → přihlášení
      S.payHide();
      if (m === null) {
        /* stav se nepodařilo načíst (spojení / server): žádné „Nemáte předplatné“, ale zkusit znovu */
        root.innerHTML = S.userBar(S._ses) + '<section class="sub-card"><p class="sub-err">' + esc(S.t('e_network')) + '</p><p><button type="button" class="btn btngreen-small" data-reload>' +
          esc(S.t('b_retry')) + '</button></p></section>';
        root.querySelector('[data-reload]').onclick = function (e) { S.busy(e.currentTarget, true, S.t('loading')); S.mgRender(); };
        return;
      }
      var head = S.userBar(S._ses);
      if (root.getAttribute('data-welcome') === '1' && m && m.has_subscription) {
        head += '<p class="sub-ok" role="status">' + esc(S.t(m.status === 'pending' ? 'welcome_pending' : 'welcome_active')) + '</p>';
      }
      if (S.mgNoteHtml) head += S.mgNoteHtml(m);
      root.innerHTML = head + (m && m.has_subscription ? overview(m, offer) : noneHtml(m, offer));
      if (m && m.has_subscription && S.mgBind) S.mgBind(root, m, offer);
      if (!(m && m.has_subscription) && S.mgNoneBind) S.mgNoneBind(root, m);
      bindCommon(m);
      if (S.mgWatch) S.mgWatch(m);
      if (location.hash && !S._mgHashDone) { S._mgHashDone = true; var t = d.getElementById(location.hash.slice(1)); if (t) try { t.scrollIntoView({ block: 'center' }); } catch (e) {} }
    });
  };
  S.onShow(function () { S.mgRender(); });
  w.addEventListener('hashchange', function () { var t = d.getElementById(location.hash.slice(1)); if (t) try { t.scrollIntoView({ block: 'center' }); } catch (e) {} });
  function bindCommon(m) {
    if (S.cancelPendingBind && m && m.has_subscription) S.cancelPendingBind(root, m, function () { w.location.href = '/predplatne'; });
    root.querySelectorAll('[data-pay-order]').forEach(function (b) {
      b.addEventListener('click', function () {
        var box = root.querySelector('[data-order-pay]');
        if (!box.firstChild) {
          S.payBox(box);
          box.insertAdjacentHTML('beforeend', '<button type="button" class="btn btngreen" data-go>' + esc(S.t('b_continue_pay')) + '</button>');
        }
        box.querySelector('[data-go]').onclick = function (e) { S.payOrder(b.getAttribute('data-pay-order'), null, b.getAttribute('data-amount'), e.currentTarget); };
        try { box.scrollIntoView({ block: 'nearest' }); } catch (e) {}
      });
    });
    root.querySelectorAll('[data-conflict-cancel]').forEach(function (b) {
      b.addEventListener('click', function () {
        S.confirm(S.t('b_cancel_free'), S.t('m_conflict_cancel_q'), S.t('b_cancel_free')).then(function (y) {
          if (!y) return;
          S.rpc('cancel_booking_tracked', { p_booking_id: b.getAttribute('data-conflict-cancel'), p_reason: 'subscription_conflict' }).then(function (r) {
            if (!r.ok || (r.data && (r.data.success === false || r.data.error))) return S.refusalDialog(r.data || { error: 'network' }, 'manage');
            S.mgRender();
          });
        });
      });
    });
    root.querySelectorAll('[data-conflict-regular]').forEach(function (b) {
      b.addEventListener('click', function () {
        S.rpc('subscription_conflict_to_commercial', { p_booking_id: b.getAttribute('data-conflict-regular') }).then(function (r) {
          var x = r.data || {}, p = x.prefill || {};
          if (!r.ok || !x.success) return S.refusalDialog(r.missing ? { error: 'unavailable' } : x, 'manage');
          w.location.href = '/rezervace?moto=' + encodeURIComponent(p.moto_id || '') + '&start=' + encodeURIComponent(S.iso(p.start_date)) + '&end=' + encodeURIComponent(S.iso(p.end_date));
        });
      });
    });
  }

  S.auth(root, { signup: false, intro: '<p class="sub-note">' + esc(S.t('m_login_intro')) + '</p>' }).then(function (ses) {
    S._ses = ses;
    root.innerHTML = '<p><span class="sub-spin" aria-hidden="true"></span> ' + esc(S.t('loading')) + '</p>';
    S.mgRender();
  });
})(window, document);
