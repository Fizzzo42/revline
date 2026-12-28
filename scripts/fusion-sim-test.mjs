// Automated physics & sensor-fusion simulation suite for Revline.
import assert from 'node:assert/strict';
import { Sensors } from '../public/js/sensors.js';
import { Drivetrain, presetById, demoStep } from '../public/js/engine.js';
import { computeAudioParams } from '../public/js/audio.js';

const v8 = presetById('muscle-v8');

/** Helper: run a simulated timeline at 60 Hz motion & 1 Hz GPS. */
function runScenario({ mode = 'auto', durationSec, gpsFn, motionFn, setupFn }) {
  const s = new Sensors();
  const d = new Drivetrain(v8, 'comfort');
  let tMs = 1_000_000;
  let lat = 47.3769;
  const dt = 1 / 60;
  const trace = [];
  if (setupFn) setupFn(s, tMs);

  let nextGpsMs = tMs;
  const steps = Math.round(durationSec / dt);
  for (let i = 0; i <= steps; i++) {
    const tSec = i * dt;
    const now = tMs + Math.round(tSec * 1000);

    if (gpsFn && now >= nextGpsMs) {
      const g = gpsFn(tSec);
      if (g !== null) {
        lat += (g.speedMs * 1.0) / 111320;
        s.handlePosition({
          timestamp: now,
          coords: {
            latitude: lat,
            longitude: 8.5417,
            speed: g.doppler === false ? null : g.speedMs,
            accuracy: g.accuracy ?? 5,
          },
        }, now);
      }
      nextGpsMs += 1000;
    }

    if (motionFn) {
      const m = motionFn(tSec);
      if (m) s.handleMotion(m, now);
    }

    const res = s.step(dt, mode, now);
    const rpm = d.update(dt, res.speedKmh, res.load, true);
    const ap = computeAudioParams(v8, rpm, res.load);
    trace.push({ t: tSec, ...res, rpm, level: ap.level, cutoff: ap.cutoff, bias: s.bias, aligned: s.motion.aligned });
  }
  return { s, d, trace };
}

const at = (trace, tSec) => trace.reduce((best, p) => Math.abs(p.t - tSec) < Math.abs(best.t - tSec) ? p : best);

// 1. Idle (0-2s) -> Hard accel 0..80 km/h (2-9s, ~3.17 m/s^2) -> Instant lift-off to steady 80 km/h cruise (9-15s)
{
  const speedAt = (t) => {
    if (t < 2) return 0;
    if (t < 9) return ((t - 2) / 7) * (80 / 3.6);
    return 80 / 3.6;
  };
  const accelAt = (t) => (t >= 2 && t < 9 ? (80 / 3.6) / 7 : 0);

  // Upright phone in dash mount: gravity +y, forward is -z
  const { trace } = runScenario({
    mode: 'auto',
    durationSec: 15,
    gpsFn: (t) => ({ speedMs: speedAt(t) }),
    motionFn: (t) => {
      const aFwd = accelAt(t);
      return {
        acceleration: { x: 0, y: 0, z: -aFwd },
        accelerationIncludingGravity: { x: 0, y: 9.81, z: -aFwd },
      };
    },
  });

  const idle = at(trace, 1.5);
  const hardAccel = at(trace, 6.0);
  const after250ms = at(trace, 9.25);
  const after500ms = at(trace, 9.5);
  const cruise = at(trace, 13.0);

  console.log('1) Idle->Accel->Cruise:', {
    idleLoad: +idle.load.toFixed(3),
    accelLoad: +hardAccel.load.toFixed(3),
    accelLevel: +hardAccel.level.toFixed(3),
    load250ms: +after250ms.load.toFixed(3),
    level250ms: +after250ms.level.toFixed(3),
    load500ms: +after500ms.load.toFixed(3),
    cruiseLoad: +cruise.load.toFixed(3),
    cruiseLevel: +cruise.level.toFixed(3),
    cruiseSpeed: +cruise.speedKmh.toFixed(1),
  });

  assert.ok(idle.load < 0.02, 'idle load near 0');
  assert.ok(hardAccel.load > 0.75, 'hard accel load high: ' + hardAccel.load);
  assert.ok(hardAccel.level > 0.80, 'hard accel audio loud: ' + hardAccel.level);
  assert.ok(after250ms.load < 0.35, 'load drops sharply within 250ms of lift-off: ' + after250ms.load);
  assert.ok(after250ms.level < hardAccel.level * 0.65, 'audio level drops sharply within 250ms');
  assert.ok(after500ms.load < 0.16, 'load settled near cruise within 500ms: ' + after500ms.load);
  assert.ok(cruise.load < 0.12, 'steady 80 km/h cruise load stays low: ' + cruise.load);
  assert.ok(cruise.level < 0.38, 'steady 80 km/h cruise audio stays calm: ' + cruise.level);
  assert.ok(Math.abs(cruise.speedKmh - 80) < 2.0, 'fused speed anchored accurately to 80 km/h: ' + cruise.speedKmh);
}

