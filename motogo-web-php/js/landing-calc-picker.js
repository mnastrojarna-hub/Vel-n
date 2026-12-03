/* MotoGo24 — kalkulačka ceny: vlastní výběr motorky místo systémového seznamu (2026-12-03).
   Nadstavba nad <select id="kc-moto">: seznam se staví z jeho <optgroup>/<option> (data-n název,
   data-p cena, data-t stav, data-i fotka — plní js/landing-calc.js), volba nastaví select a vyšle
   jeho „change“, takže logika kalkulačky se nemění. Bez JS zůstává funkční původní select. */
(function () {
  var d = document, K = window.MGKC, sel = d.getElementById('kc-moto');
  if (!K || !sel || !sel.parentNode) return;
  var wrap = sel.parentNode, open = false;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var box = d.createElement('div');
  box.className = 'kc-pk';
  box.innerHTML = '<button type="button" class="kc-pk-btn" aria-haspopup="listbox" aria-expanded="false"><span class="kc-pk-cur"></span></button>' +
    '<div class="kc-pk-back" hidden></div><div class="kc-pk-pop" role="listbox" tabindex="-1" hidden></div>';
  wrap.appendChild(box);
  wrap.classList.add('kc-select--js');
  sel.setAttribute('tabindex', '-1');
  sel.setAttribute('aria-hidden', 'true');
  var btn = box.querySelector('.kc-pk-btn'), cur = box.querySelector('.kc-pk-cur'), pop = box.querySelector('.kc-pk-pop'), back = box.querySelector('.kc-pk-back');
  var lab = d.querySelector('label[for="kc-moto"]');
  if (lab) { pop.setAttribute('aria-label', lab.textContent); lab.addEventListener('click', function (e) { e.preventDefault(); btn.focus(); }); }

  function row(o, on) {
    var n = o.getAttribute('data-n') || o.textContent, p = o.getAttribute('data-p') || '', t = o.getAttribute('data-t') || '', i = o.getAttribute('data-i') || '';
    return '<button type="button" class="kc-pk-opt' + (on ? ' is-on' : '') + '" role="option" aria-selected="' + (on ? 'true' : 'false') + '" data-v="' + esc(o.value) + '"' + (o.disabled ? ' disabled' : '') + '>' +
      (o.value ? (i ? '<img class="kc-pk-img" src="' + esc(i) + '" alt="" width="64" height="44" loading="lazy" decoding="async">' : '<span class="kc-pk-img"></span>') : '') +
      '<span class="kc-pk-n">' + esc(n) + '</span>' +
      (p || t ? '<span class="kc-pk-s">' + (p ? '<b>' + esc(p) + '</b>' : '') + (t ? '<i>' + esc(t) + '</i>' : '') + '</span>' : '') + '</button>';
  }
  function build() {
    var h = '', v = sel.value;
    Array.prototype.forEach.call(sel.children, function (c) {
      if (c.tagName === 'OPTGROUP') {
        h += '<div class="kc-pk-grp">' + esc(c.label) + '</div>';
        Array.prototype.forEach.call(c.children, function (o) { h += row(o, o.value === v); });
      } else if (c.tagName === 'OPTION') h += row(c, c.value === v);
    });
    pop.innerHTML = h;
    var o = sel.options[sel.selectedIndex];
    cur.textContent = o ? (o.getAttribute('data-n') || o.textContent) : '';
  }
  function show(on) {
    open = on;
    pop.hidden = back.hidden = !on;
    btn.setAttribute('aria-expanded', on ? 'true' : 'false');
    box.classList.toggle('is-open', on);
    if (on) { var a = pop.querySelector('.is-on') || pop.querySelector('.kc-pk-opt:not([disabled])'); if (a) { a.focus(); if (a.scrollIntoView) a.scrollIntoView({ block: 'nearest' }); } }
  }
  K.pickSync = build;
  new MutationObserver(build).observe(sel, { childList: true });
  sel.addEventListener('change', build);
  btn.addEventListener('click', function () { show(!open); });
  back.addEventListener('click', function () { show(false); });
  pop.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.kc-pk-opt') : null;
    if (!b || b.disabled) return;
    sel.value = b.getAttribute('data-v');
    show(false);
    btn.focus();
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  box.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && open) { show(false); btn.focus(); return; }
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && d.activeElement === btn) { e.preventDefault(); show(true); return; }
    if (!open || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End')) return;
    var all = Array.prototype.slice.call(pop.querySelectorAll('.kc-pk-opt:not([disabled])')), i = all.indexOf(d.activeElement);
    e.preventDefault();
    i = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
    if (all[i]) all[i].focus();
  });
  d.addEventListener('click', function (e) { if (open && !box.contains(e.target)) show(false); });
  build();
})();
