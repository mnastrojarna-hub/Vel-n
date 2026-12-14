/* MotoGo24 Předplatné — náhled storna a zkrácení v /upravit-rezervaci podle serveru (P13 A1/B2).
   Předplatitel se zaplaceným tarifem ruší a zkracuje každou rezervaci motorky se 100% vratkou, dokud ji
   nepřevzal; storno pásma se na něj nevztahují. Jediný zdroj procenta je RPC
   get_booking_cancel_terms(p_booking_id) → {success, refund_pct, free_cancel, reason, refund_amount}.
   Web má procento na jednom místě (MG._editRez._refundPercentFor, viz pages-upravit-rezervaci-refund.js) —
   tady se jen přebíjí hodnotou ze serveru. RPC chybí / selže → počítá se jako dosud (pásma).
   Skutečnou vratku při potvrzení počítá vždy server (cancel_booking_tracked, shorten_booking_with_refund). */
(function (w, d) {
  var S = w.MGSub, MG = w.MG;
  if (!S || !MG || !MG._editRez) return;
  var E = MG._editRez, cache = {}, off = false, TTL = 60000;
  if (typeof E._refundPercentFor !== 'function') return;

  function pct(x) { return Math.max(0, Math.min(100, Math.round(Number(x.refund_pct)))); }
  function get(b) {
    var c = b && cache[b.id];
    return c && c.x && Date.now() - c.at < TTL * 5 ? c.x : null;
  }
  function wanted(b) {
    return !!b && !!b.id && b.booking_kind !== 'gear' && ['pending', 'reserved', 'active'].indexOf(b.status) >= 0;
  }
  function load(b) {
    if (off || !wanted(b)) return;
    var c = cache[b.id];
    if (c && (c.p || Date.now() - c.at < TTL)) return;
    var prev = c && c.x ? c.x : null;
    c = cache[b.id] = { at: Date.now(), x: prev, p: true };
    S.rpc('get_booking_cancel_terms', { p_booking_id: b.id }).then(function (r) {
      var x = r.data;
      c.p = false;
      if (r.missing) { off = true; return; }
      if (!r.ok || !x || x.success === false || x.error || !isFinite(Number(x.refund_pct))) { c.at = Date.now() - TTL + 15000; return; }
      var was = prev ? pct(prev) + '|' + !!prev.free_cancel : core(b) + '|false';
      c.x = x; c.at = Date.now();
      var cur = E.selectedBooking;
      /* překreslit jen záložky s náhledem vratky — rozpracovaný formulář jiné záložky se nesmí smazat */
      if (cur && cur.id === b.id && was !== pct(x) + '|' + !!x.free_cancel && typeof E._renderDetail === 'function' &&
          ['cancel', 'shorten', 'detail', '', undefined, null].indexOf(E.tab) >= 0) {
        try { E._renderDetail(); } catch (e) {}
      }
    });
  }
  var pf = E._refundPercentFor;
  function core(b) { try { return pf.call(E, b); } catch (e) { return -1; } }
  E._refundPercentFor = function (b) {
    var x = get(b);
    load(b);
    return x ? pct(x) : pf.apply(this, arguments);
  };
  function free(b) { var x = get(b); return !!(x && x.free_cancel); }
  function note(k) { return '<p class="erez-refund-note sub-ok sub-free-cancel sub-fc-rule">' + S.esc(S.t(k)) + '</p>'; }

  if (typeof E._refundRuleHtml === 'function') {
    var rule = E._refundRuleHtml;
    E._refundRuleHtml = function (b) { return free(b) ? note('fc_rule') : rule.apply(this, arguments); };
  }
  if (typeof E._refundCapHtml === 'function') {
    var cap = E._refundCapHtml;
    E._refundCapHtml = function (b) { return free(b) ? '' : cap.apply(this, arguments); };
  }
  if (typeof E._stornoBoxHtml === 'function') {
    var box = E._stornoBoxHtml;
    E._stornoBoxHtml = function () {
      var h = box.apply(this, arguments);
      return free(E.selectedBooking) && typeof h === 'string' ? h.replace('</aside>', '<p class="edit-rez-storno-note sub-ok sub-free-cancel">' + S.esc(S.t('fc_box')) + '</p></aside>') : h;
    };
  }
  if (typeof E._renderTabCancel === 'function') {
    var tab = E._renderTabCancel;
    E._renderTabCancel = function () {
      var r = tab.apply(this, arguments);
      try {
        var b = E.selectedBooking, c = d.getElementById('edit-rez-tab-content');
        var line = c && c.querySelector('.edit-rez-refund-line');
        if (free(b) && c && !c.querySelector('.sub-fc-rule')) {
          if (line) line.insertAdjacentHTML('afterend', note('fc_rule')); else c.insertAdjacentHTML('beforeend', note('fc_rule'));
        }
      } catch (e) {}
      return r;
    };
  }
  /* podmínky načíst hned při otevření rezervace, ať je náhled správně už při prvním otevření záložky */
  var detail = E._renderDetail;
  if (typeof detail === 'function') {
    E._renderDetail = function () {
      try { load(E.selectedBooking); } catch (e) {}
      return detail.apply(this, arguments);
    };
  }
  if (w.sb && w.sb.auth && w.sb.auth.onAuthStateChange) {
    try { w.sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') cache = {}; }); } catch (e) {}
  }
})(window, document);
