/* MotoGo24 Předplatné — dny navíc už při zakládání rezervace přes limit tarifu (P13 D, P10 §5 „Doplatit {n} za {cena}“).
   Načítá se PŘED subscription-booking.js. Server (apply_subscription_to_booking) výpůjčku delší než tarif odmítne
   (sub_too_long) a dny navíc umí jen jako doplatek ÚPRAVY (subscription_change_booking + process-payment
   type 'subscription_extra'). Proto web vede zákazníka dvěma kroky, které za něj spojí:
   1) rezervace se založí na dny v rámci tarifu (0 Kč, potvrzená serverem) — běžný postup beze změny,
   2) po dokončení ho web sám přenese do úpravy rezervace (Termín a motorka) s předvyplněným koncem a rovnou
      nabídne doplatek kartou, převodem / QR nebo kryptoměnou. Bez doplatku zůstane rezervace v délce tarifu.
   Cenu dnů navíc říká VŽDY server (subscription_check_booking.params, pak suchý běh změny). */
(function (w, d) {
  var S = w.MGSub, MG = w.MG;
  if (!S || !MG || !MG._rez || !w.fetch || !w.Response) return;
  var KEY = 'mg_sub_extra', picking = false;
  S.extraOk = true;

  function get() { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function set(v) { try { if (v) sessionStorage.setItem(KEY, JSON.stringify(v)); else sessionStorage.removeItem(KEY); } catch (e) {} }
  function addDays(iso, n) { var p = String(iso).split('-'); return S.iso(new Date(+p[0], +p[1] - 1, +p[2] + n)); }
  function match(e, s) { return !!e && e.moto === s.moto && e.start === s.start && s.end === e.short; }
  S.extraGet = get; S.extraSet = set;

  /* Klik na „Doplatit {n} za {cena}“: zapamatovat požadovaný konec, výběr zkrátit na limit tarifu. */
  S.extraStart = function (x, s, pick) {
    var p = (x && x.params) || {}, max = Number(p.max_days) || 0;
    if (!s.moto || !s.start || !s.end || max < 1) return;
    set({ moto: s.moto, start: s.start, end: s.end, 'short': addDays(s.start, max - 1), n: Number(p.extra_days) || 0, price: Number(p.extra_price) || 0, max: max });
    picking = true;
    try { pick(s.start, max); } finally { picking = false; }
  };
  /* Řádek pod pásem „Hrazeno předplatným“ (volá subscription-booking.js po každém vykreslení). */
  S.extraNote = function (el, s, ok) {
    var e = get();
    if (!e || e.booking) return;
    if (picking) return;
    if (!match(e, s)) { if (s.moto && s.start && s.end) set(null); return; }
    if (!ok || !el) return;
    var host = el.querySelector('.sub-rez') || el;
    host.insertAdjacentHTML('beforeend', '<p class="sub-note sub-extra-note" role="status">' + S.esc(S.t('rz_extra_note', {
      days: S.days(e.max), n: S.days(e.n), price: S.money(e.price), date: S.date(e['short']), end: S.date(e.end) })) +
      ' <button type="button" class="btn-link" data-sub-extra-off>' + S.esc(S.t('rz_extra_off')) + '</button></p>');
  };
  S.extraStep2 = function (box) {
    var e = get();
    if (!e || !e.booking || !box || box.querySelector('.sub-extra-note')) return;
    box.insertAdjacentHTML('beforeend', '<p class="sub-note sub-extra-note">' + S.esc(S.t('rz_extra_step2', { n: S.days(e.n), price: S.money(e.price), end: S.date(e.end) })) + '</p>');
  };
  d.addEventListener('click', function (ev) {
    if (!(ev.target.closest && ev.target.closest('[data-sub-extra-off]'))) return;
    set(null);
    if (typeof MG._rezUpdatePrice === 'function') MG._rezUpdatePrice();
  });

  /* Po úspěšném uplatnění předplatného si k požadavku uložit číslo rezervace. */
  var rpc = S.rpc;
  S.rpc = function (fn, args) {
    var p = rpc.apply(this, arguments);
    if (fn !== 'apply_subscription_to_booking') return p;
    return p.then(function (r) {
      var e = get(), x = r.data || {}, rz = MG._rez || {};
      if (!e || !r.ok || !x.success || x.ok === false) return r;
      if (!match(e, { moto: rz.motoId || rz.selectedMotoId || '', start: S.iso(rz.startDate), end: S.iso(rz.endDate) })) { set(null); return r; }
      e.booking = args && args.p_booking_id; e.at = Date.now();
      set(e);
      return r;
    });
  };

  function editUrl(e) {
    var lp = new URLSearchParams(w.location.search).get('lang');
    return w.location.origin + '/upravit-rezervaci?edit_booking=' + encodeURIComponent(e.booking) + '&edit_tab=sub&sub_end=' + encodeURIComponent(e.end) +
      (lp ? '&lang=' + encodeURIComponent(lp) : '');
  }
  /* Dokončení rezervace za 0 Kč (process-payment vrátí „zdarma / už zaplaceno“): místo potvrzovací stránky
     rovnou úprava s doplatkem. Rezervace s placeným přistavením jde běžnou platbou — dny navíc pak nabídne
     úprava rezervace (požadavek zůstává uložený v prohlížeči). */
  var native = w.fetch;
  w.fetch = function (input, init) {
    var self = this, args = arguments, url = typeof input === 'string' ? input : (input && input.url) || '';
    var res = native.apply(self, args), e = get();
    if (!e || !e.booking || url.indexOf('/functions/v1/process-payment') < 0 || !init || typeof init.body !== 'string') return res;
    var body = null;
    try { body = JSON.parse(init.body); } catch (x) {}
    if (!body || body.type !== 'booking' || body.booking_id !== e.booking || body.shop_order_id) return res;
    return res.then(function (resp) {
      return resp.clone().json().catch(function () { return null; }).then(function (j) {
        var free = j && !j.checkout_url && ((j.success && (j.free || j.already_paid)) || j.code === 'already_paid');
        if (!free) return resp;
        return new w.Response(JSON.stringify({ success: true, checkout_url: editUrl(e) }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      });
    });
  };
})(window, document);
