/* MotoGo24 Předplatné — „proč je to zdarma / proč se to platí“ z faktů serveru (migrace 20261215b7*).
   Rozpis ceny (get_subscription_booking_breakdown / pole breakdown), důvod storna (storno_reason) a závazná
   cena dopravy (subscription_delivery_quote). Web nic nepočítá: řádky a částky jsou ze serveru, tady se jen
   překládají podle kódu řádku a důvodu (česká věta serveru text_cs je záloha pro neznámý řádek).
   Server bez těchto migrací (RPC chybí, pole nepřijdou) → funkce vrátí null / '' a stránky se chovají jako dřív. */
(function (w) {
  var S = w.MGSub;
  if (!S) return;
  var esc = S.esc;

  /* Věta k jednomu řádku rozpisu. */
  S.bdLine = function (l, plan) {
    var p = { plan: plan || '', price: S.money(l.amount), days: l.days != null ? S.days(l.days) : '',
      limit: Number(l.limit_days) > 0 ? S.days(l.limit_days) : '', base: l.base_fee != null ? S.money(l.base_fee) : '', rate: l.km_rate != null ? S.money(l.km_rate) : '' };
    var keys = {
      'rent:subscription': ['bl_rent'], 'gear:subscription': ['bl_gear'], 'gear:paid': ['bl_gear_paid'],
      'extra_days:over_limit': Number(l.days) > 0 ? ['bl_extra', 'bl_extra_0'] : ['bl_adjust'],
      'extra_days_waived:waived_by_staff': ['bl_waived'], 'delivery:tariff_rate': ['bl_delivery_tariff', 'bl_delivery'],
      'delivery:standard_rate': ['bl_delivery'], 'rounding:card_rounding': ['bl_rounding']
    }[l.code + ':' + l.reason];
    var s = keys ? S.pick(keys, p) : '';
    /* neznámý (novější) řádek: hotová věta serveru + částka — nikdy řádek bez vysvětlení */
    return s || ((l.text_cs || l.code || '') + ': ' + p.price);
  };
  /* Rozpis jako seznam + souhrn. bd = odpověď get_subscription_booking_breakdown / pole breakdown; jinak ''. */
  S.bdHtml = function (bd) {
    if (!bd || !Array.isArray(bd.lines) || !bd.lines.length) return '';
    var plan = bd.plan_name || '', tot = Number(bd.total) || 0;
    return '<ul class="sub-why-list sub-bd">' + bd.lines.map(function (l) { return '<li>' + esc(S.bdLine(l, plan)) + '</li>'; }).join('') + '</ul>' +
      '<p class="sub-note sub-bd-sum">' + esc(S.t(tot > 0 ? 'bl_sum_paid' : 'bl_sum_free', { plan: plan, price: S.money(tot) })) + '</p>';
  };
  /* Rozpis rezervace ze serveru; null = RPC chybí / rezervace není z předplatného / není moje. */
  var bdP = {};
  S.breakdown = function (id, fresh) {
    if (!bdP[id] || fresh) {
      bdP[id] = S.rpc('get_subscription_booking_breakdown', { p_booking_id: id }).then(function (r) {
        return r.ok && r.data && r.data.ok === true && Array.isArray(r.data.lines) ? r.data : null;
      }, function () { return null; });
    }
    return bdP[id];
  };
  /* Proč se vrací právě tolik (suchý běh / provedená změna); '' = server důvod neposlal. */
  S.stornoWhy = function (x) {
    var r = x && x.storno_reason;
    if (typeof r !== 'string' || S.T['sr_' + r] == null) return '';
    return S.pick(['sr_' + r], { pct: x.storno_pct != null ? String(Math.round(Number(x.storno_pct))) : '' });
  };
  /* Závazná cena dopravy sazbou tarifu ze standardní ceny každé strany; null = RPC chybí / nelze (pak dnešní odhad). */
  var dq = {};
  S.dlvQuote = function (pickup, ret) {
    var k = (Number(pickup) || 0) + '|' + (Number(ret) || 0);
    if (!dq[k]) {
      dq[k] = S.rpc('subscription_delivery_quote', { p_pickup_fee: Number(pickup) || 0, p_return_fee: Number(ret) || 0 }).then(function (r) {
        if (r.missing || !r.ok || !r.data || r.data.ok !== true || r.data.amount == null) { if (!r.missing) delete dq[k]; return null; }
        return r.data;
      }, function () { delete dq[k]; return null; });
    }
    return dq[k];
  };
  /* Doprava ještě před založením rezervace (b8): projde s předplatným? + závazná cena. null = RPC chybí / spojení. */
  var dc = {};
  S.dlvCheck = function (moto, pickup, ret) {
    var k = moto + '|' + (Number(pickup) || 0) + '|' + (Number(ret) || 0);
    if (!dc[k]) {
      dc[k] = S.rpc('subscription_delivery_check', { p_moto_id: moto, p_pickup_delivery: Number(pickup) > 0, p_return_delivery: Number(ret) > 0,
        p_pickup_fee: Number(pickup) || 0, p_return_fee: Number(ret) || 0 }).then(function (r) {
        if (r.missing) return null;
        if (!r.ok || !r.data || typeof r.data.ok !== 'boolean') { delete dc[k]; return null; }
        return r.data;
      }, function () { delete dc[k]; return null; });
    }
    return dc[k];
  };
  /* Řádek rezervace ve správě předplatného: cena a z čeho se skládá (jen když server poslal total). */
  S.rowWhy = function (x) {
    if (!x || x.total == null) return '';
    var tot = Number(x.total) || 0, items = [], lp = Number(x.list_price) || 0;
    if (Number(x.extra_paid_amount) > 0) items.push(S.t('w_row_extra', { n: S.days(x.extra_paid_days || 0), price: S.money(x.extra_paid_amount) }));
    if (Number(x.delivery_amount) > 0) items.push(S.t('w_row_delivery', { price: S.money(x.delivery_amount) }));
    var s = tot > 0 && items.length ? S.t('w_row_paid', { price: S.money(tot), items: items.join(', ') }) : (tot > 0 ? S.money(tot) : S.t('w_booking_free'));
    return s + (lp > 0 ? ' · ' + S.t('w_row_list', { price: S.money(lp) }) : '');
  };
})(window);
