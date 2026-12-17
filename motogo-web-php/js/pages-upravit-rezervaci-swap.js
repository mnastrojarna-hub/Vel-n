// ===== MotoGo24 — Upravit rezervaci: záložka "Výměna motorky" =====
// Přidává MG._editRez._renderTabSwap + _submitSwap a vlastní tlačítko záložky do tab baru.
// Výměna = od zvoleného DATA (a času) zákazník přejede na jinou motorku. Na pozadí to
// vytvoří DRUHOU navazující rezervaci na novou motorku (nová smlouva + kompletní mail),
// původní se zkrátí a odebrané dny se refundují po zaplacení druhé.
// Backend: RPC split_booking_moto_swap(p_booking_id, p_new_moto_id, p_swap_date, p_swap_time).
// Dostupnost nové motorky od data výměny do konce: MG.fetchMotoBookings(id) (RPC get_moto_booked_dates).
//
// POZOR: hlavní soubor js/pages-upravit-rezervaci.js je MINIFIKOVANÝ — upravuje se jen
// CHIRURGICKY (grep -o + přesná náhrada řetězce, nikdy prettify/cat; od 2026-09-21 tam
// takto žijí lokály `_tr`/`_ht`/`_tb` a mapa `trailer_staffed_only` pro záložku „Změna
// motorky“; po každé úpravě ověřit zpětným odstraněním, že vyjde původní soubor).
// Tab bar i dispatch tabů se staví v jádru (_renderDetail) — proto tuto záložku přidáváme
// zvenčí: MutationObserverem hlídáme překreslení tab baru (#edit-rez-app .edit-rez-tabs)
// a doplňujeme do něj vlastní tlačítko "Výměna motorky", jehož klik vyrenderuje _renderTabSwap.
// Jádro `trailer_moto_id` do svého selectu rezervací nedává — tahle záložka i jádro
// se na něj doptávají zvlášť (jeden lehký dotaz na vlastní rezervaci).
(function () {
  var ER = (window.MG && MG._editRez) ? MG._editRez : null;
  if (!ER) return;

  var TAB = 'swap';

  // D1/D6 (2026-10-16): zaplacenou změnu s dorovnáním zapisuje server (webhook) — web na ni
  // po návratu ze Stripe počká (max. ~40 s); když ještě zapsaná není, ukáže „Platba proběhla,
  // změnu dokončujeme" místo chyby (bez kontaktů, nic dalšího neplatit). Sdílí swap.js a gear.js.
  if (!ER._waitServerChange) {
    ER._waitServerChange = async function (check) {
      for (var i = 0; i < 20; i++) {
        if (await check()) return true;
        await new Promise(function (r) { setTimeout(r, 2000); });
      }
      ER._paidFinishing = true;
      if (!ER._paidPickupFinWrap) {
        ER._paidPickupFinWrap = true;
        var orig = ER._paidPickup;
        ER._paidPickup = function () {
          if (!ER._paidFinishing) return orig ? orig.apply(this, arguments) : undefined;
          ER._paidFinishing = false;
          var c = document.getElementById('edit-rez-content');
          if (!c) return;
          var sec = document.createElement('section');
          sec.className = 'edit-rez-card';
          sec.id = 'edit-rez-paid-finishing';
          var p = document.createElement('p');
          p.textContent = MG.t('editRez.postStripe.finishing');
          sec.appendChild(p);
          c.insertBefore(sec, c.firstChild);
        };
      }
      return false;
    };
  }

  // Styl řádku cenového rozdílu v potvrzovacím dialogu (jádro styly injektuje
  // vlastním <style> blokem, sem patří jen to, co používá tento soubor).
  try {
    var _st = document.createElement('style');
    _st.textContent = '.erez-swap-net{display:block;margin-top:.5rem;font-size:.9rem;font-weight:600;color:#3a4a40}';
    document.head.appendChild(_st);
  } catch (e) { /* noop */ }

  function esc(x) { return String(x == null ? '' : x).replace(/"/g, '&quot;'); }

  // ---- Obsah záložky ----
  ER._renderTabSwap = async function () {
    var b = ER.selectedBooking;
    var content = document.getElementById('edit-rez-tab-content');
    if (!b || !content) return;

    var origStart = ER._normIso(b.start_date);
    var origEnd = ER._normIso(b.end_date);
    // Probíhající rezervace: výměna nejdřív dnes (dřív šlo zvolit i den v minulosti).
    var todayIso = ER._toIsoDate(new Date());
    var minDate = origStart < todayIso && todayIso <= origEnd ? todayIso : origStart;
    var defTime = (b.pickup_time || '').toString().slice(0, 5) || '09:00';
    // samoobsluha ukládá 00:01 (= celý den) — jako výchozí čas výměny nabídnout běžných 09:00
    if (defTime === '00:01') defTime = '09:00';

    content.innerHTML =
      '<h3>' + MG.t('editRez.swap.title') + '</h3>' +
      '<p class="muted">' + MG.t('editRez.swap.help', { start: MG.formatDate(origStart), end: MG.formatDate(origEnd) }) + '</p>' +
      '<div class="erez-swap-controls" style="display:flex;flex-wrap:wrap;gap:16px;margin:12px 0">' +
        '<label style="display:flex;flex-direction:column;gap:4px;font-weight:600">' +
          '<span>' + MG.t('editRez.swap.pickDate') + '</span>' +
          '<input type="date" id="erez-swap-date" min="' + esc(minDate) + '" max="' + esc(origEnd) + '" value="' + esc(minDate) + '" style="padding:8px;border:1px solid #ccc;border-radius:8px">' +
        '</label>' +
        '<label style="display:flex;flex-direction:column;gap:4px;font-weight:600">' +
          '<span>' + MG.t('editRez.swap.pickTime') + '</span>' +
          '<input type="time" id="erez-swap-time" value="' + esc(defTime) + '" style="padding:8px;border:1px solid #ccc;border-radius:8px">' +
        '</label>' +
      '</div>' +
      '<p class="muted" style="font-size:.9em">' + MG.t('editRez.swap.priceNote') + '</p>' +
      '<h4 style="margin-top:16px">' + MG.t('editRez.swap.pickMoto') + '</h4>' +
      '<div id="erez-swap-branch-wrap"></div>' +
      '<div id="erez-swap-motos" class="erez-moto-grid">' +
        '<div class="edit-rez-loading"><span class="spinner"></span> ' + MG.t('editRez.moto.loading') + '</div>' +
      '</div>';

    var dateInput = document.getElementById('erez-swap-date');

    // Veze rezervace vozík? Minifikované jádro `trailer_moto_id` do svého
    // selectu nedává a neupravuje se, tak se doptáme zvlášť (jeden lehký dotaz
    // na vlastní rezervaci). Vozík se vydává jen na OBSLUŽNÉ pobočce, takže
    // s ním nelze přejet na motorku ze samoobslužné — bez téhle zábrany by
    // dry-run prošel, zákazník zaplatil na Stripe a teprve commit by spadl na
    // trg_check_trailer_overlap (23514).
    var hasTrailer = false;
    try {
      var _tr = await window.sb.from('bookings').select('trailer_moto_id').eq('id', b.id).maybeSingle();
      hasTrailer = !!(_tr && !_tr.error && _tr.data && _tr.data.trailer_moto_id);
    } catch (e) { /* nezjištěno → chová se jako bez vozíku, pojistkou zůstává DB */ }

    // Listener AŽ TEĎ: navěšený před await by při rychlé změně data vykreslil
    // seznam ještě s hasTrailer=false a kusy ze samoobsluhy by šly vybrat.
    dateInput.addEventListener('change', function () { renderMotos(); });

    async function renderMotos() {
      var grid = document.getElementById('erez-swap-motos');
      if (!grid) return;
      var swapDate = dateInput.value || minDate;
      if (swapDate < minDate) swapDate = minDate;
      if (swapDate > origEnd) swapDate = origEnd;
      grid.innerHTML = '<div class="edit-rez-loading"><span class="spinner"></span> ' + MG.t('editRez.moto.loading') + '</div>';

      try {
        var res = await Promise.all([
          window.sb.from('motorcycles')
            .select('id,model,brand,image_url,images,license_required,license_groups,engine_cc,power_kw,year,branch_id,branches(name,city,type,is_open)')
            .in('status', ['active', 'maintenance']).order('model'),
          window.sb.from('profiles').select('license_group').eq('id', ER.user.id).maybeSingle()
        ]);
        // trvale zavřená pobočka se nikde nenabízí
        var motos = ((res[0] && res[0].data) || []).filter(function (m) { return m.id !== b.moto_id && !(m.branches && m.branches.is_open === false); });
        var lic = (res[1] && res[1].data && res[1].data.license_group) || [];

        if (!motos.length) { grid.innerHTML = '<p class="muted">' + MG.t('editRez.swap.noOptions') + '</p>'; return; }

        // Filtr dle pobočky — select se vykreslí jednou (přežije změnu data),
        // karty nesou data-branch a po každém překreslení se filtr znovu aplikuje.
        var branchWrap = document.getElementById('erez-swap-branch-wrap');
        if (branchWrap && !branchWrap.innerHTML && typeof ER._branchPickHtml === 'function') {
          branchWrap.innerHTML = ER._branchPickHtml('erez-swap-branch', motos);
          ER._bindBranchPick('erez-swap-branch', grid);
        }

        var withOcc = await Promise.all(motos.map(function (m) {
          return MG.fetchMotoBookings(m.id).then(function (occ) {
            return {
              moto: m,
              occupied: (occ || []).map(function (o) {
                return { start_date: ER._normIso(o.start_date), end_date: ER._normIso(o.end_date), status: o.status };
              })
            };
          });
        }));

        grid.innerHTML = withOcc.map(function (x) {
          var m = x.moto;
          // OR-match přes všechny přijímané skupiny ŘP (license_groups; fallback
          // license_required) — stejně jako appka (licenseGroupsOrFallback), aby
          // např. skútr {A1,B} viděl i zákazník se skupinou B.
          var licGroups = (m.license_groups && m.license_groups.length) ? m.license_groups : [m.license_required];
          var allowed = licGroups.some(function (g) { return ER._licenseAllows(lic, g); });
          // Dostupnost nové motorky POUZE od data výměny do konce rezervace.
          var free = !ER._rangeOverlapsOccupied(swapDate, origEnd, x.occupied);
          // Rezervace s vozíkem nesmí přejet na motorku ze samoobslužné pobočky —
          // u REPLACE i u SPLITu. Datově sice u SPLITu vozík zůstává na rezervaci A,
          // ale FYZICKY s ním zákazník dojede na samoobslužnou pobočku, kde ho
          // nemá kdo převzít (pevná sestava 7 kójí + šatna, bez obsluhy).
          // Shodně se `split_booking_moto_swap` rev.10 (20260921h).
          var trailerBlocked = hasTrailer && m.branches && 'samoobslužná' === m.branches.type;
          var disabled = !allowed || !free || trailerBlocked;

          var img = (m.images && m.images.length ? m.images[0] : m.image_url) || '';
          var src = (typeof MG.imgUrl === 'function') ? MG.imgUrl(img) : img;
          var hero = src
            ? '<img class="erez-moto-hero-img" src="' + esc(src) + '" alt="" loading="lazy">'
            : '<div class="erez-moto-hero-placeholder">🏍️</div>';

          var brand = (m.brand || '').trim(), model = (m.model || '').trim();
          var name = brand && 0 !== model.toLowerCase().indexOf(brand.toLowerCase()) ? brand + ' ' + model : (model || brand);

          var pill = m.license_required && 'N' !== m.license_required
            ? '<span class="erez-moto-pill">' + MG.t('editRez.moto.licPill', { lic: m.license_required }) + '</span>'
            : '<span class="erez-moto-pill alt">' + MG.t('editRez.moto.noLicPill') + '</span>';

          var specs = [];
          if (m.engine_cc) specs.push(m.engine_cc + ' cm³');
          if (m.power_kw) specs.push(m.power_kw + ' kW');
          if (m.year) specs.push(m.year);
          var specsHtml = specs.length ? '<div class="erez-moto-specs">' + specs.join(' · ') + '</div>' : '';

          var reasons = [];
          if (!allowed) reasons.push(MG.t('editRez.moto.reasonLicense'));
          if (!free) reasons.push(MG.t('editRez.moto.reasonOccupied'));
          if (trailerBlocked) reasons.push(MG.t('editRez.moto.reasonTrailerBranch'));
          var reasonsHtml = reasons.length ? '<div class="erez-moto-reasons">' + reasons.join(' · ') + '</div>' : '';

          var cta = disabled
            ? '<button type="button" class="erez-moto-cta disabled" disabled>' + MG.t('editRez.moto.unavailable') + '</button>'
            : '<button type="button" class="erez-moto-cta" data-id="' + esc(m.id) + '" data-name="' + esc(name) + '">' + MG.t('editRez.swap.confirm') + '</button>';

          return '<article class="erez-moto-card' + (disabled ? ' is-disabled' : '') + '" data-branch="' + esc(m.branch_id || '') + '">' +
            '<div class="erez-moto-hero">' + hero + pill + '</div>' +
            '<div class="erez-moto-meta"><h4>' + name + '</h4>' + specsHtml + reasonsHtml + cta + '</div>' +
            '</article>';
        }).join('');
        if (typeof ER._applyBranchPick === 'function') ER._applyBranchPick('erez-swap-branch', grid);

        grid.querySelectorAll('.erez-moto-cta:not(.disabled)').forEach(function (btn) {
          btn.addEventListener('click', async function () {
            if (ER.busy) return;
            var id = btn.getAttribute('data-id');
            var nm = btn.getAttribute('data-name');
            var timeVal = (document.getElementById('erez-swap-time') || {}).value || defTime;

            // Náhled cenového rozdílu z dry-run RPC (vč. věrnostní slevy a stropu
            // vratky) — zákazník vidí doplatek / vratku UŽ v potvrzovacím dialogu,
            // ne až na platební bráně. Parita s appkou (swap.net.*).
            var dryParams = { p_booking_id: b.id, p_new_moto_id: id, p_swap_date: swapDate, p_dry_run: true };
            if (timeVal) dryParams.p_swap_time = timeVal;
            ER._setBusy(true);
            var netLine;
            try {
              var dry = await window.sb.rpc('split_booking_moto_swap', dryParams);
              if (dry.error || !dry.data || dry.data.success === false) { swapErr(dry, dryParams); return; }
              var net = Number(dry.data.net || 0);
              // s dorovnáním / odpuštěním přesně v Kč jako věta pod ním (7,50 Kč, ne „8 Kč" / „+1 Kč")
              netLine = net > 0.5
                ? MG.t('editRez.swap.net.surcharge', { amount: (MG.cardAmountText && MG.cardAmountText(net)) || MG.formatPrice(net) })
                : net < -0.5
                  ? MG.t('editRez.swap.net.refund', { amount: MG.formatPrice(-net) })
                  : MG.t('editRez.swap.net.same');
              // D1 na webu (odpověď majitele 2026-10-16): doplatek 1–15 Kč se platí kartou 15 Kč,
              // do 1 Kč se neúčtuje — zákazník to vidí UŽ tady, ne až na stránce Stripe.
              var cardNote = net > 0.5 && MG.cardNoteEdit ? MG.cardNoteEdit(net) : '';
              if (cardNote) netLine += '<br><span class="erez-card-note">' + String(cardNote).replace(/</g, '&lt;') + '</span>';
            } catch (e) {
              console.error('[editRez] swap dry-run err', e);
              ER._showError(MG.t('editRez.err.generic'));
              return;
            } finally {
              ER._setBusy(false);
            }

            ER._confirmDialog(
              MG.t('editRez.moto.confirmTitle', { name: nm }) +
                '<br><span class="erez-swap-net">' + netLine + '</span>',
              function () { ER._submitSwap(id, swapDate, timeVal); },
              { yesLabel: MG.t('editRez.moto.confirmYes'), noLabel: MG.t('editRez.moto.confirmNo') }
            );
          });
        });
      } catch (e) {
        console.error('[editRez] renderTabSwap err', e);
        grid.innerHTML = '<div class="edit-rez-error">' + MG.t('editRez.err.generic') + '</div>';
      }
    }

    renderMotos();
  };

  // localStorage klíč pro „swap čeká na commit po zaplacení doplatku" (net>0).
  var SWAP_KEY = 'editRez_swap_pending_';

  // Mapování chybových kódů RPC → hláška.
  function swapErr(res, sent) {
    var code = (res.data && res.data.error) || (res.error && (res.error.message || res.error.code)) || '';
    console.error('[editRez] swap failed', { sent: sent, code: code, error: res.error, data: res.data });
    var map = {
      not_found: 'editRez.err.notFound',
      forbidden: 'editRez.err.generic',
      wrong_status: 'editRez.err.wrongStatus',
      not_paid: 'editRez.err.notPaid',
      invalid_new_moto: 'editRez.swap.err.unavailable',
      new_moto_unavailable: 'editRez.swap.err.unavailable',
      license_insufficient: 'editRez.moto.licenseInsufficient',
      swap_date_out_of_range: 'editRez.swap.err.dateRange',
      already_split: 'editRez.swap.err.dateRange',
      // 20260921d: rezervace s vozíkem nesmí přejet na samoobslužnou pobočku.
      trailer_staffed_only: 'editRez.moto.reasonTrailerBranch'
    };
    var key = map[code];
    // Výměna s doplatkem musí být nejdřív zaplacená (zastaralá stránka): server nic nezměnil. Řekneme proč
    // a nabídneme pokračování k platbě — nový průchod si doplatek spočítá znovu a přesměruje na platbu.
    if (code === 'payment_required') {
      var SB = window.MGSub;
      if (SB && SB.refusalDialog && SB.T && SB.T.e_payment_required != null && sent) {
        SB.refusalDialog({ error: 'payment_required' }, 'manage', { topay: function () { ER._submitSwap(sent.p_new_moto_id, sent.p_swap_date, sent.p_swap_time); } });
        return;
      }
      key = 'editRez.swap.err.paymentRequired';
    }
    // Pojistka z DB (trg_check_trailer_overlap, ERRCODE 23514) chodí jako
    // hláška, ne jako kód — bez tohohle by se do UI vypsala nepřeložená
    // včetně UUID motorky.
    // POZOR: matchovat JEN na text o pobočce („…z obslužné pobočky — tato stojí
    // na samoobslužné (moto_id=…)", 23514). Obsazenost kusu hlásí tentýž trigger
    // jako `trailer_unavailable: <uuid>` (23505) — na UUID ani na `trailer_moto_id`
    // se chytat nesmí, jinak se obsazený vozík hlásí jako špatná pobočka.
    if (!key && /obslužné pobočky/.test(String(code))) {
      key = 'editRez.moto.reasonTrailerBranch';
    }
    // Dvojí rezervace téhož kusu vozíku (`trailer_unavailable: <uuid>`, 23505).
    if (!key && /trailer_unavailable/.test(String(code))) {
      key = 'editRez.moto.trailerOccupied';
    }
    // neznámý kód serveru se zákazníkovi nikdy nevypisuje holý — obecná věta; hotovou větu serveru ponecháme
    ER._showError(key ? MG.t(key) : (code && !/^[a-z_0-9]+$/.test(String(code)) ? code : MG.t('editRez.err.generic')));
  }

  // Úspěšná obrazovka po commitu (inline, net<=0).
  function swapSuccessUI(swapDate, manualRefund, newMotoId) {
    var msg = MG.t('editRez.swap.success', { date: MG.formatDate(swapDate) });
    if (manualRefund) {
      msg += '<br><span class="muted" style="font-size:.9em">' + MG.t('editRez.refund.manualNote') + '</span>';
    }
    var content = document.getElementById('edit-rez-tab-content');
    if (!content) return;
    content.innerHTML = '<div class="edit-rez-success-box"><h3>✓</h3><p>' + msg + '</p>' +
      '<button type="button" class="btn btngreen-small" id="edit-rez-swap-back">' + MG.t('editRez.list.title') + '</button></div>';
    // „K vyzvednutí“ — pobočka NOVÉ motorky (výměna může být i na jinou pobočku).
    if (newMotoId && ER._appendPickup) ER._appendPickup(null, content.querySelector('.edit-rez-success-box'), newMotoId);
    var back = document.getElementById('edit-rez-swap-back');
    if (back) back.addEventListener('click', async function () {
      ER.selectedBooking = null;
      await ER._loadBookings();
      ER._goto('list');
    });
  }

  // ---- Odeslání výměny (dvoukrokový backend) ----
  // POŘADÍ (kritické): 1) dry-run zjistí net → 2) net>0 vypořádej platbou → 3) COMMIT.
  //   • net>0 → doplatek přes STÁVAJÍCÍ edit-platbu (process-payment typu 'extension',
  //     checkout redirect) s `change:{_swap:{m,d,t}}` → COMMIT provede server-side
  //     webhook-receiver po potvrzení platby (pojistka, incident EEC9CA33) A ZÁROVEŇ
  //     klient po návratu z platby (paid_booking → _applyPendingAfterPayment, viz
  //     wrap níže) — souběh je idempotentní (already_split / invalid_new_moto = OK).
  //   • net<=0 → rovnou COMMIT s p_settle_refund:true — vratku na PŮVODNÍ
  //     rezervaci dispatchne RPC server-side AŽ PO úspěšném zápisu (nikdy
  //     před ním — jinak selhaný commit nechá osiřelou vratku).
  //   COMMIT sám server-side vytvoří druhou (paid) rezervaci a rozešle její mail + smlouvu.
  ER._submitSwap = async function (newMotoId, swapDate, swapTime) {
    if (ER.busy) return;
    var b = ER.selectedBooking;
    ER._setBusy(true);
    try {
      var base = { p_booking_id: b.id, p_new_moto_id: newMotoId, p_swap_date: swapDate };
      if (swapTime) base.p_swap_time = swapTime;

      // 1) DRY RUN — spočítej net, nic nezapisuj.
      var dry = await window.sb.rpc('split_booking_moto_swap', Object.assign({ p_dry_run: true }, base));
      if (dry.error || !dry.data || dry.data.success === false) { swapErr(dry, base); return; }
      var net = Number(dry.data.net || 0);

      // 2a) DOPLATEK (net>0) — přes stávající edit-platbu; COMMIT až po úspěšné platbě.
      if (net > 0.5) {
        // n = doplatek (paid.js ho ukáže u „Motorka je mezitím obsazená", když výsledek ještě nezná server)
        try { localStorage.setItem(SWAP_KEY + b.id, JSON.stringify({ base: base, swapDate: swapDate, ts: Date.now(), n: net })); } catch (e) {}
        var sd = await window.sb.auth.getSession();
        var stok = sd && sd.data && sd.data.session && sd.data.session.access_token;
        if (!stok) throw new Error('no-auth');
        var pu = window.MOTOGO_CONFIG.SUPABASE_URL + '/functions/v1/process-payment';
        var pr = await fetch(pu, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + stok, apikey: window.MOTOGO_CONFIG.SUPABASE_ANON_KEY },
          body: JSON.stringify({
            type: 'extension', mode: 'checkout', booking_id: b.id, amount: net,
            // `_swap` metadata (kompaktní m/d/t kvůli Stripe limitu 500 znaků na
            // metadata.chg) → webhook-receiver po zaplacení provede COMMIT
            // server-side (větev _swap v applyExtensionChange; incident EEC9CA33),
            // i když se zákazník už na web nevrátí. Generický bookings.update se
            // ve webhooku u _swap přeskakuje — původní rezervaci nemění.
            // Klientský commit v _applyPendingAfterPayment zůstává (rychlejší UX);
            // souběh řeší idempotence (already_split / invalid_new_moto = OK).
            change: { _swap: { m: newMotoId, d: swapDate, t: swapTime || null } },
            // session_id → po návratu se web zeptá serveru na výsledek (complete_extension):
            // zapsáno / „motorka je mezitím obsazená" (doplatek se vrací) — pages-upravit-rezervaci-paid.js.
            success_url: window.location.origin + '/upravit-rezervaci?paid_booking=' + b.id + '&session_id={CHECKOUT_SESSION_ID}',
            cancel_url: window.location.origin + '/upravit-rezervaci?edit_booking=' + b.id + '&edit_tab=' + TAB
          })
        });
        var pj = await pr.json().catch(function () { return null; });
        var checkout = pj && (pj.checkout_url || pj.url);
        if (!pr.ok || !checkout) {
          console.error('[editRez] swap payment err', pr.status, pj);
          try { localStorage.removeItem(SWAP_KEY + b.id); } catch (e) {}
          // `code` → přeložená hláška (jádro `_payErr`, editRez.pay.*), jinak text serveru.
          ER._showError(ER._payErr ? ER._payErr(pj) : (pj && pj.error ? pj.error : MG.t('editRez.err.generic')));
          return;
        }
        // D1 (2026-10-16): doplatek 1–15 Kč se platí 15 Kč — dorovnání (card_rounding z odpovědi)
        // zapíše výměnu SERVER (webhook) i s dorovnáním v jednom zápisu. Po návratu ze Stripe
        // proto web výměnu NEzapisuje sám (zapsal by ji bez dorovnání a doklad by nesedl
        // se zaplacenou částkou), jen počká, až ji server zapíše.
        var _cr = Number((pj && pj.card_rounding) || 0);
        if (_cr) { try { localStorage.setItem(SWAP_KEY + b.id, JSON.stringify({ base: base, swapDate: swapDate, ts: Date.now(), r: _cr, n: net })); } catch (e) {} }
        window.location.href = checkout;
        return;
      }

      // 2b+3) VRÁCENÍ (net<0) i net==0 → rovnou COMMIT. Vratku dispatchne RPC
      // server-side AŽ PO úspěšném zápisu (p_settle_refund) — klientský refund
      // před commitem vytvářel při selhaném commitu „osiřelou" vratku a následně
      // duplicitní dobropisy (incident DB-2026-0008/-0009, 21.8.2026).
      var done = await window.sb.rpc('split_booking_moto_swap', Object.assign({ p_dry_run: false, p_settle_refund: true }, base));
      if (done.error || !done.data || done.data.success === false) { swapErr(done, base); return; }
      // refund_manual = rezervace bez Stripe platby → dobropis vystaven, peníze
      // vrátí obsluha převodem na účet (do 14 dnů) — řekneme to zákazníkovi.
      var manualRefund = Number(done.data.refund_amount || 0) > 0 && done.data.refund_manual === true;
      swapSuccessUI(swapDate, manualRefund, base.p_new_moto_id);
    } catch (e) {
      console.error('[editRez] swap exception', e);
      ER._showError(MG.t('editRez.err.generic'));
    } finally {
      ER._setBusy(false);
    }
  };

  // ---- COMMIT výměny po návratu z úspěšné platby doplatku (net>0) ----
  // Jádro (_editRezInit) po Stripe redirectu na ?paid_booking=<id> volá
  // ER._applyPendingAfterPayment(id). Obalíme ji: když pro <id> existuje swap-pending,
  // znamená to, že doplatek byl zaplacen (na success_url se dostaneme jen po úspěšné
  // platbě) → provedeme COMMIT (dry_run:false). Jinak deleguj na původní (prodloužení/úprava).
  // Stejná technika jako wrap _renderTabLocation v resume.js — bez zásahu do minifikovaného jádra.
  var _origApply = ER._applyPendingAfterPayment;
  ER._applyPendingAfterPayment = async function (id) {
    var raw = null;
    try { raw = localStorage.getItem(SWAP_KEY + id); } catch (e) {}
    if (raw) {
      var pend = null;
      try { pend = JSON.parse(raw); } catch (e) {}
      try { localStorage.removeItem(SWAP_KEY + id); } catch (e) {}
      // Ať jádro nezkusí na tuto rezervaci aplikovat bookings.update z extend/edit pendingu.
      try { localStorage.removeItem('editRez_pending_' + id); } catch (e) {}
      if (!pend || !pend.base) return false;
      if (pend.r && ER._waitServerChange) {
        // Platba s dorovnáním → výměnu zapisuje server; počkat na ni (nebo oznámit „dokončujeme").
        var newMoto = pend.base.p_new_moto_id;
        if (await ER._waitServerChange(function () { return swapWritten(id, newMoto); })) ER._lastSwapMoto = newMoto || null;
        return true;
      }
      try {
        var done = await window.sb.rpc('split_booking_moto_swap', Object.assign({ p_dry_run: false }, pend.base));
        // `already_split` (split už vznikl) / `invalid_new_moto` (replace už
        // proběhl → moto_id == nová) = COMMIT stihl webhook z `_swap` metadat
        // dřív než my — to je úspěch, ne chyba.
        var code = done.data && done.data.error;
        if (done.error || !done.data ||
            (done.data.success === false && code !== 'already_split' && code !== 'invalid_new_moto')) {
          console.error('[editRez] swap commit after payment failed', done.error, done.data);
          ER._swapCommitErr = code || null; // paid.js: obsazená motorka → „Motorka je mezitím obsazená"
          return false;
        }
        // Po návratu na seznam ukáže jádro (_paidPickup) pobočku NOVÉ motorky.
        ER._lastSwapMoto = pend.base.p_new_moto_id || null;
        return true;
      } catch (e) {
        console.error('[editRez] swap commit after payment exception', e);
        return false;
      }
    }
    return _origApply ? _origApply.apply(this, arguments) : false;
  };

  // Zapsal už server zaplacenou výměnu? REPLACE = rezervace jezdí na nové motorce,
  // SPLIT = navazující rezervace na nové motorce.
  async function swapWritten(id, moto) {
    try {
      var a = await window.sb.from('bookings').select('moto_id').eq('id', id).maybeSingle();
      if (a && a.data && moto && a.data.moto_id === moto) return true;
      var n = await window.sb.from('bookings').select('id').eq('continues_booking_id', id).eq('moto_id', moto).limit(1);
      return !!(n && n.data && n.data.length);
    } catch (e) { return false; }
  }

  // ---- Vložení záložky do tab baru (bez zásahu do minifikovaného jádra) ----
  // Výměna má smysl u nadcházející, zaplacené rezervace (reserved + paid) — stejná podmínka
  // jako záložka "Výměna/Změna motorky" v jádru; backend vrací wrong_status / not_paid jinak.
  function shouldShow() {
    var b = ER.selectedBooking;
    // Výpůjčka jen výbavy (gearbk.js) motorku nemá — výměna se nenabízí.
    if (ER._isGear && ER._isGear(b)) return false;
    // Výměna dává smysl u nadcházející i PROBÍHAJÍCÍ rezervace (switch uprostřed), zaplacené.
    return !!b && (b.status === 'reserved' || b.status === 'active') &&
      (b.payment_status === 'paid' || b.payment_status === 'partial_refund' || b.payment_status === 'refund_pending');
  }

  function injectTab() {
    if (!shouldShow()) return;
    var nav = document.querySelector('#edit-rez-app .edit-rez-tabs');
    if (!nav) return;
    if (nav.querySelector('.edit-rez-tab[data-tab="' + TAB + '"]')) return; // už tam je

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'edit-rez-tab' + (ER.tab === TAB ? ' active' : '');
    btn.setAttribute('data-tab', TAB);
    btn.textContent = MG.t('editRez.swap.tab');

    // Umístění „uprostřed" — hned za záložku výměny motorky (moto), jinak na konec.
    var motoBtn = nav.querySelector('.edit-rez-tab[data-tab="moto"]');
    if (motoBtn) nav.insertBefore(btn, motoBtn.nextSibling);
    else nav.appendChild(btn);

    btn.addEventListener('click', function () {
      ER.tab = TAB;
      nav.querySelectorAll('.edit-rez-tab').forEach(function (t) { t.classList.remove('active'); });
      btn.classList.add('active');
      ER._renderTabSwap();
    });
    // Návrat ze Stripe „Zpět“ (cancel_url edit_tab=swap): jádro záložku nezná a vykreslilo
    // Detail — po vložení tlačítka otevřít obsah výměny (dřív svítila Výměna nad Detailem).
    if (ER.tab === TAB && !document.getElementById('erez-swap-date')) ER._renderTabSwap();
  }

  function startObserver() {
    var app = document.getElementById('edit-rez-app');
    if (!app) { setTimeout(startObserver, 200); return; }
    var obs = new MutationObserver(function () { injectTab(); });
    obs.observe(app, { childList: true, subtree: true });
    injectTab();
  }

  startObserver();
})();
