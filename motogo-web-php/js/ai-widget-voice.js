/* Hlasové ovládání chatu „Zeptej se Tomáše“ (ai-widget.js).
 * Mikrofon (Web Speech API) diktuje v jazyce webu (<html lang>) a sám odešle zprávu;
 * odpověď na hlasem položený dotaz Tomáš přečte nahlas (speechSynthesis) tamtéž.
 * Bez podpory prohlížeče se tlačítko vůbec neukáže — chat funguje beze změny.
 * Nic se neposílá jinam: rozpoznávání řeči dělá prohlížeč, text jde stejnou cestou jako psaný. */
(function () {
  'use strict';
  if (window.__motogoAiVoice) return;
  window.__motogoAiVoice = true;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;

  var lang = (document.documentElement.lang || 'cs').slice(0, 2).toLowerCase();
  var LOCALES = { cs: 'cs-CZ', en: 'en-GB', de: 'de-DE', es: 'es-ES', fr: 'fr-FR', nl: 'nl-NL', pl: 'pl-PL', uk: 'uk-UA' };
  var T = {
    cs: ['Mluvit (hlasové ovládání)', 'Poslouchám…', 'Mikrofon není povolený — povol ho v prohlížeči, nebo napiš zprávu.', 'Přestat číst', 'Nerozuměl jsem, zkus to znovu.'],
    en: ['Speak (voice control)', 'Listening…', 'Microphone is blocked — allow it in your browser or type your message.', 'Stop reading', 'I didn’t catch that, please try again.'],
    de: ['Sprechen (Sprachsteuerung)', 'Ich höre zu…', 'Mikrofon ist blockiert – erlaube es im Browser oder schreib deine Nachricht.', 'Vorlesen stoppen', 'Nicht verstanden, bitte noch einmal.'],
    es: ['Hablar (control por voz)', 'Te escucho…', 'El micrófono está bloqueado: permítelo en el navegador o escribe tu mensaje.', 'Dejar de leer', 'No te he entendido, inténtalo de nuevo.'],
    fr: ['Parler (commande vocale)', 'Je t’écoute…', 'Le micro est bloqué – autorise-le dans le navigateur ou écris ton message.', 'Arrêter la lecture', 'Je n’ai pas compris, réessaie.'],
    nl: ['Spreken (spraakbediening)', 'Ik luister…', 'De microfoon is geblokkeerd – sta hem toe in je browser of typ je bericht.', 'Stoppen met voorlezen', 'Niet verstaan, probeer het opnieuw.'],
    pl: ['Mów (sterowanie głosem)', 'Słucham…', 'Mikrofon jest zablokowany – zezwól na niego w przeglądarce albo napisz wiadomość.', 'Przestań czytać', 'Nie zrozumiałem, spróbuj jeszcze raz.'],
    uk: ['Говорити (голосове керування)', 'Слухаю…', 'Мікрофон заблоковано — дозволь його в браузері або напиши повідомлення.', 'Припинити читання', 'Не розчув, спробуй ще раз.']
  };
  var L = T[lang] || T.en;
  var locale = LOCALES[lang] || 'en-GB';
  var synth = window.speechSynthesis || null;

  var rec = null, listening = false, speakNext = false, btn, input, send, box, prevPh;

  function css() {
    var s = document.createElement('style');
    s.textContent = '#motogo-ai-mic{background:#fff;border:1px solid #d4e8e0;border-radius:18px;padding:8px 10px;cursor:pointer;font-size:16px;flex-shrink:0;min-height:40px;line-height:1}' +
      '#motogo-ai-mic.on{background:#74FB71;border-color:#74FB71;animation:mgMicP 1.2s ease-in-out infinite}' +
      '#motogo-ai-mic.talk{background:#eaf9ea}' +
      '@keyframes mgMicP{0%,100%{box-shadow:0 0 0 0 rgba(116,251,113,.6)}50%{box-shadow:0 0 0 6px rgba(116,251,113,0)}}' +
      '@media (prefers-reduced-motion:reduce){#motogo-ai-mic.on{animation:none}}';
    document.head.appendChild(s);
  }

  function setBtn() {
    var talking = synth && synth.speaking;
    btn.classList.toggle('on', listening);
    btn.classList.toggle('talk', !listening && !!talking);
    btn.textContent = listening ? '⏺' : (talking ? '🔊' : '🎤');
    var label = talking && !listening ? L[3] : L[0];
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.setAttribute('aria-pressed', listening ? 'true' : 'false');
  }

  function note(text) {
    if (!box) return;
    var n = document.createElement('div');
    n.className = 'motogo-ai-msg assistant';
    n.setAttribute('data-voice-note', '1');
    n.textContent = text;
    box.appendChild(n);
    box.scrollTop = box.scrollHeight;
  }

  function plain(t) {
    return String(t || '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[*_#`>~|]/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function pickVoice() {
    if (!synth) return null;
    var vs = synth.getVoices() || [];
    var exact = vs.filter(function (v) { return v.lang && v.lang.replace('_', '-').toLowerCase() === locale.toLowerCase(); });
    var same = vs.filter(function (v) { return v.lang && v.lang.slice(0, 2).toLowerCase() === lang; });
    return exact[0] || same[0] || null;
  }

  function speak(text) {
    if (!synth) return;
    var t = plain(text);
    if (!t) return;
    synth.cancel();
    var u = new SpeechSynthesisUtterance(t.slice(0, 1500));
    u.lang = locale;
    var v = pickVoice();
    if (v) u.voice = v;
    u.onend = u.onerror = function () { setBtn(); };
    synth.speak(u);
    setBtn();
  }

  function stopAll() {
    if (synth && synth.speaking) synth.cancel();
    if (rec && listening) { try { rec.abort(); } catch (e) { /* ignore */ } }
    listening = false;
    if (input && prevPh != null) input.placeholder = prevPh;
    setBtn();
  }

  function start() {
    if (synth && synth.speaking) { synth.cancel(); setBtn(); return; }
    if (listening) { try { rec.stop(); } catch (e) { /* ignore */ } return; }
    if (send && send.disabled) return; // Tomáš ještě odpovídá na předchozí zprávu
    rec = new SR();
    rec.lang = locale;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    var base = input.value ? input.value.replace(/\s*$/, ' ') : '';
    var finalText = '';
    rec.onresult = function (ev) {
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript;
      }
      input.value = base + finalText + interim;
      input.dispatchEvent(new Event('input'));
    };
    rec.onerror = function (ev) {
      if (ev && (ev.error === 'not-allowed' || ev.error === 'service-not-allowed')) note(L[2]);
      else if (ev && ev.error === 'no-speech') note(L[4]);
    };
    rec.onend = function () {
      listening = false;
      input.placeholder = prevPh;
      setBtn();
      if (finalText.trim() && send && !send.disabled) {
        input.value = (base + finalText).trim();
        speakNext = true;
        send.click();
      }
    };
    prevPh = input.placeholder;
    input.placeholder = L[1];
    listening = true;
    setBtn();
    try { rec.start(); } catch (e) { listening = false; input.placeholder = prevPh; setBtn(); }
  }

  function watchReplies() {
    new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        m.addedNodes.forEach(function (n) {
          if (!speakNext || n.nodeType !== 1 || !n.classList) return;
          if (!n.classList.contains('motogo-ai-msg') || !n.classList.contains('assistant')) return;
          if (n.classList.contains('thinking') || n.getAttribute('data-voice-note')) return;
          speakNext = false;
          speak(n.innerText || n.textContent);
        });
      });
    }).observe(box, { childList: true });
    // Ruční psaní vypne čtení další odpovědi; zavření chatu ztiší hlas.
    input.addEventListener('keydown', function () { if (!listening) speakNext = false; });
    var bubble = document.getElementById('motogo-ai-bubble');
    if (bubble) bubble.addEventListener('click', function () { setTimeout(function () {
      var p = document.getElementById('motogo-ai-panel');
      if (p && !p.classList.contains('open')) stopAll();
    }, 0); });
  }

  function mount() {
    var row = document.getElementById('motogo-ai-input-row');
    input = document.getElementById('motogo-ai-input');
    send = document.getElementById('motogo-ai-send');
    box = document.getElementById('motogo-ai-messages');
    if (!row || !input || !send || !box) return false;
    css();
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'motogo-ai-mic';
    btn.addEventListener('click', start);
    row.insertBefore(btn, send);
    setBtn();
    watchReplies();
    if (synth && synth.onvoiceschanged !== undefined) synth.onvoiceschanged = function () { /* načte hlasy */ };
    return true;
  }

  function boot(tries) {
    if (mount()) return;
    if (tries > 0) setTimeout(function () { boot(tries - 1); }, 300);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { boot(40); });
  else boot(40);
})();
