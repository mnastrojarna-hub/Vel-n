/* ===== MotoGo24 — Upravit rezervaci: „Přidat kus“ — zápis, doplatek a výsledek platby (2026-12-04) =====
 * Nezaplacená výpůjčka / doplatek 0 Kč: customer_add_gear_item (ostré volání) zapíše kus hned;
 *   qr_pending:true = zákazník už měl platební údaje pro převod a částka se změnila → vyžádat je znovu
 *   (edge qr-payment {booking_id}) a ukázat nové.
 * Zaplacená výpůjčka s doplatkem: kus zapisuje až SERVER po připsání peněz. Platba jde stejným voláním
 *   jako každý doplatek úpravy — process-payment {type:'extension', mode:'checkout', change:{_gear_add}};
 *   volbu „kartou / QR“ a potvrzení převodu řeší beze změny pages-upravit-rezervaci-bank.js.
 * Po návratu z karty (?paid_booking&session_id) říká výsledek server (complete_extension). Že šlo
 *   o přidání kusu, pozná stránka podle značky editRez_gearadd_<id> se session_id této platby —
 *   bez ní (jiný prohlížeč, jiná úprava) běží dosavadní postup pages-upravit-rezervaci-paid.js.
 * Klient kus po platbě NIKDY nezapisuje sám (žádný editRez_pending_*).
 */
