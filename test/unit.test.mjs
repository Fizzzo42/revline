import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as E from "../public/js/engine.js";
import * as S from "../public/js/sensors.js";
import { computeAudioParams } from "../public/js/audio.js";

test("presets are well formed", () => {
  assert.equal(E.PRESETS.length, 10);
  assert.equal(new Set(E.PRESETS.map((p) => p.id)).size, E.PRESETS.length);
  for (const p of E.PRESETS) {
    assert.ok(p.name && p.tag, p.id);
    assert.ok(p.idle > 0 && p.idle < p.redline && p.redline <= p.limiter, p.id);
    if (!p.singleSpeed) for (let i = 1; i < p.gears.length; i++) assert.ok(p.gears[i] < p.gears[i - 1], p.id + " gear order");
  }
  assert.equal(E.presetById("nope"), E.PRESETS[0]);
});

test("every mode has recommendations and matches the HTML", () => {
  const html = fs.readFileSync("public/index.html", "utf8");
  assert.deepEqual([...html.matchAll(/data-mode="([^"]+)"/g)].map((m) => m[1]), E.DRIVE_MODES);
  for (const m of E.DRIVE_MODES) assert.ok(E.PRESETS.some((p) => E.isRecommended(p, m)), m);
});

test("gear maths round-trips and sport shifts later", () => {
  for (const p of E.PRESETS) {
    assert.ok(Math.abs(E.gearedRpm(p, 1, E.speedAtRpm(p, 1, 3000)) - 3000) < 1e-6);
    assert.ok(E.upshiftSpeed(p, "comfort", 1, 1) >= E.upshiftSpeed(p, "comfort", 1, 0.2));
    assert.ok(E.upshiftSpeed(p, "sport", 1, 1) >= E.upshiftSpeed(p, "comfort", 1, 1));
  }
});

test("every preset accelerates through gears and slows back down", () => {
  for (const p of E.PRESETS) for (const mode of ["comfort", "sport"]) {
    const d = new E.Drivetrain(p, mode);
    let v = 0, top = 1;
    for (let i = 0; i < 60 * 40; i++) {
      v = E.demoStep(v, 1, 0, 1 / 60, p); d.update(1 / 60, v, 1, true);
      top = Math.max(top, d.gear);
      assert.ok(Number.isFinite(d.rpm) && d.rpm <= p.limiter * 1.1, p.id + " rpm " + d.rpm);
    }
    assert.ok(p.singleSpeed ? top === 1 : top > 1, p.id + " upshifts");
    for (let i = 0; i < 60 * 30; i++) { v = E.demoStep(v, 0, 1, 1 / 60, p); d.update(1 / 60, v, 0, true); }
    assert.ok(v < 1 && d.gear === 1, p.id + " returns to first gear");
  }
});

test("slow-mode demo models stay in their speed ranges", () => {
  for (const [fn, lo, hi] of [[E.demoStepStroller, 3, 15], [E.demoStepBike, 20, 60], [E.demoStepSledge, 25, 80]]) {
    let v = 0;
    for (let i = 0; i < 60 * 15; i++) v = fn(v, 1, 0, 1 / 60);
    assert.ok(v > lo && v < hi, fn.name + " top " + v);
    for (let i = 0; i < 60 * 30; i++) v = fn(v, 0, 1, 1 / 60);
    assert.ok(v < 1, fn.name + " brakes");
  }
});

test("sensor helpers", () => {
  assert.equal(S.applyDeadzone(0.05, 0.1), 0);
  assert.ok(Math.abs(S.applyDeadzone(-0.3, 0.1) + 0.2) < 1e-9);
  assert.equal(S.computeCruiseLoad(0), 0);
  assert.ok(S.computeCruiseLoad(120) > S.computeCruiseLoad(30));
  for (const fn of [S.computeTargetLoad, S.computeStrollerLoad, S.computeSledgeLoad, S.computeBikeLoad]) {
    const up = fn(2, 5), down = fn(-2, 5);
    assert.ok(up > down && up <= 1 && down >= 0, fn.name);
  }
});

test("audio parameters are finite for every preset", () => {
  for (const p of E.PRESETS) for (const load of [0, 0.5, 1]) {
    const a = computeAudioParams(p, p.redline * 0.6, load, 1 - load, true);
    for (const [k, v] of Object.entries(a)) if (typeof v === "number") assert.ok(Number.isFinite(v), p.id + "." + k);
  }
});

test("service worker caches every shipped file and ids used in main.js exist", () => {
  const sw = fs.readFileSync("public/sw.js", "utf8");
  const files = fs.readdirSync("public", { recursive: true }).filter((f) => fs.statSync("public/" + f).isFile() && f !== "sw.js");
  for (const f of files) assert.ok(sw.includes("'" + f + "'"), "sw.js misses " + f);
  const html = fs.readFileSync("public/index.html", "utf8");
  for (const m of fs.readFileSync("public/js/main.js", "utf8").matchAll(/\$\('([^']+)'\)/g)) assert.ok(html.includes('id="' + m[1] + '"'), m[1]);
  assert.ok(JSON.parse(fs.readFileSync("public/manifest.webmanifest", "utf8")).name);
});
