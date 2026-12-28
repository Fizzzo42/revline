// Mobile touch-emulation test: iPhone viewport + touch, Demo mode end to end.
// Usage: node scripts/mobile-touch-test.mjs [url] [chrome|webkit]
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
page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(600);

const st = () => page.evaluate(() => {
  const r = window.__revline;
  return { sensor: r.state.sensor, running: r.state.running, ctx: r.audio.ctx ? r.audio.ctx.state : 'none', speed: +r.state.speed.toFixed(1), rpm: Math.round(r.drive.rpm), gear: r.drive.gear, pedal: r.state.pedal, brake: r.state.brake, silent: r.audio.silentEl ? !r.audio.silentEl.paused : false };
});
const rms = () => page.evaluate(async () => {
  const a = window.__revline.audio;
  const an = a.ctx.createAnalyser(); an.fftSize = 2048; a.limiter.connect(an);
  const buf = new Float32Array(an.fftSize); let sum = 0, n = 0;
  for (let f = 0; f < 8; f++) { await new Promise((r) => setTimeout(r, 30)); an.getFloatTimeDomainData(buf); for (const v of buf) { sum += v * v; n++; } }
  a.limiter.disconnect(an);
  return +Math.sqrt(sum / n).toFixed(4);
});
const center = async (sel) => { const b = await page.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const tap = async (sel) => { await page.locator(sel).scrollIntoViewIfNeeded(); await page.touchscreen.tap(...(await center(sel))); };

// Are Demo + pedals reachable without hunting? report positions
const layout = await page.evaluate(() => {
  const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
  return { vh: innerHeight, demo: r('[data-sensor="demo"]'), ignition: r('#ignition'), pedal: r('#pedal') };
});

await tap('[data-sensor="demo"]');
assert.equal((await st()).sensor, 'demo', 'Demo selected by touch');
await tap('#ignition');
await page.waitForTimeout(2400);
const started = await st();
assert.ok(started.running, 'engine running after Start Engine tap');
assert.equal(started.ctx, 'running', 'AudioContext running after tap');
const idleRms = await rms();

// Real touch hold on the gas pedal
await page.locator('#pedal').scrollIntoViewIfNeeded();
const [gx, gy] = await center('#pedal');
let cdp = null;
if (engine !== 'webkit') cdp = await ctx.newCDPSession(page);
const touch = async (type, x, y) => {
  if (cdp) await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  else await page.evaluate(([type, x, y]) => {
    // WebKit in Playwright has no touch-hold API: dispatch touch events to the pedal.
    const el = document.elementFromPoint(x, y) || document.getElementById('pedal');
    const isStart = type === 'touchStart';
    el.dispatchEvent(new PointerEvent(isStart ? 'pointerdown' : 'pointerup', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 7, clientX: x, clientY: y }));
    const t = { identifier: 7, target: el, clientX: x, clientY: y };
    const ev = new Event(isStart ? 'touchstart' : 'touchend', { bubbles: true, cancelable: true });
    ev.touches = isStart ? [t] : []; ev.targetTouches = ev.touches; ev.changedTouches = [t];
    el.dispatchEvent(ev);
  }, [type, x, y]);
};
await touch('touchStart', gx, gy);
await page.waitForTimeout(80);
const held = await st();
const trace = []; const gears = new Set();
for (let i = 0; i < 18; i++) { await page.waitForTimeout(250); const s = await st(); trace.push(s.speed + '/' + s.rpm + '/g' + s.gear); gears.add(s.gear); }
const gas = await st();
const gasRms = await rms();
await page.screenshot({ path: '/workspace/revline/mobile-check/' + engine + '-mobile-gas.png' });
await touch(engine === 'webkit' ? 'touchend' : 'touchEnd', gx, gy);
await page.waitForTimeout(400);
const released = await st();

// Brake hold
await page.locator('#brake').scrollIntoViewIfNeeded();
const [bx, by] = await center('#brake');
await touch('touchStart', bx, by);
await page.waitForTimeout(1500);
const braked = await st();
await touch(engine === 'webkit' ? 'touchend' : 'touchEnd', bx, by);
await page.waitForTimeout(200);
const brakeReleased = await st();

// Suspension recovery: iOS interruption -> next tap resumes audio
await page.evaluate(() => window.__revline.audio.ctx.suspend());
await page.waitForTimeout(300);
const suspended = (await st()).ctx;
await tap('#pedal');
await page.waitForTimeout(600);
const recovered = (await st()).ctx;
const toastHiddenWhenRunning = await page.evaluate(() => document.getElementById('toast').hidden);

const swCache = await page.evaluate(async () => { const keys = await caches.keys(); return keys; });

const result = { engine, url, layout, started, idleRms, heldPedal: held.pedal, gas, gears: [...gears], gasRms, released, braked, brakeReleased, suspended, recovered, toastHiddenWhenRunning, swCache, errors };
console.log(JSON.stringify(result, null, 1));
console.log('trace', trace.join(' '));
assert.ok(held.pedal, 'gas pedal registers touch hold');
assert.ok(gas.speed > 30, 'speed climbs while holding gas: ' + gas.speed);
assert.ok(gas.rpm > 2500, 'rpm climbs: ' + gas.rpm);
assert.ok(gears.size >= 2, 'gear shifts while accelerating: ' + [...gears]);
assert.ok(idleRms > 0.02, 'idle audio RMS > 0: ' + idleRms);
assert.ok(gasRms > 0.05, 'gas audio RMS > 0: ' + gasRms);
assert.equal(released.pedal, false, 'gas released');
assert.ok(braked.speed < released.speed - 5, 'brake slows down: ' + released.speed + ' -> ' + braked.speed);
assert.equal(brakeReleased.brake, false, 'brake released');
assert.equal(recovered, 'running', 'audio recovers from suspension on next tap (was ' + suspended + ')');
assert.equal(errors.length, 0, 'zero console/page errors: ' + errors.join(' | '));
console.log('MOBILE TOUCH TEST PASSED (' + engine + ')');
await browser.close();
