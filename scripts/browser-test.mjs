import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto((process.env.REVLINE_URL || 'http://localhost:8765/'), { waitUntil: 'load' });
await page.click('#sensorSeg button[data-sensor="demo"]');
await page.click('#ignition');
await page.waitForTimeout(2500);
const idle = await page.evaluate(() => ({ rpm: window.__revline.drive.rpm, running: window.__revline.state.running, ctx: window.__revline.audio.ctx && window.__revline.audio.ctx.state, gear: document.getElementById('gear').textContent }));
console.log('idle', JSON.stringify(idle));

// hold throttle via keyboard
await page.keyboard.down('Space');
const samples = [];
for (let i = 0; i < 16; i++) {
  await page.waitForTimeout(500);
  samples.push(await page.evaluate(() => ({ rpm: Math.round(window.__revline.drive.rpm), gear: window.__revline.drive.gear, spd: Math.round(window.__revline.state.speed), thr: +window.__revline.state.throttle.toFixed(2) })));
}
await page.keyboard.up('Space');
console.log('accel', JSON.stringify(samples));
const coast = [];
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(500);
  coast.push(await page.evaluate(() => ({ rpm: Math.round(window.__revline.drive.rpm), gear: window.__revline.drive.gear, spd: Math.round(window.__revline.state.speed) })));
}
console.log('coast', JSON.stringify(coast));

// cycle presets and render audio offline? just switch and rev
for (const id of ['flat-six', 'v10', 'v12', 'rally-i4', 'rotary', 'turbine']) {
  await page.selectOption('#preset', id);
  await page.waitForTimeout(300);
  await page.keyboard.down('Space');
  await page.waitForTimeout(1500);
  const s = await page.evaluate(() => ({ p: window.__revline.state.preset.id, rpm: Math.round(window.__revline.drive.rpm), gear: window.__revline.drive.gear, spd: Math.round(window.__revline.state.speed) }));
  await page.keyboard.up('Space');
  assert.equal(s.p, id);
  console.log('preset', JSON.stringify(s));
}
await page.click('#modeSeg button[data-mode="sport"]');
await page.screenshot({ path: './test-output/shot-running.png' });

// audio output level check via analyser
const level = await page.evaluate(async () => {
  const a = window.__revline.audio;
  const an = a.ctx.createAnalyser();
  an.fftSize = 2048;
  a.limiter.connect(an);
  const buf = new Float32Array(an.fftSize);
  let peak = 0, sum = 0, n = 0;
  const t0 = performance.now();
  while (performance.now() - t0 < 1500) {
    an.getFloatTimeDomainData(buf);
    for (const v of buf) { peak = Math.max(peak, Math.abs(v)); sum += v * v; n++; }
    await new Promise((r) => setTimeout(r, 30));
  }
  return { peak, rms: Math.sqrt(sum / n) };
});
console.log('audio idle level', JSON.stringify(level));
await page.keyboard.down('Space');
const level2 = await page.evaluate(async () => {
  const a = window.__revline.audio;
  const an = a.ctx.createAnalyser();
  an.fftSize = 2048;
  a.limiter.connect(an);
  const buf = new Float32Array(an.fftSize);
  let peak = 0, sum = 0, n = 0;
  const t0 = performance.now();
  while (performance.now() - t0 < 2500) {
    an.getFloatTimeDomainData(buf);
    for (const v of buf) { peak = Math.max(peak, Math.abs(v)); sum += v * v; n++; }
    await new Promise((r) => setTimeout(r, 30));
  }
  return { peak, rms: Math.sqrt(sum / n), rpm: Math.round(window.__revline.drive.rpm) };
});
await page.keyboard.up('Space');
console.log('audio rev level', JSON.stringify(level2));
console.log('errors', JSON.stringify(errors));
await browser.close();
assert.ok(idle.running && idle.ctx === 'running' && idle.rpm > 500);
assert.ok(samples[15].spd > 50 && samples[15].gear >= 2, 'accelerates and shifts');
assert.ok(coast[5].spd < samples[15].spd, 'coasts down');
assert.ok(level.rms > 0.01 && level2.rms > level.rms, 'audible output');
assert.deepEqual(errors.filter((e) => !e.startsWith('warning')), []);
