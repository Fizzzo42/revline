// Bike mode + recommended sound highlights check, mobile 390x844 (touch) and desktop 1440x900.
// Usage: node scripts/bike-visual.mjs [url] [mobile|desktop]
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
const modeBtn = (m) => '#modeSeg button[data-mode="' + m + '"]';
const st = () => page.evaluate(() => { const r = window.__revline; return { mode: r.state.mode, driveMode: r.drive.mode, sport: r.audio.sport, stroller: r.sensors.stroller, sledge: r.sensors.sledge, bike: r.sensors.bike, preset: r.state.preset.id, speed: +r.state.speed.toFixed(1), rpm: Math.round(r.drive.rpm), gear: r.drive.gear, label: document.getElementById('modeLabel').textContent, stored: localStorage.getItem('revline.mode') }; });
const recs = () => page.evaluate(() => ({
  tiles: document.querySelectorAll('.sound-tile').length,
  disabled: [...document.querySelectorAll('.sound-tile')].filter((b) => b.disabled || b.hidden || getComputedStyle(b).display === 'none').length,
  rec: [...document.querySelectorAll('.sound-tile.recommended')].map((b) => b.dataset.preset),
  badgesVisible: [...document.querySelectorAll('.sound-tile.recommended .rec-badge')].every((b) => getComputedStyle(b).display !== 'none' && b.textContent.includes('Recommended')),
  otherBadges: [...document.querySelectorAll('.sound-tile:not(.recommended) .rec-badge')].filter((b) => getComputedStyle(b).display !== 'none').length,
  note: document.getElementById('recModeName').textContent,
  options: [...document.querySelectorAll('#preset option')].filter((o) => o.textContent.includes('Recommended')).map((o) => o.value),
  optionCount: document.querySelectorAll('#preset option').length,
}));

// Mode selector layout
const fit = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('#modeSeg button')].map((b) => { const r = b.getBoundingClientRect(); return { mode: b.dataset.mode, text: b.textContent.trim(), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), scroll: b.scrollWidth, client: b.clientWidth }; });
  return { btns, vw: innerWidth, docW: document.documentElement.scrollWidth };
});
assert.deepEqual(fit.btns.map((b) => b.mode), ['comfort', 'sport', 'kinderwagen', 'sledge', 'bike'], 'five drive modes in order');
assert.ok(fit.btns[4].text.includes('🚲') && fit.btns[4].text.includes('Bike'), 'Bike button labelled 🚲 Bike');
assert.ok(fit.btns.every((b) => b.scroll <= b.client + 1), 'labels not clipped: ' + JSON.stringify(fit.btns));
assert.ok(fit.docW <= fit.vw, 'no horizontal overflow');
assert.ok(fit.btns.every((b) => b.left >= 0 && b.right <= fit.vw), 'all mode buttons inside viewport');
const rowTops = [...new Set(fit.btns.map((b) => b.top))];
if (mobile) {
  assert.equal(rowTops.length, 2, 'mobile: 3 + 2 grid');
  assert.ok(fit.btns.every((b) => b.h >= 44), 'mobile: tap targets at least 44 px tall');
  const r1 = fit.btns.filter((b) => b.top === rowTops[0]), r2 = fit.btns.filter((b) => b.top === rowTops[1]);
  assert.equal(r1.length, 3); assert.equal(r2.length, 2);
  assert.ok(Math.abs(r2[0].w - r2[1].w) <= 1 && Math.abs(r1[0].w - r1[2].w) <= 1, 'mobile: balanced button widths');
} else {
  assert.equal(rowTops.length, 1, 'desktop: one row');
}

// Recommendations per mode update live
const expected = {
  comfort: ['muscle-v8', 'flat-six', 'v12'],
  sport: ['v10', 'rally-i4', 'rotary'],
  kinderwagen: ['mofa', 'tractor', 'steam'],
  sledge: ['muscle-v8', 'v10', 'rally-i4'],
  bike: ['rally-i4', 'mofa', 'steam'],
};
const recByMode = {};
for (const m of Object.keys(expected)) {
  await press(modeBtn(m));
  await page.waitForTimeout(150);
  const r = await recs();
  recByMode[m] = r.rec;
  assert.deepEqual([...r.rec].sort(), [...expected[m]].sort(), m + ': recommended tiles ' + r.rec);
  assert.deepEqual([...r.options].sort(), [...expected[m]].sort(), m + ': recommended marks in the Engine dropdown');
  assert.ok(r.badgesVisible, m + ': Recommended badges visible');
  assert.equal(r.otherBadges, 0, m + ': no badge on non-recommended tiles');
  assert.equal(r.tiles, 10, 'all 10 sounds listed');
  assert.equal(r.disabled, 0, 'no sound disabled or hidden');
  assert.equal(r.optionCount, 10, 'all 10 sounds in dropdown');
}

