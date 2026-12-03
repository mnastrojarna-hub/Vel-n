const { chromium } = require('playwright');
const OUT = process.argv[2];
const OID = '11111111-1111-4111-8111-111111111111', BID = '22222222-2222-4222-8222-222222222222';
const bank = { vs: '10000123', amount: 2180, currency: 'czk', account: '2303580494/2010', iban: 'CZ8320100000002303580494', bank: 'Fio banka',
  spd: 'SPD*1.0*ACC:CZ8320100000002303580494*AM:2180.00*CC:CZK*X-VS:10000123*MSG:MotoGo24', expires_at: '2026-12-10T10:00:00+00:00' };
const res = [];
function ok(name, cond, extra) { res.push((cond ? 'ok   ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); }
(async () => {
  const br = await chromium.launch({ args: ['--host-resolver-rules=MAP www.motogo24.cz 127.0.0.1:8099'] });
  const mk = async (vw) => {
    const ctx = await br.newContext({ viewport: vw, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.S = { reqStatus: 'pending', gearPaid: false, calls: [], bankAvail: true, rpcExists: true };
    page.on('pageerror', e => res.push('PAGEERROR ' + e.message));
    await ctx.route(/api\.qrserver\.com/, r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="#fff"/><g fill="#111">' + Array.from({length: 180}, (_, i) => `<rect x="${(i * 37) % 23 * 10 + 5}" y="${(i * 53) % 23 * 10 + 5}" width="10" height="10"/>`).join('') + '</g></svg>' }));
    await ctx.route(/supabase\.co\/(functions|rest)\//, async r => {
      const u = r.request().url(); let b = {}; try { b = JSON.parse(r.request().postData() || '{}'); } catch (e) {}
      const S_ = page.S; S_.calls.push(u.replace(/^.*\/(functions|rest)\/v1\//, '') + ' ' + JSON.stringify(b).slice(0, 160));
      const J = (o, s) => r.fulfill({ status: s || 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (u.includes('/functions/v1/process-payment')) {
        if (b.pay_method === 'bank') {
          if (!S_.bankAvail) return J({ success: false, code: 'bank_unavailable' }, 503);
          if (b.type === 'shop') return J({ success: true, pay_method: 'bank', status: 'pending', order_id: OID, order_number: 'MG-VCH-2026-0042', request_id: 'r1', hold_days: 7, ...bank, confirm_url: 'http://www.motogo24.cz/potvrzeni?order_id=' + OID + '&flow=qr', deadline_text: 'Zaplaťte do 10. 12. 2026.' });
          return J({ success: true, pay_method: 'bank', status: 'pending', request_id: 'r2', booking_id: b.booking_id, booking_number: 'ABCD1234', hold_minutes: 60, ...bank, amount: b.amount, deadline_text: 'Zaplaťte do 14:35.' });
        }
        return J({ checkout_url: 'http://www.motogo24.cz/?stripe=1' });
      }
      if (u.includes('/functions/v1/qr-payment')) {
        if (b.action === 'request') return J({ success: true, request_id: 'r1', kind: b.order_id ? 'voucher' : 'change', status: S_.reqStatus, order_id: b.order_id || null, booking_id: b.booking_id || null, ...bank, amount: b.order_id ? 2180 : 350, deadline_text: b.order_id ? 'Zaplaťte do 10. 12. 2026.' : 'Zaplaťte do 14:35.' });
        return J({ success: true, ...bank, amount: 1290, booking_number: '2222ABCD', invoice_number: 'ZF-2026-0123', due_hours: 4, booking_kind: 'gear', deadline_text: null });
      }
      if (u.includes('/rpc/get_bank_payment_request')) return S_.rpcExists ? J({ request_id: 'r1', status: S_.reqStatus, vs: bank.vs, amount: 350 }) : J({ code: 'PGRST202', message: 'Could not find the function' }, 404);
      if (u.includes('/rpc/cancel_bank_payment_request')) { S_.reqStatus = 'cancelled'; return J({ success: true }); }
      if (u.includes('/rpc/get_web_gear_booking')) return J({ id: BID, status: S_.gearPaid ? 'reserved' : 'pending', payment_status: S_.gearPaid ? 'paid' : 'unpaid', can_pay: !S_.gearPaid, total: 1290, start_date: '2027-04-10', end_date: '2027-04-12', lines: [], branch: { name: 'Mezná', type: 'obslužná' }, docs: {} });
      if (u.includes('/rpc/get_web_shop_order_confirmation')) return J({ id: OID, order_number: 'MG-VCH-2026-0042', payment_status: S_.reqStatus === 'paid' ? 'paid' : 'unpaid', status: 'new', total: 2180, customer_email: 'jan@example.cz', vouchers: S_.reqStatus === 'paid' ? [{ code: 'MG-TEST-2000', amount: 2000, valid_until: '2029-12-03' }] : [] });
      return r.continue();
    });
    return page;
  };

  // ---- W1 poukaz ----
  let p = await mk({ width: 1280, height: 900 });
  await p.goto('http://www.motogo24.cz/koupit-darkovy-poukaz', { waitUntil: 'domcontentloaded' });
  ok('poukaz: volba platby je ve formuláři', await p.locator('[data-bq-choose] input[name="gv-pay"]').count() === 2);
  await p.locator('[data-bq-choose]').scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + '/w1_volba_1280.png' });
  await p.fill('#gv-name', 'Jan Novák'); await p.fill('#gv-email', 'jan@example.cz'); await p.check('#gvAgreement');
  // karta = dnešní chování (žádné pay_method)
  p.S.calls = [];
  await Promise.all([p.waitForURL(/stripe=1/), p.click('#gvSubmitBtn')]);
  ok('poukaz: karta beze změny (bez pay_method)', p.S.calls.some(c => c.startsWith('process-payment') && !c.includes('pay_method')));
  await p.goto('http://www.motogo24.cz/koupit-darkovy-poukaz', { waitUntil: 'domcontentloaded' });
  await p.fill('#gv-name', 'Jan Novák'); await p.fill('#gv-email', 'jan@example.cz'); await p.check('#gvAgreement');
  await p.check('input[name="gv-pay"][value="bank"]');
  // nedostupné → hláška + přepnutí na kartu
  p.S.bankAvail = false; let dlg = '';
  p.once('dialog', d => { dlg = d.message(); d.accept(); });
  await p.click('#gvSubmitBtn'); await p.waitForTimeout(600);
  ok('poukaz: nedostupná QR → hláška a zpět na kartu', /není dostupná/.test(dlg) && await p.isChecked('input[name="gv-pay"][value="card"]') && !(await p.isDisabled('#gvSubmitBtn')), dlg);
  p.S.bankAvail = true; await p.check('input[name="gv-pay"][value="bank"]'); p.S.calls = [];
  await Promise.all([p.waitForURL(/potvrzeni\?order_id=.*flow=qr/), p.click('#gvSubmitBtn')]);
  await p.waitForSelector('[data-bq] .bq-tbl');
  const txt = await p.locator('[data-bq]').innerText();
  ok('potvrzení: panel s údaji', /2\s180\sKč/.test(txt) && /2303580494\/2010/.test(txt) && /10000123/.test(txt) && /CZ83 2010/.test(txt) && /FIOBCZPP/.test(txt) && /MG-VCH-2026-0042/.test(txt) && /10\. 12\. 2026/.test(txt));
  await p.screenshot({ path: OUT + '/w1_potvrzeni_1280.png', fullPage: false });
  p.S.reqStatus = 'paid';
  await p.waitForURL(u => !/flow=qr/.test(u.toString()), { timeout: 25000 });
  await p.waitForSelector('.confirm-success', { timeout: 15000 });
  ok('potvrzení: po připsání platby běžné potvrzení s poukazem', /MG-TEST-2000/.test(await p.locator('#confirm-content').innerText()));
  await p.context().close();
  // mobil
  p = await mk({ width: 390, height: 844 }); p.S.reqStatus = 'pending';
  await p.goto('http://www.motogo24.cz/potvrzeni?order_id=' + OID + '&flow=qr', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-bq] .bq-tbl');
  ok('mobil: bez vodorovného posunu', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await p.screenshot({ path: OUT + '/w1_potvrzeni_390.png', fullPage: true });
  // request neexistuje → běžný postup stránky
  await p.context().close();
  p = await mk({ width: 1280, height: 900 }); p.S.reqStatus = 'none';
  await p.goto('http://www.motogo24.cz/potvrzeni?order_id=' + OID + '&flow=qr', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(2500);
  ok('potvrzení: bez požadavku běžný postup (žádný panel)', await p.locator('[data-bq]').count() === 0 && p.S.calls.some(c => c.includes('get_web_shop_order_confirmation')));
  await p.context().close();

  // ---- W2 výbava ----
  p = await mk({ width: 1280, height: 900 });
  await p.goto('http://www.motogo24.cz/pujceni-obleceni', { waitUntil: 'domcontentloaded' });
  ok('výbava: volba platby ve formuláři', await p.locator('input[name="gr-pay"]').count() === 2);
  await p.locator('[data-bq-choose]').scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + '/w2_volba_1280.png' });
  await p.goto('http://www.motogo24.cz/pujceni-obleceni?resume=' + BID, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-gr-pay]');
  ok('výbava: u nezaplacené výpůjčky obě tlačítka, QR se samo neotevře', await p.locator('[data-gr-qr]').count() === 1 && await p.locator('[data-bq]').count() === 0);
  await p.screenshot({ path: OUT + '/w2_nezaplaceno_1280.png' });
  await p.goto('http://www.motogo24.cz/pujceni-obleceni?resume=' + BID + '&flow=qr', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-bq] .bq-tbl');
  const g = await p.locator('[data-bq]').innerText();
  ok('výbava: panel s údaji', /1\s290\sKč/.test(g) && /2222ABCD/.test(g) && /10000123/.test(g));
  await p.screenshot({ path: OUT + '/w2_qr_1280.png' });
  await p.click('[data-bq-card]'); await p.waitForSelector('[data-gr-pay]');
  ok('výbava: „raději kartou“ vrátí platbu kartou a zruší flow', !/flow=qr/.test(p.url()) && await p.locator('[data-bq]').count() === 0);
  await p.click('[data-gr-qr]'); await p.waitForSelector('[data-bq] .bq-tbl');
  p.S.gearPaid = true;
  await p.waitForSelector('.gr-ok-ico', { timeout: 25000 });
  ok('výbava: po připsání platby potvrzení', !/flow=qr/.test(p.url()));
  await p.context().close();

  // ---- W3 úprava rezervace ----
  p = await mk({ width: 1280, height: 900 });
  await p.addInitScript(() => {
    let v; Object.defineProperty(window, 'sb', { configurable: true, get() { return v; }, set(x) { v = x; try { x.auth.getSession = async () => ({ data: { session: { access_token: 'tok' } } }); } catch (e) {} } });
  });
  await p.goto('http://www.motogo24.cz/upravit-rezervaci', { waitUntil: 'domcontentloaded' });
  const call = (amount) => p.evaluate(async ([bid, amount]) => {
    const r = await fetch(window.MOTOGO_CONFIG.SUPABASE_URL + '/functions/v1/process-payment', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok', apikey: 'k' },
      body: JSON.stringify({ type: 'extension', mode: 'checkout', booking_id: bid, amount: amount, change: { p_new_end: '2027-05-02' } }) });
    return { ok: r.ok, status: r.status, j: await r.json() };
  }, [BID, amount]);
  // SQL nenasazené → bez dialogu, karta
  p.S.rpcExists = false; p.S.calls = [];
  let r1 = await call(350);
  ok('úprava: bez SQL žádný dialog, karta jako dosud', /stripe=1/.test(r1.j.checkout_url || '') && await p.locator('.bq-ov').count() === 0 && !p.S.calls.some(c => c.includes('pay_method')));
  p.S.rpcExists = true;
  // zpět
  let pr = call(350); await p.waitForSelector('.bq-ov'); await p.screenshot({ path: OUT + '/w3_dialog_1280.png' });
  await p.click('.bq-dlg [data-v=""]'); r1 = await pr;
  ok('úprava: „Zpět“ → nic se neplatí, srozumitelná hláška', !r1.ok && /nebyla zahájena/.test(r1.j.error || ''));
  // karta
  pr = call(350); await p.waitForSelector('.bq-ov'); await p.click('.bq-dlg [data-v="card"]'); r1 = await pr;
  ok('úprava: karta → původní volání', /stripe=1/.test(r1.j.checkout_url || ''));
  // nedostupné → dialog jen s kartou
  p.S.bankAvail = false; pr = call(350); await p.waitForSelector('.bq-ov'); await p.click('.bq-dlg [data-v="bank"]');
  await p.waitForSelector('.bq-dlg-warn'); ok('úprava: nedostupná QR → jen karta + upozornění', await p.locator('.bq-dlg [data-v="bank"]').count() === 0);
  await p.click('.bq-dlg [data-v="card"]'); await pr; p.S.bankAvail = true;
  // QR
  pr = call(350); await p.waitForSelector('.bq-ov'); await p.click('.bq-dlg [data-v="bank"]'); r1 = await pr;
  ok('úprava: QR → přesměrování na stránku s platebními údaji', r1.ok && new RegExp('upravit-rezervaci\\?bank_pay=' + BID).test(r1.j.checkout_url || ''), r1.j.checkout_url);
  // doplatek ≤ 1 Kč se neptá
  p.S.calls = []; r1 = await call(1);
  ok('úprava: doplatek do 1 Kč bez dialogu', await p.locator('.bq-ov').count() === 0);
  await p.goto(r1.j.checkout_url && /bank_pay/.test(r1.j.checkout_url) ? r1.j.checkout_url : 'http://www.motogo24.cz/upravit-rezervaci?bank_pay=' + BID, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#bq-top [data-bq] .bq-tbl', { timeout: 20000 });
  const e = await p.locator('#bq-top').innerText();
  ok('úprava: panel nahoře na stránce', /350\sKč/.test(e) && /2222/.test(e) && /14:35/.test(e) && await p.locator('[data-bq-cancel]').count() === 1);
  await p.screenshot({ path: OUT + '/w3_panel_1280.png' });
  p.S.reqStatus = 'paid';
  await p.waitForSelector('.bq-status--ok', { timeout: 20000 });
  ok('úprava: po připsání „rezervace je upravena“ + odkaz', /upravena/.test(await p.locator('#bq-top').innerText()) && await p.locator('#bq-top a.btn').count() === 1);
  await p.screenshot({ path: OUT + '/w3_zaplaceno_1280.png' });
  // po vyřízení se panel při dalším načtení bez parametru neukazuje
  await p.goto('http://www.motogo24.cz/upravit-rezervaci', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1500);
  ok('úprava: vyřízený požadavek se znovu neukazuje', await p.locator('#bq-top [data-bq]').count() === 0);
  // zrušení
  p.S.reqStatus = 'pending';
  await p.goto('http://www.motogo24.cz/upravit-rezervaci?bank_pay=' + BID, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-bq-cancel]'); await p.click('[data-bq-cancel]'); await p.waitForSelector('.bq-status--bad');
  ok('úprava: zrušení platby převodem', /zrušena/.test(await p.locator('#bq-top').innerText()));
  await p.context().close();
  // cizí jazyk (de)
  p = await mk({ width: 1280, height: 900 }); p.S.reqStatus = 'pending';
  await p.goto('http://www.motogo24.cz/potvrzeni?order_id=' + OID + '&flow=qr&lang=de', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-bq] .bq-tbl');
  ok('němčina: texty panelu', /Überweisung/.test(await p.locator('[data-bq]').innerText()));
  await p.screenshot({ path: OUT + '/w1_potvrzeni_de_1280.png' });
  await br.close();
  console.log(res.join('\n'));
})().catch(e => { console.log(res.join('\n')); console.error('ERR', e.message.split('\n').slice(0, 6).join('\n')); process.exit(1); });
