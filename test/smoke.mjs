import assert from "node:assert/strict";
import { launch, openPage, until } from "./harness.mjs";
import { PRESETS, DRIVE_MODES, isRecommended } from "../public/js/engine.js";
const url = process.argv[2];
const browser = await launch();
for (const kind of ["desktop", "mobile"]) {
  const t = await openPage(browser, kind);
  const { page } = t;
  const st = () => page.evaluate(() => { const s = window.__revline.state; return { ...s, preset: s.preset.id, gear: window.__revline.drive.gear }; });
  await page.goto(url);
  await until(() => page.evaluate(() => !!window.__revline), "app boot");
  assert.match(await page.title(), /Revline/);
  assert.equal(await page.locator("#preset option").count(), PRESETS.length);
  assert.equal(await page.locator("#soundGrid .sound-tile").count(), PRESETS.length);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "no horizontal overflow");
  for (const m of DRIVE_MODES) {
    await page.click('#modeSeg [data-mode="' + m + '"]');
    assert.equal((await st()).mode, m);
    const rec = await page.locator("#soundGrid .recommended").evaluateAll((els) => els.map((e) => e.dataset.preset));
    assert.deepEqual(rec.sort(), PRESETS.filter((p) => isRecommended(p, m)).map((p) => p.id).sort());
    assert.equal(await page.locator("#soundGrid .sound-tile:disabled").count(), 0);
  }
  for (const s of ["gps", "accel", "auto", "demo"]) {
    await page.click('#sensorSeg [data-sensor="' + s + '"]');
    assert.equal((await st()).sensor, s);
  }
  await page.click('#modeSeg [data-mode="comfort"]');
  await page.click('#soundGrid [data-preset="v12"]');
  assert.equal(await page.inputValue("#preset"), "v12");
  await page.click("#units");
  assert.equal(await page.textContent("#units"), "mph");
  await page.locator("#volume").fill("40");
  await page.reload();
  await until(() => page.evaluate(() => !!window.__revline), "reload");
  const s = await st();
  assert.deepEqual([s.preset, s.units, s.volume, s.sensor], ["v12", "mph", 0.4, "demo"]);
  await page.click("#ignition");
  await until(async () => (await st()).running, "engine start");
  await page.keyboard.down("ArrowUp");
  await until(async () => (await st()).speed > 15, "acceleration");
  await page.keyboard.up("ArrowUp");
  await page.keyboard.down("ArrowDown");
  await until(async () => (await st()).speed < 3, "braking", 20000);
  await page.keyboard.up("ArrowDown");
  await page.click("#ignition");
  await until(async () => !(await st()).running, "engine stop");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await until(() => page.evaluate(() => !!navigator.serviceWorker.controller), "service worker control");
  t.assertClean();
  await t.context.setOffline(true);
  await page.reload();
  await until(() => page.evaluate(() => !!window.__revline), "offline boot");
  await t.close();
}
await browser.close();
