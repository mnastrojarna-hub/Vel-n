// „Přidat kus“ k výpůjčce výbavy — web /upravit-rezervaci. Všechno ze Supabase je namockované přesně
// podle gearadd/CONTRACT.md (SQL není na ostré databázi). Spuštění: node web_gear_add_test.js <složka pro snímky>
// Místní server: 127.0.0.1:8099 (Host www.motogo24.cz). Nic se neposílá na ostrý projekt.
const { chromium } = require('playwright');
const http = require('http');
const OUT = process.argv[2] || __dirname;
const SITE = 'http://www.motogo24.cz';
const BID = '22222222-2222-4222-8222-222222222222', UID = '33333333-3333-4333-8333-333333333333';
const SID = 'cs_test_gearadd_0001';
const bank = { vs: '10000123', currency: 'czk', account: '2303580494/2010', iban: 'CZ8320100000002303580494', bank: 'Fio banka',
  spd: 'SPD*1.0*ACC:CZ8320100000002303580494*AM:450.00*CC:CZK*X-VS:10000123*MSG:MotoGo24', expires_at: '2026-12-10T10:00:00+00:00' };
const res = [];
const ok = (name, cond, extra) => res.push((cond ? 'ok   ' : 'FAIL ') + name + (extra ? ' — ' + String(extra).slice(0, 300) : ''));

const PRICES = [
  { key: 'helmet', kind: 'item', label: 'Helma', includes: null, sizes: ['S', 'M', 'L'], price_per_day: 200, sort_order: 1, translations: { de: { label: 'Helm' } } },
  { key: 'jacket', kind: 'item', label: 'Bunda', includes: null, sizes: ['M', 'L'], price_per_day: 250, sort_order: 2, translations: { de: { label: 'Jacke' } } },
  { key: 'pants', kind: 'item', label: 'Kalhoty', includes: null, sizes: ['S', 'L', 'XL', '5XL'], price_per_day: 150, sort_order: 3, translations: { de: { label: 'Hose' } } },
  { key: 'gloves', kind: 'item', label: 'Rukavice', includes: null, sizes: [], price_per_day: 80, sort_order: 4, translations: { de: { label: 'Handschuhe' } } },
  { key: 'set_duo', kind: 'set', label: 'Helma + rukavice', includes: ['helmet', 'gloves'], sizes: [], price_per_day: 200, sort_order: 9, translations: { de: { label: 'Helm + Handschuhe' } } }
];
const ITEMS = {
  jacket: { key: 'jacket', label: 'Bunda', list_price_per_day: 250, added_per_day: 250, new_per_day: 450, surcharge: 750, forms_set: false, set_key: null, set_label: null,
    sizes: [{ size: 'M', available: true }, { size: 'L', available: true }] },
  pants: { key: 'pants', label: 'Kalhoty', list_price_per_day: 150, added_per_day: 150, new_per_day: 350, surcharge: 450, forms_set: false, set_key: null, set_label: null,
    sizes: [{ size: 'S', available: true }, { size: 'L', available: true }, { size: 'XL', available: false, reason: 'out_of_stock' }, { size: '5XL', available: false, reason: 'self_service' }] },
  gloves: { key: 'gloves', label: 'Rukavice', list_price_per_day: 80, added_per_day: 0, new_per_day: 200, surcharge: 0, forms_set: true, set_key: 'set_duo', set_label: 'Helma + rukavice',
    sizes: [{ size: 'UNI', available: true }] }
};
function options(S) {
  if (S.opts === 'not_editable') return { success: true, editable: false, reason: 'not_editable', items: [] };
  if (S.opts === 'not_found') return { success: false, error: 'not_found' };
  const paid = S.mode === 'paid';
  const items = S.opts === 'empty' ? [] : Object.keys(ITEMS).filter(k => !S.has[k]).map(k => Object.assign({}, ITEMS[k],
    { payment_required: paid && ITEMS[k].surcharge > 0, amount_due: paid ? ITEMS[k].surcharge : 0 }));
  return { success: true, editable: true, booking_id: BID, mode: S.mode, days: 3, charged_days: 3, old_per_day: 200, total: 600,
    sizes: { helmet: 'M' }, stock_checked: true, self_service: S.ss, items };
}
function quote(S, key, size) {
  const it = ITEMS[key], paid = S.mode === 'paid';
  return { key, size, mode: S.mode, payment_required: paid && it.surcharge > 0, amount_due: paid ? it.surcharge : 0, surcharge: it.surcharge, days: 3, charged_days: 3,
    list_price_per_day: it.list_price_per_day, added_per_day: it.added_per_day, old_per_day: 200, new_per_day: it.new_per_day, forms_set: it.forms_set,
    set_key: it.set_key, set_label: it.set_label, old_total: 600, new_total: 600 + it.surcharge, from: { helmet: 'M' }, sizes: { helmet: 'M', [key]: size }, lines: [] };
}
function gearRow(S) {
  const lines = [{ key: 'helmet', kind: 'item', label: 'Helma', includes: ['helmet'], sizes: { helmet: 'M' }, price_per_day: 200, total: 600 }];
  Object.keys(S.has).forEach(k => lines.push({ key: k, kind: 'item', label: ITEMS[k].label, includes: [k], sizes: { [k]: S.has[k] }, price_per_day: ITEMS[k].added_per_day, total: ITEMS[k].surcharge }));
  const total = 600 + Object.keys(S.has).reduce((a, k) => a + ITEMS[k].surcharge, 0);
  return { id: BID, user_id: UID, booking_number: 'GEAR1234', status: S.mode === 'paid' ? 'reserved' : 'pending', payment_status: S.mode === 'paid' ? 'paid' : 'unpaid',
    start_date: '2027-04-10', end_date: '2027-04-12', pickup_time: '10:00:00', return_time: null, total, per_day: total / 3, created_at: '2026-12-01T10:00:00Z',
    lines, branch: { id: 'b1', name: 'MotoGo24 Mezná', address: 'Mezná 9', city: 'Pelhřimov', type: S.ss ? 'samoobslužná' : 'obslužná', has_gate: false },
    docs: { required: true, ok: true }, card_paid: true, can_pay: S.mode !== 'paid', modification_history: [] };
}
function get(path) {
  return new Promise((done, fail) => {
    http.get({ host: '127.0.0.1', port: 8099, path, headers: { Host: 'www.motogo24.cz' } }, x => { let b = ''; x.on('data', c => b += c); x.on('end', () => done(b)); }).on('error', fail);
  });
}

