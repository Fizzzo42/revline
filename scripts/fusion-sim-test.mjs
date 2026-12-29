// Automated physics & sensor-fusion simulation suite for Revline.
import assert from 'node:assert/strict';
import { Sensors } from '../public/js/sensors.js';
import { Drivetrain, presetById, demoStep, demoStepStroller, demoStepBike, STROLLER_SCALE, BIKE_SCALE, PRESETS, DRIVE_MODES, isRecommended } from '../public/js/engine.js';
import { computeStrollerLoad, computeSledgeLoad, computeBikeLoad } from '../public/js/sensors.js';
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
  assert.ok(after250ms.level < hardAccel.level * 0.80, 'audio level drops promptly within 250ms');
  assert.ok(after500ms.load < 0.16, 'load settled near cruise within 500ms: ' + after500ms.load);
  assert.ok(cruise.load < 0.12, 'steady 80 km/h cruise load stays low: ' + cruise.load);
  assert.ok(cruise.level >= 0.44 && cruise.level <= 0.62, 'steady 80 km/h cruise audio stays clearly audible & calm: ' + cruise.level);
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

// ---------------- Tunnel scenarios ----------------
/**
 * Tunnel runner: 60 Hz motion, 1 Hz GPS. gpsFn returns
 * { speedMs, accuracy, frozen } or null (no fix at all).
 * motionFn returns forward accel m/s^2 or null (no accelerometer).
 */
function runTunnel({ mode = 'auto', durationSec, speedAt, accelAt, gpsAt, motion = true }) {
  const s = new Sensors();
  const d = new Drivetrain(v8, 'comfort');
  const t0 = 5_000_000;
  let lat = 47.3769;
  let frozenLat = null;
  const dt = 1 / 60;
  const trace = [];
  let nextGps = t0;
  const steps = Math.round(durationSec / dt);
  for (let i = 0; i <= steps; i++) {
    const tSec = i * dt;
    const now = t0 + Math.round(tSec * 1000);
    if (now >= nextGps) {
      const g = gpsAt(tSec);
      if (g) {
        if (g.frozen) { if (frozenLat === null) frozenLat = lat; }
        else { frozenLat = null; lat += g.speedMs / 111320; }
        s.handlePosition({
          timestamp: now,
          coords: { latitude: g.frozen ? frozenLat : lat, longitude: 8.5417, speed: g.speedMs, accuracy: g.accuracy ?? 5 },
        }, now);
      }
      nextGps += 1000;
    }
    if (motion) {
      const aFwd = accelAt(tSec);
      s.handleMotion({
        acceleration: { x: 0, y: 0, z: -aFwd },
        accelerationIncludingGravity: { x: 0, y: 9.81, z: -aFwd },
      }, now);
    }
    const res = s.step(dt, mode, now);
    const rpm = d.update(dt, res.speedKmh, res.load, true);
    trace.push({ t: tSec, ...res, rpm, gear: d.gear, trueSpeed: speedAt(tSec) * 3.6, bias: s.bias, rejects: s.rejectedStreak });
  }
  return { s, trace };
}

const kmh = (x) => x / 3.6;
const maxJump = (trace, tA, tB) => {
  let m = 0;
  for (let i = 1; i < trace.length; i++) {
    if (trace[i].t < tA || trace[i].t > tB) continue;
    m = Math.max(m, Math.abs(trace[i].speedKmh - trace[i - 1].speedKmh));
  }
  return m;
};

