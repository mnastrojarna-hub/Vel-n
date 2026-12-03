// E-shop: zboží QR kódem / převodem — pokladna (/objednavka) + potvrzení. Supabase je nahrazený (mock).
const { chromium } = require('playwright');
const OUT = process.argv[2];
const OID = '77777777-2222-4333-8444-555555555555';
const bank = { vs: '10000950', amount: 1389, currency: 'czk', account: '2303580494/2010', iban: 'CZ8320100000002303580494', bank: 'Fio banka',
  spd: 'SPD*1.0*ACC:CZ8320100000002303580494*AM:1389.00*CC:CZK*X-VS:10000950*MSG:MotoGo24', expires_at: '2026-12-10T10:00:00+00:00', deadline_text: 'Platbu prosím proveďte do 10. 12. 2026 (7 dní).' };
const res = [];
const ok = (name, cond, extra) => res.push((cond ? 'ok   ' : 'FAIL ') + name + (extra ? ' — ' + extra : ''));
(async () => {
  const br = await chromium.launch({ args: ['--host-resolver-rules=MAP www.motogo24.cz 127.0.0.1:8099'] });
  const mk = async (vw, S0) => {
    const ctx = await br.newContext({ viewport: vw, deviceScaleFactor: 1 });
    await ctx.addInitScript(() => { try { if (!localStorage.getItem('motogo_cart') && !sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1');
      localStorage.setItem('motogo_cart', JSON.stringify([{ product_id: 'aaaaaaaa-1111-4111-8111-111111111111', name: 'Tričko MotoGo24', size: 'L', qty: 1, price: 1290 }])); } } catch (e) {} });
    const page = await ctx.newPage();
    page.S = Object.assign({ reqStatus: 'pending', calls: [], bankAvail: true, rpcExists: true }, S0 || {});
    page.on('pageerror', e => res.push('PAGEERROR ' + e.message));
    await ctx.route(/api\.qrserver\.com/, r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="#fff"/><g fill="#111">' + Array.from({ length: 180 }, (_, i) => `<rect x="${(i * 37) % 23 * 10 + 5}" y="${(i * 53) % 23 * 10 + 5}" width="10" height="10"/>`).join('') + '</g></svg>' }));
    await ctx.route(/supabase\.co\/(functions|rest)\//, async r => {
      const u = r.request().url(); let b = {}; try { b = JSON.parse(r.request().postData() || '{}'); } catch (e) {}
      const S_ = page.S; S_.calls.push(u.replace(/^.*\/(functions|rest)\/v1\//, '') + ' ' + JSON.stringify(b).slice(0, 400));
      const J = (o, s) => r.fulfill({ status: s || 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (u.includes('/functions/v1/process-payment')) {
        if (b.pay_method === 'bank') {
          if (!S_.bankAvail) return J({ success: false, code: 'bank_unavailable' }, 503);
          return J({ success: true, pay_method: 'bank', status: 'pending', order_id: OID, order_number: 'MG-2026-0077', request_id: 'r1', hold_days: 7, ...bank, confirm_url: 'http://www.motogo24.cz/potvrzeni?order_id=' + OID + '&flow=qr' });
        }
        return J({ checkout_url: 'http://www.motogo24.cz/?stripe=1' });
      }
      if (u.includes('/functions/v1/qr-payment')) return J({ success: true, request_id: 'r1', kind: 'shop_order', status: S_.reqStatus, order_id: OID, ...bank });
      if (u.includes('/rpc/get_bank_payment_request')) return S_.rpcExists ? J(b.p_order_id ? { request_id: 'r1', status: S_.reqStatus, vs: bank.vs, amount: 1389 } : { error: 'missing_identifier' }) : J({ code: 'PGRST202', message: 'Could not find the function' }, 404);
      if (u.includes('/rpc/create_web_shop_order')) return J({ order_id: OID, order_number: 'MG-2026-0077', total: 1389 });
      if (u.includes('/rpc/set_shop_order_language')) return J(null);
      if (u.includes('/rpc/get_web_shop_order_confirmation')) return J({ id: OID, order_number: 'MG-2026-0077', payment_status: S_.reqStatus === 'paid' ? 'paid' : 'unpaid', status: 'new', total: 1389, customer_email: 'kup@example.cz', vouchers: [] });
      return J([]);
    });
    return page;
  };
  const fill = async (p) => { await p.fill('#co-name', 'Kup Ující'); await p.fill('#co-email', 'kup@example.cz'); await p.fill('#co-phone', '+420777123456');
    const post = p.locator('[data-ship-method][value="post"]'); if (await post.count()) { await post.check();
      for (const [sel, v] of [['#co-street', 'Hlavní 1'], ['#co-city', 'Brno'], ['#co-zip', '60200']]) if (await p.locator(sel).count()) await p.fill(sel, v); } };

  // ---- E1 SQL ještě nenasazené: volba skrytá, platí se kartou jako dosud ----
  let p = await mk({ width: 1280, height: 900 }, { rpcExists: false });
  await p.goto('http://www.motogo24.cz/objednavka', { waitUntil: 'networkidle' });
  ok('bez SQL: volba platby je skrytá', await p.locator('[data-bq-choose]').count() === 1 && !(await p.locator('[data-bq-choose]').isVisible()));
  await fill(p); p.S.calls = [];
  await Promise.all([p.waitForURL(/stripe=1/), p.click('[data-checkout-submit]')]);
  ok('bez SQL: karta beze změny (bez pay_method)', p.S.calls.some(c => c.startsWith('process-payment') && !c.includes('pay_method')), p.S.calls.filter(c => c.startsWith('process')).join(' | ').slice(0, 200));

  // ---- E2 SQL nasazené: volba vidět, QR → potvrzení s panelem ----
  p = await mk({ width: 1280, height: 900 });
  await p.goto('http://www.motogo24.cz/objednavka', { waitUntil: 'networkidle' });
  ok('volba platby je vidět (2 možnosti)', await p.locator('[data-bq-choose]').isVisible() && await p.locator('input[name="co-pay"]').count() === 2);
  await fill(p);
  await p.locator('[data-bq-choose]').scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + '/e1_pokladna_volba_1280.png', fullPage: true });
  await p.check('input[name="co-pay"][value="bank"]');
  p.S.bankAvail = false; await p.click('[data-checkout-submit]'); await p.waitForTimeout(700);
  const err = await p.locator('[data-checkout-error]').innerText();
  ok('nedostupná QR → hláška, zpět na kartu, košík zůstal', /není dostupná/.test(err) && await p.isChecked('input[name="co-pay"][value="card"]') && !(await p.isDisabled('[data-checkout-submit]')) && (await p.evaluate(() => JSON.parse(localStorage.getItem('motogo_cart') || '[]').length)) === 1, err);
  p.S.bankAvail = true; await p.check('input[name="co-pay"][value="bank"]'); p.S.calls = [];
  await Promise.all([p.waitForURL(/potvrzeni\?order_id=.*flow=qr/), p.click('[data-checkout-submit]')]);
  ok('QR: process-payment s pay_method bank, objednávka se použila znovu (1× create)', p.S.calls.some(c => c.startsWith('process-payment') && c.includes('"pay_method":"bank"') && c.includes('"kind":"products"')) && p.S.calls.filter(c => c.includes('create_web_shop_order')).length === 0);
  await p.waitForSelector('[data-bq]');
  const txt = await p.locator('[data-bq]').innerText();
  ok('potvrzení: panel s částkou, VS, účtem a číslem objednávky', /1\s389 Kč/.test(txt) && txt.includes('10000950') && txt.includes('2303580494/2010') && txt.includes('MG-2026-0077'), txt.replace(/\s+/g, ' ').slice(0, 160));
  ok('potvrzení: text pro objednávku (ne poukaz)', /vyřídíme ji hned po připsání platby/.test(txt) && !/poukaz/i.test(txt.split('\n').slice(0, 3).join(' ')));
  ok('košík je po objednávce prázdný', (await p.evaluate(() => JSON.parse(localStorage.getItem('motogo_cart') || '[]').length)) === 0);
  await p.screenshot({ path: OUT + '/e2_potvrzeni_qr_1280.png', fullPage: true });
  p.S.reqStatus = 'paid';
  await p.waitForURL(u => !/flow=qr/.test(u.toString()), { timeout: 25000 });
  ok('po připsání platby → běžné potvrzení objednávky', !/flow=qr/.test(p.url()));

  // ---- E3 mobil ----
  p = await mk({ width: 390, height: 844 });
  await p.goto('http://www.motogo24.cz/objednavka', { waitUntil: 'networkidle' });
  await fill(p); await p.check('input[name="co-pay"][value="bank"]');
  await p.locator('[data-bq-choose]').scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + '/e3_pokladna_volba_390.png' });
  ok('mobil: bez vodorovného posunu', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await Promise.all([p.waitForURL(/flow=qr/), p.click('[data-checkout-submit]')]);
  await p.waitForSelector('[data-bq]'); await p.screenshot({ path: OUT + '/e4_potvrzeni_qr_390.png', fullPage: true });
  ok('mobil potvrzení: bez vodorovného posunu', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await br.close();
  console.log(res.join('\n'));
})().catch(e => { console.log(res.join('\n')); console.error('ERR', e.message.slice(0, 600)); process.exit(1); });
