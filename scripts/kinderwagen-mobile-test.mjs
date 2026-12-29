// Kinderwagen mobile test: 390x844 iPhone viewport with touch, Chrome or WebKit.
// Usage: node scripts/kinderwagen-mobile-test.mjs [url] [chrome|webkit]
import assert from 'node:assert/strict';
const url = process.argv[2] || 'http://localhost:8765/';
const engine = process.argv[3] || 'chrome';
const pw = engine === 'webkit'
  ? await import('/workspace/webkit-test/node_modules/playwright/index.mjs')
  : await import('/workspace/coolsolutions-design/node_modules/playwright-core/index.mjs');
const browser = engine === 'webkit'
  ? await pw.webkit.launch()
  : await pw.chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ ...pw.devices['iPhone 13'], viewport: { width: 390, height: 844 }, ...(engine === 'webkit' ? {} : { defaultBrowserType: undefined }) });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url, { waitUntil: 'load' });
await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(500);

const center = async (sel) => { const b = await page.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const tap = async (sel) => { await page.locator(sel).scrollIntoViewIfNeeded(); await page.touchscreen.tap(...(await center(sel))); };
const st = () => page.evaluate(() => { const r = window.__revline; return { mode: r.state.mode, sensor: r.state.sensor, running: r.state.running, ctx: r.audio.ctx?.state, speed: +r.state.speed.toFixed(1), speedText: document.getElementById('speed').textContent, rpm: Math.round(r.drive.rpm), gear: r.drive.gear, label: document.getElementById('modeLabel').textContent, preset: r.audio.preset?.id }; });

// Mode buttons fit on one row within 390 px
const fit = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('#modeSeg button')].map((b) => { const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), scroll: b.scrollWidth, client: b.clientWidth }; });
  return { btns, vw: innerWidth, docW: document.documentElement.scrollWidth };
});
const sameRow = fit.btns.every((b) => Math.abs(b.top - fit.btns[0].top) < 2);
const noClip = fit.btns.every((b) => b.scroll <= b.client + 1);
assert.equal(fit.btns.length, 5, 'five drive modes (Comfort, Sport, Kinderwagen, Sledge, Bike)');
{ const rows = new Set(fit.btns.map((b) => b.top)); assert.ok(rows.size <= 2, 'mode buttons in at most two rows: ' + JSON.stringify(fit.btns)); assert.ok(fit.btns.every((b) => b.left >= 0 && b.right <= fit.vw), 'mode buttons inside viewport'); }
assert.ok(noClip, 'mode button labels not clipped: ' + JSON.stringify(fit.btns));
assert.ok(fit.docW <= fit.vw, 'no horizontal overflow');
assert.ok(fit.btns[2].right <= fit.vw, 'Kinderwagen button inside viewport');
assert.ok(fit.btns[3].right <= fit.vw, 'Sledge button inside viewport');

await tap('[data-sensor="demo"]');
await tap('[data-mode="kinderwagen"]');
const modeSel = await st();
assert.equal(modeSel.mode, 'kinderwagen', 'Kinderwagen selected by touch');
await tap('#ignition');
await page.waitForFunction(() => window.__revline.state.running, null, { timeout: 8000 });
await page.waitForTimeout(600);
assert.ok((await st()).running, 'engine started');

let cdp = null;
if (engine !== 'webkit') cdp = await ctx.newCDPSession(page);
const touch = async (type, x, y) => {
  if (cdp) await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  else await page.evaluate(([type, x, y]) => {
    const el = document.elementFromPoint(x, y) || document.getElementById('pedal');
    const isStart = type === 'touchStart';
    el.dispatchEvent(new PointerEvent(isStart ? 'pointerdown' : 'pointerup', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 7, clientX: x, clientY: y }));
    const t = { identifier: 7, target: el, clientX: x, clientY: y };
    const ev = new Event(isStart ? 'touchstart' : 'touchend', { bubbles: true, cancelable: true });
    ev.touches = isStart ? [t] : []; ev.targetTouches = ev.touches; ev.changedTouches = [t];
    el.dispatchEvent(ev);
  }, [type, x, y]);
};

const presets = await page.evaluate(() => [...document.querySelectorAll('#preset option')].map((o) => o.value));
assert.equal(presets.length, 10, '10 presets listed');
const results = {};
for (const id of presets) {
  await page.selectOption('#preset', id);
  await page.waitForTimeout(500);
  await page.locator('#pedal').scrollIntoViewIfNeeded();
  const [gx, gy] = await center('#pedal');
  await touch('touchStart', gx, gy);
  const gears = new Set(); let maxSpeed = 0; let decimal = false; const trace = [];
  for (let i = 0; i < 28; i++) {
    await page.waitForTimeout(250);
    const s = await st();
    gears.add(s.gear); maxSpeed = Math.max(maxSpeed, s.speed);
    if (/^\d+\.\d$/.test(s.speedText)) decimal = true;
    trace.push(s.speedText + '/g' + s.gear);
  }
  await touch(engine === 'webkit' ? 'touchend' : 'touchEnd', gx, gy);
  // brake to stop
  await page.locator('#brake').scrollIntoViewIfNeeded();
  const [bx, by] = await center('#brake');
  await touch('touchStart', bx, by);
  await page.waitForTimeout(3500);
  await touch(engine === 'webkit' ? 'touchend' : 'touchEnd', bx, by);
  await page.waitForTimeout(300);
  const end = await st();
  const rms = await page.evaluate(async () => {
    const a = window.__revline.audio; const an = a.ctx.createAnalyser(); an.fftSize = 2048; a.limiter.connect(an);
    const buf = new Float32Array(an.fftSize); let sum = 0, n = 0;
    for (let f = 0; f < 8; f++) { await new Promise((r) => setTimeout(r, 30)); an.getFloatTimeDomainData(buf); for (const v of buf) { sum += v * v; n++; } }
    a.limiter.disconnect(an); return +Math.sqrt(sum / n).toFixed(3);
  });
  results[id] = { maxSpeed: +maxSpeed.toFixed(1), gears: [...gears].join(''), decimal, endSpeed: end.speed, endGear: end.gear, idleRms: rms, label: end.label, audioPreset: end.preset };
  if (id === 'steam') await page.screenshot({ path: '/workspace/revline/mobile-check/' + engine + '-kinderwagen.png' });
  assert.ok(maxSpeed < 10 && maxSpeed > 3, id + ': stroller demo speed realistic (<10 km/h): ' + maxSpeed);
  if (id !== 'turbine') assert.ok(gears.size >= 2, id + ': shifts gears in Kinderwagen demo: ' + [...gears]);
  assert.ok(decimal, id + ': speed shown with one decimal');
  assert.equal(end.label, 'KINDERWAGEN');
  assert.ok(rms > 0.015, id + ': audible idle RMS ' + rms);
}
// switch back to Comfort: speed reset, integer display
await tap('[data-mode="comfort"]');
await page.waitForTimeout(300);
const back = await st();
assert.equal(back.mode, 'comfort');
assert.ok(!back.speedText.includes('.'), 'integer km/h back in Comfort');
console.log(JSON.stringify({ engine, url, fit, results, back, errors }, null, 1));
assert.equal(errors.length, 0, 'zero errors: ' + errors.join(' | '));
console.log('KINDERWAGEN MOBILE TEST PASSED (' + engine + ')');
await browser.close();
