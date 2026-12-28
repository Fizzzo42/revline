import { chromium } from '/workspace/coolsolutions-design/node_modules/playwright-core/index.mjs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.goto('http://localhost:8765/');
console.log(await page.evaluate(async () => { try { return 'rp=' + await DeviceMotionEvent.requestPermission(); } catch (e) { return 'throw ' + e.name + ' ' + e.message; } }));
await page.evaluate(() => window.__revline.sensors.enableMotion());
console.log('after enable', await page.evaluate(() => window.__revline.sensors.motion.state));
await browser.close();