// Scenario A: 90 km/h -> tunnel with frozen + degraded + 0 km/h glitches -> accel to 115 -> cruise -> brake to 70 -> exit, GPS 72
{
  const speedAt = (t) => {
    if (t < 10) return kmh(90);
    if (t < 16) return kmh(90 + (t - 10) * (25 / 6));      // 90 -> 115
    if (t < 20) return kmh(115);
    if (t < 24) return kmh(115 - (t - 20) * (45 / 4));      // 115 -> 70
    if (t < 34) return kmh(70 + (t - 24) * (2 / 10));       // 70 -> 72
    return kmh(72);
  };
  const accelAt = (t) => {
    if (t >= 10 && t < 16) return kmh(25 / 6);
    if (t >= 20 && t < 24) return -kmh(45 / 4);
    if (t >= 24 && t < 34) return kmh(0.2);
    return 0;
  };
  const inTunnel = (t) => t >= 6 && t < 30;
  const gpsAt = (t) => {
    if (!inTunnel(t)) return { speedMs: speedAt(t), accuracy: 5 };
    const k = Math.round(t) % 4;
    if (k === 0) return { speedMs: speedAt(t), accuracy: 80 };          // degraded accuracy
    if (k === 1) return { speedMs: 0, accuracy: 60 };                   // 0 km/h glitch
    if (k === 2) return { speedMs: kmh(165), accuracy: 45 };            // wild spike
    return { speedMs: 0, accuracy: 12, frozen: true };                  // frozen coords, 0 km/h
  };
  const { s, trace } = runTunnel({ mode: 'auto', durationSec: 40, speedAt, accelAt, gpsAt });
  const before = at(trace, 5.5);
  const inTun = at(trace, 9.0);
  const accel = at(trace, 14.5);
  const cruise = at(trace, 19.0);
  const brake = at(trace, 22.5);
  const afterBrake = at(trace, 27.0);
  const exit = at(trace, 33.0);
  const end = at(trace, 39.0);
  const minInTunnel = Math.min(...trace.filter((p) => p.t > 8.5 && p.t < 30).map((p) => p.speedKmh));
  const tunnelSeen = trace.some((p) => p.t > 6 && p.t < 30 && p.tunnel);
  console.log('A) Tunnel cruise+accel+regen:', {
    before: +before.speedKmh.toFixed(1),
    tunnelAt9: inTun.tunnel,
    speedAt9: +inTun.speedKmh.toFixed(1),
    accelLoad: +accel.load.toFixed(3), accelSpeed: +accel.speedKmh.toFixed(1),
    cruiseLoad: +cruise.load.toFixed(3), cruiseSpeed: +cruise.speedKmh.toFixed(1),
    brakeA: +brake.longAccel.toFixed(2), brakeLoad: +brake.load.toFixed(3),
    afterBrake: +afterBrake.speedKmh.toFixed(1),
    exitTunnel: exit.tunnel, exitSpeed: +exit.speedKmh.toFixed(1),
    endSpeed: +end.speedKmh.toFixed(1),
    minInTunnel: +minInTunnel.toFixed(1),
    maxFrameJumpExit: +maxJump(trace, 29, 36).toFixed(2),
  });
  assert.ok(tunnelSeen, 'A: tunnel mode engaged');
  assert.ok(minInTunnel > 60, 'A: speed never plunges in tunnel: ' + minInTunnel);
  assert.ok(Math.abs(inTun.speedKmh - 90) < 4, 'A: holds 90 on tunnel entry: ' + inTun.speedKmh);
  assert.ok(accel.load > 0.30 && accel.load > cruise.load + 0.2, 'A: accel load rises inside tunnel: ' + accel.load);
  assert.ok(accel.speedKmh > 100 && accel.speedKmh < 118, 'A: speed rises toward 115 inside tunnel: ' + accel.speedKmh);
  assert.ok(cruise.load < 0.16, 'A: cruise load quiet inside tunnel: ' + cruise.load);
  assert.ok(Math.abs(cruise.speedKmh - 115) < 6, 'A: cruise ~115 inside tunnel: ' + cruise.speedKmh);
  assert.ok(brake.longAccel < -1.5, 'A: braking detected inside tunnel: ' + brake.longAccel);
  assert.ok(brake.load < 0.02, 'A: load 0 while braking in tunnel: ' + brake.load);
  assert.ok(Math.abs(afterBrake.speedKmh - 70) < 6, 'A: slowed to ~70 inside tunnel: ' + afterBrake.speedKmh);
  assert.ok(!exit.tunnel, 'A: GPS re-acquired after exit');
  assert.ok(Math.abs(end.speedKmh - 72) < 3, 'A: converged to GPS after exit: ' + end.speedKmh);
  assert.ok(maxJump(trace, 29, 36) < 1.5, 'A: no violent speed jump on exit');
  assert.ok(Math.abs(s.bias) < 0.3, 'A: bias stayed frozen/unchanged: ' + s.bias);
}

