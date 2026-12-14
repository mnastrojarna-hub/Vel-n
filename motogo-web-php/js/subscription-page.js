/* MotoGo24 Předplatné — stránka /predplatne: přepínač měsíčně / ročně (ceny i odkazy na koupi).
   Ceny jsou vykreslené serverem z get_subscription_offer; tady se jen přepíná, co je vidět. */
(function (d) {
  var radios = d.querySelectorAll('input[name="sub-billing"]');
  if (!radios.length) return;
  function set(b) {
    d.querySelectorAll('.sub-page [data-b]').forEach(function (el) { el.hidden = el.getAttribute('data-b') !== b; });
    d.querySelectorAll('.sub-page a[data-sub-buy]').forEach(function (a) {
      a.href = a.href.replace(/([?&]platba=)[a-z]+/, '$1' + b);
    });
  }
  radios.forEach(function (r) { r.addEventListener('change', function () { if (r.checked) set(r.value); }); });
  var c = d.querySelector('input[name="sub-billing"]:checked');
  if (c) set(c.value);
})(document);
