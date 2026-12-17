/* MotoGo24 Předplatné — potvrzovací stránka rezervace (/potvrzeni?booking_id=…): u výpůjčky z předplatného
   řekne, proč je zdarma a co se případně platilo. Čte jen řádek vlastní rezervace (subscription_id, total_price)
   a tarif z get_my_subscription; bez přihlášení, bez SQL předplatného nebo u běžné rezervace nic nepřidá. */
(function (w, d) {
  var S = w.MGSub, id = new URLSearchParams(w.location.search).get('booking_id');
  if (!S || !w.sb || !/^[0-9a-f-]{36}$/i.test(id || '')) return;
  var html = '';
  function put() {
    var root = d.getElementById('confirm-content');
    if (!root || !html || root.querySelector('.sub-confirm-why')) return;
    root.insertAdjacentHTML('afterbegin', html);
  }
  S.session().then(function (ses) {
    if (!ses) return;
    return Promise.all([
      Promise.resolve(w.sb.from('bookings').select('subscription_id,total_price').eq('id', id).maybeSingle()).then(function (r) { return r && r.data; }, function () { return null; }),
      S.mine(),
      /* rozpis ze serveru (řádek po řádku s důvodem); starší server ho nemá → souhrnná věta jako dřív */
      S.breakdown ? S.breakdown(id) : null
    ]).then(function (r) {
      var b = r[0], m = r[1], bd = S.bdHtml ? S.bdHtml(r[2]) : '';
      if (!b || !b.subscription_id) return;
      var plan = (r[2] && r[2].plan_name) || (m && m.has_subscription && m.id === b.subscription_id ? (m.plan_name || '') : ''), paid = Number(b.total_price) || 0;
      html = '<div class="sub-card sub-confirm-why"><p class="sub-ok">' + S.esc(S.t('w_confirm', { plan: plan })) + '</p>' +
        (bd || (paid > 0 ? '<p class="sub-note">' + S.esc(S.t('w_confirm_paid', { price: S.money(paid) })) + '</p>' : '')) +
        (m && m.free_cancel === true ? '<p class="sub-note">' + S.esc(S.t('w_cancel')) + '</p>' : '') + '</div>';
      put();
      /* stránka si obsah po načtení platby překresluje — poznámku držet nahoře */
      var root = d.getElementById('confirm-content');
      if (root && w.MutationObserver) new MutationObserver(put).observe(root, { childList: true });
    });
  });
})(window, document);
