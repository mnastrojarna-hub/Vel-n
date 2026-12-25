/* MotoGo24 Předplatné — přihlášení / registrace na stránkách koupě a správy (Supabase Auth v prohlížeči).
   Bez účtu předplatné nejde. Zapomenuté heslo = stávající obnova na /upravit-rezervaci (kód e-mailem).
   Registrace: signUp (profil založí trigger on_auth_user_created); vyžaduje-li projekt potvrzení e-mailu,
   zákazník dostane výzvu potvrdit odkaz a pak se přihlásit. */
(function (w, d) {
  var S = w.MGSub;
  if (!S) return;
  var esc = S.esc;

  function field(type, name, label, extra) {
    return '<label class="sub-field"><span>' + esc(label) + '</span><input type="' + type + '" name="' + name + '"' + (extra || '') + '></label>';
  }
  function view(mode) {
    if (mode === 'signup') {
      return '<div class="sub-card sub-auth" data-mode="signup"><h2>' + esc(S.t('auth_signup_title')) + '</h2>' +
        '<p>' + esc(S.t('auth_signup_help')) + '</p><form novalidate>' +
        field('text', 'name', S.t('auth_name'), ' required autocomplete="name"') +
        field('email', 'email', S.t('auth_email'), ' required autocomplete="email" inputmode="email"') +
        field('tel', 'phone', S.t('auth_phone'), ' autocomplete="tel"') +
        field('password', 'pw', S.t('auth_pw_new'), ' required minlength="8" autocomplete="new-password"') +
        field('password', 'pw2', S.t('auth_pw_again'), ' required minlength="8" autocomplete="new-password"') +
        '<p class="sub-err" data-m hidden></p><button type="submit" class="btn btngreen">' + esc(S.t('auth_signup_btn')) + '</button></form>' +
        '<p><button type="button" class="btn-link" data-go="login">' + esc(S.t('auth_have_account')) + '</button></p></div>';
    }
    return '<div class="sub-card sub-auth" data-mode="login"><h2>' + esc(S.t('auth_login_title')) + '</h2>' +
      '<p>' + esc(S.t('auth_login_help')) + '</p><form novalidate>' +
      field('email', 'email', S.t('auth_email'), ' required autocomplete="email" inputmode="email"') +
      field('password', 'pw', S.t('auth_pw'), ' required autocomplete="current-password"') +
      '<p class="sub-err" data-m hidden></p><button type="submit" class="btn btngreen">' + esc(S.t('auth_login_btn')) + '</button></form>' +
      '<p class="sub-auth-links"><a href="/upravit-rezervaci">' + esc(S.t('auth_forgot')) + '</a>' +
      (S._signup ? ' · <button type="button" class="btn-link" data-go="signup">' + esc(S.t('auth_no_account')) + '</button>' : '') + '</p></div>';
  }
  function err(box, text) {
    var m = box.querySelector('[data-m]');
    if (m) { m.textContent = text; m.hidden = !text; }
  }

  /* Vykreslí přihlášení do el; resolve(session) po přihlášení (nebo hned, když už přihlášený je). */
  S.auth = function (el, opts) {
    opts = opts || {};
    S._signup = !!opts.signup;
    return S.session().then(function (s) {
      if (s) return s;
      if (!w.sb || !w.sb.auth) { el.innerHTML = '<p class="sub-err">' + esc(S.msg({})) + '</p>'; return new Promise(function () {}); }
      return new Promise(function (resolve) {
        function render(mode) {
          el.innerHTML = (opts.intro || '') + view(mode);
          if (S.aiPrefill) try { S.aiPrefill(el); } catch (x) {}
          var box = el.querySelector('.sub-auth'), f = box.querySelector('form');
          var go = box.querySelector('[data-go]');
          if (go) go.onclick = function () { render(go.getAttribute('data-go')); };
          f.addEventListener('submit', function (e) {
            e.preventDefault();
            var v = function (n) { var i = f.querySelector('[name="' + n + '"]'); return i ? String(i.value || '').trim() : ''; };
            var btn = f.querySelector('button[type="submit"]');
            err(box, '');
            if (!v('email') || v('email').indexOf('@') < 0) return err(box, S.t('auth_err_email'));
            if (mode === 'signup') {
              if (!v('name')) return err(box, S.t('auth_err_name'));
              if (v('pw').length < 8) return err(box, S.t('auth_err_pw_short'));
              if (v('pw') !== v('pw2')) return err(box, S.t('auth_err_pw_match'));
            } else if (!v('pw')) return err(box, S.t('auth_err_pw'));
            S.busy(btn, true, S.t('working'));
            var p = mode === 'signup'
              ? w.sb.auth.signUp({ email: v('email'), password: v('pw'), options: { data: { full_name: v('name'), phone: v('phone') || undefined } } })
              : w.sb.auth.signInWithPassword({ email: v('email'), password: v('pw') });
            p.then(function (r) {
              S.busy(btn, false);
              var ses = r && r.data && r.data.session;
              if (r && r.error) {
                var m = String(r.error.message || '');
                return err(box, /registered|exists/i.test(m) ? S.t('auth_err_exists') : (mode === 'signup' ? S.t('auth_err_signup') : S.t('auth_err_login')));
              }
              if (!ses) return err(box, S.t('auth_confirm_mail'));
              S.mine(true); S.offer(true);
              resolve(ses);
            }, function () { S.busy(btn, false); err(box, S.msg({ error: 'network' })); });
          });
        }
        render(opts.mode || 'login');
      });
    });
  };
  /* Řádek „Přihlášen(a) jako …“ + odhlásit (stránka se obnoví). */
  S.userBar = function (ses) {
    var em = ses && ses.user ? ses.user.email : '';
    return '<p class="sub-userbar">' + esc(S.t('auth_as', { email: em })) + ' <button type="button" class="btn-link" data-sub-logout>' + esc(S.t('auth_logout')) + '</button></p>';
  };
  d.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-sub-logout]') : null;
    if (!b || !w.sb) return;
    w.sb.auth.signOut().then(function () { location.reload(); }, function () { location.reload(); });
  });
})(window, document);