// 2. Regen braking / hard braking right after acceleration (must NOT flip axis or rev loud!)
{
  const speedAt = (t) => {
    if (t < 1) return 0;
    if (t < 6) return ((t - 1) / 5) * (72 / 3.6); // +4 m/s^2
    if (t < 11) return Math.max(0, (72 / 3.6) - ((t - 6) / 5) * (72 / 3.6)); // -4 m/s^2 regen/brake
    return 0;
  };
  const accelAt = (t) => {
    if (t >= 1 && t < 6) return 4.0;
    if (t >= 6 && t < 11) return -4.0;
    return 0;
  };
  const { trace } = runScenario({
    mode: 'auto',
    durationSec: 12,
    gpsFn: (t) => ({ speedMs: speedAt(t) }),
    motionFn: (t) => {
      const aFwd = accelAt(t);
      return {
        acceleration: { x: 0, y: 0, z: -aFwd },
        accelerationIncludingGravity: { x: 0, y: 9.81, z: -aFwd },
      };
    },
  });

  const braking = at(trace, 7.5);
  const lateBrake = at(trace, 9.5);
  console.log('2) Regen/Hard Braking:', {
    aLong: +braking.longAccel.toFixed(2),
    load: +braking.load.toFixed(3),
    level: +braking.level.toFixed(3),
    lateLoad: +lateBrake.load.toFixed(3),
    aligned: braking.aligned,
  });
  assert.ok(braking.longAccel < -2.5, 'negative longitudinal accel during braking: ' + braking.longAccel);
  assert.ok(braking.load < 0.02, 'zero load during braking: ' + braking.load);
  assert.ok(lateBrake.load < 0.02, 'zero load throughout braking (no false axis flip!): ' + lateBrake.load);
}

// 3. Road slope / phone tilt DC bias (+0.85 m/s^2 constant bias while cruising at steady 70 km/h)
{
  const v = 70 / 3.6;
  const { trace } = runScenario({
    mode: 'auto',
    durationSec: 12,
    gpsFn: () => ({ speedMs: v }),
    motionFn: () => ({
      // Simulated +0.85 m/s^2 residual DC offset in forward (-z) direction
      acceleration: { x: 0, y: 0, z: -0.85 },
      accelerationIncludingGravity: { x: 0, y: 9.77, z: -0.85 },
    }),
  });
  const late = at(trace, 10.0);
  console.log('3) Slope/Tilt DC Bias:', {
    biasLearned: +late.bias.toFixed(2),
    longAccel: +late.longAccel.toFixed(2),
    load: +late.load.toFixed(3),
    speedKmh: +late.speedKmh.toFixed(1),
  });
  assert.ok(late.bias > 0.72, 'adaptive bias absorbs persistent +0.85 m/s^2 DC offset: ' + late.bias);
  assert.ok(Math.abs(late.longAccel) < 0.08, 'longAccel zeroed after bias adaptation: ' + late.longAccel);
  assert.ok(late.load < 0.12, 'throttle does not stay stuck under DC bias: ' + late.load);
  assert.ok(Math.abs(late.speedKmh - 70) < 1.5, 'speed does not run away under DC bias: ' + late.speedKmh);
}

