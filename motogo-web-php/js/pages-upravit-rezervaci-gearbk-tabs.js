/* ===== MotoGo24 — Upravit rezervaci: výpůjčka výbavy — záložky Velikosti a Odebrat kus =====
 * Velikosti (zdarma): RPC customer_update_gear_sizes(p_booking_id, p_sizes {key: velikost}) —
 *   stejné kusy, velikosti z ceníku (u samoobslužné pobočky v rozsahu samoobsluhy, gear-ss-cap.js),
 *   při kontrole skladu (get_gear_rental_availability) nejsou vyprodané velikosti k výběru.
 * Odebrat kus: RPC customer_remove_gear_item(p_booking_id, p_key) — vratka rozdílu ceny podle
 *   jednotného pravidla (čas do začátku výpůjčky, strop po posunu, sleva poměrně). Náhled počítá
 *   SERVER (stejné RPC s p_dry_run=true): nedotčené řádky drží uloženou cenu, přeceňuje se jen
 *   komplet, ze kterého kus odchází, vratka za zbývající dny — zákazník potvrzuje stejnou částku,
 *   jakou server vrátí. Místní přecenění (_gearQuote) jen v náhledu pro CMS. Poslední kus odebrat
 *   nejde (Storno).
 * Přidání kusu k zaplacené výpůjčce není samoobslužné (v1) — text s kontaktem.
 */
