/* MotoGo24 — Půjčení výbavy: vyfocení dokladu WEBKAMEROU na počítači (2026-12-04).
   Pole pro soubor otevře na počítači vždy jen výběr souboru (foťák nabídne jen telefon), proto má
   doklad na počítači s kamerou navíc tlačítko „Vyfotit kamerou“. Na telefonu se nezobrazuje —
   tam foťák nabídne samo pole pro soubor. Obraz kamery neopouští prohlížeč, dokud zákazník
   nepotvrdí „Použít fotku“; pak jde stejnou cestou jako nahraný soubor (gear-rental-docs.js). */
(function () {
  var G = window.MGGR;
  if (!G) return;
  var T = G.T, esc = G.esc, d = document, md = navigator.mediaDevices;

  // true jen na zařízení s myší (počítač) a aspoň jednou kamerou
  G.camAvailable = function () {
    try {
      if (!md || !md.getUserMedia || !md.enumerateDevices) return Promise.resolve(false);
      if (!window.matchMedia || !window.matchMedia('(hover:hover) and (pointer:fine)').matches) return Promise.resolve(false);
      return md.enumerateDevices().then(function (l) {
        return (l || []).some(function (x) { return x.kind === 'videoinput'; });
      }, function () { return false; });
    } catch (e) { return Promise.resolve(false); }
  };

  /* Otevře kameru. Promise: data URL (JPEG) | null (zrušeno) | odmítnutí = kamera nejde spustit. */
  G.camOpen = function (title) {
    return md.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: 'environment' }, audio: false }).then(function (stream) {
      return new Promise(function (resolve) {
        var ov = d.createElement('div'), shot = null;
        ov.className = 'gr-cam';
        ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', title || T.docs_cam);
        ov.innerHTML = '<div class="gr-cam-box"><p class="gr-cam-t">' + esc(title || '') + '</p>' +
          '<div class="gr-cam-view"><video autoplay playsinline muted></video><img alt="" hidden></div>' +
          '<p class="gr-cam-h">' + esc(T.cam_hint) + '</p>' +
          '<div class="gr-cam-a"><button type="button" class="lp-btn lp-btn-primary" data-c="shoot">' + esc(T.cam_shoot) + '</button>' +
          '<button type="button" class="lp-btn lp-btn-primary" data-c="use" hidden>' + esc(T.cam_use) + '</button>' +
          '<button type="button" class="gr-cam-x" data-c="retry" hidden>' + esc(T.cam_retry) + '</button>' +
          '<button type="button" class="gr-cam-x" data-c="cancel">' + esc(T.cam_cancel) + '</button></div></div>';
        var v = ov.querySelector('video'), img = ov.querySelector('img');
        function btn(c) { return ov.querySelector('[data-c="' + c + '"]'); }
        function review(on) {
          v.hidden = on; img.hidden = !on;
          btn('shoot').hidden = on; btn('use').hidden = !on; btn('retry').hidden = !on;
          try { btn(on ? 'use' : 'shoot').focus(); } catch (e) {}
        }
        function close(val) {
          d.removeEventListener('keydown', key);
          try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
          if (ov.parentNode) ov.parentNode.removeChild(ov);
          resolve(val || null);
        }
        function key(e) { if (e.key === 'Escape') close(null); }
        ov.addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('[data-c]') : null, c = b && b.getAttribute('data-c');
          if (c === 'cancel') return close(null);
          if (c === 'retry') { shot = null; return review(false); }
          if (c === 'use') return close(shot);
          if (c !== 'shoot' || !v.videoWidth) return;
          var cv = d.createElement('canvas');
          cv.width = v.videoWidth; cv.height = v.videoHeight;
          cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
          shot = cv.toDataURL('image/jpeg', 0.9);
          img.src = shot; review(true);
        });
        d.addEventListener('keydown', key);
        d.body.appendChild(ov);
        v.srcObject = stream;
        try { btn('shoot').focus(); } catch (e) {}
      });
    });
  };
})();