(function () {
  var MG = window.MG;
  var ER = (MG && MG._editRez) ? MG._editRez : null;
  var A = ER && ER._gearAdd;
  if (!A) return;

  var t = A.t, esc = A.esc;
  var KEY = 'editRez_gearadd_', MAX_AGE = 3 * 3600 * 1000, POLL = 20, POLL_MS = 2000;
  var PAID = ['paid', 'partial_refund', 'refund_pending'];
  var RPC_REASON = { already_has_item: 1, out_of_stock: 1, bad_size: 1, bad_item: 1, not_editable: 1, disabled: 1, not_found: 1, unauthenticated: 1 };
  var RELOAD = { already_has_item: 1, out_of_stock: 1, not_editable: 1, disabled: 1 };
  var PAY_ERR = { stale_booking: 'addErrStale', amount_mismatch: 'addErrAmount', payment_in_progress: 'addErrBusy', payment_uncertain: 'addErrBusy',
    validation_unavailable: 'addErrVerify', auth_required: 'addErrAuth', forbidden: 'addErrNotFound', wrong_status: 'addErrNotEditable' };
  var WHY_PAID = { out_of_stock: 'addWhyPaidStock', gear_price_changed: 'addWhyPaidPrice', already_has_item: 'addErrHas',
    not_editable: 'addErrNotEditable', bad_size: 'addErrSize', bad_item: 'addErrItem', disabled: 'addErrDisabled' };

  function own(o, k) { return !!k && Object.prototype.hasOwnProperty.call(o, k); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function cfg() { return window.MOTOGO_CONFIG || {}; }
  function find(id) { return (ER.bookings || []).filter(function (x) { return x && x.id === id; })[0] || null; }
  function mark(id, v) {
    try { if (v) localStorage.setItem(KEY + id, JSON.stringify(v)); else localStorage.removeItem(KEY + id); } catch (e) { /* noop */ }
  }
  function readMark(id) {
    try {
      var raw = localStorage.getItem(KEY + id), m = raw ? JSON.parse(raw) : null;
      if (m && m.sid && m.ts && Date.now() - m.ts < MAX_AGE) return m;
      if (raw) localStorage.removeItem(KEY + id); // stará / nečitelná značka
      return null;
    } catch (e) { return null; }
  }
  async function token() {
    var s = await window.sb.auth.getSession();
    return (s && s.data && s.data.session && s.data.session.access_token) || '';
  }
  function edge(tok, body) {
    return fetch(cfg().SUPABASE_URL + '/functions/v1/process-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok, apikey: cfg().SUPABASE_ANON_KEY },
      body: JSON.stringify(body)
    });
  }
  /** Rezervace znovu ze serveru (nabídku „Přidat kus“ tím _loadBookings zahodí). */
  async function refresh(id) {
    try { await ER._loadBookings(); } catch (e) { /* noop */ }
    var nb = find(id);
    if (nb) ER.selectedBooking = nb;
    return nb;
  }

  // ---- Potvrzení ze záložky ----
  A.confirm = async function (b, q, ctl) {
    if (ER.busy || !q || !q.key) return;
    ER._setBusy(true);
    try {
      if (q.payment_required) await pay(b, q, ctl); else await apply(b, q, ctl);
    } catch (e) {
      console.error('[editRez] gear add exception', e);
      ctl.message(t('addErrFailed'));
    } finally { ER._setBusy(false); }
  };

  async function apply(b, q, ctl) {
    var d = await A.rpc('customer_add_gear_item', { p_booking_id: b.id, p_key: q.key, p_size: q.size, p_dry_run: false });
    if (d.success === true && d.applied !== false) return applied(b, q, d);
    if (d.error === 'payment_required') {
      // výpůjčka je mezitím zaplacená → ukázat doplatek a nechat zákazníka potvrdit platbu
      return void ctl.quote(Object.assign({}, q, d, { success: true, error: null, mode: 'paid', payment_required: true }));
    }
    console.error('[editRez] gear add failed', d && d.error);
    ctl.message(A.errText(d.error, d.reason));
    if (RELOAD[d.error]) ctl.reload();
  }

  async function applied(b, q, d) {
    var id = b.id, unpaid = (d.mode || q.mode) === 'unpaid', qr = unpaid && d.qr_pending === true;
    var nb = await refresh(id);
    var el = A.tabEl();
    if (!el) return;
    var total = d.new_total != null ? d.new_total : q.new_total;
    el.innerHTML = '<div class="edit-rez-success-box erez-gadd-done"><h3>✓</h3><p>' + t('addDone', { item: esc(A.label(q.key)), size: esc(q.size) }) + ' ' +
      (unpaid ? t('addDoneUnpaid', { total: MG.formatPrice(Number(total || 0)) }) : t('addDoneMail')) + '</p>' +
      '<div class="erez-gadd-btns">' + (unpaid && !qr ? '<button type="button" class="btn btngreen" id="erez-gadd-paybk">' + t('addPayBooking') + '</button>' : '') +
      '<button type="button" class="btn btngreen-small" id="erez-gadd-detail">' + MG.t('editRez.tab.detail') + '</button></div></div>' +
      (qr ? '<div class="erez-gadd-qr" id="erez-gadd-qr"></div>' : '');
    document.getElementById('erez-gadd-detail').addEventListener('click', function () {
      if (!nb) { ER.selectedBooking = null; return ER._goto('list'); }
      ER.tab = 'detail'; ER._renderDetail();
    });
    var pb = document.getElementById('erez-gadd-paybk');
    if (pb) pb.addEventListener('click', function () { ER._resumePending(id); });
    if (qr) requestQr(id, document.getElementById('erez-gadd-qr'));
    else if (unpaid && window.MGCryptoPay && window.MGCryptoPay.gearAddCheck) window.MGCryptoPay.gearAddCheck(id, el, total); // kryptoměnou: nová částka
  }

  /** Částka se změnila → nové platební údaje ze serveru (stejný VS, nová částka). */
  function requestQr(id, host) {
    var B = window.MGBankQR;
    function fail() {
      host.innerHTML = '<p class="error" role="alert">' + esc(t('addQrFail')) + '</p><a class="btn btngreen" href="/pujceni-obleceni?resume=' +
        encodeURIComponent(id) + '&flow=qr">' + esc((B && B.T && B.T.payBtn) || t('addPayBooking')) + '</a>';
    }
    if (!B || !B.edge) return fail();
    host.innerHTML = '<p class="muted">' + MG.t('editRez.loading') + '</p>';
    B.edge('qr-payment', { booking_id: id, locale: cfg().LANG || 'cs' }).then(function (x) {
      if (!document.body.contains(host)) return;
      if (x && x.error === 'already_paid') { host.innerHTML = ''; return; }
      if (!x || !x.success || !x.vs) return fail();
      host.innerHTML = '<p class="erez-gadd-qrnote" role="status">' + esc(t('addQrChanged')) + '</p><div></div>';
      var ctl = B.mount(host.lastChild, x, {
        sub: B.sub(B.T.subGear, x.booking_number || ''),
        onCard: function (c) { c.stop(); ER._resumePending(id); }
      });
      ctl.watch(B.watch(function () {
        return window.sb.rpc('get_web_gear_booking', { p_booking_id: id, p_session_id: null });
      }, function (r) {
        var g = r && !r.error ? r.data : null;
        if (!g) return false;
        if (PAID.indexOf(g.payment_status) >= 0) { ctl.done('ok', t('addQrPaid')); return true; }
        if (g.status === 'cancelled') { ctl.done('bad', B.T.cancelled); return true; }
        return false;
      }));
    }, fail);
  }

  // ---- Doplatek zaplacené výpůjčky ----
  async function pay(b, q, ctl) {
    var tok = await token();
    if (!tok) return void ctl.message(t('addErrAuth'));
    var lp = null;
    try { lp = new URLSearchParams(window.location.search).get('lang'); } catch (e) { /* noop */ }
    var base = window.location.origin + '/upravit-rezervaci?', ls = lp ? '&lang=' + encodeURIComponent(lp) : '';
    if (ER._saveResume) ER._saveResume('gadd', { key: q.key, size: q.size });
    var resp = await edge(tok, {
      type: 'extension', mode: 'checkout', booking_id: b.id, amount: Number(q.amount_due),
      change: { _gear_add: { key: q.key, size: q.size }, _base: { p: Number(q.old_total != null ? q.old_total : b.total_price) }, new_total: q.new_total },
      locale: cfg().LANG || 'cs',
      success_url: base + 'paid_booking=' + b.id + '&session_id={CHECKOUT_SESSION_ID}' + ls,
      cancel_url: base + 'edit_booking=' + b.id + '&edit_tab=gadd' + ls
    });
    var j = await resp.json().catch(function () { return null; });
    var url = j && (j.checkout_url || j.url);
    if (resp.ok && url) {
      mark(b.id, j.session_id ? { sid: String(j.session_id), key: q.key, size: q.size, ts: Date.now() } : null);
      window.location.href = url;
      return;
    }
    mark(b.id, null);
    if (ER._clearResume) ER._clearResume();
    // doplatek do 1 Kč server neúčtuje a kus zapsal rovnou (odpověď bez platební adresy)
    if (resp.ok && j && j.success === true && (j.waived || j.applied)) return applied(b, q, { mode: 'paid', new_total: j.total_price });
    console.error('[editRez] gear add payment refused', resp.status, j && j.code, j && j.reason);
    return refused(b, q, j || {}, ctl);
  }

  async function refused(b, q, j, ctl) {
    var code = j.code, reason = j.reason, msg;
    // server: není co platit (výpůjčka není zaplacená / doplatek 0) → zapsat rovnou
    if (code === 'change_not_applicable' && reason === 'gear_add_free') return apply(b, q, ctl);
    if (code === 'pay_not_started' && j.error) return void ctl.message(j.error); // volba platby zavřena (text bank.js)
    if (code === 'change_not_applicable') msg = own(RPC_REASON, reason) ? A.errText(reason) : t('addErrUnavailable');
    else if (own(PAY_ERR, code)) msg = t(PAY_ERR[code]);
    else if (code === 'bank_unavailable' && window.MGBankQR) msg = window.MGBankQR.T.unavailable;
    else msg = ER._payErr ? ER._payErr((cfg().LANG || 'cs') === 'cs' ? j : { code: code, expected: j.expected }) : t('addErrFailed');
    if (code === 'stale_booking') {
      // výpůjčka se změnila jinde → načíst ji znovu a záložku otevřít s původním výběrem (cena se přepočítá)
      A.flash = { id: b.id, msg: msg };
      var nb = await refresh(b.id);
      if (!nb) { ER.selectedBooking = null; return void ER._goto('list'); }
      await A.load(nb);
      if (!A.avail(nb)) { A.flash = null; ER.tab = 'detail'; ER._renderDetail(); return void ER._showError(msg); }
      ER._resumeUi = { key: q.key, size: q.size }; ER._resumeUiTab = 'gadd';
      ER.tab = 'gadd';
      return void ER._renderDetail();
    }
    ctl.message(msg);
    if (code === 'amount_mismatch') ctl.requote();
    else if (code === 'change_not_applicable' && RELOAD[reason]) ctl.reload();
  }

  // ---- Návrat z platby kartou ----
  function sessionId() {
    try {
      var s = new URL(window.location.href).searchParams.get('session_id') || '';
      return /^cs_[A-Za-z0-9_]+$/.test(s) ? s : null;
    } catch (e) { return null; }
  }
  async function ask(sid) {
    var tok = await token();
    if (!tok) return null;
    var res = await edge(tok, { action: 'complete_extension', session_id: sid });
    var j = await res.json().catch(function () { return null; });
    if (j && typeof j.state === 'string') return j;
    return res.status === 503 ? { state: 'retry' } : null;
  }

  var outcome = null;
  var innerApply = ER._applyPendingAfterPayment;
  ER._applyPendingAfterPayment = async function (id) {
    outcome = null;
    var m = readMark(id), sid = sessionId();
    if (!m || !sid || m.sid !== sid) return innerApply ? innerApply.apply(this, arguments) : false;
    ER._paidOutcome = null;
    ER._paidByServer = false;
    var r = null;
    for (var i = 0; i < POLL; i++) {
      try { r = await ask(sid); } catch (e) { r = null; }
      if (!r || (r.state !== 'pending' && r.state !== 'retry')) break;
      await sleep(POLL_MS);
    }
    var s = r && r.state, o = { id: id, key: m.key, size: m.size, kind: 'finishing' };
    if (s === 'applied' || s === 'already_applied') { ER._paidByServer = true; o.kind = r.duplicate_refunded ? 'dup' : 'done'; }
    else if (s === 'failed') { o.kind = 'failed'; o.reason = r.reason || null; o.staff = r.refund === 'staff'; o.amount = r.amount; }
    else if (s === 'not_paid') o.kind = 'notPaid';
    mark(id, null);
    if (ER._clearResume) ER._clearResume();
    outcome = o;
    return true; // výsledek ukáže _paidPickup níže — nikdy obecná chyba jádra
  };

  function amountText(n) {
    if (n == null || n === '' || !isFinite(Number(n))) return '';
    return MG.fmtCzkExact ? MG.fmtCzkExact(n) : MG.formatPrice(Number(n)); // vratka jde v Kč
  }
  function render(o) {
    var c = document.getElementById('edit-rez-content');
    if (!c) return;
    var old = document.getElementById('edit-rez-paid-outcome');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var sec = document.createElement('section');
    sec.className = 'edit-rez-card erez-gadd-outcome erez-gadd-outcome--' + o.kind;
    sec.id = 'edit-rez-paid-outcome';
    sec.setAttribute('role', 'status');
    var p = { item: A.label(o.key), size: o.size || '' }, title = '', body;
    if (o.kind === 'done') { title = '✓ ' + t('addPaidDoneTitle'); body = t('addPaidDone', p); }
    else if (o.kind === 'dup') body = t('addPaidDup');
    else if (o.kind === 'failed') {
      title = t('addPaidFailTitle');
      body = t(own(WHY_PAID, o.reason) ? WHY_PAID[o.reason] : 'addWhyPaidOther') + ' ' +
        t(o.staff ? 'addRefundStaff' : 'addRefundAuto', { amount: amountText(o.amount) });
    } else if (o.kind === 'notPaid') body = t('addPaidNotPaid');
    else body = t('addPaidFinishing');
    function add(tag, text) { var e = document.createElement(tag); e.textContent = text; sec.appendChild(e); return e; }
    if (title) add('h3', title);
    add('p', body);
    var row = document.createElement('div');
    row.className = 'erez-gadd-btns';
    function close() { if (sec.parentNode) sec.parentNode.removeChild(sec); }
    function btn(label, cls, tab) {
      var e = document.createElement('button');
      e.type = 'button'; e.className = cls; e.textContent = label;
      e.addEventListener('click', function () { close(); if (tab && ER._resumeEdit) ER._resumeEdit(o.id, tab); });
      row.appendChild(e);
    }
    if (o.kind === 'done' || o.kind === 'dup') btn(t('addShowBooking'), 'btn btngreen-small', 'detail');
    else if (o.kind === 'failed' || o.kind === 'notPaid') btn(t('addTryOther'), 'btn btngreen-small', 'gadd');
    if (o.kind !== 'finishing') btn(MG.t('editRez.paid.close'), 'btn btndark', null);
    if (row.childNodes.length) sec.appendChild(row);
    c.insertBefore(sec, c.firstChild);
    try { sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* noop */ }
  }

  var innerPickup = ER._paidPickup;
  ER._paidPickup = function () {
    var o = outcome;
    outcome = null;
    if (!o) return innerPickup ? innerPickup.apply(this, arguments) : undefined;
    render(o);
  };

  A._test = { render: render, readMark: readMark };
})();
