// Výpůjčka výbavy: doklad po zaplacení — tlačítko „Vyfotit kamerou“ na počítači (falešná kamera Chromia), na mobilu ne.
const { chromium, devices } = require('playwright');
const http = require('http');
const OUT = process.argv[2] || '.';
const BID = '22222222-2222-4222-8222-222222222222';
const res = []; const ok = (n, c, x) => res.push((c ? 'ok   ' : 'FAIL ') + n + (x ? ' — ' + x : ''));
(async () => {
  const br = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const mk = async (opt, perm) => {
    const ctx = await br.newContext(Object.assign({ deviceScaleFactor: 1 }, opt));
    if (perm) await ctx.grantPermissions(['camera'], { origin: 'https://www.motogo24.cz' });
    const page = await ctx.newPage(); page.saved = [];
    page.on('pageerror', e => res.push('PAGEERROR ' + e.message));
    // ostrá doména přes https (kamera chce zabezpečený původ) → místní PHP server
    await ctx.route(/^https?:\/\/www\.motogo24\.cz\//, r => new Promise(done => {
      const u = new URL(r.request().url());
      const q = http.request({ host: '127.0.0.1', port: 8099, path: u.pathname + u.search, method: 'GET', headers: { Host: 'www.motogo24.cz' } }, x => {
        const ch = []; x.on('data', c => ch.push(c)); x.on('end', () => { r.fulfill({ status: x.statusCode, headers: { 'content-type': x.headers['content-type'] || 'text/html' }, body: Buffer.concat(ch) }).then(done, done); });
      });
      q.on('error', () => r.abort().then(done, done)); q.end();
    }));
    await ctx.route(/supabase\.co\/(functions|rest|auth)\//, async r => {
      const u = r.request().url(); let b = {}; try { b = JSON.parse(r.request().postData() || '{}'); } catch (e) {}
      const J = (o, s) => r.fulfill({ status: s || 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (u.includes('/functions/v1/save-verification-document')) { page.saved.push({ type: b.doc_type, side: b.doc_side, mime: b.mime, len: (b.image_base64 || '').length, head: (b.image_base64 || '').slice(0, 23) }); return J({ success: true, document_id: 'd' + page.saved.length }); }
      if (u.includes('/rpc/get_web_gear_booking')) return J({ id: BID, status: 'reserved', payment_status: 'paid', can_pay: false, total: 1290, start_date: '2027-04-10', end_date: '2027-04-12', lines: [], branch: { name: 'Mezná', type: 'obslužná' }, docs: { required: true, ok: false, missing: ['OP (líc a rub) nebo pas', 'datum narození'] } });
      return J([]);
    });
    return page;
  };
  // ---- počítač s kamerou ----
  let p = await mk({ viewport: { width: 1280, height: 900 } }, true);
  await p.goto('https://www.motogo24.cz/pujceni-obleceni?resume=' + BID, { waitUntil: 'networkidle' });
  await p.waitForSelector('[data-gr-docs]', { timeout: 15000 });
  await p.waitForSelector('[data-cam]:not([hidden])', { timeout: 8000 }).catch(() => {});
  ok('počítač: tlačítko „Vyfotit kamerou“ je vidět u obou stran', await p.locator('[data-mode="id"] [data-cam]:visible').count() === 2);
  ok('počítač: tlačítko souboru se jmenuje „Nahrát soubor“', (await p.locator('[data-slot="id-front"] label.gr-slot-btn span').innerText()) === 'Nahrát soubor');
  await p.locator('#gr-docs').scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + '/c1_doklad_pocitac.png' });
  await p.click('[data-slot="id-front"] [data-cam]');
  await p.waitForSelector('.gr-cam video'); await p.waitForFunction(() => document.querySelector('.gr-cam video').videoWidth > 0);
  await p.screenshot({ path: OUT + '/c2_kamera.png' });
  await p.click('.gr-cam [data-c="shoot"]');
  ok('po vyfocení: náhled + „Použít fotku“ a „Vyfotit znovu“', await p.locator('.gr-cam img:visible').count() === 1 && await p.locator('.gr-cam [data-c="use"]:visible').count() === 1 && await p.locator('.gr-cam [data-c="retry"]:visible').count() === 1);
  await p.screenshot({ path: OUT + '/c3_nahled.png' });
  await p.click('.gr-cam [data-c="retry"]'); ok('znovu → zpět živý obraz', await p.locator('.gr-cam video:visible').count() === 1);
  await p.click('.gr-cam [data-c="shoot"]'); await p.click('.gr-cam [data-c="use"]');
  await p.waitForSelector('[data-slot="id-front"].is-done');
  const s = p.saved[0] || {};
  ok('fotka z kamery odešla jako doklad (přední strana, JPEG)', p.saved.length === 1 && s.type === 'id' && s.side === 'front' && s.mime === 'image/jpeg' && s.head === 'data:image/jpeg;base64,' && s.len > 5000, JSON.stringify(s));
  ok('kamera se po použití vypnula a okno zmizelo', await p.locator('.gr-cam').count() === 0);
  await p.click('[data-slot="id-back"] [data-cam]'); await p.waitForSelector('.gr-cam video'); await p.keyboard.press('Escape');
  ok('Esc zavře kameru a nic neodešle', await p.locator('.gr-cam').count() === 0 && p.saved.length === 1);
  // soubor funguje dál
  await p.setInputFiles('[data-slot="id-back"] input[type=file]', { name: 'rub.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await p.waitForSelector('[data-slot="id-back"].is-done');
  ok('nahrání souboru funguje jako dřív', p.saved.length === 2 && p.saved[1].side === 'back');
  await p.screenshot({ path: OUT + '/c4_nahrano.png' });
  // ---- počítač, kamera zakázaná ----
  p = await mk({ viewport: { width: 1280, height: 900 }, permissions: [] }, false);
  await p.context().clearPermissions();
  await p.addInitScript(() => { const md = navigator.mediaDevices; if (md) md.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError')); });
  await p.goto('https://www.motogo24.cz/pujceni-obleceni?resume=' + BID, { waitUntil: 'networkidle' });
  await p.waitForSelector('[data-cam]:not([hidden])', { timeout: 8000 }).catch(() => {});
  if (await p.locator('[data-slot="id-front"] [data-cam]:visible').count()) {
    await p.click('[data-slot="id-front"] [data-cam]'); await p.waitForTimeout(400);
    const m = await p.locator('[data-gr-dmsg]').innerText();
    ok('zakázaná kamera → srozumitelná hláška, soubor jde dál', /Kameru se nepodařilo spustit/.test(m) && await p.locator('.gr-cam').count() === 0, m);
  } else ok('zakázaná kamera → tlačítko není', true);
  // ---- telefon ----
  p = await mk(Object.assign({}, devices['iPhone 13']), false);
  await p.goto('https://www.motogo24.cz/pujceni-obleceni?resume=' + BID, { waitUntil: 'networkidle' });
  await p.waitForSelector('[data-gr-docs]'); await p.waitForTimeout(600);
  ok('telefon: beze změny (jen „Vyfotit nebo nahrát“, bez tlačítka kamery)', await p.locator('[data-cam]:visible').count() === 0 && (await p.locator('[data-slot="id-front"] label.gr-slot-btn span').innerText()) === 'Vyfotit nebo nahrát');
  await p.locator('#gr-docs').scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + '/c5_doklad_telefon.png' });
  await br.close(); console.log(res.join('\n'));
})().catch(e => { console.log(res.join('\n')); console.error('ERR', e.message.slice(0, 500)); process.exit(1); });