(async () => {
  const html = await get('/upravit-rezervaci');
  const ref = (/SUPABASE_URL:\s*"https:\\?\/\\?\/([a-z0-9]+)\.supabase\.co/.exec(html) || [])[1];
  if (!ref) throw new Error('SUPABASE_URL nenalezeno ve stránce');
  const br = await chromium.launch({ args: ['--host-resolver-rules=MAP www.motogo24.cz 127.0.0.1:8099'] });
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: UID, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 7200 }) + '.sig';

  const mk = async (vw, opt) => {
    opt = opt || {};
    const ctx = await br.newContext({ viewport: vw, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const S = page.S = Object.assign({ opts: 'ok', mode: 'paid', ss: false, has: {}, calls: [], bankRpc: true, bankAvail: true, reqStatus: 'pending',
      dry: null, real: null, pay: null, complete: [{ success: true, state: 'applied', booking_id: BID, total_price: 1050 }], qrPending: false, qrFail: false }, opt.S || {});
    page.on('pageerror', e => res.push('PAGEERROR ' + e.message));
    await page.addInitScript(([key, tok, uid, logged]) => {
      if (!logged) return;
      try {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ access_token: tok, refresh_token: 'r', token_type: 'bearer', expires_in: 7200,
          expires_at: Math.floor(Date.now() / 1000) + 7200, user: { id: uid, email: 'jan@example.cz', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} } }));
      } catch (e) {}
    }, ['sb-' + ref + '-auth-token', jwt, UID, opt.logged !== false]);
    // lišta cookies jen překrývá snímky — schovat (stránku jinak nemění)
    await page.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '#mg-consent{display:none!important}'; document.head.appendChild(st); }); });
    if (opt.noAdd) await ctx.route(/pages-upravit-rezervaci-gearbk-add(pay)?\.js/, r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
    await ctx.route(/api\.qrserver\.com/, r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="#fff"/><rect x="20" y="20" width="60" height="60" fill="#111"/><rect x="160" y="20" width="60" height="60" fill="#111"/><rect x="20" y="160" width="60" height="60" fill="#111"/></svg>' }));
    await ctx.route(/supabase\.co\/(functions|rest|auth|realtime)\//, async r => {
      const rq = r.request(), u = rq.url(); let b = {}; try { b = JSON.parse(rq.postData() || '{}'); } catch (e) {}
      const J = (o, s) => r.fulfill({ status: s || 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
      if (rq.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      const name = u.replace(/^.*\/(functions|rest|auth)\/v1\//, '').split('?')[0];
      S.calls.push({ name, body: b, auth: rq.headers().authorization || '' });
      if (u.includes('/auth/v1/')) return J({ id: UID, email: 'jan@example.cz', aud: 'authenticated' });
      if (name === 'process-payment') {
        if (b.action === 'complete_extension') {
          const a = S.complete.length > 1 ? S.complete.shift() : S.complete[0];
          return a && a._raw ? r.fulfill({ status: a._status || 500, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: 'x' }) : J(a, a && a._status);
        }
        if (S.pay) return J(S.pay.body, S.pay.status);
        if (b.pay_method === 'bank') {
          if (!S.bankAvail) return J({ success: false, code: 'bank_unavailable', error: 'x' }, 503);
          return J({ success: true, pay_method: 'bank', status: 'pending', request_id: 'r2', booking_id: b.booking_id, booking_number: 'GEAR1234', hold_minutes: 60, ...bank, amount: b.amount, deadline_text: 'Zaplaťte do 14:35.' });
        }
        return J({ success: true, checkout_url: SITE + '/upravit-rezervaci?paid_booking=' + BID + '&session_id=' + SID, session_id: SID, amount: b.amount, currency: 'czk' });
      }
      if (name === 'qr-payment') {
        if (b.action === 'request') return J({ success: true, request_id: 'r2', kind: 'change', status: S.reqStatus, booking_id: b.booking_id, booking_number: 'GEAR1234', change_kind: 'gear', ...bank, amount: 450, deadline_text: 'Zaplaťte do 14:35.' });
        if (S.qrFail) return J({ success: false, error: 'x' }, 500);
        return J({ success: true, ...bank, amount: 1050, booking_number: 'GEAR1234', invoice_number: 'ZF-2026-0123', due_hours: 4, booking_kind: 'gear', deadline_text: null });
      }
      if (name === 'rpc/get_gear_add_options') {
        if (S.opts === 'missing') return J({ code: 'PGRST202', details: null, hint: null, message: 'Could not find the function public.get_gear_add_options(p_booking_id) in the schema cache' }, 404);
        return J(options(S));
      }
      if (name === 'rpc/customer_add_gear_item') {
        if (b.p_dry_run) return J(S.dry ? Object.assign({ success: false }, S.dry) : Object.assign({ success: true, dry_run: true, applied: false }, quote(S, b.p_key, b.p_size)));
        if (S.real) return J(Object.assign({ success: false, applied: false }, S.real));
        const q = quote(S, b.p_key, b.p_size);
        if (q.payment_required) return J(Object.assign({ success: false, error: 'payment_required', applied: false }, q));
        S.has[b.p_key] = b.p_size;
        return J(Object.assign({ success: true, applied: true, price_diff: q.surcharge, qr_pending: S.qrPending }, q));
      }
      if (name === 'rpc/get_my_gear_bookings') return J([gearRow(S)]);
      if (name === 'rpc/get_web_gear_booking') return J({ id: BID, status: 'pending', payment_status: 'unpaid', total: 1050 });
      if (name === 'rpc/get_bank_payment_request') return S.bankRpc ? J({ request_id: 'r2', status: S.reqStatus, vs: bank.vs, amount: 450 }) : J({ code: 'PGRST202', message: 'Could not find the function' }, 404);
      if (name === 'rpc/cancel_bank_payment_request') return J({ success: true });
      if (name === 'rpc/get_gear_rental_availability') return J({ enabled: false });
      if (name === 'rpc/branch_has_gate') return J(false);
      if (name === 'gear_rental_prices') return J(PRICES);
      if (name.indexOf('rpc/') === 0) return J(null);
      if ((rq.headers().accept || '').includes('vnd.pgrst.object')) return J({ code: 'PGRST116', message: 'no rows' }, 406);
      return J([]);
    });
    return page;
  };
  const open = async (p, url) => {
    await p.goto(url || SITE + '/upravit-rezervaci', { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.edit-rez-booking[data-id="' + BID + '"]', { timeout: 20000 });
    await p.click('.edit-rez-booking[data-id="' + BID + '"]');
    await p.waitForSelector('#edit-rez-tab-content .erez-gear-detail');
  };
  const tabs = p => p.locator('.edit-rez-tabs .edit-rez-tab').evaluateAll(els => els.map(e => e.getAttribute('data-tab')).join(','));
  const openAdd = async (p, url) => {
    await open(p, url);
    await p.waitForSelector('.edit-rez-tab[data-tab="gadd"]');
    await p.click('.edit-rez-tab[data-tab="gadd"]');
    await p.waitForSelector('.erez-gadd-kinds');
  };
  const pick = async (p, key, size) => {
    await p.click('.erez-gadd-kind[data-k="' + key + '"]');
    if (size) await p.click('.erez-gadd-size[data-s="' + size + '"]');
  };
  const last = (p, name, f) => p.S.calls.filter(c => c.name === name && (!f || f(c))).slice(-1)[0];
  const text = (p, sel) => p.locator(sel).innerText();
  const norm = s => s.replace(/[\u00a0\u202f]/g, ' ');
  const cta = p => p.locator('#erez-gadd-cta').textContent(); // text bez CSS text-transform

  // ---- 1) Funkce v databázi není → stránka přesně jako dnes ----
  let p = await mk({ width: 1280, height: 900 }, { S: { opts: 'missing' } });
  await open(p); await p.waitForTimeout(800);
  const t1 = await tabs(p), h1 = await p.locator('#edit-rez-tab-content').innerHTML();
  ok('bez SQL: dotaz na dostupnost proběhl jednou a s přihlášením zákazníka', p.S.calls.filter(c => c.name === 'rpc/get_gear_add_options').length === 1 && /^Bearer ey/.test(last(p, 'rpc/get_gear_add_options').auth));
  ok('bez SQL: záložka „Přidat kus“ není', !/gadd/.test(t1) && await p.locator('.erez-gadd-kinds').count() === 0, t1);
  await p.click('.edit-rez-tab[data-tab="gsizes"]'); await p.waitForSelector('#erez-gsz-save');
  const h1s = await p.locator('#edit-rez-tab-content').innerHTML();
  await p.click('#edit-rez-back'); await p.click('.edit-rez-booking[data-id="' + BID + '"]'); await p.waitForTimeout(500);
  ok('bez SQL: funkce se po 404 znovu nevolá', p.S.calls.filter(c => c.name === 'rpc/get_gear_add_options').length === 1);
  await p.context().close();
  p = await mk({ width: 1280, height: 900 }, { noAdd: true, S: { opts: 'missing' } });
  await open(p); await p.waitForTimeout(800);
  const t0 = await tabs(p), h0 = await p.locator('#edit-rez-tab-content').innerHTML();
  await p.click('.edit-rez-tab[data-tab="gsizes"]'); await p.waitForSelector('#erez-gsz-save');
  const h0s = await p.locator('#edit-rez-tab-content').innerHTML();
  ok('bez SQL: detail i záložka Velikosti shodné se stránkou bez nových skriptů', t0 === t1 && h0 === h1 && h0s === h1s && /tel:\+420774256271/.test(h1), t0);
  await p.context().close();
  for (const mode of ['not_editable', 'empty', 'not_found']) {
    p = await mk({ width: 1280, height: 900 }, { S: { opts: mode } });
    await open(p); await p.waitForTimeout(700);
    ok('nedostupné (' + mode + '): záložka není, text s kontaktem zůstává', !/gadd/.test(await tabs(p)) && /tel:/.test(await p.locator('#edit-rez-tab-content').innerHTML()));
    await p.context().close();
  }

  // ---- 2) Nabídka, velikosti, cena ----
  p = await mk({ width: 1280, height: 900 });
  await open(p); await p.waitForSelector('.edit-rez-tab[data-tab="gadd"]');
  ok('dostupné: záložka mezi úpravami výbavy, před Doklady', /gsizes,gadd,docs/.test(await tabs(p)), await tabs(p));
  ok('dostupné: text „zavolej“ nahrazen odkazem na záložku', !/tel:/.test(await p.locator('#edit-rez-tab-content').innerHTML()) && /Přidat kus/.test(await text(p, '#edit-rez-tab-content .erez-gear-note')));
  await p.click('.edit-rez-tab[data-tab="gadd"]'); await p.waitForSelector('.erez-gadd-kinds');
  const kinds = await p.locator('.erez-gadd-kind').evaluateAll(els => els.map(e => e.getAttribute('data-k')).join(','));
  ok('nabídka: jen druhy, které ve výpůjčce nejsou (bez helmy)', kinds === 'jacket,pants,gloves', kinds);
  ok('nabídka: cena u druhu, 0 Kč navýšení = „bez doplatku“', /\+250 Kč \/ den/.test(norm(await text(p, '.erez-gadd-kind[data-k="jacket"]'))) && /bez doplatku/.test(await text(p, '.erez-gadd-kind[data-k="gloves"]')));
  ok('před výběrem: tlačítko vypnuté, výzva k výběru', await p.isDisabled('#erez-gadd-cta') && /Vyber, co chceš přidat/.test(await text(p, '.edit-rez-price-summary')));
  await p.screenshot({ path: OUT + '/a1_nabidka_1280.png' });
  await pick(p, 'pants');
  const dis = await p.locator('.erez-gadd-size:disabled').evaluateAll(els => els.map(e => e.getAttribute('data-s') + '=' + e.title).join(' | '));
  ok('velikosti: nedostupné jsou vypnuté s důvodem', /XL=V termínu nejsou volné: XL/.test(dis) && /5XL=Samoobslužná pobočka nevydává: 5XL/.test(dis) && await p.locator('.erez-gadd-size:not(:disabled)').count() === 2, dis);
  ok('velikosti: důvody vypsané i textem pod výběrem', /V termínu nejsou volné: XL/.test(await text(p, '.erez-gadd-why')) && /Samoobslužná pobočka nevydává: 5XL/.test(await text(p, '.erez-gadd-why')));
  ok('velikosti: bez velikosti nejde potvrdit', await p.isDisabled('#erez-gadd-cta') && /Vyber velikost/.test(await text(p, '.edit-rez-price-summary')));
  await p.click('.erez-gadd-size[data-s="XL"]', { force: true }).catch(() => {});
  ok('velikosti: klik na vypnutou velikost nic nevolá', !last(p, 'rpc/customer_add_gear_item'));
  await p.click('.erez-gadd-size[data-s="L"]'); await p.waitForSelector('[data-gadd-sur]');
  const d1 = last(p, 'rpc/customer_add_gear_item');
  ok('cena: dry run se správnými parametry', d1.body.p_booking_id === BID && d1.body.p_key === 'pants' && d1.body.p_size === 'L' && d1.body.p_dry_run === true, JSON.stringify(d1.body));
  const s1 = norm(await text(p, '.edit-rez-price-summary'));
  ok('cena: doplatek, cena za den a nová cena ze serveru', /Doplatek \(3 dny × 150 Kč\)\s*450 Kč/.test(s1) && /200 Kč → 350 Kč/.test(s1) && /Nová cena výpůjčky\s*1 050 Kč/.test(s1) && /po zaplacení doplatku/.test(s1), s1);
  ok('cena: tlačítko s částkou k zaplacení', norm(await cta(p)) === 'Zaplatit 450 Kč a přidat');
  await p.screenshot({ path: OUT + '/a2_cena_1280.png' });
  await pick(p, 'gloves'); await p.waitForSelector('[data-gadd-sur]');
  const s2 = norm(await text(p, '.edit-rez-price-summary'));
  ok('komplet: velikost UNI vybraná sama, doplatek „0 Kč“ a věta o kompletu', last(p, 'rpc/customer_add_gear_item').body.p_size === 'UNI' && norm(await text(p, '[data-gadd-sur]')) === '0 Kč' && /komplet „Helma \+ rukavice“/.test(s2) && /bez doplatku/.test(s2) && !/\+0 Kč/.test(s2), s2);
  ok('komplet: tlačítko bez platby', await cta(p) === 'Přidat do výpůjčky');
  await p.screenshot({ path: OUT + '/a3_komplet_0kc_1280.png' });

  // ---- 3) Zápis hned: zaplacená výpůjčka, doplatek 0 Kč ----
  p.S.calls = [];
  await p.click('#erez-gadd-cta'); await p.waitForSelector('.erez-gadd-done');
  const r3 = last(p, 'rpc/customer_add_gear_item');
  ok('0 Kč: ostré volání, žádná platba', r3.body.p_dry_run === false && r3.body.p_key === 'gloves' && !last(p, 'process-payment'));
  ok('0 Kč: potvrzení + rezervace znovu načtená', /Rukavice \(UNI\) máš ve výpůjčce/.test(await text(p, '.erez-gadd-done')) && /e-mailem/.test(await text(p, '.erez-gadd-done')) && !!last(p, 'rpc/get_my_gear_bookings'));
  await p.click('#erez-gadd-detail'); await p.waitForSelector('#edit-rez-tab-content .erez-gear-detail');
  ok('0 Kč: detail ukazuje přidaný kus, nabídka je bez něj', /Rukavice/.test(await text(p, '.erez-gear-items')));
  await p.waitForSelector('.edit-rez-tab[data-tab="gadd"]'); await p.click('.edit-rez-tab[data-tab="gadd"]'); await p.waitForSelector('.erez-gadd-kinds');
  ok('0 Kč: přidaný druh už v nabídce není', await p.locator('.erez-gadd-kind').evaluateAll(els => els.map(e => e.getAttribute('data-k')).join(',')) === 'jacket,pants');
  // ostré volání vrátí payment_required (výpůjčka je zaplacená a doplatek > 0) → ukázat platbu, nic nezapsáno
  await p.context().close();
  p = await mk({ width: 1280, height: 900 }, { S: { mode: 'unpaid' } });
  await openAdd(p); await pick(p, 'pants', 'S'); await p.waitForSelector('[data-gadd-sur]');
  ok('nezaplacená: „Navýšení ceny“, věta o platbě s celou výpůjčkou, tlačítko bez platby', /Navýšení ceny/.test(await text(p, '.edit-rez-price-summary')) && /zaplatíš ho spolu s celou výpůjčkou/.test(await text(p, '.edit-rez-price-summary')) && await cta(p) === 'Přidat do výpůjčky');
  p.S.mode = 'paid';
  await p.click('#erez-gadd-cta'); await p.waitForFunction(() => /Zaplatit/.test(document.getElementById('erez-gadd-cta').textContent));
  ok('mezitím zaplaceno (payment_required): nic nezapsáno, nabídne se platba', !p.S.has.pants && norm(await cta(p)) === 'Zaplatit 450 Kč a přidat' && await p.locator('.erez-gadd-done').count() === 0);
  await p.context().close();

  // ---- 4) Nezaplacená výpůjčka: zápis hned (+ qr_pending) ----
  p = await mk({ width: 1280, height: 900 }, { S: { mode: 'unpaid' } });
  await openAdd(p); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  await p.click('#erez-gadd-cta'); await p.waitForSelector('.erez-gadd-done');
  const u1 = norm(await text(p, '.erez-gadd-done'));
  ok('nezaplacená: zapsáno hned, nová cena a „Zaplatit výpůjčku“', p.S.has.pants === 'L' && /Kalhoty \(L\) máš ve výpůjčce/.test(u1) && /1 050 Kč/.test(u1) && await p.locator('#erez-gadd-paybk').count() === 1 && !last(p, 'qr-payment'), u1);
  await Promise.all([p.waitForURL(/pujceni-obleceni\?resume=/), p.click('#erez-gadd-paybk')]);
  ok('nezaplacená: „Zaplatit výpůjčku“ vede na doplacení výpůjčky', new RegExp('resume=' + BID).test(p.url()));
  await p.context().close();
  p = await mk({ width: 1280, height: 900 }, { S: { mode: 'unpaid', qrPending: true } });
  await openAdd(p); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  await p.click('#erez-gadd-cta'); await p.waitForSelector('#erez-gadd-qr [data-bq] .bq-tbl');
  const q1 = last(p, 'qr-payment'), qt = norm(await text(p, '#erez-gadd-qr'));
  ok('qr_pending: platební údaje vyžádané znovu ze serveru', !!q1 && q1.body.booking_id === BID && !q1.body.action, JSON.stringify(q1 && q1.body));
  ok('qr_pending: nová částka a údaje ze serveru + upozornění na změnu částky', /Částka k úhradě se změnila/.test(qt) && /1 050 Kč/.test(qt) && /2303580494\/2010/.test(qt) && /10000123/.test(qt) && /GEAR1234/.test(qt), qt.slice(0, 200));
  await p.locator('#erez-gadd-qr').scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + '/a4_qr_nova_castka_1280.png' });
  await p.context().close();
  p = await mk({ width: 1280, height: 900 }, { S: { mode: 'unpaid', qrPending: true, qrFail: true } });
  await openAdd(p); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  await p.click('#erez-gadd-cta'); await p.waitForSelector('#erez-gadd-qr a.btn');
  ok('qr_pending: když údaje nejdou načíst → věta + odkaz na nové údaje', /nepodařilo načíst/.test(await text(p, '#erez-gadd-qr')) && /resume=.*flow=qr/.test(await p.getAttribute('#erez-gadd-qr a.btn', 'href')));
  await p.context().close();

  // ---- 5) Zaplacená výpůjčka: karta ----
  p = await mk({ width: 1280, height: 900 });
  await openAdd(p); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  p.S.calls = [];
  await p.click('#erez-gadd-cta'); await p.waitForSelector('.bq-ov');
  ok('karta: stejná volba „kartou / QR“ jako u jiných doplatků, s částkou', /450 Kč/.test(norm(await text(p, '.bq-dlg'))) && await p.locator('.bq-dlg [data-v="bank"]').count() === 1);
  await p.screenshot({ path: OUT + '/a5_volba_platby_1280.png' });
  await Promise.all([p.waitForURL(/paid_booking=/), p.click('.bq-dlg [data-v="card"]')]);
  const c5 = last(p, 'process-payment', c => !c.body.action).body;
  ok('karta: tělo požadavku podle kontraktu', c5.type === 'extension' && c5.mode === 'checkout' && c5.booking_id === BID && c5.amount === 450 && !c5.pay_method &&
    JSON.stringify(c5.change) === JSON.stringify({ _gear_add: { key: 'pants', size: 'L' }, _base: { p: 600 }, new_total: 1050 }) && c5.locale === 'cs' &&
    c5.success_url === SITE + '/upravit-rezervaci?paid_booking=' + BID + '&session_id={CHECKOUT_SESSION_ID}' && /edit_booking=.*edit_tab=gadd/.test(c5.cancel_url), JSON.stringify(c5));
  ok('karta: před platbou se nic nezapisuje (žádné ostré volání RPC)', !p.S.calls.some(c => c.name === 'rpc/customer_add_gear_item' && c.body.p_dry_run === false));
  await p.waitForSelector('#edit-rez-paid-outcome', { timeout: 20000 });
  const ce = last(p, 'process-payment', c => c.body.action === 'complete_extension');
  const o5 = await text(p, '#edit-rez-paid-outcome');
  ok('karta: po návratu complete_extension se session_id', !!ce && ce.body.session_id === SID && /^Bearer ey/.test(ce.auth));
  ok('karta: úspěch — „Kus je přidaný“ s kusem a velikostí', /Kus je přidaný/.test(o5) && /Kalhoty \(L\) máš ve výpůjčce/.test(o5) && !/paid_booking/.test(p.url()), o5);
  ok('karta: klient po platbě kus sám nezapisuje', !p.S.calls.some(c => c.name === 'rpc/customer_add_gear_item' && c.body.p_dry_run === false));
  await p.screenshot({ path: OUT + '/a6_karta_uspech_1280.png' });
  await p.click('#edit-rez-paid-outcome .btngreen-small'); await p.waitForSelector('#edit-rez-tab-content .erez-gear-detail');
  ok('karta: „Zobrazit výpůjčku“ otevře detail', await p.locator('#edit-rez-paid-outcome').count() === 0);
  await p.context().close();

  // návrat z karty — ostatní výsledky (značka platby v prohlížeči + odpověď serveru)
  const back = async (complete, vw) => {
    const q = await mk(vw || { width: 1280, height: 900 }, { S: { complete } });
    await q.addInitScript(([k, sid]) => { try { if (/paid_booking/.test(location.search)) localStorage.setItem(k, JSON.stringify({ sid, key: 'pants', size: 'L', ts: Date.now() })); } catch (e) {} }, ['editRez_gearadd_' + BID, SID]);
    await q.goto(SITE + '/upravit-rezervaci?paid_booking=' + BID + '&session_id=' + SID, { waitUntil: 'domcontentloaded' });
    await q.waitForSelector('#edit-rez-paid-outcome', { timeout: 30000 });
    return q;
  };
  p = await back([{ success: false, state: 'failed', code: 'change_failed', reason: 'out_of_stock', refund: 'auto', amount: 450, error: 'x' }]);
  let o = norm(await text(p, '#edit-rez-paid-outcome'));
  ok('karta: zaplaceno, ale nepřidáno (vyprodáno) → peníze se vrací na kartu', /Kus se nepodařilo přidat/.test(o) && /půjčil někdo jiný/.test(o) && /450 Kč ti automaticky vracíme na kartu/.test(o) && /Výpůjčka platí beze změny/.test(o) && !/out_of_stock/.test(o), o);
  await p.screenshot({ path: OUT + '/a7_karta_neprislo_1280.png' });
  await p.click('#edit-rez-paid-outcome .btngreen-small'); await p.waitForSelector('.erez-gadd-kinds');
  ok('karta: „Vybrat jiný kus nebo velikost“ otevře záložku Přidat kus', await p.locator('.erez-gadd-kind').count() === 3);
  await p.context().close();
  p = await back([{ success: false, state: 'failed', code: 'change_failed', reason: 'gear_price_changed', refund: 'staff', amount: 450 }]);
  o = norm(await text(p, '#edit-rez-paid-outcome'));
  ok('karta: změna ceny + vratka obsluhou', /Cena se mezi výpočtem a platbou změnila/.test(o) && /450 Kč ti vrátí obsluha do 2 pracovních dnů/.test(o), o);
  await p.context().close();
  for (const rs of ['already_has_item', 'not_editable', 'bad_size', 'bad_item', 'disabled', 'not_paid', 'not_found', 'gear_add_rejected']) {
    p = await back([{ success: false, state: 'failed', code: 'change_failed', reason: rs, refund: 'auto', amount: 450 }]);
    o = await text(p, '#edit-rez-paid-outcome');
    ok('karta: nepřidáno (' + rs + ') → věta, ne kód', /Kus se nepodařilo přidat/.test(o) && /vracíme na kartu/.test(o) && !new RegExp(rs).test(o) && !/editRez\./.test(o), o.replace(/\n/g, ' '));
    await p.context().close();
  }
  p = await back([{ success: true, state: 'already_applied', duplicate_refunded: true, booking_id: BID }]);
  ok('karta: dvojí platba → „druhou platbu vracíme“', /druhou platbu ti vracíme/.test(await text(p, '#edit-rez-paid-outcome')));
  await p.context().close();
  p = await back([{ success: false, state: 'not_paid' }]);
  ok('karta: nezaplaceno → nic jsme nestrhli', /nic jsme nestrhli/.test(await text(p, '#edit-rez-paid-outcome')));
  await p.context().close();
  p = await back([{ state: 'pending', code: 'payment_processing', _status: 202 }, { state: 'retry', code: 'apply_failed', _status: 503 }, { success: true, state: 'applied', booking_id: BID }]);
  ok('karta: čeká na zpracování (202, 503) a pak úspěch', /Kus je přidaný/.test(await text(p, '#edit-rez-paid-outcome')) && p.S.calls.filter(c => c.body.action === 'complete_extension').length === 3);
  await p.context().close();
  p = await back([{ _raw: true, _status: 500 }]);
  ok('karta: výsledek neznámý → „kus právě přidáváme“, žádná chyba', /Kus právě přidáváme/.test(await text(p, '#edit-rez-paid-outcome')) && !(await p.locator('#edit-rez-error').isVisible()));
  await p.context().close();
  // bez značky (jiný prohlížeč / jiná úprava) → dosavadní postup stránky beze změny
  p = await mk({ width: 1280, height: 900 }, { S: { complete: [{ success: false, state: 'failed', code: 'change_failed', reason: 'out_of_stock', refund: 'auto', amount: 450 }] } });
  await p.goto(SITE + '/upravit-rezervaci?paid_booking=' + BID + '&session_id=' + SID, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#edit-rez-paid-outcome', { timeout: 30000 });
  ok('bez značky: výsledek ukáže dosavadní kód stránky (obecné „Změnu se nepodařilo zapsat“)', /Změnu se nepodařilo zapsat/.test(await text(p, '#edit-rez-paid-outcome')) && await p.locator('.erez-gadd-outcome').count() === 0);
  await p.context().close();
  // návrat tlačítkem „Zpět“ z platební brány → rozpracovaný výběr zůstane
  p = await mk({ width: 1280, height: 900 }, { S: { bankRpc: false, pay: { status: 200, body: { success: true, checkout_url: SITE + '/upravit-rezervaci?edit_booking=' + BID + '&edit_tab=gadd', session_id: SID } } } });
  await openAdd(p); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  await Promise.all([p.waitForURL(/edit_booking=/), p.click('#erez-gadd-cta')]);
  await p.waitForSelector('[data-gadd-sur]', { timeout: 20000 });
  ok('zpět z brány: záložka Přidat kus s původním výběrem a cenou', await p.locator('.erez-gadd-kind.active[data-k="pants"]').count() === 1 && await p.locator('.erez-gadd-size.active[data-s="L"]').count() === 1 && /450 Kč/.test(norm(await cta(p))));
  await p.context().close();

  // ---- 6) Zaplacená výpůjčka: QR / převod ----
  p = await mk({ width: 1280, height: 900 });
  await openAdd(p); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  await p.click('#erez-gadd-cta'); await p.waitForSelector('.bq-ov');
  await Promise.all([p.waitForURL(/bank_pay=/), p.click('.bq-dlg [data-v="bank"]')]);
  const b6 = last(p, 'process-payment', c => c.body.pay_method === 'bank').body;
  ok('QR: stejné tělo + pay_method bank', b6.type === 'extension' && b6.mode === 'checkout' && b6.amount === 450 && JSON.stringify(b6.change._gear_add) === '{"key":"pants","size":"L"}' && b6.change._base.p === 600);
  await p.waitForSelector('#bq-top [data-bq] .bq-tbl', { timeout: 20000 });
  const e6 = norm(await text(p, '#bq-top'));
  ok('QR: platební údaje jen ze serveru (částka, účet, VS, IBAN, lhůta)', /450 Kč/.test(e6) && /2303580494\/2010/.test(e6) && /10000123/.test(e6) && /CZ83 2010/.test(e6) && /14:35/.test(e6) && /GEAR1234/.test(e6));
  ok('QR: značka platby kartou se nezakládá', await p.evaluate(k => localStorage.getItem(k), 'editRez_gearadd_' + BID) === null);
  await p.screenshot({ path: OUT + '/a8_qr_udaje_1280.png' });
  p.S.reqStatus = 'paid'; await p.waitForSelector('.bq-status--ok', { timeout: 20000 });
  ok('QR: po připsání platby potvrzení', /upravena/.test(await text(p, '#bq-top')));
  await p.context().close();
  p = await mk({ width: 1280, height: 900 }, { S: { reqStatus: 'failed' } });
  await p.goto(SITE + '/upravit-rezervaci?bank_pay=' + BID, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('.bq-status--bad', { timeout: 20000 });
  ok('QR: zaplaceno, ale nepřidáno → peníze se vrací', /peníze vám vrátíme/.test(await text(p, '#bq-top')));
  await p.context().close();
  p = await mk({ width: 1280, height: 900 });
  await openAdd(p); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  await p.click('#erez-gadd-cta'); await p.waitForSelector('.bq-ov'); await p.click('.bq-dlg [data-v=""]');
  await p.waitForSelector('.erez-gadd-msg');
  ok('volba platby zavřena → nic se neplatí, věta v záložce', /nebyla zahájena/.test(await text(p, '.erez-gadd-msg')) && !(await p.isDisabled('#erez-gadd-cta')));
  p.S.bankAvail = false;
  await p.click('#erez-gadd-cta'); await p.waitForSelector('.bq-ov'); await p.click('.bq-dlg [data-v="bank"]'); await p.waitForSelector('.bq-dlg-warn');
  ok('QR nedostupná (bank_unavailable) → nabídne se karta', await p.locator('.bq-dlg [data-v="bank"]').count() === 0 && await p.locator('.bq-dlg [data-v="card"]').count() === 1);
  await p.context().close();

  // ---- 7) Odmítnutí → věty (nikdy kód) ----
  const RPC = [['unauthenticated', null, /Přihlas se prosím znovu/], ['not_found', null, /Výpůjčku se nepodařilo najít/], ['not_editable', null, /Výpůjčku už nejde upravit/],
    ['disabled', null, /Půjčování výbavy je teď pozastavené/], ['bad_item', null, /Tenhle kus teď přidat nejde/], ['already_has_item', null, /Tenhle druh výbavy už ve výpůjčce máš/],
    ['bad_size', null, /Tuhle velikost nemáme v nabídce/], ['bad_size', 'self_service', /samoobslužná pobočka nevydává/], ['out_of_stock', null, /Tahle velikost už není volná\. Zvol jinou/],
    ['failed', null, /Nepodařilo se to, zkus to prosím znovu/], ['neznamy_kod', null, /Nepodařilo se to, zkus to prosím znovu/]];
  p = await mk({ width: 1280, height: 900 });
  await openAdd(p);
  for (const [code, reason, re] of RPC) {
    p.S.dry = reason ? { error: code, reason } : { error: code }; p.S.calls = [];
    await pick(p, 'pants', 'L'); await p.waitForSelector('.erez-gadd-msg');
    const m = await text(p, '#edit-rez-tab-content');
    ok('dry run ' + code + (reason ? '/' + reason : '') + ' → věta', re.test(m) && !new RegExp(code).test(m) && await p.isDisabled('#erez-gadd-cta'), (await text(p, '.erez-gadd-msg')));
    if (code === 'out_of_stock' || code === 'already_has_item') ok('dry run ' + code + ' → nabídka načtena znovu', p.S.calls.some(c => c.name === 'rpc/get_gear_add_options'));
  }
  p.S.dry = null;
  // ostré volání (nezaplacená) odmítnuto
  await p.context().close();
  p = await mk({ width: 1280, height: 900 }, { S: { mode: 'unpaid' } });
  await openAdd(p); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  p.S.real = { error: 'out_of_stock', items: [] };
  await p.click('#erez-gadd-cta'); await p.waitForSelector('.erez-gadd-msg');
  ok('ostré volání out_of_stock → věta, nic nezapsáno', /Tahle velikost už není volná/.test(await text(p, '.erez-gadd-msg')) && await p.locator('.erez-gadd-done').count() === 0);
  await p.context().close();
  // odmítnutí platby (bez dialogu: get_bank_payment_request neexistuje → rovnou karta)
  const PAY = [[401, { code: 'auth_required' }, /Přihlas se prosím znovu/], [403, { code: 'forbidden' }, /Výpůjčku se nepodařilo najít/],
    [409, { code: 'change_not_applicable', reason: 'already_has_item' }, /Tenhle druh výbavy už ve výpůjčce máš/], [409, { code: 'change_not_applicable', reason: 'out_of_stock' }, /Tahle velikost už není volná/],
    [409, { code: 'change_not_applicable', reason: 'bad_size' }, /Tuhle velikost nemáme v nabídce/], [409, { code: 'change_not_applicable', reason: 'bad_item' }, /Tenhle kus teď přidat nejde/],
    [409, { code: 'change_not_applicable', reason: 'not_editable' }, /Výpůjčku už nejde upravit/], [409, { code: 'change_not_applicable', reason: 'disabled' }, /pozastavené/],
    [409, { code: 'change_not_applicable', reason: 'not_found' }, /nepodařilo najít/], [409, { code: 'change_not_applicable', reason: 'unauthenticated' }, /Přihlas se prosím znovu/],
    [409, { code: 'change_not_applicable', reason: 'gear_app_format' }, /Přidání kusu teď není dostupné\. Nic jsme nestrhli/], [409, { code: 'validation_unavailable' }, /nepodařilo ověřit/],
    [409, { code: 'wrong_status' }, /Výpůjčku už nejde upravit/], [400, { code: 'amount_mismatch', expected: 480 }, /Cena se mezitím změnila/],
    [409, { code: 'payment_in_progress', previous_change: true }, /Jiná zaplacená úprava/], [400, { code: 'below_minimum', due: 10, charge: 15 }, /.{20,}/],
    [400, { code: 'bank_not_allowed' }, /^Text serveru\.$/], [500, { code: 'uplne_neznamy_kod' }, /^Text serveru\.$/]]; // neznámý kód: česká věta serveru (pole error)
  for (const [status, body, re] of PAY) {
    p = await mk({ width: 1280, height: 900 }, { S: { bankRpc: false, pay: { status, body: Object.assign({ success: false, error: 'Text serveru.' }, body) } } });
    await openAdd(p); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
    p.S.calls = [];
    await p.click('#erez-gadd-cta'); await p.waitForSelector('.erez-gadd-msg');
    const m = await text(p, '.erez-gadd-msg'), tag = body.code + (body.reason ? '/' + body.reason : '');
    ok('platba odmítnuta ' + tag + ' → věta', re.test(m) && !new RegExp(body.code).test(m) && !(body.reason && new RegExp(body.reason).test(m)) && !/editRez\./.test(m) && !/paid_booking/.test(p.url()), m);
    if (body.code === 'amount_mismatch') ok('amount_mismatch → cena přepočítána znovu', p.S.calls.some(c => c.name === 'rpc/customer_add_gear_item' && c.body.p_dry_run === true));
    if (body.reason === 'out_of_stock') ok('platba out_of_stock → nabídka načtena znovu', p.S.calls.some(c => c.name === 'rpc/get_gear_add_options'));
    await p.context().close();
  }
  p = await mk({ width: 1280, height: 900 }, { S: { bankRpc: false, pay: { status: 409, body: { success: false, code: 'stale_booking', error: 'x' } } } });
  await openAdd(p); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  p.S.calls = [];
  await p.click('#erez-gadd-cta'); await p.waitForSelector('.erez-gadd-msg');
  ok('stale_booking → výpůjčka načtena znovu, věta a přepočet se stejným výběrem', /Výpůjčka se mezitím změnila/.test(await text(p, '.erez-gadd-msg')) && p.S.calls.some(c => c.name === 'rpc/get_my_gear_bookings') &&
    p.S.calls.some(c => c.name === 'rpc/customer_add_gear_item' && c.body.p_dry_run === true) && await p.locator('.erez-gadd-size.active[data-s="L"]').count() === 1);
  await p.context().close();
  p = await mk({ width: 1280, height: 900 }, { S: { bankRpc: false, mode: 'paid', pay: { status: 409, body: { success: false, code: 'change_not_applicable', reason: 'gear_add_free', error: 'x' } } } });
  await openAdd(p); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  p.S.mode = 'unpaid';
  await p.click('#erez-gadd-cta'); await p.waitForSelector('.erez-gadd-done');
  ok('gear_add_free → kus zapsán rovnou ostrým voláním', p.S.has.pants === 'L');
  await p.context().close();

  // ---- 8) Mobil 360 px ----
  p = await mk({ width: 360, height: 760 }, { S: { ss: true } });
  await openAdd(p);
  const noScroll = () => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  ok('mobil 360: nabídka bez vodorovného posunu + věta o rozsahu samoobsluhy', await noScroll() && await p.locator('.erez-gear-ss').count() === 1);
  await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  ok('mobil 360: velikosti a cena bez vodorovného posunu', await noScroll());
  await p.locator('.erez-gadd-kinds').scrollIntoViewIfNeeded(); await p.locator('#edit-rez-app').screenshot({ path: OUT + '/m1_cena_360.png' });
  p.S.dry = { error: 'out_of_stock' }; await p.click('.erez-gadd-size[data-s="S"]'); await p.waitForSelector('.erez-gadd-msg');
  ok('mobil 360: hláška bez vodorovného posunu', await noScroll()); p.S.dry = null;
  await p.context().close();
  p = await back([{ success: false, state: 'failed', code: 'change_failed', reason: 'out_of_stock', refund: 'auto', amount: 450 }], { width: 360, height: 760 });
  ok('mobil 360: výsledek platby bez vodorovného posunu', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await p.screenshot({ path: OUT + '/m2_karta_neprislo_360.png' });
  await p.context().close();
  p = await mk({ width: 360, height: 760 }, { S: { mode: 'unpaid', qrPending: true } });
  await openAdd(p); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  await p.click('#erez-gadd-cta'); await p.waitForSelector('#erez-gadd-qr [data-bq] .bq-tbl');
  ok('mobil 360: nové platební údaje bez vodorovného posunu', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await p.locator('#edit-rez-app').screenshot({ path: OUT + '/m3_qr_nova_castka_360.png' });
  await p.context().close();

  // ---- 9) Jiný jazyk (němčina) ----
  p = await mk({ width: 1280, height: 900 });
  await openAdd(p, SITE + '/reservierung-verwalten?lang=de'); await pick(p, 'pants', 'L'); await p.waitForSelector('[data-gadd-sur]');
  const de = norm(await text(p, '#edit-rez-tab-content')), deTab = await text(p, '.edit-rez-tab[data-tab="gadd"]');
  ok('němčina: záložka, druhy, důvody, cena', deTab === 'Teil hinzufügen' && /Ausrüstungsteil hinzufügen/.test(de) && /Hose/.test(de) && /An Ihren Tagen nicht frei: XL/.test(de) && /Aufpreis/.test(de) && /Neuer Mietpreis/.test(de) && /^[\d,.]+ € bezahlen und hinzufügen$/.test(norm(await cta(p))) && !/editRez\./.test(de), deTab + ' | ' + de.replace(/\n/g, ' / '));
  await p.screenshot({ path: OUT + '/d1_nemcina_1280.png' });
  p.S.dry = { error: 'out_of_stock' }; await p.click('.erez-gadd-size[data-s="S"]'); await p.waitForSelector('.erez-gadd-msg');
  ok('němčina: odmítnutí větou', /Diese Größe ist nicht mehr frei/.test(await text(p, '.erez-gadd-msg')));
  await p.context().close();
  p = await mk({ width: 1280, height: 900 }, { S: { complete: [{ success: false, state: 'failed', code: 'change_failed', reason: 'out_of_stock', refund: 'auto', amount: 450 }] } });
  await p.addInitScript(([k, sid]) => { try { localStorage.setItem(k, JSON.stringify({ sid, key: 'pants', size: 'L', ts: Date.now() })); } catch (e) {} }, ['editRez_gearadd_' + BID, SID]);
  await p.goto(SITE + '/reservierung-verwalten?lang=de&paid_booking=' + BID + '&session_id=' + SID, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#edit-rez-paid-outcome', { timeout: 30000 });
  ok('němčina: zaplaceno, ale nepřidáno', /Das Teil konnte nicht hinzugefügt werden/.test(await text(p, '#edit-rez-paid-outcome')) && /erstatten den Aufpreis von 450 Kč automatisch/.test(norm(await text(p, '#edit-rez-paid-outcome'))));
  await p.context().close();

  // ---- 10) Nepřihlášený: žádné volání nové funkce ----
  p = await mk({ width: 1280, height: 900 }, { logged: false });
  await p.goto(SITE + '/upravit-rezervaci', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#edit-rez-login-form, form', { timeout: 15000 }); await p.waitForTimeout(500);
  ok('nepřihlášený: nová funkce se nevolá', !p.S.calls.some(c => /gear_add/.test(c.name)));
  await br.close();
  console.log(res.join('\n'));
  const fails = res.filter(x => !/^ok /.test(x)).length;
  console.log('\n' + (res.length - fails) + '/' + res.length + ' ok');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log(res.join('\n')); console.error('ERR', e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
