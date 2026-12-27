// „Odkud o nás víte?“ — karta pod potvrzením rezervace (motorka: /potvrzeni, jen výbava: /pujceni-obleceni).
// Ukáže se jen novému zákazníkovi po zaplacení první rezervace: rozhoduje server (RPC heard_from_ask), který
// vrací i nabízené odpovědi. Chybí-li RPC nebo cokoli selže, karta se neukáže a stránka funguje jako dřív.
// Platba převodem / kryptoměnou: potvrzení je vidět dřív, než platba dorazí — dokud je rezervace nezaplacená,
// ptáme se serveru znovu (nejvýš 30 minut otevřené stránky). Odpověď ukládá RPC heard_from_answer.
(function () {
  var C = window.MG_HEARD, T = C && C.T;
  if (!T || !T.o || !C.url || !C.key) return;
  var qs = new URLSearchParams(window.location.search);
  if (qs.get('order_id')) return; // objednávka e-shopu / poukazu — ptáme se jen u rezervace
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var bid = qs.get('booking_id') || qs.get('resume') || '', sid = qs.get('session_id') || '';
  if (!UUID.test(bid)) bid = '';
  if (!bid && !sid) return;
  // Kde potvrzení je a podle čeho se pozná, že je vykreslené (stránka výbavy si to nastaví sama).
  var HOST = C.host || '#confirm-content', OK = C.ok || '#confirm-content .confirm-page.confirm-success';
  var card = null, busy = false, nextAt = 0, t0 = Date.now();

  function rpc(fn, args) {
    return fetch(C.url + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: C.key, Authorization: 'Bearer ' + C.key },
      body: JSON.stringify(args)
    }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  async function save(code, note) {
    var r = await rpc('heard_from_answer', { p_booking_id: bid, p_source: code, p_note: note || null, p_channel: 'web' });
    return !!(r && r.success);
  }

  function thanks(opts) {
    card.textContent = '';
    card.appendChild(el('p', 'heard-thanks', T.thanks));
    var ch = el('button', 'heard-change', T.change);
    ch.type = 'button';
    ch.addEventListener('click', function () { ask(opts); });
    card.appendChild(ch);
  }

  function ask(opts) {
    card.textContent = '';
    card.appendChild(el('h2', '', T.title));
    card.appendChild(el('p', '', T.hint));
    var wrap = el('div', 'heard-opts'), other = null, sending = false;
    async function send(code, note) {
      if (sending) return;
      sending = true;
      Array.prototype.forEach.call(card.querySelectorAll('button'), function (b) { b.disabled = true; });
      if (await save(code, note)) thanks(opts); else card.remove(); // nejde uložit → nezdržovat
    }
    opts.forEach(function (code) {
      var b = el('button', 'heard-opt', T.o[code]);
      b.type = 'button';
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function () {
        if (code !== 'jinde') return send(code, null);
        if (other) return other.querySelector('input').focus();
        b.setAttribute('aria-pressed', 'true');
        other = el('div', 'heard-other');
        var inp = el('input');
        inp.type = 'text'; inp.maxLength = 120; inp.placeholder = T.other; inp.setAttribute('aria-label', T.other);
        var ok = el('button', 'heard-send', T.send);
        ok.type = 'button';
        ok.addEventListener('click', function () { send('jinde', inp.value.trim()); });
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); send('jinde', inp.value.trim()); } });
        other.appendChild(inp); other.appendChild(ok);
        card.appendChild(other);
        inp.focus();
      });
      wrap.appendChild(b);
    });
    card.appendChild(wrap);
  }

  // → 'shown' (karta je vidět) | 'later' (ještě nezaplaceno, zkusit znovu) | 'no' (neptat se)
  async function check() {
    if (!bid) {
      var c = await rpc('get_web_booking_confirmation', { p_session_id: sid });
      bid = c && UUID.test(c.id || '') ? c.id : '';
      if (!bid) return 'later';
    }
    var r = await rpc('heard_from_ask', { p_booking_id: bid });
    if (!r) return 'no'; // databázová část chybí nebo chyba
    if (r.ask && Array.isArray(r.options)) {
      var opts = r.options.filter(function (k) { return typeof k === 'string' && T.o[k]; });
      var host = document.querySelector(HOST);
      if (!opts.length || !host || !host.parentNode) return 'no';
      card = el('section', 'heard-card');
      card.setAttribute('aria-label', T.title);
      host.parentNode.insertBefore(card, host.nextSibling); // vedle potvrzení — jeho překreslení kartu nesmaže
      ask(opts);
      return 'shown';
    }
    var b = await rpc('get_web_booking_confirmation', { p_booking_id: bid });
    return b && b.payment_status === 'unpaid' && b.status !== 'cancelled' ? 'later' : 'no';
  }

  var iv = setInterval(function () {
    if (card || Date.now() - t0 > 30 * 60 * 1000) return clearInterval(iv);
    if (busy || Date.now() < nextAt || !document.querySelector(OK)) return;
    busy = true;
    check().then(function (res) {
      busy = false;
      if (res === 'later') nextAt = Date.now() + (C.again || 20000); else clearInterval(iv);
    }, function () { busy = false; clearInterval(iv); });
  }, 1500);
})();
