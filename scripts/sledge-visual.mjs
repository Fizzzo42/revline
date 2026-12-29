// Sledge mode visual + behaviour check, mobile 390x844 (touch) and desktop 1440x900.
// Usage: node scripts/sledge-visual.mjs [url] [mobile|desktop]
import assert from 'node:assert/strict';
import fs from 'node:fs';
const url = process.argv[2] || 'http://localhost:8765/';
const view = process.argv[3] || 'mobile';
const pw = await import('/workspace/coolsolutions-design/node_modules/playwright-core/index.mjs');
const browser = await pw.chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const mobile = view === 'mobile';
const ctx = await browser.newContext(mobile
  ? { ...pw.devices['iPhone 13'], viewport: { width: 390, height: 844 }, defaultBrowserType: undefined }
  : { viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url, { waitUntil: 'load' });
await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(500);
const press = async (sel) => { await page.locator(sel).scrollIntoViewIfNeeded(); if (mobile) await page.locator(sel).tap(); else await page.locator(sel).click(); };
const st = () => page.evaluate(() => { const r = window.__revline; return { mode: r.state.mode, driveMode: r.drive.mode, sport: r.audio.sport, stroller: r.sensors.stroller, sledge: r.sensors.sledge, sensor: r.state.sensor, running: r.state.running, speed: +r.state.speed.toFixed(1), speedText: document.getElementById('speed').textContent, rpm: Math.round(r.drive.rpm), gear: r.drive.gear, label: document.getElementById('modeLabel').textContent, stored: localStorage.getItem('revline.mode'), body: document.body.className }; });
const fitInfo = () => page.evaluate(() => {
  const btns = [...document.querySelectorAll('#modeSeg button')].map((b) => { const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), w: Math.round(r.width), scroll: b.scrollWidth, client: b.clientWidth }; });
  return { btns, vw: innerWidth, docW: document.documentElement.scrollWidth };
});
const fit = await fitInfo();
assert.equal(fit.btns.length, 5, 'five drive modes');
if (!mobile) assert.ok(fit.btns.every((b) => Math.abs(b.top - fit.btns[0].top) < 2), 'desktop mode buttons on one row: ' + JSON.stringify(fit.btns));
else { const rows = new Set(fit.btns.map((b) => b.top)); assert.ok(rows.size <= 2, 'mobile mode buttons in at most two rows: ' + JSON.stringify(fit.btns)); assert.ok(fit.btns.every((b) => b.left >= 0 && b.right <= fit.vw), 'mobile mode buttons inside viewport'); }
assert.ok(fit.btns.every((b) => b.scroll <= b.client + 1), 'labels not clipped: ' + JSON.stringify(fit.btns));
assert.ok(fit.docW <= fit.vw, 'no horizontal overflow');
assert.ok(fit.btns[3].right <= fit.vw, 'Sledge button inside viewport');

await press('[data-sensor="demo"]');
// baseline car modes
const carChecks = {};
for (const m of ['comfort', 'sport']) {
  await press('[data-mode="' + m + '"]');
  const s = await st();
  carChecks[m] = { driveMode: s.driveMode, sport: s.sport, stroller: s.stroller, sledge: s.sledge, label: s.label };
  assert.equal(s.driveMode, m); assert.equal(s.sledge, false); assert.equal(s.stroller, false);
}
await press('[data-mode="kinderwagen"]');
await page.waitForTimeout(300); const kw = await st(); console.log('kwdbg', JSON.stringify(kw), await page.evaluate(() => [...document.querySelectorAll('#modeSeg button')].map(b=>b.dataset.mode+':'+b.className).join(',')));
assert.equal(kw.mode, 'kinderwagen'); assert.equal(kw.driveMode, 'comfort'); assert.equal(kw.stroller, true); assert.equal(kw.label, 'KINDERWAGEN');

await press('[data-mode="sledge"]');
let s = await st();
assert.equal(s.mode, 'sledge', 'sledge selected');
assert.equal(s.driveMode, 'sport'); assert.equal(s.sport, true); assert.equal(s.sledge, true); assert.equal(s.stroller, false);
await press('#ignition');
await page.waitForFunction(() => window.__revline.state.running, null, { timeout: 8000 });
await page.waitForTimeout(800);

// hold throttle
await page.locator('#pedal').scrollIntoViewIfNeeded();
const pb = await page.locator('#pedal').boundingBox();
const px = pb.x + pb.width / 2, py = pb.y + pb.height / 2;
if (mobile) await page.touchscreen.tap(px, py).catch(() => {});
await page.mouse.move(px, py); await page.mouse.down();
const gears = new Set(); let maxSpeed = 0; const trace = [];
for (let i = 0; i < 48; i++) { await page.waitForTimeout(250); const x = await st(); gears.add(x.gear); maxSpeed = Math.max(maxSpeed, x.speed); if (i % 4 === 3) trace.push(x.speedText + '/g' + x.gear + '/' + x.rpm); }
await page.mouse.up();
s = await st();
fs.mkdirSync('/workspace/revline/screenshots', { recursive: true });
// scroll so the mode switcher is visible for the screenshot
await page.locator('#modeSeg').scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
const shot = mobile ? '/workspace/revline/screenshots/sledge-mobile.png' : '/workspace/revline/screenshots/sledge-desktop.png';
await page.screenshot({ path: shot });
const activeBg = await page.evaluate(() => getComputedStyle(document.querySelector('#modeSeg button.active')).backgroundColor);
assert.ok(maxSpeed > 30 && maxSpeed < 46, 'sledge demo top speed in 30-46 km/h: ' + maxSpeed);
assert.ok(gears.size >= 2, 'sledge shifts gears: ' + [...gears]);
assert.ok(s.label.includes('SLEDGE'), 'label shows SLEDGE: ' + s.label);

// persistence across reload
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(500);
const re = await st();
assert.equal(re.mode, 'sledge', 'sledge persisted'); assert.equal(re.sledge, true);

// back to comfort: integer speed, car behaviour
await press('[data-mode="comfort"]');
await page.waitForTimeout(300);
const back = await st();
assert.equal(back.mode, 'comfort'); assert.equal(back.sledge, false); assert.equal(back.driveMode, 'comfort');
console.log(JSON.stringify({ view, url, fit, carChecks, kw: { driveMode: kw.driveMode, label: kw.label }, sledge: { maxSpeed: +maxSpeed.toFixed(1), gears: [...gears].join(''), trace, label: s.label, activeBg, stored: s.stored }, reloaded: re.mode, back: back.mode, shot, errors }, null, 1));
assert.equal(errors.length, 0, 'zero errors: ' + errors.join(' | '));
console.log('SLEDGE CHECK PASSED (' + view + ')');
await browser.close();