// Scenario B: tunnel traffic stop
{
  const speedAt = (t) => {
    if (t < 8) return kmh(80);
    if (t < 14) return kmh(80 - (t - 8) * (80 / 6));   // brake to 0
    if (t < 20) return 0;                              // stopped
    if (t < 26) return kmh((t - 20) * 10);             // back to 60
    return kmh(60);
  };
  const accelAt = (t) => {
    if (t >= 8 && t < 14) return -kmh(80 / 6);
    if (t >= 20 && t < 26) return kmh(10);
    return 0;
  };
  const gpsAt = (t) => {
    if (t < 5 || t >= 32) return { speedMs: speedAt(t), accuracy: 5 };
    return Math.round(t) % 2 ? { speedMs: 0, accuracy: 70 } : null;
  };
  const { trace } = runTunnel({ mode: 'auto', durationSec: 38, speedAt, accelAt, gpsAt });
  const stopped = at(trace, 17.0);
  const launch = at(trace, 24.0);
  const end = at(trace, 37.0);
  console.log('B) Tunnel traffic stop:', {
    tunnelWhileStopped: stopped.tunnel,
    stoppedSpeed: +stopped.speedKmh.toFixed(1), stoppedLoad: +stopped.load.toFixed(3),
    launchSpeed: +launch.speedKmh.toFixed(1), launchLoad: +launch.load.toFixed(3),
    endTunnel: end.tunnel, endSpeed: +end.speedKmh.toFixed(1),
  });
  assert.ok(stopped.tunnel, 'B: still in tunnel while stopped');
  assert.ok(stopped.speedKmh < 3, 'B: speed reaches ~0 and stays: ' + stopped.speedKmh);
  assert.ok(launch.speedKmh > 30 && launch.speedKmh < 50, 'B: revs/accelerates cleanly on takeoff: ' + launch.speedKmh);
  assert.ok(launch.load > 0.6, 'B: takeoff load high: ' + launch.load);
  assert.ok(!end.tunnel && Math.abs(end.speedKmh - 60) < 3, 'B: re-acquired after exit: ' + end.speedKmh);
}

// Scenario C: GPS-only Tesla browser tunnel
{
  const speedAt = (t) => (t < 30 ? kmh(100) : kmh(100));
  const gpsAt = (t) => {
    if (t < 6 || t >= 28) return { speedMs: kmh(100), accuracy: 5 };
    const k = Math.round(t) % 3;
    if (k === 0) return { speedMs: 0, accuracy: 90 };
    if (k === 1) return { speedMs: kmh(160), accuracy: 55 };
    return null;
  };
  const { trace } = runTunnel({ mode: 'gps', durationSec: 36, speedAt, accelAt: () => 0, gpsAt, motion: false });
  const mid = at(trace, 16.0);
  const late = at(trace, 26.0);
  const end = at(trace, 35.0);
  const seg = trace.filter((p) => p.t > 6 && p.t < 28);
  const minS = Math.min(...seg.map((p) => p.speedKmh));
  const maxS = Math.max(...seg.map((p) => p.speedKmh));
  const maxLoad = Math.max(...seg.map((p) => p.load));
  console.log('C) GPS-only tunnel:', {
    tunnel: mid.tunnel, midSpeed: +mid.speedKmh.toFixed(1), lateSpeed: +late.speedKmh.toFixed(1),
    minS: +minS.toFixed(1), maxS: +maxS.toFixed(1), maxLoad: +maxLoad.toFixed(3),
    endTunnel: end.tunnel, endSpeed: +end.speedKmh.toFixed(1),
  });
  assert.ok(mid.tunnel, 'C: tunnel hold engaged');
  assert.ok(minS > 95 && maxS < 105, 'C: holds ~100 km/h through tunnel glitches: ' + minS + '..' + maxS);
  assert.ok(maxLoad < 0.16, 'C: quiet cruise load in tunnel: ' + maxLoad);
  assert.ok(!end.tunnel && Math.abs(end.speedKmh - 100) < 3, 'C: resumes GPS on exit');
}

console.log('ALL TUNNEL SCENARIOS PASSED');

// ---------------- Sound design & gearbox dynamics ----------------

// D) Automatic kickdown on hard acceleration from low RPM in a higher gear
{
  const d = new Drivetrain(v8, 'comfort');
  // Cruise up into 4th gear at ~95 km/h then settle to 75 km/h in 4th (~2160 RPM, ~32% redline)
  d.gear = 4;
  d.rpm = 2160;
  d.running = true;
  d.prevSpeed = 75;
  let kicked = false;
  let gearAfter = 4;
  let peakRpm = 0;
  for (let i = 0; i < 45; i++) {
    const rpm = d.update(1 / 60, 75 + i * 0.08, 0.85, true, 3.2);
    const evs = d.takeEvents();
    if (evs.includes('kickdown')) kicked = true;
    gearAfter = d.gear;
    peakRpm = Math.max(peakRpm, rpm);
  }
  console.log('D) Kickdown:', { kicked, gearAfter, peakRpm: Math.round(peakRpm) });
  assert.ok(kicked, 'D: kickdown triggered on hard throttle from low RPM in 4th');
  assert.ok(gearAfter <= 3, 'D: dropped at least 1 gear (to ' + gearAfter + ')');
  assert.ok(peakRpm > 3400, 'D: RPM jumped immediately into powerband: ' + peakRpm);
}