(function() {
  var MG = window.MG;
  var ER = (MG && MG._editRez) ? MG._editRez : null;
  if (!ER || !ER._isGear) return;

  function esc(v) { return ER._esc ? ER._esc(v) : String(v == null ? '' : v); }
  function days(b) { return ER._daysInclusive(ER._normIso(b.start_date), ER._normIso(b.end_date)); }
  function tabEl() { return document.getElementById('edit-rez-tab-content'); }
  function still(b, tab) { return ER.selectedBooking === b && ER.tab === tab && !!tabEl(); }
  // kódy customer_update_gear_sizes / customer_remove_gear_item (20261023b_h_edit, 20261023e_d_remove)
  var ERR = { not_found: 'editRez.err.notFound', wrong_status: 'editRez.err.wrongStatus', not_paid: 'editRez.err.notPaid',
    unauthenticated: 'editRez.pay.authRequired', not_editable: 'editRez.gearbk.errStarted', no_items: 'editRez.gearbk.sizesPick' };
  function errKey(code) {
    return (ER._gearErrKey && ER._gearErrKey(code)) || (code && Object.prototype.hasOwnProperty.call(ERR, code) ? ERR[code] : null);
  }
  function errText(code) { return MG.t(errKey(code) || 'editRez.err.generic'); }
  function manual(b, amount) {
    return amount > 0 && !b.stripe_payment_intent_id ? '<br><span class="muted">' + MG.t('editRez.refund.manualNote') + '</span>' : '';
  }
  function done(html) {
    var el = tabEl();
    if (!el) return;
    el.innerHTML = '<div class="edit-rez-success-box"><h3>✓</h3><p>' + html + '</p><button type="button" class="btn btngreen-small" id="edit-rez-back-list">' +
      MG.t('editRez.list.title') + '</button></div>';
    document.getElementById('edit-rez-back-list').addEventListener('click', async function() {
      ER.selectedBooking = null;
      await ER._loadBookings();
      ER._goto('list');
    });
  }
  function rpc(name, args) {
    return Promise.resolve(window.sb.rpc(name, args)).then(function(r) {
      var d = r && r.data;
      if (r && r.error) return { error: r.error.message || r.error.code || 'error' };
      return d || { error: 'error' };
    });
  }

  // ---- Velikosti ----
  async function loadAvail(b) {
    if (!window.sb || ER._isMockMode || !b.branch_id) return null;
    try {
      var r = await window.sb.rpc('get_gear_rental_availability', { p_branch_id: b.branch_id,
        p_start: ER._normIso(b.start_date), p_end: ER._normIso(b.end_date) });
      return r && r.data && r.data.enabled && r.data.sizes ? r.data.sizes : null;
    } catch (e) { return null; }
  }

  ER._renderGearSizesTab = async function() {
    var b = ER.selectedBooking, el = tabEl();
    if (!b || !el) return;
    el.innerHTML = '<h3>' + MG.t('editRez.gearbk.sizesTitle') + '</h3><p class="muted">' + MG.t('editRez.loading') + '</p>';
    var res = await Promise.all([ER._gearPricesLoad(), loadAvail(b)]);
    if (!still(b, 'gsizes')) return;
    var avail = res[1], ss = ER._gearIsSS(b);
    var items = ER._gearItems(b).filter(function(i) { return i.size && !i.extra; });
    var orig = {}, sel = {};
    items.forEach(function(i) { orig[i.key] = sel[i.key] = i.size; });
    function chips(it) {
      var row = ER._gearRow(it.key), list = (row && row.sizes && row.sizes.length) ? row.sizes.slice() : [it.size];
      if (MG._ssCapGearSizes) list = MG._ssCapGearSizes(it.key, list, ss, false);
      if (list.indexOf(orig[it.key]) < 0) list.unshift(orig[it.key]);
      return list.map(function(s) {
        var out = avail && avail[it.key] && avail[it.key][s] === 0 && s !== orig[it.key];
        return '<button type="button" class="size-chip erez-gsz' + (sel[it.key] === s ? ' active' : '') + '" data-k="' + esc(it.key) + '" data-s="' + esc(s) + '"' +
          (out ? ' disabled title="' + esc(MG.t('editRez.gearbk.soldOut')) + '"' : '') + '>' + esc(s) + '</button>';
      }).join('');
    }
    function changed() { return items.filter(function(i) { return sel[i.key] !== orig[i.key]; }); }
    function draw() {
      var ch = changed();
      el.innerHTML = '<h3>' + MG.t('editRez.gearbk.sizesTitle') + '</h3><p>' + MG.t('editRez.gearbk.sizesIntro') + '</p>' +
        (ss ? '<p class="muted erez-gear-ss">ⓘ ' + MG.t('editRez.gearbk.ssLimits') + '</p>' : '') +
        items.map(function(it) {
          return '<div class="erez-gsz-row"><div class="erez-gsz-label">' + esc(ER._gearLabel(it.key)) + '</div><div class="erez-gsz-chips">' + chips(it) + '</div></div>';
        }).join('') +
        '<div class="edit-rez-price-summary" aria-live="polite">' + (ch.length ? ch.map(function(i) {
          return esc(ER._gearLabel(i.key)) + ': <s>' + esc(orig[i.key]) + '</s> → <strong>' + esc(sel[i.key]) + '</strong>';
        }).join('<br>') + '<div class="muted">' + MG.t('editRez.gearbk.sizesFree') + '</div>' : '<span class="muted">' + MG.t('editRez.gearbk.sizesPick') + '</span>') + '</div>' +
        '<button type="button" class="btn btngreen" id="erez-gsz-save"' + (ch.length ? '' : ' disabled') + '>' + MG.t('editRez.gearbk.sizesSave') + '</button>' +
        '<p class="erez-gear-note">' + MG.t('editRez.gearbk.addItemNote') + '</p>';
      el.querySelectorAll('.erez-gsz').forEach(function(btn) {
        btn.addEventListener('click', function() {
          if (btn.disabled) return;
          sel[btn.getAttribute('data-k')] = btn.getAttribute('data-s');
          draw();
        });
      });
      var save = document.getElementById('erez-gsz-save');
      save.addEventListener('click', function() { if (changed().length && !ER.busy) submit(save); });
    }
    async function submit(btn) {
      ER._setBusy(true);
      btn.disabled = true;
      try {
        // jen změněné kusy — server ověřuje každý poslaný klíč (ceník, samoobsluha), nedotčený kus
        // s velikostí, která mezitím z ceníku zmizela, by jinak shodil celou změnu (bad_size)
        var ch = {};
        changed().forEach(function(i) { ch[i.key] = sel[i.key]; });
        var d = await rpc('customer_update_gear_sizes', { p_booking_id: b.id, p_sizes: ch });
        if (!d || d.error || d.success === false) {
          console.error('[editRez] gear sizes failed', d);
          ER._showError(errText(d && d.error));
          btn.disabled = false;
          return;
        }
        done(MG.t('editRez.gearbk.sizesSaved'));
      } catch (e) {
        console.error('[editRez] gear sizes exception', e);
        ER._showError(MG.t('editRez.err.generic'));
        btn.disabled = false;
      } finally { ER._setBusy(false); }
    }
    draw();
  };

  // ---- Odebrat kus ----
  // Jen náhled pro CMS (bez serveru): zbylé kusy přeceněné aktuálním ceníkem.
  function localPreview(b, key) {
    var n = days(b), T = window.MGGearTier, rows = (ER._gearPriceRows || []).map(function(r) {
      return { key: r.key, kind: r.kind, includes: r.includes || [], p: Number(r.price_per_day || 0), n: r.price_next_day, l: r.price_long_day };
    });
    if (!rows.length) return null;
    var keep = ER._gearItems(b).filter(function(i) { return i.key !== key && !i.extra; }).map(function(i) { return i.key; });
    var extras = (b.gear_lines || []).filter(function(l) { return l.kind === 'extra' && l.key !== key; });
    var old = ER._gearTotalFor(b, n), neu = T.quote(rows, keep, n).total + extras.reduce(function(s, l) { return s + T.line(l, n); }, 0);
    var pct = ER._refundPercentFor(b), diff = Math.max(0, old - neu);
    return { total: old - diff, noSaving: !(diff > 0), pct: pct, refund: ER._refundNet(b, Math.round(diff * pct / 100)) };
  }
  // Náhled ze serveru (p_dry_run): stejný výpočet jako ostré odebrání.
  async function serverPreview(b, key) {
    try {
      var d = await rpc('customer_remove_gear_item', { p_booking_id: b.id, p_key: key, p_dry_run: true });
      if (!d || d.error || d.success === false) return { error: (d && d.error) || 'error' };
      var oldPd = Number(d.old_per_day != null ? d.old_per_day : b.gear_per_day || 0), newPd = Number(d.new_per_day);
      if (d.new_per_day == null || !isFinite(newPd)) return null;
      return { perDay: ER._gearTiered(b) ? null : newPd, total: ER._gearTiered(b) && d.new_total != null ? Number(d.new_total) : null, noSaving: typeof d.price_unchanged === 'boolean' ? d.price_unchanged : !(newPd < oldPd),
        pct: Number(d.refund_percent || 0), refund: Number(d.refund_amount || 0) };
    } catch (e) { return { error: 'error' }; }
  }
  ER._gearRemovePreview = function(b, key) { return ER._isMockMode || !window.sb ? Promise.resolve(localPreview(b, key)) : serverPreview(b, key); };
  // 0 % od serveru při pásmu > 0 = strop po posunu (u výbavy ho web z dat RPC nepozná)
  function zeroWhy(b) { return ER._refundTier(b) > 0 ? MG.t('editRez.refund.whyCap') : ER._refundZeroReason(b); }

  ER._renderGearRemoveTab = async function() {
    var b = ER.selectedBooking, el = tabEl();
    if (!b || !el) return;
    el.innerHTML = '<h3>' + MG.t('editRez.gearbk.removeTitle') + '</h3><p class="muted">' + MG.t('editRez.loading') + '</p>';
    await ER._gearPricesLoad();
    if (!still(b, 'gremove')) return;
    var items = ER._gearItems(b), pick = null, prev = {};
    function summary() {
      var p = pick ? prev[pick] : null;
      if (!pick) return { html: '<span class="muted">' + MG.t('editRez.gearbk.removePick') + '</span>', ok: false };
      if (p === 'loading') return { html: '<span class="muted">' + MG.t('editRez.loading') + '</span>', ok: false };
      if (p && p.error) {
        // známá odmítnutí serveru (už převzato, poslední kus…) — odebrání by stejně neprošlo
        return errKey(p.error) ? { html: '<div class="error">' + errText(p.error) + '</div>', ok: false }
          : { html: '<span class="muted">' + MG.t('editRez.gearbk.removeServerCalc') + '</span>', ok: true };
      }
      if (!p) return { html: '<span class="muted">' + MG.t('editRez.gearbk.removeServerCalc') + '</span>', ok: true };
      return { ok: true, html: (p.perDay != null ? '<div class="erez-loc-calc-row"><span>' + MG.t('editRez.gearbk.newPerDay') + '</span><strong>' + MG.formatPrice(p.perDay) + '</strong></div>'
          : p.total != null ? '<div class="erez-loc-calc-row"><span>' + MG.t('editRez.gearbk.addRowTotal') + '</span><strong>' + MG.formatPrice(p.total) + '</strong></div>' : '') +
        '<div class="line ' + (p.noSaving ? 'refund-none' : p.pct === 100 ? 'refund-full' : p.pct === 50 ? 'refund-half' : 'refund-none') + '">' +
        (p.noSaving ? MG.t('editRez.gearbk.removeNoSaving') : p.pct === 0 ? MG.formatPrice(0) + ' — ' + zeroWhy(b) :
        MG.t('editRez.shorten.refund', { amount: MG.formatPrice(p.refund), percent: p.pct })) + '</div>' };
    }
    function choose(k) {
      pick = pick === k ? null : k;
      if (pick && !prev[pick]) {
        var key = pick;
        prev[key] = 'loading';
        ER._gearRemovePreview(b, key).then(function(p) {
          prev[key] = p || null;
          if (still(b, 'gremove') && pick === key) draw();
          if (p && p.error && !errKey(p.error)) delete prev[key]; // výpadek spojení: další výběr zkusí znovu
        });
      }
      draw();
    }
    function draw() {
      var sum = summary();
      el.innerHTML = '<h3>' + MG.t('editRez.gearbk.removeTitle') + '</h3><p>' + MG.t('editRez.gearbk.removeIntro') + '</p>' +
        ER._refundRuleHtml(b) +
        '<div class="erez-gear-remove-list">' + items.map(function(i) {
          return '<button type="button" class="erez-gear-remove-item' + (pick === i.key ? ' active' : '') + '" data-k="' + esc(i.key) + '" aria-pressed="' + (pick === i.key) + '">' +
            esc(ER._gearLabel(i.key, i.label)) + (i.size ? ' <span class="muted">' + esc(i.size) + '</span>' : '') + (i.qty > 1 ? ' <span class="muted">' + i.qty + '×</span>' : '') + '</button>';
        }).join('') + '</div><div class="edit-rez-price-summary" aria-live="polite">' + sum.html + '</div>' +
        '<button type="button" class="btn btnred" id="erez-gear-remove-cta"' + (sum.ok ? '' : ' disabled') + '>' + MG.t('editRez.gearbk.removeCta') + '</button>' +
        '<p class="erez-gear-note">' + MG.t('editRez.gearbk.removeLastNote') + '</p>' + ER._stornoBoxHtml();
      el.querySelectorAll('.erez-gear-remove-item').forEach(function(btn) {
        btn.addEventListener('click', function() { choose(btn.getAttribute('data-k')); });
      });
      document.getElementById('erez-gear-remove-cta').addEventListener('click', function() {
        if (!pick || ER.busy || !summary().ok) return;
        var key = pick;
        ER._confirmDialog(MG.t('editRez.gearbk.removeConfirm', { item: esc(ER._gearLabel(key)) }), function() { submit(key); },
          { yesLabel: MG.t('editRez.gearbk.removeYes'), noLabel: MG.t('editRez.cancel.confirmNo'), danger: true });
      });
    }
    async function submit(key) {
      ER._setBusy(true);
      try {
        var d = await rpc('customer_remove_gear_item', { p_booking_id: b.id, p_key: key });
        if (!d || d.error || d.success === false) {
          console.error('[editRez] gear remove failed', d);
          ER._showError(errText(d && d.error));
          return;
        }
        var amt = Number(d.refund_amount || 0), pct = d.refund_percent != null ? d.refund_percent : 0, item = esc(ER._gearLabel(key));
        done((amt > 0 ? MG.t('editRez.gearbk.removeSuccess', { item: item, amount: MG.formatPrice(amt), percent: pct })
          : MG.t('editRez.gearbk.removeSuccessNoRefund', { item: item })) + manual(b, amt));
      } catch (e) {
        console.error('[editRez] gear remove exception', e);
        ER._showError(MG.t('editRez.err.generic'));
      } finally { ER._setBusy(false); }
    }
    draw();
  };
})();
