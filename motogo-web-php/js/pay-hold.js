/* MotoGo24 — lhůta na zaplacení převodem / QR v textech skládaných JavaScriptem.
   Konfigurace: window.MG_PAYHOLD (pay-hold.php) = { min:{booking,change,order}, u:{hour,min,day}, uk, tpl }.
   Přednost má vždy odpověď serveru (hold_minutes, dříve due_hours); bez ní platí lhůta, kterou stránce
   předal server při vykreslení. Žádná lhůta tu není napsaná číslem. */
(function (w) {
  var C = w.MG_PAYHOLD || {}, U = C.u || {}, P = { cfg: C };

  function one(n) { return n === 1 || (!!C.uk && n % 10 === 1 && n % 100 !== 11); }

  /* 180 → „3 hodin“, 90 → „90 minut“, 10080 → „7 dnů“ (tvar po předložce „do“ / within / innerhalb von …) */
  P.label = function (minutes) {
    var m = Math.round(Number(minutes) || 0), n, u;
    if (m <= 0) return '';
    if (m >= 2880 && m % 1440 === 0) { n = m / 1440; u = U.day; }
    else if (m % 60 === 0) { n = m / 60; u = U.hour; }
    else { n = m; u = U.min; }
    u = u || [];
    return n + ' ' + (one(n) ? (u[0] || '') : (u[1] || u[0] || ''));
  };

  /* x = odpověď serveru; kind = booking | change | order */
  P.minutes = function (x, kind) {
    var m = x ? Number(x.hold_minutes) : 0;
    if (m > 0) return m;
    m = x ? Number(x.due_hours) * 60 : 0;
    if (m > 0) return m;
    return Number((C.min || {})[kind]) || 0;
  };

  /* Text podle předlohy se značkou {deadline}; null = předloha chybí (volající použije svůj text). */
  P.text = function (key, x, kind, params) {
    var s = (C.tpl || {})[key];
    if (typeof s !== 'string') return null;
    var lbl = P.label(P.minutes(x, kind));
    if (!lbl) return null;
    s = s.split('{deadline}').join(lbl);
    Object.keys(params || {}).forEach(function (k) { s = s.split('{' + k + '}').join(String(params[k])); });
    return s;
  };

  w.MGPayHold = P;
})(window);