// Bike mode behaviour
await press('[data-sensor="demo"]');
await press(modeBtn('bike'));
await page.waitForTimeout(200);
let s = await st();
assert.equal(s.mode, 'bike', 'bike selected');
assert.equal(s.driveMode, 'sport', 'bike uses sport shift logic');
assert.equal(s.bike, true); assert.equal(s.sledge, false); assert.equal(s.stroller, false);
assert.ok(s.label.includes('BIKE'), 'label shows BIKE: ' + s.label);

// Every sound, including a non-recommended one, is selectable in Bike mode via the tile
await press('.sound-tile[data-preset="v12"]');
await page.waitForTimeout(200);
s = await st();
assert.equal(s.preset, 'v12', 'non-recommended sound selectable in Bike mode');
const selTile = await page.evaluate(() => [...document.querySelectorAll('.sound-tile.selected')].map((b) => b.dataset.preset));
assert.deepEqual(selTile, ['v12']);
await page.selectOption('#preset', 'muscle-v8');
await page.waitForTimeout(200);
assert.equal((await st()).preset, 'muscle-v8', 'dropdown still selects sounds');
assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.sound-tile.selected')].map((b) => b.dataset.preset)), ['muscle-v8'], 'tile selection follows dropdown');

await press('#ignition');
await page.waitForFunction(() => window.__revline.state.running, null, { timeout: 8000 });
await page.waitForTimeout(800);
await page.locator('#pedal').scrollIntoViewIfNeeded();
const pb = await page.locator('#pedal').boundingBox();
const px = pb.x + pb.width / 2, py = pb.y + pb.height / 2;
await page.mouse.move(px, py); await page.mouse.down();
const gears = new Set(); let maxSpeed = 0; const trace = [];
for (let i = 0; i < 60; i++) { await page.waitForTimeout(250); const x = await st(); gears.add(x.gear); maxSpeed = Math.max(maxSpeed, x.speed); if (i % 4 === 3) trace.push(x.speed + '/g' + x.gear + '/' + x.rpm); }
await page.mouse.up();
assert.ok(maxSpeed > 30 && maxSpeed < 37, 'bike demo top speed ~35 km/h: ' + maxSpeed);
assert.ok(gears.size >= 3, 'bike shifts through several gears: ' + [...gears]);

// Screenshot: scroll so the mode selector and the sound tiles are both visible
fs.mkdirSync('/workspace/revline/screenshots', { recursive: true });
await page.evaluate(() => {
  const seg = document.getElementById('modeSeg').getBoundingClientRect();
  window.scrollTo(0, window.scrollY + seg.top - (innerWidth < 600 ? 250 : 120));
});
await page.waitForTimeout(300);
s = await st();
const shot = mobile ? '/workspace/revline/screenshots/bike-mobile.png' : '/workspace/revline/screenshots/bike-desktop.png';
await page.screenshot({ path: shot });
const vis = await page.evaluate(() => {
  const inView = (el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; };
  return { bikeBtn: inView(document.querySelector('#modeSeg button[data-mode="bike"]')), bikeActive: document.querySelector('#modeSeg button[data-mode="bike"]').classList.contains('active'), recTiles: [...document.querySelectorAll('.sound-tile.recommended')].filter(inView).map((b) => b.dataset.preset) };
});
assert.ok(vis.bikeBtn && vis.bikeActive, 'Bike button visible and active in screenshot');
assert.equal(vis.recTiles.length, 3, 'all 3 recommended tiles visible in screenshot: ' + vis.recTiles);

// persistence across reload
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(500);
const re = await st();
assert.equal(re.mode, 'bike', 'bike persisted'); assert.equal(re.bike, true);
assert.deepEqual((await recs()).rec.sort(), [...expected.bike].sort(), 'recommendations restored for persisted Bike mode');

// other modes still fine after bike
await press(modeBtn('sledge')); await page.waitForTimeout(200);
const sl = await st(); assert.equal(sl.driveMode, 'sport'); assert.equal(sl.sledge, true); assert.equal(sl.bike, false);
await press(modeBtn('comfort')); await page.waitForTimeout(200);
const back = await st(); assert.equal(back.mode, 'comfort'); assert.equal(back.bike, false); assert.equal(back.driveMode, 'comfort');

console.log(JSON.stringify({ view, url, fit, recByMode, bike: { maxSpeed: +maxSpeed.toFixed(1), gears: [...gears].join(''), trace, label: s.label }, vis, reloaded: re.mode, shot, errors }, null, 1));
assert.equal(errors.length, 0, 'zero errors: ' + errors.join(' | '));
console.log('BIKE CHECK PASSED (' + view + ')');
await browser.close();
