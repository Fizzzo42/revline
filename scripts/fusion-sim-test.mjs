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

