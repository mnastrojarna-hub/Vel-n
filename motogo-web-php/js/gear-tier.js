/* MotoGo24 — stupňovaný ceník výpůjčky výbavy (2027-01-02): první den + příplatek za 2.–7. den + nižší příplatek
   od 8. dne. Zrcadlo SQL _gear_tier_total / _gear_line_total / _gear_rental_quote — závaznou cenu počítá server.
   Řádek ceníku: {key, kind, includes, p, n, l} (n / l = null → dřívější stejná cena za každý den).
   Řádek rezervace: price_first / price_next / price_long (chybí = dřívější objednávka, price_per_day × dny). */
(function () {
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function tier(f, n, l, d) {
    if (!(d > 0)) return 0;
    n = n == null ? f : n; l = l == null ? n : l;
    return num(f) + num(n) * Math.min(d - 1, 6) + num(l) * Math.max(d - 7, 0);
  }
  function days(p, d) { return tier(p.p, p.n, p.l, d); }
  function line(l, d) {
    if (!l) return 0;
    var q = Math.max(1, num(l.qty) || 1);
    return q * (l.price_first != null ? tier(l.price_first, l.price_next, l.price_long, d) : num(l.price_per_day) * d);
  }
  function lines(ls, perDay, d) {
    ls = Array.isArray(ls) ? ls : [];
    if (!ls.some(function (l) { return l && l.price_first != null; })) return num(perDay) * d;
    return ls.reduce(function (s, l) { return s + line(l, d); }, 0);
  }
  /** Nejlevnější složení: bez kompletu × jeden komplet (i když v něm jeden kus chybí) + zbylé kusy. */
  function quote(prices, keys, d) {
    d = Math.max(1, d || 1);
    var by = {}, single = 0, best, pick = null;
    prices.forEach(function (p) { if (p.kind !== 'set') by[p.key] = p; });
    keys = keys.filter(function (k) { return by[k]; });
    keys.forEach(function (k) { single += days(by[k], d); });
    best = single;
    prices.filter(function (p) { return p.kind === 'set' && p.includes && p.includes.length; })
      .sort(function (a, b) { return (b.includes.length - a.includes.length) || (a.p - b.p) || (a.key < b.key ? -1 : 1); })
      .forEach(function (s) {
        if (!keys.some(function (k) { return s.includes.indexOf(k) >= 0; })) return;
        if (s.n == null && !s.includes.every(function (k) { return keys.indexOf(k) >= 0; })) return; // dřívější ceník: jen celý komplet
        var c = days(s, d);
        keys.forEach(function (k) { if (s.includes.indexOf(k) < 0) c += days(by[k], d); });
        if (c < best) { best = c; pick = s; }
      });
    var out = [];
    if (pick) out.push({ row: pick, keys: pick.includes.filter(function (k) { return keys.indexOf(k) >= 0; }), total: days(pick, d),
      missing: pick.includes.filter(function (k) { return keys.indexOf(k) < 0; }) });
    keys.forEach(function (k) { if (!pick || pick.includes.indexOf(k) < 0) out.push({ row: by[k], keys: [k], total: days(by[k], d), missing: [] }); });
    return { lines: out, total: best, save: Math.max(0, single - best) };
  }
  window.MGGearTier = { tier: tier, days: days, line: line, lines: lines, quote: quote, num: num };
})();