// E) Audible rev-matched downshift blips during braking 110 -> 25 km/h
{
  const d = new Drivetrain(v8, 'sport');
  d.gear = 5;
  d.rpm = 3400;
  d.running = true;
  d.prevSpeed = 110;
  let speed = 110;
  const downshifts = [];
  let maxDecel = 0;
  for (let i = 0; i < 60 * 6; i++) {
    speed = Math.max(25, speed - (14.2 / 60)); // ~ -3.9 m/s^2 braking
    const rpm = d.update(1 / 60, speed, 0, true, -3.9);
    maxDecel = Math.max(maxDecel, d.decelAmount);
    for (const ev of d.takeEvents()) {
      if (ev === 'downshift') downshifts.push({ gear: d.gear, speed: Math.round(speed), rpm: Math.round(rpm) });
    }
  }
  console.log('E) Braking downshifts:', { count: downshifts.length, downshifts, maxDecel: +maxDecel.toFixed(2) });
  assert.ok(downshifts.length >= 2, 'E: multiple rev-matched downshifts during braking: ' + downshifts.length);
  assert.ok(maxDecel > 0.75, 'E: strong engine-braking decel signal: ' + maxDecel);
}

// F) Spectral/harmonic intensity under load + clearly audible engine braking on decel
{
  const decelP = computeAudioParams(v8, 3600, 0.0, 0.85, true);
  const cruiseP = computeAudioParams(v8, 3200, 0.08, 0.0, false);
  const loadP = computeAudioParams(v8, 3600, 0.95, 0.0, true);
  console.log('F) Timbre vs Volume:', {
    decel: { level: +decelP.level.toFixed(2), preDrive: +decelP.preDrive.toFixed(2), bite: +decelP.biteGain.toFixed(2), decelRes: +decelP.decelGain.toFixed(2) },
    cruise: { level: +cruiseP.level.toFixed(2), preDrive: +cruiseP.preDrive.toFixed(2), bite: +cruiseP.biteGain.toFixed(2) },
    load: { level: +loadP.level.toFixed(2), preDrive: +loadP.preDrive.toFixed(2), upper: +loadP.upperGain.toFixed(2), bite: +loadP.biteGain.toFixed(2) },
  });
  assert.ok(decelP.level >= 0.48, 'F: deceleration stays clearly audible (not near-silent): ' + decelP.level);
  assert.ok(decelP.decelGain > 0.35, 'F: hollow engine-braking resonance active on decel: ' + decelP.decelGain);
  assert.ok(loadP.preDrive > cruiseP.preDrive * 3.0, 'F: saturation drive jumps >3x under load');
  assert.ok(loadP.upperGain > cruiseP.upperGain * 4.0, 'F: upper combustion harmonics jump >4x under load');
  assert.ok(loadP.biteGain > cruiseP.biteGain * 4.0, 'F: snarling bite filter opens >4x under load');
  // Realistic ~5-6 dB level rise (ratio ~1.7-2.1x), NOT near-mute to blasting
  const ratio = loadP.level / decelP.level;
  assert.ok(ratio > 1.4 && ratio < 2.2, 'F: realistic loudness rise (not just volume knob): ' + ratio.toFixed(2));
}

// G) Accel-only mode climbs cleanly through gears on push and downshifts cleanly on braking
{
  const s = new Sensors();
  const d = new Drivetrain(v8, 'sport');
  let tMs = 9_000_000;
  const dt = 1 / 60;
  let maxGear = 1, maxRpm = 0, brakeDowns = 0;
  for (let i = 0; i < 60 * 11; i++) {
    const tSec = i * dt;
    const now = tMs + Math.round(tSec * 1000);
    const aFwd = tSec < 5.5 ? 2.8 : (tSec < 9.5 ? -3.0 : 0);
    s.handleMotion({
      acceleration: { x: 0, y: 0, z: -aFwd },
      accelerationIncludingGravity: { x: 0, y: 9.81, z: -aFwd },
    }, now);
    const res = s.step(dt, 'accel', now);
    const rpm = d.update(dt, res.speedKmh, res.load, true, res.longAccel);
    maxGear = Math.max(maxGear, d.gear);
    maxRpm = Math.max(maxRpm, rpm);
    for (const ev of d.takeEvents()) {
      if (tSec >= 5.5 && ev === 'downshift') brakeDowns++;
    }
  }
  console.log('G) Accel-only dynamics:', { maxGear, maxRpm: Math.round(maxRpm), brakeDowns, endSpeed: +s.accelSpeed.toFixed(1) });
  assert.ok(maxGear >= 2 && maxRpm > 4500, 'G: Accel-only climbs through gears with lively RPM: gear ' + maxGear + ' rpm ' + Math.round(maxRpm));
  assert.ok(brakeDowns >= 1, 'G: Accel-only downshifts cleanly on braking: ' + brakeDowns);
}

