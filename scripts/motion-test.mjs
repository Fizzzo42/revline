import assert from 'node:assert/strict';
const seen = {};
const rec = (k, v) => { seen[k] = JSON.parse(v); console.log(k, v); };
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, geolocation: { latitude: 47.3769, longitude: 8.5417, accuracy: 5 }, permissions: ['geolocation', 'accelerometer', 'gyroscope'] });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto((process.env.REVLINE_URL || 'http://localhost:8765/'));
await page.click('#ignition');
await page.waitForTimeout(1800);
const motion = (x, y, z, gx, gy, gz) => page.evaluate(([x, y, z, gx, gy, gz]) => {
  const ev = new Event('devicemotion');
  Object.defineProperty(ev, 'acceleration', { value: { x, y, z } });
  Object.defineProperty(ev, 'accelerationIncludingGravity', { value: { x: x + gx, y: y + gy, z: z + gz } });
  window.dispatchEvent(ev);
}, [x, y, z, gx, gy, gz]);

// upright portrait in a mount: gravity along +y, forward acceleration out the back (-z)
for (let i = 0; i < 10; i++) { await motion(0, 0, 0, 0, 9.8, 0); await page.waitForTimeout(30); }
await page.click('#calibrate');
rec('after calibrate', await page.evaluate(() => JSON.stringify({ m: window.__revline.sensors.motion.state, cal: window.__revline.sensors.calibGravity, fwd: window.__revline.sensors.forwardVector(), btn: document.getElementById('calibrate').textContent })));
for (let i = 0; i < 15; i++) { await motion(0, 0, -2.0, 0, 9.8, 0); await page.waitForTimeout(30); }
rec('upright accel', await page.evaluate(() => JSON.stringify({ la: +window.__revline.sensors.longAccel.toFixed(2), g: +window.__revline.sensors.gForce.toFixed(2), sign: window.__revline.sensors.forwardSign, src: window.__revline.state.source, thr: +window.__revline.state.throttle.toFixed(2), pill: document.getElementById('pillMotion').textContent })));

// flat on console: gravity along +z, forward is +y (top edge)
await page.evaluate(() => { window.__revline.sensors.gravity = null; window.__revline.sensors.calibGravity = null; });
for (let i = 0; i < 10; i++) { await motion(0, 0, 0, 0, 0, 9.8); await page.waitForTimeout(30); }
await page.click('#calibrate');
for (let i = 0; i < 15; i++) { await motion(0, 2.0, 0, 0, 0, 9.8); await page.waitForTimeout(30); }
rec('flat accel', await page.evaluate(() => JSON.stringify({ cal: window.__revline.sensors.calibGravity, fwd: window.__revline.sensors.forwardVector(), la: +window.__revline.sensors.longAccel.toFixed(2), thr: +window.__revline.state.throttle.toFixed(2) })));

// accel-only mode: integrate
await page.click('#sensorSeg button[data-sensor="accel"]');
for (let i = 0; i < 40; i++) { await motion(0, 2.0, 0, 0, 0, 9.8); await page.waitForTimeout(50); }
rec('accel-only', await page.evaluate(() => JSON.stringify({ src: window.__revline.state.source, spd: +window.__revline.state.speed.toFixed(1), rpm: Math.round(window.__revline.drive.rpm), gear: window.__revline.drive.gear })));
for (let i = 0; i < 30; i++) { await motion(0, -3.0, 0, 0, 0, 9.8); await page.waitForTimeout(50); }
rec('accel-only braking', await page.evaluate(() => JSON.stringify({ spd: +window.__revline.state.speed.toFixed(1), thr: +window.__revline.state.throttle.toFixed(2), la: +window.__revline.sensors.longAccel.toFixed(2) })));
await page.screenshot({ path: './test-output/shot-motion.png' });
console.log('errors', JSON.stringify(errors));
await browser.close();
assert.equal(seen['after calibrate'].m, 'on');
assert.equal(seen['after calibrate'].fwd.z, -1);
assert.ok(seen['upright accel'].la > 0.5 && seen['upright accel'].thr > 0.1);
assert.equal(seen['flat accel'].fwd.y, 1);
assert.ok(seen['flat accel'].la > 0.5);
assert.ok(seen['accel-only'].spd > 8);
assert.ok(seen['accel-only braking'].spd < seen['accel-only'].spd && seen['accel-only braking'].la < 0);
assert.deepEqual(errors, []);
