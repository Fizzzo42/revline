import { chromium } from '/workspace/coolsolutions-design/node_modules/playwright-core/index.mjs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ geolocation: { latitude: 47.3769, longitude: 8.5417, accuracy: 5 }, permissions: ['geolocation'] });
const page = await ctx.newPage();
await page.goto('http://localhost:8765/');
await page.evaluate(() => {
  const orig = DeviceMotionEvent.requestPermission.bind(DeviceMotionEvent);
  DeviceMotionEvent.requestPermission = async (...a) => { try { const r = await orig(...a); console.log('rp result', r); return r; } catch (e) { console.log('rp throw', e.name, e.message); throw e; } };
});
page.on('console', (m) => console.log('console:', m.text()));
await page.click('#ignition');
await page.waitForTimeout(1500);
console.log('state', await page.evaluate(() => window.__revline.sensors.motion.state));
await browser.close();
