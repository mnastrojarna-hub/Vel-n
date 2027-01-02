/* MotoGo24 — doplňky zdarma k rezervaci MOTORKY (nepromoky, páteřák, tankvaky, síť; 2027-01-02).
   /rezervace: karta v kroku Výbava; /upravit-rezervaci: blok na záložce Výbava. Nabízí se JEN to, co má
   pobočka motorky v termínu volné (RPC get_gear_extras) — prázdná odpověď / chybějící RPC = nic se neukáže.
   Zápis RPC set_booking_gear_extras až po založení rezervace; nikdy nic neblokuje (rezervace platí i bez doplňku). */
(function () {
  var w = window, d = document, MG = w.MG;
  if (!MG) return;
  var LG = ((w.MOTOGO_CONFIG || {}).LANG || d.documentElement.lang || 'cs').slice(0, 2);
  var TX = {
    cs: { whole: 'za celou výpůjčku', t: 'Doplňky', free: 'zdarma', sub: 'Co máme na pobočce ve tvém termínu volné. Připravíme ti to k motorce.', less: 'Ubrat', more: 'Přidat', save: 'Uložit doplňky', ok: 'Uloženo.', gone: 'Některý doplněk už v tvém termínu není volný. Rezervace platí beze změny — doplňky si můžeš vybrat znovu v Upravit rezervaci.', err: 'Doplňky se nepodařilo uložit. Zkus to prosím znovu.' },
    en: { whole: 'for the whole rental', t: 'Accessories', free: 'free', sub: 'What we have available at the branch on your dates. We will have it ready with your bike.', less: 'Remove', more: 'Add', save: 'Save accessories', ok: 'Saved.', gone: 'One of the accessories is no longer available on your dates. Your booking is unchanged — you can choose accessories again in Edit booking.', err: 'The accessories could not be saved. Please try again.' },
    de: { whole: 'für die gesamte Miete', t: 'Zubehör', free: 'kostenlos', sub: 'Was in der Filiale zu deinem Termin frei ist. Wir legen es dir zum Motorrad bereit.', less: 'Entfernen', more: 'Hinzufügen', save: 'Zubehör speichern', ok: 'Gespeichert.', gone: 'Ein Zubehörteil ist zu deinem Termin nicht mehr frei. Deine Buchung bleibt unverändert — Zubehör kannst du unter Buchung ändern neu wählen.', err: 'Das Zubehör konnte nicht gespeichert werden. Bitte versuche es noch einmal.' },
    es: { whole: 'por todo el alquiler', t: 'Accesorios', free: 'gratis', sub: 'Lo que tenemos libre en la sucursal en tus fechas. Te lo preparamos junto con la moto.', less: 'Quitar', more: 'Añadir', save: 'Guardar accesorios', ok: 'Guardado.', gone: 'Alguno de los accesorios ya no está libre en tus fechas. Tu reserva no cambia; puedes volver a elegir accesorios en Editar reserva.', err: 'No se han podido guardar los accesorios. Inténtalo de nuevo.' },
    fr: { whole: 'pour toute la location', t: 'Accessoires', free: 'gratuit', sub: 'Ce qui est disponible à l’agence à tes dates. Nous le préparons avec la moto.', less: 'Retirer', more: 'Ajouter', save: 'Enregistrer les accessoires', ok: 'Enregistré.', gone: 'Un accessoire n’est plus disponible à tes dates. Ta réservation reste inchangée — tu peux choisir de nouveau dans Modifier la réservation.', err: 'Impossible d’enregistrer les accessoires. Réessaie, s’il te plaît.' },
    nl: { whole: 'voor de hele huur', t: 'Accessoires', free: 'gratis', sub: 'Wat op jouw data vrij is bij de vestiging. We leggen het klaar bij je motor.', less: 'Verwijderen', more: 'Toevoegen', save: 'Accessoires opslaan', ok: 'Opgeslagen.', gone: 'Een accessoire is op jouw data niet meer vrij. Je boeking blijft ongewijzigd — je kunt opnieuw kiezen via Boeking wijzigen.', err: 'De accessoires konden niet worden opgeslagen. Probeer het opnieuw.' },
    pl: { whole: 'za cały wynajem', t: 'Akcesoria', free: 'za darmo', sub: 'To, co mamy wolne w oddziale w twoim terminie. Przygotujemy to razem z motocyklem.', less: 'Odejmij', more: 'Dodaj', save: 'Zapisz akcesoria', ok: 'Zapisano.', gone: 'Któreś z akcesoriów nie jest już wolne w twoim terminie. Rezerwacja pozostaje bez zmian — akcesoria możesz wybrać ponownie w edycji rezerwacji.', err: 'Nie udało się zapisać akcesoriów. Spróbuj ponownie.' },
    uk: { whole: 'за всю оренду', t: 'Аксесуари', free: 'безкоштовно', sub: 'Те, що вільне у філії на твої дати. Підготуємо разом із мотоциклом.', less: 'Прибрати', more: 'Додати', save: 'Зберегти аксесуари', ok: 'Збережено.', gone: 'Один з аксесуарів уже недоступний на твої дати. Бронювання не змінилося — вибрати аксесуари знову можна у редагуванні бронювання.', err: 'Не вдалося зберегти аксесуари. Спробуй ще раз.' }
  };
  TX = TX[LG] || TX.cs;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function label(i) { var t = (i.translations || {})[LG]; return (t && t.label) || i.label || i.key; }
  function slots(i) {
    return i.sizes && i.sizes.length ? i.sizes.map(function (s) { return { size: s.size, max: Math.min(num(s.free), num(i.max_qty)) }; }) : [{ size: '', max: num(i.max_qty) }];
  }
  function load(args) {
    return Promise.resolve(w.sb.rpc('get_gear_extras', args)).then(function (r) {
      var o = r && !r.error && r.data;
      return o && o.success && Array.isArray(o.items) ? o.items : [];
    }, function () { return []; });
  }
  function save(id, list) {
    return Promise.resolve(w.sb.rpc('set_booking_gear_extras', { p_booking_id: id, p_extras: list })).then(function (r) {
      return r && !r.error && r.data ? r.data : { success: false, error: 'failed' };
    }, function () { return { success: false, error: 'failed' }; });
  }

  // ikony jen v Upravit rezervaci, kde je mají i ostatní kusy výbavy
  var ICO = { raincoat: '🌧️', back_protector: '🦺', tankbag_small: '🎒', tankbag_large: '🎒', cargo_net: '🕸️' };
  /** Výběr počtů; sel = {'klíč|velikost': počet}. Kliky řeší jeden posluchač na host prvku. */
  function Picker(host, onChange, icons) {
    var P = { items: [], sel: {} };
    function total(i) { return slots(i).reduce(function (n, s) { return n + (P.sel[i.key + '|' + s.size] || 0); }, 0); }
    P.list = function () {
      return Object.keys(P.sel).filter(function (k) { return P.sel[k] > 0; }).map(function (k) { var a = k.split('|'); return { key: a[0], size: a[1] || null, qty: P.sel[k] }; });
    };
    P.set = function (items, sel) {
      P.items = items;
      var keep = {};
      items.forEach(function (i) {
        var left = num(i.max_qty);
        slots(i).forEach(function (s) { var id = i.key + '|' + s.size, q = Math.min((sel || P.sel)[id] || 0, s.max, left); if (q > 0) { keep[id] = q; left -= q; } });
      });
      P.sel = keep; P.draw();
    };
    P.draw = function () {
      host.innerHTML = P.items.map(function (i) {
        var full = total(i) >= num(i.max_qty);
        return slots(i).map(function (s) {
          var id = i.key + '|' + s.size, q = P.sel[id] || 0, n = label(i) + (s.size ? ' ' + s.size : '');
          function b(dir, off) {
            return '<button type="button" data-bx="' + esc(id) + '" data-d="' + dir + '" aria-label="' + esc((dir < 0 ? TX.less : TX.more) + ': ' + n) + '"' + (off ? ' disabled' : '') + '>' + (dir < 0 ? '−' : '+') + '</button>';
          }
          return '<div class="bx-row"><span>' + (icons && ICO[i.key] ? ICO[i.key] + ' ' : '') + esc(n) + '</span>' + b(-1, !q) + '<b>' + q + '</b>' + b(1, q >= s.max || full) + '</div>';
        }).join('');
      }).join('');
    };
    host.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-bx]');
      if (!b || b.disabled) return;
      var id = b.getAttribute('data-bx'), dir = b.getAttribute('data-d');
      P.sel[id] = Math.max(0, (P.sel[id] || 0) + Number(dir));
      P.draw();
      var f = host.querySelector('[data-bx="' + id + '"][data-d="' + dir + '"]:not([disabled])');
      if (f) f.focus();
      if (onChange) onChange();
    });
    return P;
  }
  var css = d.createElement('style');
  css.textContent = '.bx-rows{display:grid;gap:.35rem;padding:0 1rem 1rem}.edit-rez-gear-block .bx-rows{padding:.5rem 0}.bx-row{display:flex;align-items:center;gap:.5rem;font-size:.92rem}.bx-row span{flex:1;font-weight:600}.bx-row b{min-width:1.3rem;text-align:center}' +
    '.bx-row button{width:44px;height:40px;border-radius:10px;border:1.5px solid #cfe5d7;background:#fff;font:inherit;font-weight:800;font-size:1.1rem;cursor:pointer}.bx-row button[disabled]{opacity:.4;cursor:not-allowed}';
  d.head.appendChild(css);

  // ---- /rezervace ----
  // výbava spolujezdce a boty: cena je jednou za celou výpůjčku, ne za den
  var coreLbl = MG._gearPriceLabel;
  if (typeof coreLbl === 'function') MG._gearPriceLabel = function () { return coreLbl.apply(this, arguments) + ' <small style="font-weight:600;font-size:.78em">' + esc(TX.whole) + '</small>'; };
  if (MG._rezShowStep2 && MG._rerenderGearPanels) {
    var pk = null, key = '', sent = {};
    var refresh = function () {
      var grid = d.querySelector('#rez-step-gear .gear-grid'), r = MG._rez || {}, m = r.motoId || r.selectedMotoId;
      if (!grid || !w.sb) return;
      var k = m && r.startDate && r.endDate && !r.isTrailerMoto ? [m, r.startDate, r.endDate].join('|') : '';
      var card = d.getElementById('gear-card-extras');
      if (k === key && (card || !k)) return;
      key = k;
      if (!card) {
        card = d.createElement('div');
        card.className = 'gear-card'; card.id = 'gear-card-extras'; card.style.display = 'none';
        card.innerHTML = '<div class="gear-head" style="cursor:default"><span class="gear-ico">&#127890;</span><div class="gear-body"><div class="gear-title">' + esc(TX.t) +
          '</div><div class="gear-price gear-price-free">' + esc(TX.free) + '</div><div class="gear-sub">' + esc(TX.sub) + '</div></div></div><div class="bx-rows"></div>';
        grid.appendChild(card);
        var old = pk;
        pk = Picker(card.querySelector('.bx-rows'));
        if (old) pk.sel = old.sel;
      }
      if (!k) { card.style.display = 'none'; pk.set([]); return; }
      load({ p_moto_id: m, p_start: r.startDate, p_end: r.endDate }).then(function (items) {
        if (k !== key) return;
        card.style.display = items.length ? '' : 'none';
        pk.set(items);
      });
    };
    ['_rerenderGearPanels', '_refreshAvailability'].forEach(function (fn) {
      var core = MG[fn];
      if (typeof core === 'function') MG[fn] = function () { var x = core.apply(this, arguments); try { refresh(); } catch (e) {} return x; };
    });
    // rezervace je založená → doplňky zapsat (jen když se výběr od posledního zápisu změnil)
    var coreStep2 = MG._rezShowStep2;
    MG._rezShowStep2 = function () {
      try {
        var id = MG._rez && MG._rez.bookingId, list = pk ? pk.list() : [], sig = JSON.stringify(list);
        if (id && w.sb && (sent[id] || '[]') !== sig) {
          sent[id] = sig;
          save(id, list).then(function (o) { if (!o.success && list.length) w.alert(o.error === 'out_of_stock' ? TX.gone : TX.err); });
        }
      } catch (e) {}
      return coreStep2.apply(this, arguments);
    };
  }

  // ---- /upravit-rezervaci: záložka Výbava u rezervace motorky ----
  var ER = MG._editRez;
  if (ER && ER._renderTabGear) {
    var coreGear = ER._renderTabGear;
    ER._renderTabGear = function () {
      var x = coreGear.apply(this, arguments), b = ER.selectedBooking, el = d.getElementById('edit-rez-tab-content');
      if (!b || !el || !b.moto_id || ER._isMockMode || !w.sb || (ER._isGear && ER._isGear(b)) || b.picked_up_at || ['pending', 'reserved'].indexOf(b.status) < 0) return x;
      Promise.all([
        load({ p_moto_id: b.moto_id, p_start: ER._normIso(b.start_date), p_end: ER._normIso(b.end_date), p_exclude_booking: b.id }),
        Promise.resolve(w.sb.from('bookings').select('gear_extras').eq('id', b.id).maybeSingle()).catch(function () { return null; })
      ]).then(function (r) {
        var cur = r[1] && !r[1].error && r[1].data;
        if (!cur || !r[0].length || ER.tab !== 'gear' || ER.selectedBooking !== b || !el.isConnected || d.getElementById('erez-bx')) return;
        var sel = {};
        (cur.gear_extras || []).forEach(function (i) { sel[i.key + '|' + (i.size && i.size !== 'UNI' ? i.size : '')] = num(i.qty) || 1; });
        var box = d.createElement('div');
        box.className = 'edit-rez-gear-block'; box.id = 'erez-bx'; box.style.marginTop = '1.5rem';
        box.innerHTML = '<h5>' + esc(TX.t) + ' — ' + esc(TX.free) + '</h5><p class="muted" style="font-size:.9rem">' + esc(TX.sub) + '</p><div class="bx-rows"></div><p class="muted" role="status"></p>' +
          '<button type="button" class="btn btngreen-small" disabled>' + esc(TX.save) + '</button>';
        el.appendChild(box);
        var btn = box.querySelector('.btn'), msg = box.querySelector('[role=status]');
        var P = Picker(box.querySelector('.bx-rows'), function () { btn.disabled = false; msg.textContent = ''; }, true);
        P.set(r[0], sel);
        btn.addEventListener('click', function () {
          btn.disabled = true;
          save(b.id, P.list()).then(function (o) {
            msg.textContent = o.success ? TX.ok : (o.error === 'out_of_stock' ? TX.gone : TX.err);
            if (!o.success) btn.disabled = false;
          });
        });
      });
      return x;
    };
  }
})();
