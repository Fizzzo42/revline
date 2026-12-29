import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.goto((process.env.REVLINE_URL || 'http://localhost:8765/'));
console.log(await page.evaluate(async () => { try { return 'rp=' + await DeviceMotionEvent.requestPermission(); } catch (e) { return 'throw ' + e.name + ' ' + e.message; } }));
await page.evaluate(() => window.__revline.sensors.enableMotion());
console.log('after enable', await page.evaluate(() => window.__revline.sensors.motion.state));
await browser.close();