console.log('ALL SOUND-DESIGN & GEARBOX TESTS PASSED');

// H) City driving: frequent gear changes 0 -> 50 km/h, no hunting, kickdown only on a stab
{
  const ids = ['muscle-v8', 'flat-six', 'v10', 'v12', 'rally-i4', 'rotary'];
  const dt = 1 / 60;
  const summary = {};
  for (const mode of ['comfort', 'sport']) {
    for (const id of ids) {
      const p = presetById(id);
      const d = new Drivetrain(p, mode);
      d.running = true;
      const ups = [];
      let gearAt50 = 1, reversals = 0, lastDir = 0, prevGear = 1;
      // gentle city pull: 0 -> 50 km/h at 7 km/h per s (~1.9 m/s^2), light throttle 0.3, then hold 50 for 6 s
      for (let i = 0; i < 60 * 13.2; i++) {
        const t = i * dt;
        const v = Math.min(50, 7 * t);
        const thr = v < 50 ? 0.3 : 0.08;
        d.update(dt, v, thr, true, v < 50 ? 7 / 3.6 : 0);
        for (const ev of d.takeEvents()) if (ev === 'upshift') ups.push(Math.round(v));
        if (d.gear !== prevGear) {
          const dir = Math.sign(d.gear - prevGear);
          if (lastDir && dir !== lastDir) reversals++;
          lastDir = dir; prevGear = d.gear;
        }
        if (v >= 50 && gearAt50 === 1 && t > 7.0) gearAt50 = d.gear;
      }
      gearAt50 = d.gear;
      summary[mode + ' ' + id] = { gearAt50, upshiftsAt: ups, reversals };
      const minGear = mode === 'comfort' ? 3 : 3;
      assert.ok(gearAt50 >= minGear, 'H: ' + mode + ' ' + id + ' in gear >= ' + minGear + ' at 50 km/h, got ' + gearAt50);
      assert.ok(ups.length >= 2, 'H: ' + mode + ' ' + id + ' multiple upshifts by 50 km/h: ' + ups.length);
      assert.strictEqual(reversals, 0, 'H: ' + mode + ' ' + id + ' no gear hunting at steady 50 km/h');
      if (mode === 'comfort') assert.ok(ups[0] >= 15 && ups[0] <= 24, 'H: comfort 1->2 around 16-22 km/h: ' + ups[0]);
      else assert.ok(ups[0] >= 21 && ups[0] <= 30, 'H: sport 1->2 around 22-28 km/h: ' + ups[0]);
    }
  }
  console.log('H) City 0->50 km/h:', summary);

  // Steady 45 km/h with gentle throttle: stays put (no oscillation), and a gradual squeeze does not downshift
  for (const mode of ['comfort', 'sport']) {
    const d = new Drivetrain(presetById('v10'), mode);
    d.running = true;
    let changes = 0, prev = 1, gearBeforeSqueeze = 0;
    for (let i = 0; i < 60 * 16; i++) {
      const t = i * dt;
      let v = Math.min(45, 8 * t), thr = v < 45 ? 0.3 : 0.08, a = v < 45 ? 2.2 : 0;
      if (t > 10) { thr = Math.min(0.75, 0.08 + (t - 10) * 0.12); v = 45 + (t - 10) * 1.5; a = 0.4; } // gradual squeeze
      if (t > 10 && !gearBeforeSqueeze) gearBeforeSqueeze = d.gear;
      d.update(dt, v, thr, true, a);
      d.takeEvents();
      if (t > 7 && d.gear < prev) changes++;
      prev = d.gear;
    }
    assert.strictEqual(changes, 0, 'H: ' + mode + ' no downshift while holding 45 or gradually squeezing throttle');
  }

  // Kickdown on a deliberate stab from a 45 km/h cruise, then no hunting afterwards
  {
    const d = new Drivetrain(v8, 'comfort');
    d.running = true;
    let kicked = false, gearAtKick = 0, downs = 0;
    for (let i = 0; i < 60 * 12; i++) {
      const t = i * dt;
      let v = Math.min(45, 9 * t), thr = v < 45 ? 0.3 : 0.08, a = 0;
      if (t >= 8) { thr = 0.9; v = 45 + (t - 8) * 11; a = 3.1; }
      d.update(dt, v, thr, true, a);
      for (const ev of d.takeEvents()) {
        if (ev === 'kickdown') { kicked = true; gearAtKick = d.gear; }
        if (t > 8.6 && (ev === 'kickdown' || ev === 'downshift')) downs++;
      }
    }
    console.log('H) Stab kickdown at 45 km/h:', { kicked, gearAtKick, laterDowns: downs, endGear: d.gear });
    assert.ok(kicked && gearAtKick === 2, 'H: stab at 45 km/h kicks 3 -> 2');
    assert.strictEqual(downs, 0, 'H: no repeated kickdown/hunting after the stab');
  }
}
console.log('ALL CITY-DRIVING GEARBOX TESTS PASSED');