// 4. Cornering lateral G (4.5 m/s^2 on x) + vertical road bumps (±5.5 m/s^2 on y)
{
  const v = 60 / 3.6;
  const { trace } = runScenario({
    mode: 'auto',
    durationSec: 6,
    gpsFn: () => ({ speedMs: v }),
    motionFn: (t) => ({
      acceleration: { x: 4.5, y: Math.sin(t * 25) * 5.5, z: 0 },
      accelerationIncludingGravity: { x: 4.5, y: 9.81 + Math.sin(t * 25) * 5.5, z: 0 },
    }),
  });
  const maxLoad = Math.max(...trace.slice(120).map((p) => p.load));
  const maxAbsA = Math.max(...trace.slice(120).map((p) => Math.abs(p.longAccel)));
  console.log('4) Cornering + Bumps:', { maxLoad: +maxLoad.toFixed(3), maxAbsA: +maxAbsA.toFixed(3) });
  assert.ok(maxAbsA < 0.05, 'lateral G and vertical bumps rejected completely: ' + maxAbsA);
  assert.ok(maxLoad < 0.10, 'no false throttle spikes from cornering/bumps: ' + maxLoad);
}

// 5. GPS-only mode (Tesla browser) & Demo pedal mode & Angled/Yawed phone auto-alignment
{
  const speedAt = (t) => (t < 1 ? 0 : t < 6 ? ((t - 1) / 5) * (90 / 3.6) : 90 / 3.6);
  const { trace: gpsTrace } = runScenario({
    mode: 'gps',
    durationSec: 12,
    gpsFn: (t) => ({ speedMs: speedAt(t) }),
    motionFn: null,
  });
  const gpsAccel = at(gpsTrace, 4.0);
  const gpsCruise = at(gpsTrace, 9.0);
  console.log('5a) GPS-only (Tesla):', {
    accelLoad: +gpsAccel.load.toFixed(3),
    cruiseLoad: +gpsCruise.load.toFixed(3),
    cruiseSpeed: +gpsCruise.speedKmh.toFixed(1),
  });
  assert.ok(gpsAccel.load > 0.70, 'GPS-only builds strong load during acceleration: ' + gpsAccel.load);
  assert.ok(gpsCruise.load < 0.15, 'GPS-only settles to calm cruise after lift-off: ' + gpsCruise.load);

  // Phone mounted sideways / 180 deg reversed on Tesla 55 deg wireless charger pad:
  // forward acceleration appears on +x instead of -z! GPS alignment should learn +x automatically.
  const { trace: yawTrace } = runScenario({
    mode: 'auto',
    durationSec: 12,
    gpsFn: (t) => ({ speedMs: speedAt(t) }),
    motionFn: (t) => {
      const aFwd = t >= 1 && t < 6 ? 5.0 : 0;
      const g55y = 9.81 * Math.sin(55 * Math.PI / 180);
      const g55z = 9.81 * Math.cos(55 * Math.PI / 180);
      return {
        acceleration: { x: aFwd, y: 0, z: 0 },
        accelerationIncludingGravity: { x: aFwd, y: g55y, z: g55z },
      };
    },
  });
  const alignedAccel = at(yawTrace, 5.2);
  const alignedCruise = at(yawTrace, 8.5);
  console.log('5b) Sideways phone auto-align:', {
    aligned: alignedAccel.aligned,
    accelLoad: +alignedAccel.load.toFixed(3),
    cruiseLoad: +alignedCruise.load.toFixed(3),
  });
  assert.ok(alignedAccel.aligned, 'auto-aligned to sideways forward axis from GPS');
  assert.ok(alignedAccel.load > 0.75, 'sideways phone produces accurate load once aligned: ' + alignedAccel.load);
  assert.ok(alignedCruise.load < 0.15, 'sideways phone drops cleanly on lift-off: ' + alignedCruise.load);

  // Demo pedal mode
  let spd = 0;
  for (let i = 0; i < 60 * 6; i++) spd = demoStep(spd, 1, 0, 1 / 60, v8);
  assert.ok(spd > 65, 'demo pedal accelerates cleanly: ' + spd);
}

console.log('ALL 5 SIMULATION SUITES PASSED');
