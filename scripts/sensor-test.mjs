import { chromium } from 'playwright';

// Node checks of the drivetrain
const eng = await import('../public/js/engine.js');
const sen = await import('../public/js/sensors.js');
let fails = 0;
const check = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok', m); };
check(eng.PRESETS.length === 10, '10 presets');
const d = new eng.Drivetrain(eng.presetById('muscle-v8'), 'sport');
let speed = 0; const gears = [];
for (let i = 0; i < 60 * 30; i++) { speed = eng.demoStep(speed, 1, 0, 1 / 60, d.preset); d.update(1 / 60, speed, 1, true); if (gears[gears.length - 1] !== d.gear) gears.push(d.gear); }
check(gears.join(',') === '1,2,3,4', 'sport full throttle climbs gears in order: ' + gears.join(','));
check(speed > 120, 'demo car reaches speed ' + Math.round(speed));
const hav = sen.haversine({ lat: 47.3769, lon: 8.5417 }, { lat: 47.3779, lon: 8.5417 });
check(Math.abs(hav - 111) < 3, 'haversine ~111 m per 0.001 deg lat: ' + hav.toFixed(1));

// Browser: GPS + motion simulation
const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, geolocation: { latitude: 47.3769, longitude: 8.5417, accuracy: 5 }, permissions: ['geolocation'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto((process.env.REVLINE_URL || 'http://localhost:8765/'), { waitUntil: 'load' });
await page.click('#ignition');
await page.waitForTimeout(2000);
let lat = 47.3769; let v = 0;
const log = [];
for (let i = 0; i < 25; i++) {
  v = Math.min(30, v + 1.5); // m/s, accelerating
  lat += (v / 111320);
  await ctx.setGeolocation({ latitude: lat, longitude: 8.5417, accuracy: 5 });
  await page.waitForTimeout(1000);
  // inject motion: forward accel along -z? upright: gravity y
  await page.evaluate(() => {
    const ev = new DeviceMotionEvent('devicemotion', {});
    Object.defineProperty(ev, 'accelerationIncludingGravity', { value: { x: 0, y: 9.8, z: -1.5 } });
    Object.defineProperty(ev, 'acceleration', { value: { x: 0, y: 0, z: -1.5 } });
    window.dispatchEvent(ev);
  });
  log.push(await page.evaluate(() => ({ spd: Math.round(window.__revline.state.speed), gps: Math.round(window.__revline.sensors.gpsSpeed), rpm: Math.round(window.__revline.drive.rpm), gear: window.__revline.drive.gear, src: window.__revline.state.source, thr: +window.__revline.state.throttle.toFixed(2), motion: window.__revline.sensors.motion.state, gpsState: window.__revline.sensors.gps.state })));
}
console.log(JSON.stringify(log, null, 0));
const last = log[log.length - 1];
check(last.gpsState === 'locked' && last.spd > 60 && last.spd < 140, 'GPS speed is tracked: ' + JSON.stringify(last));
check(last.gear > 1, 'GPS drive shifts up');
console.log('pills', await page.evaluate(() => [document.getElementById('pillGps').textContent, document.getElementById('pillMotion').textContent, document.getElementById('pillSource').textContent].join(' | ')));
await page.click('#calibrate');
console.log('calibrated', await page.evaluate(() => JSON.stringify(window.__revline.sensors.calibGravity)));

// accel only
await page.click('#sensorSeg button[data-sensor="accel"]');
for (let i = 0; i < 8; i++) {
  await page.evaluate(() => {
    const ev = new DeviceMotionEvent('devicemotion', {});
    Object.defineProperty(ev, 'acceleration', { value: { x: 0, y: 0, z: -2.5 } });
    Object.defineProperty(ev, 'accelerationIncludingGravity', { value: { x: 0, y: 9.8, z: -2.5 } });
    window.dispatchEvent(ev);
  });
  await page.waitForTimeout(200);
}
console.log('accel mode', await page.evaluate(() => JSON.stringify({ src: window.__revline.state.source, spd: +window.__revline.state.speed.toFixed(1), accelSpeed: +window.__revline.sensors.accelSpeed.toFixed(1), thr: +window.__revline.state.throttle.toFixed(2), g: window.__revline.sensors.gForce.toFixed(2) })));
await page.screenshot({ path: './test-output/shot-gps.png' });
const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return r ? (r.active ? 'active' : 'registered') : 'none'; });
console.log('sw', sw);
check(sw === 'active', 'service worker active');
console.log('errors', JSON.stringify(errors), 'fails', fails);
await browser.close();
if (fails || errors.length) process.exit(1);