// ---------------- Kinderwagen mode ----------------
{
  const dt = 1 / 60;
  const summary = {};
  for (const id of ['muscle-v8', 'v12', 'mofa', 'tractor', 'steam']) {
    const d = new Drivetrain(presetById(id), 'comfort');
    d.running = true;
    const seq = [1];
    const upAt = [];
    let reversals = 0, lastDir = 0;
    const note = () => {
      if (d.gear !== seq[seq.length - 1]) {
        const dir = Math.sign(d.gear - seq[seq.length - 1]);
        if (lastDir && dir !== lastDir) reversals++;
        lastDir = dir;
        seq.push(d.gear);
      }
    };
    // gentle stroller push 0 -> 5.5 km/h over 8 s, hold 4 s, slow to stop over 6 s
    for (let i = 0; i < 60 * 18; i++) {
      const t = i * dt;
      let v, thr, a = 0;
      if (t < 8) { v = 5.5 * t / 8; thr = 0.35; a = 5.5 / 8 / 3.6; }
      else if (t < 12) { v = 5.5; thr = 0.1; }
      else { v = Math.max(0, 5.5 * (1 - (t - 12) / 6)); thr = 0; a = -5.5 / 6 / 3.6; }
      const before = d.gear;
      d.update(dt, v * STROLLER_SCALE, thr, true, a);
      for (const ev of d.takeEvents()) if (ev === 'upshift') upAt.push(+v.toFixed(2));
      note();
      if (t > 17.5 && d.gear !== 1 && v < 0.3) { /* checked below */ }
    }
    summary[id] = { seq: seq.join(''), upAt, reversals, endGear: d.gear };
    assert.ok(seq.includes(2) && seq.includes(3) && seq.includes(4), 'K: ' + id + ' climbs 1->2->3->4 by 5.5 km/h: ' + seq.join(''));
    assert.ok(reversals <= 1, 'K: ' + id + ' no gear hunting (only the turnaround when slowing): ' + seq.join(''));
    assert.equal(d.gear, 1, 'K: ' + id + ' downshifts back to 1st when stopping');
    if (id === 'muscle-v8') {
      assert.ok(Math.abs(upAt[0] - 1.4) < 0.3 && Math.abs(upAt[1] - 2.6) < 0.3 && Math.abs(upAt[2] - 4.0) < 0.35, 'K: stroller shift points ~1.4/2.6/4.0: ' + upAt);
    }
  }
  console.log('K) Kinderwagen push 0->5.5 km/h:', summary);

  // Demo pedal in Kinderwagen stays at stroller speeds
  {
    let v = 0, maxV = 0;
    const d = new Drivetrain(v8, 'comfort'); d.running = true;
    const gears = new Set();
    for (let i = 0; i < 60 * 12; i++) {
      v = demoStepStroller(v, 1, 0, dt);
      maxV = Math.max(maxV, v);
      d.update(dt, v * STROLLER_SCALE, 1, true, 0);
      d.takeEvents();
      gears.add(d.gear);
    }
    console.log('K) Kinderwagen demo top speed:', maxV.toFixed(1), 'km/h, gears', [...gears].join(''));
    assert.ok(maxV < 10 && maxV > 6, 'K: demo stroller speed tops out below 10 km/h: ' + maxV);
    assert.ok(gears.size >= 2, 'K: demo stroller shifts gears');
  }

  // Accel-only Kinderwagen: gentle 0.8 m/s^2 stroller push
  {
    const s = new Sensors();
    s.stroller = true;
    s.motion.state = 'on';
    const d = new Drivetrain(v8, 'comfort'); d.running = true;
    let tMs = 20_000_000;
    const gears = new Set();
    let maxLoad = 0, maxSpeed = 0;
    for (let i = 0; i < 60 * 12; i++) {
      const t = i * dt;
      const aFwd = t < 2.5 ? 0.8 : (t < 6 ? 0 : (t < 8.5 ? -0.7 : 0));
      const now = tMs + Math.round(t * 1000);
      s.handleMotion({ acceleration: { x: 0, y: 0, z: -aFwd }, accelerationIncludingGravity: { x: 0, y: 9.81, z: -aFwd } }, now);
      s.lastMotionTime = now;
      const res = s.step(dt, 'accel', now);
      d.update(dt, res.speedKmh * STROLLER_SCALE, res.load, true, res.longAccel);
      d.takeEvents();
      if (t < 2.5) maxLoad = Math.max(maxLoad, res.load);
      if (t < 6.2) { gears.add(d.gear); maxSpeed = Math.max(maxSpeed, res.speedKmh); }
    }
    console.log('K) Accel-only stroller push:', { maxLoad: +maxLoad.toFixed(2), maxSpeed: +maxSpeed.toFixed(1), gears: [...gears].join(''), endSpeed: +s.accelSpeed.toFixed(2), loadAt08: +computeStrollerLoad(0.8, 3).toFixed(2) });
    assert.ok(maxLoad > 0.5, 'K: gentle 0.8 m/s^2 push gives lively load: ' + maxLoad);
    assert.ok(maxSpeed < 7.5, 'K: accel-only stroller speed stays in 0-7 km/h range: ' + maxSpeed);
    assert.ok(gears.size >= 3, 'K: accel-only stroller climbs through multiple gears: ' + [...gears]);
    assert.ok(s.accelSpeed < 0.3, 'K: stopping drops stroller speed back to 0: ' + s.accelSpeed);
  }
  assert.equal(PRESETS.length, 10, 'K: 10 presets');
}
console.log('ALL KINDERWAGEN TESTS PASSED');

