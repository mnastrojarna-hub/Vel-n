// „Odkud o nás víte?“ — karta pod potvrzením rezervace. Ukáže se jen novému zákazníkovi po zaplacení první
// rezervace: rozhoduje server (RPC heard_from_ask), který vrací i nabízené odpovědi. Chybí-li RPC nebo
// cokoli selže, karta se neukáže a stránka funguje jako dřív. Odpověď ukládá RPC heard_from_answer.
(function () {
  var C = window.MG_HEARD, T = C && C.T;
  if (!T || !T.o) return;
  var qs = new URLSearchParams(window.location.search);
  if (qs.get('order_id')) return; // objednávka e-shopu / poukazu — ptáme se jen u rezervace
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var bid = qs.get('booking_id') || '', sid = qs.get('session_id') || '';
  if (!UUID.test(bid) && !sid) return;
  var card = null, tries = 0;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function paid() { return !!document.querySelector('#confirm-content .confirm-page.confirm-success'); }

  async function save(code, note) {
    try {
      var r = await window.sb.rpc('heard_from_answer', { p_booking_id: bid, p_source: code, p_note: note || null, p_channel: 'web' });
      return !!(r && !r.error && r.data && r.data.success);
    } catch (e) { return false; }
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
    var wrap = el('div', 'heard-opts'), other = null, busy = false;
    function lock(on) { busy = on; Array.prototype.forEach.call(wrap.querySelectorAll('button'), function (b) { b.disabled = on; }); }
    async function send(code, note) {
      if (busy) return;
      lock(true);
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

  async function start() {
    try {
      if (!window.sb) return;
      if (!UUID.test(bid)) {
        var c = await window.sb.rpc('get_web_booking_confirmation', { p_session_id: sid });
        bid = (c && c.data && c.data.id) || '';
        if (!UUID.test(bid)) return;
      }
      var r = await window.sb.rpc('heard_from_ask', { p_booking_id: bid });
      if (!r || r.error || !r.data || !r.data.ask || !Array.isArray(r.data.options)) return;
      var opts = r.data.options.filter(function (k) { return typeof k === 'string' && T.o[k]; });
      var host = document.getElementById('confirm-content');
      if (!opts.length || !host || !host.parentNode) return;
      card = el('section', 'heard-card');
      card.setAttribute('aria-label', T.title);
      host.parentNode.insertBefore(card, host.nextSibling); // vedle obsahu potvrzení — jeho překreslení kartu nesmaže
      ask(opts);
    } catch (e) { /* karta je navíc — chyba nesmí rozbít potvrzení */ }
  }

  // Potvrzení se vykresluje, až server ověří platbu (i minuty u převodu) — počkat na stav „zaplaceno“.
  var iv = setInterval(function () {
    if (paid()) { clearInterval(iv); start(); } else if (++tries > 200) clearInterval(iv);
  }, 1500);
})();
