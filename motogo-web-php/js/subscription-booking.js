/* MotoGo24 Předplatné — rezervace motorky na webu (/rezervace), P3 §1.4 + P9 + P11a 2.1/2.2.
   Přihlášený předplatitel: po výběru motorky a termínu subscription_check_booking → pás „Hrazeno předplatným
   {TARIF} — 0 Kč“ (výbava pro dva i vozík v ceně, slevové kódy skryté), nebo důvod + další krok (vždy i
   „Pokračovat za běžnou cenu“). Odeslání: create_web_booking beze změny → apply_subscription_to_booking (0 Kč =
   potvrzeno serverem, platba nenásleduje; s placeným přistavením se platí jen doprava) / u běžné rezervace
   předplatitele apply_subscriber_delivery (sleva na dopravu). Částku k úhradě bere krok 2 VŽDY ze serveru.
   Bez SQL předplatného se skript nenačte (subHookAssets); bez předplatného nic nezobrazí. */
(function (w, d) {
  var S = w.MGSub, MG = w.MG;
  if (!S || !MG || !MG._rez) return;
  var esc = S.esc, st = { mine: null, check: null, use: true, applied: null, seq: 0 }, timer = null;

  function sel() { var r = MG._rez || {}; return { moto: r.motoId || r.selectedMotoId || '', start: S.iso(r.startDate), end: S.iso(r.endDate) }; }
  function on() { return !!(st.mine && st.mine.has_subscription && st.use && st.check && st.check.ok); }
  function benefits() { var b = st.mine && st.mine.benefits; return b && b.active ? b : null; }
  function delivOn() { var a = d.getElementById('rez-delivery'), b = d.getElementById('rez-return-other'); return !!((a && a.checked) || (b && b.checked)); }
  /* Závazná cena dopravy ze serveru (b7): u existující rezervace z kontroly (delivery.amount), jinak
     subscription_delivery_quote ze standardní ceny každé strany. Starší server → odhad jako dřív. */
  var quote = { key: '', data: null, refusal: '' };
  function fees() { var r = MG._rez || {}; return { p: Number(r.deliveryFee) || 0, r: Number(r.returnFee) || 0 }; }
  function qkey() { var f = fees(); return sel().moto + '|' + f.p + '|' + f.r; }
  /* b8: subscription_delivery_check řekne už před založením rezervace, jestli doprava s předplatným projde
     (delivery_refusal), a vrátí závaznou cenu; server bez b8 → subscription_delivery_quote (b7) → odhad. */
  function askQuote() {
    var f = fees(), k = qkey(), m = sel().moto;
    if (!S.dlvQuote || !benefits() || !delivOn() || f.p + f.r <= 0 || quote.key === k) return;
    quote = { key: k, data: null, refusal: '' };
    var put = function (q) { if (quote.key !== k || !q) return; quote.data = q.amount != null ? q : null; quote.refusal = typeof q.delivery_refusal === 'string' ? q.delivery_refusal : ''; render(); price(); };
    (m && S.dlvCheck ? S.dlvCheck(m, f.p, f.r) : Promise.resolve(null)).then(function (c) {
      if (c) return put(c);
      return S.dlvQuote(f.p, f.r).then(put);
    });
  }
  function deliv() {
    var b = benefits(), r = MG._rez || {};
    if (!b || !delivOn()) return null;
    var base = Number(b.delivery_base_fee) || 1000, rate = Number(b.delivery_km_rate) || S.cfg.km40;
    var side = function (f) { f = Number(f) || 0; return f > 0 ? Math.round(base + Math.max(0, f - 1000) * rate / (S.cfg.km40 || 40)) : 0; };
    var reg = (Number(r.deliveryFee) || 0) + (Number(r.returnFee) || 0), f = fees();
    var cd = st.check && st.check.delivery, q = quote.key === qkey() ? quote.data : null;
    if (cd && cd.amount != null && MG._rez.bookingId) return { reg: Number(cd.standard_amount) || reg, sub: Number(cd.amount) || 0, rate: Number(cd.km_rate) || rate, bound: true };
    if (q) return { reg: Number(q.standard_amount) || reg, sub: Number(q.amount) || 0, rate: Number(q.km_rate) || rate, bound: true };
    return { reg: reg, sub: side(r.deliveryFee) + side(r.returnFee), rate: rate };
  }
  /* Proč by doprava s předplatným neprošla (server to ví předem — delivery_refusal). */
  function dlvRefusal() {
    var c = st.check, k = c && typeof c.delivery_refusal === 'string' ? c.delivery_refusal : '';
    if (!k && quote.key === qkey()) k = quote.refusal;
    if (!k || S.T['e_' + k] == null || !delivOn()) return '';
    return '<p class="sub-note sub-warnline sub-dlv-refusal" role="status">' + esc(S.msg({ code: k })) + (S.T['h_' + k] != null ? ' ' + esc(S.t('h_' + k)) : '') + '</p>';
  }
  function box() {
    var el = d.getElementById('sub-rez-box'), pv = d.getElementById('rez-price-preview');
    if (!el && pv && pv.parentNode) { el = d.createElement('div'); el.id = 'sub-rez-box'; el.setAttribute('aria-live', 'polite'); pv.parentNode.insertBefore(el, pv); }
    return el;
  }
  /* Proč je to zdarma / co se platí (jen fakta ze serveru: tarif, limit dní, storno zdarma). */
  function why(plan) {
    var m = st.mine || {}, mx = Number(m.params && m.params.max_rental_days) || 0, h = '<ul class="sub-why-list">';
    h += '<li>' + esc(S.t('w_rent', { plan: plan || '' })) + '</li><li>' + esc(S.t('w_gear')) + '</li>';
    if (m.free_cancel === true) h += '<li>' + esc(S.t('w_cancel')) + '</li>';
    if (delivOn()) h += '<li>' + esc(S.t('w_delivery')) + '</li>';
    h += '</ul>';
    if (mx > 0) h += '<p class="sub-note">' + esc(S.t('w_limit', { plan: plan || '', days: S.days(mx) })) + '</p>';
    return h;
  }
  function render() {
    var el = box(), m = st.mine, form = d.getElementById('rez-form');
    if (form) form.classList.toggle('sub-on', on());
    if (!el) return;
    if (!m) { el.innerHTML = S.cfg.sales && !st.ses ? '<p class="sub-rez-hint"><button type="button" class="btn-link" data-sub-login>' + esc(S.t('rz_login')) + '</button></p>' : ''; return; }
    if (!m.has_subscription) { el.innerHTML = ''; return; }
    var dl = deliv(), h = '';
    var dlHtml = dl && dl.reg > 0 ? '<p class="sub-note">' + esc(S.t('rz_delivery', { rate: S.money(dl.rate), km40: S.money(S.cfg.km40) })) +
      ' <s>' + esc(S.money(dl.reg)) + '</s> <strong>' + esc(S.money(dl.sub)) + '</strong></p>' : (benefits() && delivOn() ? '<p class="sub-note">' + esc(S.t('rz_delivery', { rate: S.money(benefits().delivery_km_rate), km40: S.money(S.cfg.km40) })) + '</p>' : '');
    var c = st.check;
    if (!c) {
      if (m.status === 'active' && m.next_possible_date) h = '<p class="sub-note">' + esc(S.t('rz_next', { date: S.date(m.next_possible_date) })) + '</p>';
      el.innerHTML = '<div class="sub-rez">' + h + dlHtml + '</div>';
      return;
    }
    if (c.ok && st.use) {
      h = '<div class="sub-rez sub-rez--ok"><p class="sub-rez-pill">' + esc(S.t('rz_paid_by', { plan: c.plan_name || m.plan_name })) + ' — ' + esc(S.money(0)) + '</p>' +
        why(c.plan_name || m.plan_name) + '<p class="sub-note">' + esc(S.t('rz_included')) + '</p>' +
        (c.conditional ? '<p class="sub-note">' + esc(S.t('rz_conditional', { date: S.date(c.conditional_until || m.ends_at) })) + '</p>' : '') + dlHtml + dlvRefusal() +
        '<label class="sub-check"><input type="checkbox" data-sub-use checked> <span>' + esc(S.t('rz_use')) + '</span></label></div>';
    } else if (c.ok) {
      h = '<div class="sub-rez">' + dlHtml + '<label class="sub-check"><input type="checkbox" data-sub-use> <span>' + esc(S.t('rz_use')) + '</span></label></div>';
    } else if (!st.use) {
      h = '<div class="sub-rez"><p class="sub-note">' + esc(S.t('rz_regular_chosen')) + ' <button type="button" class="btn-link" data-sub-again>' + esc(S.t('rz_back_sub')) + '</button></p>' + dlHtml + '</div>';
    } else {
      h = '<div class="sub-rez">' + S.refusalHtml(c, 'booking') + dlHtml + '</div>';
    }
    el.innerHTML = h;
    if (S.extraNote) S.extraNote(el, sel(), !!(c.ok && st.use));
  }
  var handlers = {
    extra: function (x) { if (S.extraStart) S.extraStart(x, sel(), pick); },
    regular: function () { st.use = false; MG._rezUpdatePrice(); },
    back: function () { st.use = false; MG._rezUpdatePrice(); },
    retry: function () { st.mine = null; init(); },
    login: function () { S.relogin(true); }, reload: function () { w.location.reload(); },
    change: function () { var c = d.getElementById('rez-calendar') || d.getElementById('rez-step-cal'); if (c) try { c.scrollIntoView({ behavior: 'smooth' }); } catch (e) {} },
    pickup: function () { ['rez-delivery', 'rez-return-other'].forEach(function (i) { var x = d.getElementById(i); if (x && x.checked) x.click(); }); },
    from: function (x) { pick(x.next_possible_date, length()); },
    shorten: function (x) { var mx = (x.params && x.params.max_days) || 1; pick(sel().start, mx); }
  };
  function length() { var s = sel(); return s.start && s.end ? Math.round((new Date(s.end) - new Date(s.start)) / 864e5) + 1 : 1; }
  function pick(start, days) {
    if (!start || typeof MG._rezPickDate !== 'function') return;
    var e = new Date(start); e.setDate(e.getDate() + Math.max(1, days) - 1);
    MG._rez._rangeOpen = false;
    MG._rezPickDate(S.iso(start));
    if (S.iso(e) > S.iso(start)) MG._rezPickDate(S.iso(e));
  }
  function check() {
    var s = sel(), my = ++st.seq;
    if (!st.mine || !st.mine.has_subscription || !s.moto || !s.start || !s.end) { st.check = null; return render(); }
    S.rpc('subscription_check_booking', { p_moto_id: s.moto, p_start: s.start, p_end: s.end, p_exclude_booking_id: MG._rez.bookingId || null }).then(function (r) {
      if (my !== st.seq) return;
      st.check = r.ok && r.data && (typeof r.data.ok === 'boolean' || !r.data.error) ? r.data : null;
      if (!r.ok && !r.missing && r.data && (r.data.error === 'network' || r.data.error === 'auth_required')) st.check = { ok: false, error: r.data.error };
      if (st.check && st.check.ok && on()) {
        MG._rez.appliedCodes = [];
        if (typeof MG._renderAppliedCodes === 'function') try { MG._renderAppliedCodes(); } catch (e) {}
      }
      render(); price(); askQuote();
    });
  }
  function price() {
    if (!on()) return;
    var pv = d.getElementById('rez-price-preview'), dl = deliv();
    var pl = (st.check && st.check.plan_name) || (st.mine && st.mine.plan_name) || '', sum = dl ? dl.sub : 0;
    if (pv) pv.innerHTML = '<div class="sub-rez-total">' + esc(S.t(sum > 0 ? 'w_total_delivery' : 'w_total_free', { price: S.money(sum), plan: pl })) + '</div>';
  }

  /* Háčky do stávajících funkcí (bez zásahu do hustých souborů) */
  var upd = MG._rezUpdatePrice;
  if (typeof upd === 'function') {
    MG._rezUpdatePrice = function () {
      var r = upd.apply(this, arguments);
      try { price(); render(); askQuote(); clearTimeout(timer); timer = setTimeout(check, 350); } catch (e) {}
      return r;
    };
  }
  var payHtml = MG._rezPayMethodHtml;
  MG._rezPayMethodHtml = function () {
    if (st.applied && Number(st.applied.total) <= 0) return '';
    return typeof payHtml === 'function' ? payHtml.apply(this, arguments) : '';
  };
  var inv = MG._rezRefreshInvoice;
  if (typeof inv === 'function') {
    MG._rezRefreshInvoice = function () { var r = inv.apply(this, arguments); try { step2(); } catch (e) {} return r; };
  }
  function step2() {
    if (!st.applied) return;
    var a = st.applied, ib = d.getElementById('rez-invoice-box'), am = d.querySelector('.rez-step2-amount');
    var shop = typeof MG._rezShopTotal === 'function' ? Number(MG._rezShopTotal()) || 0 : 0;
    if (ib && S.extraStep2) S.extraStep2(ib);
    if (ib && !ib.querySelector('.sub-rez-pill')) ib.insertAdjacentHTML('afterbegin', '<p class="sub-rez-pill">' + esc(S.t('rz_paid_by', { plan: a.plan_name || '' })) + '</p>');
    if (ib && !ib.querySelector('.sub-why-step2')) {
      var pill = ib.querySelector('.sub-rez-pill');
      if (pill) pill.insertAdjacentHTML('afterend', '<p class="sub-note sub-why-step2">' + esc(S.t(Number(a.total) > 0 ? 'w_total_delivery' : 'w_total_free', { price: S.money(a.total), plan: a.plan_name || '' })) + '</p>' +
        (a.breakdown && S.bdHtml ? S.bdHtml(a.breakdown) : ''));
    }
    if (am) am.textContent = S.money((Number(a.total) || 0) + shop);
    if (Number(a.total) <= 0 && !shop) {
      var b = d.querySelector('#rez-form .rez-step2-pay .btn.btngreen');
      if (b && !b.disabled) b.textContent = S.t('rz_finish');
    }
  }
  var show2 = MG._rezShowStep2;
  if (typeof show2 === 'function') {
    MG._rezShowStep2 = function () {
      var self = this, args = arguments, id = MG._rez && MG._rez.bookingId;
      var go = function () { var r = show2.apply(self, args); try { step2(); } catch (e) {} return r; };
      if (!id) return go();
      if (MG._rez._isResume) {
        return w.sb.from('bookings').select('subscription_id,total_price').eq('id', id).maybeSingle().then(function (r) {
          if (r && r.data && r.data.subscription_id) st.applied = { total: r.data.total_price, plan_name: (st.mine && st.mine.plan_name) || '' };
          return go();
        }, go);
      }
      st.applied = null;
      if (on()) {
        return S.rpc('apply_subscription_to_booking', { p_booking_id: id }).then(function (r) {
          var x = r.data || {};
          if (r.ok && x.success && x.ok !== false) {
            st.applied = { total: Number(x.total) || 0, plan_name: x.plan_name, confirmed: !!x.confirmed, breakdown: x.breakdown || null };
            MG._rez.bookingAmount = st.applied.total;
            return go();
          }
          MG._rezSubmitting = false;
          S.refusalDialog(r.missing ? { error: 'unavailable' } : x, 'booking', Object.assign({}, handlers, {
            regular: function () { st.use = false; render(); delivery(id).then(go); }
          }));
        });
      }
      return delivery(id).then(go);
    };
  }
  /* Běžná rezervace předplatitele s dopravou → sleva na dopravu (server přepočte, částka ze serveru). */
  function delivery(id) {
    if (!benefits()) return Promise.resolve();
    return S.rpc('apply_subscriber_delivery', { p_booking_id: id }).then(function (r) {
      var x = r.data || {};
      if (r.ok && x.success && x.applied && x.total != null) MG._rez.bookingAmount = Number(x.total);
    });
  }

  d.addEventListener('click', function (e) {
    var t = e.target;
    if (t.closest && t.closest('[data-sub-login]')) {
      if (MG._rezAuth && typeof MG._rezAuth._activateLoginPanel === 'function') MG._rezAuth._activateLoginPanel((d.getElementById('rez-email') || {}).value || '');
      else w.location.href = '/upravit-rezervaci';
      return;
    }
    if (t.closest && t.closest('[data-sub-again]')) { st.use = true; MG._rezUpdatePrice(); return; }
  });
  d.addEventListener('change', function (e) {
    if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-sub-use')) { st.use = !!e.target.checked; MG._rezUpdatePrice(); }
  });
  function init() {
    S.session().then(function (ses) {
      st.ses = ses;
      if (!ses) { st.mine = null; render(); return; }
      return S.mine(true).then(function (m) {
        st.mine = m;
        check();
      });
    });
  }
  // akce v pásu (zamítnutí) — data z aktuální kontroly
  d.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('#sub-rez-box [data-sub-act]') : null;
    if (!b) return;
    var a = b.getAttribute('data-sub-act');
    if (a === 'startnow') return S.startNow().then(function (ok) { if (ok) { st.mine = null; init(); } });
    if (handlers[a]) handlers[a](st.check || {});
  });
  if (w.sb && w.sb.auth && w.sb.auth.onAuthStateChange) {
    try { w.sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') { S.mine(true); init(); } }); } catch (e) {}
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', init); else init();
})(window, document);
