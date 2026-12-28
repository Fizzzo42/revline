import { chromium } from '/workspace/coolsolutions-design/node_modules/playwright-core/index.mjs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto('http://localhost:8765/');
await page.click('#modeSeg button[data-mode="sport"]');
await page.waitForTimeout(500);
console.log(await page.evaluate(() => JSON.stringify({ mode: window.__revline.state.mode, label: document.getElementById('modeLabel').textContent, drive: window.__revline.drive.mode })));
await page.screenshot({ path: '/workspace/revline/shot-sport.png' });
// portrait overflow
const p2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
await p2.goto('http://localhost:8765/');
await p2.waitForTimeout(500);
console.log(await p2.evaluate(() => JSON.stringify({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, wide: [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map(e => e.tagName + '#' + e.id + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().right)).slice(0, 10) })));
await browser.close();
