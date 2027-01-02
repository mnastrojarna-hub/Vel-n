/* ===== MotoGo24 — předvyplnění formuláře z AI chatu (2026-12-18) =====
   AI asistent rezervace sám NEZAKLÁDÁ: posbírá údaje a pošle odkaz /rezervace?…&ai=1 nebo
   /pujceni-obleceni?…&ai=1, /predplatne/koupit?…&ai=1. Osobní údaje do adresy nepatří — chat (js/ai-widget.js) je uloží
   v prohlížeči zákazníka do localStorage['mg_ai_prefill'] = { v:1, ts, d:{ kind, … } } a tento
   soubor jimi vyplní VLASTNÍ pole formuláře. Nic nepočítá ani neodesílá: ceny, dostupnost,
   předstih i pravidla si formulář ověří sám jako při ručním zadání. Souhlasy, heslo a doklady
   se NEvyplňují nikdy — ty zadává zákazník. Platí jen s ?ai=1, pro správný formulář, do 2 hodin
   a ne při ?resume / návratu z platby. Vyplněné pole zákazníka (přihlášený profil) se nepřepíše. */
(function () {
  'use strict';
  var w = window, d = document, KEY = 'mg_ai_prefill', TTL = 72e5;
  var u; try { u = new URLSearchParams(location.search); } catch (e) { return; }
  if (u.get('ai') !== '1' || u.get('resume') || u.get('booking_id')) return;

  function read(kind) {
    try {
      var r = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (r && !(Date.now() - r.ts < TTL)) { localStorage.removeItem(KEY); return null; }
      if (!r || r.v !== 1 || !(Date.now() - r.ts < TTL) || !r.d || r.d.kind !== kind) return null;
      return r.d;
    } catch (e) { return null; }
  }
  function $(id) { return d.getElementById(id); }
  function fire(el, t) { el.dispatchEvent(new Event(t || 'change', { bubbles: true })); }
  function str(v, max) { return typeof v === 'string' ? v.trim().slice(0, max || 300) : ''; }
  // text: jen do prázdného pole (nebo do pole s výchozí hodnotou `def`)
  function text(id, v, def) {
    var el = $(id); v = str(v);
    if (!el || !v || el.disabled || el.readOnly) return;
    var cur = (el.value || '').trim();
    if (cur && cur !== (def || '')) return;
    el.value = v; fire(el, 'input'); fire(el);
  }
  function check(id, want) {
    var el = $(id);
    if (!el || el.disabled || typeof want !== 'boolean' || el.checked === want) return;
    el.click();
  }
  function phone(v) {
    var p = str(v, 40).replace(/[^\d+]/g, '');
    if (/^00\d+$/.test(p)) p = '+' + p.slice(2);
    if (/^[67]\d{8}$/.test(p)) p = '+420' + p;
    return p;
  }
  function contact(p, x) {
    text(x + 'name', p.name); text(x + 'email', p.email); text(x + 'phone', phone(p.phone));
    text(x + 'street', p.street); text(x + 'zip', p.zip); text(x + 'city', p.city);
  }

  // ---------- rezervace motorky (/rezervace) ----------
  function moto() {
    var MG = w.MG || {}, p = read('moto');
    if (!p || typeof MG._rezBindNav !== 'function') return;
    function sizes(group, map) {
      if (!map || typeof map !== 'object' || !MG._rez) return false;
      MG._rez.sizes = MG._rez.sizes || { rider: {}, passenger: {} };
      var t = MG._rez.sizes[group] = MG._rez.sizes[group] || {}, any = false;
      ['helmet', 'jacket', 'pants', 'gloves', 'boots'].forEach(function (k) {
        var v = str(map[k], 8);
        if (!v || t[k]) return;
        if (typeof MG._accessorySizes === 'function' && MG._accessorySizes(k).indexOf(v) < 0) return;
        t[k] = v; any = true;
      });
      return any;
    }
    function route(type, addr) {
      var inp = $('rez-' + type + '-address');
      if (!inp || !addr || typeof MG._calcRouteFor !== 'function' || !MG._rez) return;
      inp.value = addr; MG._rez['_' + type + 'RouteAddr'] = addr; fire(inp);
      MG._calcRouteFor(type);
    }
    function time(id, v) {
      var el = $(id);
      if (!el || el.disabled || !/^\d{2}:\d{2}$/.test(v || '')) return;
      el.value = v; fire(el, 'input'); fire(el);
    }
    function apply() {
      if (!$('rez-form')) return;
      contact(p, 'rez-');
      if (p.country) text('rez-country', p.country, ($('rez-country') || {}).defaultValue);
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.dob || ''), h = $('rez-dob');
      if (m && h && !h.value) {
        [['rez-dob-day', +m[3]], ['rez-dob-month', +m[2]], ['rez-dob-year', +m[1]]].forEach(function (s) {
          var el = $(s[0]); if (!el) return;
          for (var i = 0; i < el.options.length; i++) if (+el.options[i].value === s[1]) { el.selectedIndex = i; break; }
          fire(el);
        });
      }
      time('rez-pickup-time', p.pickup_time);
      // výbava: karty zaškrtává stejné kliknutí jako zákazník; velikosti jen platné z číselníku
      check('rez-own-gear', p.own_gear);
      var rs = sizes('rider', p.rider_sizes), ps = sizes('passenger', p.passenger_sizes);
      if ((rs || ps) && typeof MG._rerenderGearPanels === 'function') MG._rerenderGearPanels();
      if (rs && p.own_gear !== true) check('rez-eq-rider-gear', true);
      check('rez-eq-passenger', p.passenger_gear);
      check('rez-eq-boots-rider', p.boots_rider);
      check('rez-eq-boots-passenger', p.boots_passenger);
      check('rez-eq-trailer', p.trailer);
      // přistavení: zaškrtlo ho jádro z ?delivery=1 (u samoobslužné motorky ho zámek vypne → nic nepřenášíme)
      var del = $('rez-delivery'), ro = $('rez-return-other'), same = $('rez-return-same-as-delivery');
      var on = !!(p.delivery && del && del.checked && !del.disabled);
      if (p.return_address) { if (ro && !ro.disabled) { check('rez-return-other', true); route('return', str(p.return_address)); } }
      else if (on && p.return_same === false && same && same.checked) same.click();
      if (on) route('delivery', str(p.delivery));
      time('rez-return-time', p.return_time);
      var c = p.company;
      if (c && typeof c === 'object' && (c.name || c.ico)) {
        check('rez-company-toggle', true);
        text('rez-company-name', c.name); text('rez-company-ico', c.ico); text('rez-company-dic', c.dic); text('rez-company-address', c.address);
      }
      if (p.note && $('rez-note')) {
        var np = $('rez-note-panel');
        if (np && np.style.display === 'none' && typeof MG._rezToggleNote === 'function') MG._rezToggleNote();
        text('rez-note', p.note);
      }
      if (p.code && $('rez-voucher') && !(MG._rez && MG._rez.appliedCodes && MG._rez.appliedCodes.length)) {
        text('rez-voucher', p.code);
        if (typeof MG._applyVoucher === 'function') { try { MG._applyVoucher(); } catch (e) {} }
      }
    }
    // Konec MG._rezInit = jediné volání MG._rezBindNav('form') — formulář je vykreslený a připravený.
    var orig = MG._rezBindNav, done = false;
    MG._rezBindNav = function (step) {
      var x = orig.apply(this, arguments);
      if (step === 'form' && !done) { done = true; try { apply(); } catch (e) { if (w.console) console.warn('[ai-prefill]', e); } }
      return x;
    };
  }

  // ---------- výpůjčka jen výbavy (/pujceni-obleceni) ----------
  function gear() {
    var G = w.MGGR, p = read('gear');
    if (!p || !G || !G.S || typeof G.render !== 'function' || !$('gr-form')) return;
    var S = G.S, by = G.by || {};
    (Array.isArray(p.items) ? p.items : []).forEach(function (i) {
      var it = i && by[i.key];
      // doplňky (nepromoky, tankvak…): co pobočka v termínu nemá, zahodí G.loadExtras samo
      if (i && !it && G.extras && /^[a-z_]{2,40}$/.test(String(i.key || ''))) {
        G.extras.sel[i.key + '|' + (i.size && i.size !== 'UNI' ? str(i.size, 8) : '')] = Math.max(1, Math.min(4, parseInt(i.qty, 10) || 1));
        return;
      }
      if (!it || it.kind !== 'item' || S.sel[i.key] !== undefined) return;
      var z = str(i.size, 8);
      S.sel[i.key] = z && (it.sizes || []).indexOf(z) >= 0 ? z : '';
    });
    G.render();
    if (typeof G.reloadAvail === 'function') { try { G.reloadAvail(); } catch (e) {} }
    var ts = $('gr-time');
    if (ts && p.pickup_time) {
      for (var i = 0; i < ts.options.length; i++) if (ts.options[i].value === p.pickup_time) { ts.selectedIndex = i; fire(ts); break; }
    }
    contact(p, 'gr-');
    text('gr-note', p.note);
    var c = p.company;
    if (c && typeof c === 'object' && (c.name || c.ico)) {
      check('gr-company-on', true);
      text('gr-company-name', c.name); text('gr-ico', c.ico); text('gr-dic', c.dic);
    }
    if (p.code) { check('gr-voucher-on', true); text('gr-voucher', p.code); }
  }

  // ---------- koupě předplatného (/predplatne/koupit) ----------
  // Stránka se kreslí postupně (přihlášení → formulář) — po každém vykreslení si zavolá S.aiPrefill(el).
  function sub() {
    var S = w.MGSub, p = read('subscription'), codeDone = false;
    if (!p || !S) return;
    S.aiPrefill = function (root) {
      function q(sel) { return root.querySelector(sel); }
      function put(sel, v) { var el = q(sel); v = str(v); if (el && v && !el.value) { el.value = v; fire(el, 'input'); } }
      put('input[name="name"]', p.name); put('input[name="email"]', p.email); put('input[name="phone"]', phone(p.phone));
      put('[name="id_full_name"]', p.name); put('[name="id_phone"]', phone(p.phone));
      put('[name="id_street"]', p.street); put('[name="id_city"]', p.city); put('[name="id_zip"]', p.zip);
      put('[name="dob"]', p.dob);
      var c = p.company, on = q('[name="co_on"]');
      if (on && c && typeof c === 'object' && (c.name || c.ico) && !q('[name="co_company_name"]').value && !q('[name="co_ico"]').value) {
        if (!on.checked) on.click();
        put('[name="co_company_name"]', c.name); put('[name="co_ico"]', c.ico); put('[name="co_dic"]', c.dic); put('[name="co_company_address"]', c.address);
      }
      var dc = q('[data-dc-on]'), ap = q('[data-dc-apply]');
      if (p.code && dc && ap && !codeDone) {
        codeDone = true;
        if (!dc.checked) dc.click();
        put('[data-dc-input]', p.code); ap.click();
      }
    };
  }

  if (d.getElementById('sub-buy')) sub();
  else if (d.getElementById('rezervace-app') || typeof (w.MG || {})._rezBindNav === 'function') moto();
  else gear();
})();