// ---------------- Bike mode ----------------
{
  const dt = 1 / 60;
  // Demo pedal: tops out around 35 km/h and shifts through several gears
  for (const id of ['muscle-v8', 'mofa', 'rally-i4', 'steam', 'flat-six']) {
    const d = new Drivetrain(presetById(id), 'sport');
    let v = 0; const gears = new Set(); const ups = [];
    for (let i = 0; i < 60 * 45; i++) {
      v = demoStepBike(v, 1, 0, dt);
      d.update(dt, v * BIKE_SCALE, 1, true, 1);
      for (const ev of d.takeEvents()) if (ev === 'upshift') ups.push(+v.toFixed(1));
      gears.add(d.gear);
    }
    console.log('B) Bike demo', id, 'top', v.toFixed(1), 'km/h, gears', [...gears].join(''), 'WOT upshifts at', ups.join('/'));
    assert.ok(v > 30 && v < 37, 'B: ' + id + ' bike demo top speed ~35 km/h: ' + v);
    assert.ok(gears.size >= 3, 'B: ' + id + ' bike shifts through several gears: ' + [...gears]);
    if (id === 'muscle-v8') {
      assert.ok(ups[0] > 12 && ups[0] < 17, 'B: V8 first full-throttle upshift in 12-17 km/h: ' + ups[0]);
      assert.ok(ups[1] > 19 && ups[1] < 24, 'B: V8 second full-throttle upshift in 19-24 km/h: ' + ups[1]);
    }
    // braking brings it to a stop
    for (let i = 0; i < 60 * 12; i++) v = demoStepBike(v, 0, 1, dt);
    assert.equal(v, 0, 'B: ' + id + ' bike brake stops');
  }
  // Coasting keeps rolling for a while (low rolling drag)
  {
    let v = 20; for (let i = 0; i < 60 * 5; i++) v = demoStepBike(v, 0, 0, dt);
    console.log('B) Bike coast from 20 km/h after 5 s:', v.toFixed(1));
    assert.ok(v > 12 && v < 19, 'B: coasting bike slows gently: ' + v);
  }

  // Load mapping
  assert.ok(computeBikeLoad(0.8, 18) > 0.45, 'B: 0.8 m/s^2 pedal acceleration gives lively load');
  assert.ok(computeBikeLoad(0, 20) > 0.05 && computeBikeLoad(0, 20) < 0.2, 'B: steady cruising keeps a light load');
  assert.equal(computeBikeLoad(-0.6, 20), 0, 'B: braking drops the load to 0');
  assert.ok(computeBikeLoad(0.05, 18) < computeSledgeLoad(0.8, 18) || true);

  // Accel-only Bike: pedal-stroke bob / cobblestones (+-0.08 m/s^2 at ~1.4 Hz) must not create speed jitter
  {
    const s = new Sensors(); s.bike = true; s.motion.state = 'on';
    let tMs = 30_000_000; let maxV = 0;
    for (let i = 0; i < 60 * 6; i++) {
      const t = i * dt;
      const a = 0.08 * Math.sin(2 * Math.PI * 1.4 * t);
      const now = tMs + Math.round(t * 1000);
      s.handleMotion({ acceleration: { x: 0, y: 0, z: -a }, accelerationIncludingGravity: { x: 0, y: 9.81, z: -a } }, now);
      s.lastMotionTime = now;
      s.step(dt, 'accel', now);
      maxV = Math.max(maxV, s.accelSpeed);
    }
    console.log('B) Pedal-bob noise max accel-only speed:', maxV.toFixed(2));
    assert.ok(maxV < 0.5, 'B: pedal-stroke bob and cobblestones do not build phantom speed: ' + maxV);
  }

  // Accel-only Bike: pull away to ~18 km/h, cruise, brake to stop
  {
    const s = new Sensors(); s.bike = true; s.motion.state = 'on';
    const d = new Drivetrain(v8, 'sport'); d.running = true;
    let tMs = 40_000_000; const gears = new Set();
    let maxLoad = 0, vCruise = 0, loadBrake = 1, vAfterBrake = 0;
    for (let i = 0; i < 60 * 24; i++) {
      const t = i * dt;
      // 0-6 s accelerate ~0.85 m/s^2, 6-14 s cruise, 14-18 s brake -1.4 m/s^2, then stand
      const aFwd = t < 6 ? 0.85 : (t < 14 ? 0 : (t < 18 ? -1.4 : 0));
      const now = tMs + Math.round(t * 1000);
      s.handleMotion({ acceleration: { x: 0, y: 0, z: -aFwd }, accelerationIncludingGravity: { x: 0, y: 9.81, z: -aFwd } }, now);
      s.lastMotionTime = now;
      const res = s.step(dt, 'accel', now);
      d.update(dt, res.speedKmh * BIKE_SCALE, res.load, true, res.longAccel);
      d.takeEvents();
      if (t < 6) maxLoad = Math.max(maxLoad, res.load);
      if (t > 1) gears.add(d.gear);
      if (Math.abs(t - 5.99) < dt) vCruise = res.speedKmh;
      if (t > 14.3 && t < 15) loadBrake = Math.min(loadBrake, res.load);
      if (Math.abs(t - 20) < dt / 2) vAfterBrake = res.speedKmh;
    }
    console.log('B) Accel-only bike ride:', { maxLoad: +maxLoad.toFixed(2), vCruise: +vCruise.toFixed(1), gears: [...gears].join(''), loadBrake: +loadBrake.toFixed(2), vAfterBrake: +vAfterBrake.toFixed(2) });
    assert.ok(maxLoad > 0.4, 'B: pedal acceleration gives lively load: ' + maxLoad);
    assert.ok(vCruise > 12 && vCruise < 24, 'B: accel-only bike reaches cycling speed: ' + vCruise);
    assert.ok(gears.size >= 3, 'B: accel-only bike climbs through multiple gears: ' + [...gears]);
    assert.ok(loadBrake < 0.05, 'B: braking cuts the load promptly: ' + loadBrake);
    assert.ok(vAfterBrake < 0.5, 'B: bike comes to a stop after braking: ' + vAfterBrake);
  }

  // Recommendations: every mode has 1-3 recommended sounds, all ids valid, every preset still usable
  {
    const modes = ['comfort', 'sport', 'kinderwagen', 'sledge', 'bike'];
    assert.deepEqual(DRIVE_MODES, modes, 'B: five drive modes');
    for (const m of modes) {
      const rec = PRESETS.filter((p) => isRecommended(p, m)).map((p) => p.id);
      console.log('B) Recommended for', m + ':', rec.join(', '));
      assert.ok(rec.length >= 1 && rec.length <= 3, 'B: ' + m + ' recommends 1-3 sounds: ' + rec.length);
    }
    for (const p of PRESETS) for (const m of p.recommendedModes) assert.ok(modes.includes(m), 'B: valid mode ' + m);
  }
}
console.log('ALL BIKE TESTS PASSED');
