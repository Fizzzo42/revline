// Revline engine presets + virtual gearbox / vehicle model.
// Pure logic, no DOM: also imported by scripts/fusion-sim-test.mjs in Node.

export const WHEEL_CIRCUMFERENCE_M = 2.05; // ~235/45 R18

export const PRESETS = [
  {
    id: 'muscle-v8', recommendedModes: ['comfort', 'sledge'], name: 'Muscle V8', tag: 'Crossplane rumble',
    cylinders: 8, firingPerRev: 4, idle: 720, redline: 6800, limiter: 7000,
    gears: [2.97, 2.07, 1.43, 1.00, 0.74], finalDrive: 3.55,
    wave: { half: 0.55, amps: [1.0, 0.62, 0.48, 0.30, 0.34, 0.18, 0.20, 0.10, 0.12, 0.07, 0.08, 0.05] },
    lope: 0.55, sub: 0.55, drive: 3.4, bright: 0.62,
    formants: [[110, 1.1, 5], [440, 1.6, 3.8], [1350, 2.2, 2.4]],
    intake: 0.28, exhaustNoise: 0.32, turbo: 0, pops: 0.6, popTone: 140,
    mass: 'heavy',
  },
  {
    id: 'flat-six', recommendedModes: ['comfort'], name: 'Flat-Six GT', tag: 'Crisp boxer howl',
    cylinders: 6, firingPerRev: 3, idle: 850, redline: 9000, limiter: 9200,
    gears: [4.15, 2.42, 1.64, 1.21, 0.97, 0.83, 0.67], finalDrive: 3.55,
    wave: { half: 0.08, amps: [0.75, 0.55, 0.95, 0.45, 0.40, 0.85, 0.30, 0.25, 0.55, 0.20, 0.18, 0.35, 0.12, 0.22] },
    lope: 0, sub: 0.25, drive: 2.6, bright: 1.08,
    formants: [[260, 1.4, 4], [920, 2.0, 4.2], [2500, 2.5, 3.4]],
    intake: 0.46, exhaustNoise: 0.24, turbo: 0, pops: 0.72, popTone: 220,
    shiftTime: 0.11,
  },
  {
    id: 'v10', recommendedModes: ['sport', 'sledge'], name: 'Screaming V10', tag: 'Exotic high-rev shriek',
    cylinders: 10, firingPerRev: 5, idle: 950, redline: 9500, limiter: 9700,
    gears: [3.45, 2.32, 1.70, 1.32, 1.04, 0.84, 0.68], finalDrive: 4.05,
    wave: { half: 0.05, amps: [0.55, 0.70, 0.45, 0.60, 0.95, 0.40, 0.35, 0.30, 0.50, 0.75, 0.25, 0.22, 0.20, 0.35, 0.45] },
    lope: 0, sub: 0.16, drive: 2.4, bright: 1.3,
    formants: [[380, 1.5, 3], [1550, 2.2, 4.8], [3600, 3.0, 3.8]],
    intake: 0.52, exhaustNoise: 0.22, turbo: 0, pops: 0.62, popTone: 300,
    shiftTime: 0.1,
  },
  {
    id: 'v12', recommendedModes: ['comfort'], name: 'Italian V12', tag: 'Supercar crescendo',
    cylinders: 12, firingPerRev: 6, idle: 900, redline: 8500, limiter: 8700,
    gears: [3.35, 2.32, 1.70, 1.32, 1.04, 0.84, 0.69], finalDrive: 3.85,
    wave: { half: 0.04, amps: [0.6, 0.5, 0.7, 0.45, 0.55, 0.9, 0.35, 0.3, 0.4, 0.3, 0.35, 0.6, 0.2, 0.25, 0.3] },
    lope: 0, sub: 0.20, drive: 2.2, bright: 1.15,
    formants: [[320, 1.3, 3.5], [1150, 2.0, 4.2], [2950, 2.8, 3.8]],
    intake: 0.50, exhaustNoise: 0.20, turbo: 0, pops: 0.52, popTone: 280,
    shiftTime: 0.12,
  },
  {
    id: 'rally-i4', recommendedModes: ['sport', 'sledge', 'bike'], name: 'Turbo Rally I4', tag: 'Spool, flutter & anti-lag',
    cylinders: 4, firingPerRev: 2, idle: 900, redline: 7500, limiter: 7700,
    gears: [3.08, 2.05, 1.48, 1.13, 0.91, 0.74], finalDrive: 4.11,
    wave: { half: 0.18, amps: [1.0, 0.7, 0.45, 0.55, 0.28, 0.25, 0.18, 0.2, 0.1, 0.12, 0.07, 0.08] },
    lope: 0.12, sub: 0.42, drive: 3.2, bright: 0.85,
    formants: [[180, 1.2, 4.5], [640, 1.8, 3.8], [1750, 2.4, 2.8]],
    intake: 0.36, exhaustNoise: 0.30, turbo: 1, pops: 1.0, popTone: 190,
    shiftTime: 0.14,
  },
  {
    id: 'rotary', recommendedModes: ['sport'], name: 'Rotary 13B', tag: 'Wankel brap & buzz',
    cylinders: 2, firingPerRev: 2, idle: 850, redline: 9000, limiter: 9200,
    gears: [3.62, 2.10, 1.43, 1.02, 0.77, 0.61], finalDrive: 4.20,
    wave: { half: 0.34, amps: [0.9, 0.85, 0.5, 0.7, 0.35, 0.55, 0.25, 0.4, 0.18, 0.3, 0.12, 0.22, 0.1, 0.16] },
    lope: 0.22, sub: 0.30, drive: 3.8, bright: 1.12,
    formants: [[200, 1.0, 5], [780, 1.4, 4.2], [2200, 2.0, 3.4]],
    intake: 0.40, exhaustNoise: 0.36, turbo: 0, pops: 0.8, popTone: 240,
    buzz: 0.42, shiftTime: 0.13,
  },
  {
    id: 'turbine', recommendedModes: [], name: 'Cyber Turbine', tag: 'Sci-fi EV harmonic',
    cylinders: 0, firingPerRev: 1, idle: 600, redline: 12000, limiter: 12200,
    gears: [1, 1, 1], finalDrive: 9.0, singleSpeed: true,
    wave: { half: 0, amps: [1.0, 0.25, 0.5, 0.12, 0.3, 0.08, 0.2, 0.05, 0.12] },
    lope: 0, sub: 0.35, drive: 1.4, bright: 1.3,
    formants: [[500, 3.0, 3], [1800, 4.0, 4], [4200, 5.0, 3]],
    intake: 0.35, exhaustNoise: 0.05, turbo: 0.6, pops: 0, popTone: 400,
    turbine: true,
  },
  {
    id: 'mofa', recommendedModes: ['kinderwagen', 'bike'], name: '50cc Mofa', tag: 'Buzzy 2-stroke moped',
    cylinders: 1, firingPerRev: 1, idle: 1500, redline: 8500, limiter: 8800,
    gears: [3.2, 2.1, 1.5, 1.15, 0.92], finalDrive: 3.6,
    wave: { half: 0.05, amps: [1.0, 0.85, 0.75, 0.62, 0.55, 0.45, 0.38, 0.32, 0.26, 0.2, 0.16, 0.12, 0.09] },
    lope: 0, sub: 0.18, drive: 3.6, bright: 1.35,
    formants: [[420, 1.2, 3.5], [1650, 2.2, 4.5], [3300, 2.6, 3.2]],
    intake: 0.30, exhaustNoise: 0.34, turbo: 0, pops: 0.9, popTone: 360,
    buzz: 0.55, twoStroke: true, shiftTime: 0.12,
  },
  {
    id: 'tractor', recommendedModes: ['kinderwagen'], name: 'Turbo Tractor', tag: 'Chuggy farm diesel',
    cylinders: 3, firingPerRev: 1.5, idle: 520, redline: 2800, limiter: 2950,
    gears: [3.4, 2.3, 1.65, 1.22, 0.95, 0.78], finalDrive: 4.2,
    wave: { half: 0.3, amps: [1.0, 0.8, 0.62, 0.5, 0.42, 0.3, 0.26, 0.18, 0.14, 0.1] },
    lope: 0.4, sub: 0.7, drive: 3.0, bright: 0.5,
    formants: [[70, 1.0, 6], [240, 1.8, 4.5], [900, 2.4, 2.6]],
    intake: 0.22, exhaustNoise: 0.42, turbo: 1, pops: 0.25, popTone: 90,
    diesel: true, shiftTime: 0.3,
  },
  {
    id: 'steam', recommendedModes: ['kinderwagen', 'bike'], name: 'Steam Express', tag: 'Chugga-chugga choo-choo',
    cylinders: 2, firingPerRev: 2, idle: 300, redline: 3600, limiter: 3800,
    gears: [2.6, 1.9, 1.45, 1.12, 0.9], finalDrive: 3.2,
    wave: { half: 0, amps: [0.8, 0.5, 0.3, 0.2, 0.12, 0.08] },
    lope: 0, sub: 0.4, drive: 1.6, bright: 0.7,
    formants: [[180, 1.0, 3], [700, 1.6, 3]],
    intake: 0.1, exhaustNoise: 0.5, turbo: 0, pops: 0, popTone: 200,
    steam: true, shiftTime: 0.2,
  },
];

/** Kinderwagen mode: real stroller speed (km/h) is multiplied by this before the virtual drivetrain. */
export const STROLLER_SCALE = 13.2;

/**
 * Sledge mode (Schlitteln): real sledge speed (km/h) is multiplied by this before the virtual drivetrain.
 * 45 km/h on a sledge -> ~160 km/h virtual, so even at full throttle the lower gears are left
 * around 20 and 30 km/h and the engine keeps revving hard through the 15-35 km/h range.
 */
export const SLEDGE_SCALE = 3.6;

/**
 * Bike mode (normal bicycle, not a motorbike): real cycling speed (km/h) is multiplied by this before
 * the virtual drivetrain. 35 km/h on a bike -> ~175 km/h virtual. On the Sport gearbox, hard pedalling
 * upshifts around 13-17 km/h and again around 20-26 km/h, and easy pedalling short-shifts every few km/h,
 * so city rides and hills keep shifting and revving through the typical 12-28 km/h cycling range.
 */
export const BIKE_SCALE = 5.0;

/** Drive modes in selector order. */
export const DRIVE_MODES = ['comfort', 'sport', 'kinderwagen', 'sledge', 'bike'];

/** True if the preset is recommended for the drive mode (a hint only: every sound works in every mode). */
export function isRecommended(preset, mode) {
  return !!preset && Array.isArray(preset.recommendedModes) && preset.recommendedModes.includes(mode);
}

export function presetById(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[0];
}

// up / wotUp: fraction of redline at which a gear is left at light throttle and at full throttle.
// shiftKmh: light/moderate-throttle upshift road speed when leaving gear 1, 2, 3, ... (city short-shifting).
// The actual upshift point is the lower of the speed schedule and the RPM limit, so light throttle
// short-shifts early in town while flooring it stretches every gear toward the redline.
export const MODES = {
  comfort: { up: 0.50, wotUp: 0.86, shiftKmh: [19, 34, 51, 71, 92, 112], down: 0.30, brakeDown: 0.36, kickdownMax: 0.84, kickdownBelow: 0.54, shiftTime: 0.28, pops: 0.5, throttleGain: 0.85 },
  sport: { up: 0.64, wotUp: 0.94, shiftKmh: [25, 43, 62, 80, 100, 120], down: 0.36, brakeDown: 0.44, kickdownMax: 0.91, kickdownBelow: 0.62, shiftTime: 0.15, pops: 1.0, throttleGain: 1.0 },
};

/** Road speed (km/h) at which `gear` reaches `rpm`. */
export function speedAtRpm(preset, gear, rpm) {
  const wheelRpm = rpm / (preset.gears[gear - 1] * preset.finalDrive);
  return wheelRpm * WHEEL_CIRCUMFERENCE_M * 60 / 1000;
}

/**
 * Upshift speed (km/h) for leaving `gear` at the given throttle (0..1).
 * Light/moderate throttle: early city shift speeds. Hard throttle: held toward redline.
 */
export function upshiftSpeed(preset, mode, gear, throttle) {
  const m = MODES[mode] || MODES.comfort;
  const stretch = Math.pow(clamp((throttle - 0.35) / 0.6, 0, 1), 1.3);
  const rpmFrac = m.up + (m.wotUp - m.up) * stretch;
  const rpmSpeed = speedAtRpm(preset, gear, preset.redline * rpmFrac);
  const table = m.shiftKmh;
  const base = gear <= table.length ? table[gear - 1] : table[table.length - 1] + (gear - table.length) * 18;
  const lightSpeed = base + (rpmSpeed - base) * stretch;
  return Math.min(rpmSpeed, Math.max(base, lightSpeed));
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Engine RPM that corresponds to a road speed in a given gear (no clutch slip). */
export function gearedRpm(preset, gear, speedKmh) {
  const wheelRps = (speedKmh / 3.6) / WHEEL_CIRCUMFERENCE_M;
  return wheelRps * 60 * preset.gears[gear - 1] * preset.finalDrive;
}

export class Drivetrain {
  constructor(preset, mode = 'comfort') {
    this.preset = preset;
    this.mode = mode;
    this.reset();
  }

  reset() {
    this.gear = 1;
    this.rpm = 0;
    this.shiftTimer = 0;
    this.shiftDuration = 0.2;
    this.shiftFrom = 1;
    this.limiterTimer = 0;
    this.events = [];
    this.speed = 0;
    this.prevSpeed = 0;
    this.throttle = 0;
    this.prevThrottle = 0;
    this.running = false;
    this.shiftCooldown = 0;
    this.kickdownHold = 0;
    this.decelAmount = 0; // 0..1 engine-braking intensity
    this.throttleFloor = 0; // slow-rising floor used to detect a deliberate throttle stab
    this.upLock = 0; // blocks kickdown right after an upshift (anti-hunt)
  }

  setPreset(preset) {
    this.preset = preset;
    this.gear = 1;
    this.shiftTimer = 0;
    this.shiftCooldown = 0;
  }

  setMode(mode) { this.mode = mode; }

  get shifting() { return this.shiftTimer > 0; }

  /** Consume queued events: 'upshift' | 'downshift' | 'kickdown' | 'limiter'. */
  takeEvents() { const e = this.events; this.events = []; return e; }

  /**
   * Advance the model.
   * speedKmh: road speed, throttle: 0..1, dt seconds, running: engine on, longAccel: optional m/s^2.
   */
  update(dt, speedKmh, throttle, running, longAccel = 0) {
    const p = this.preset;
    const m = MODES[this.mode] || MODES.comfort;
    const speedDelta = (speedKmh - this.prevSpeed) / Math.max(dt, 0.001); // km/h per s
    const decelRate = Math.max(0, -longAccel, -speedDelta / 3.6); // m/s^2 decelerating
    const braking = running && speedKmh > 6 && throttle < 0.12 && (decelRate > 0.35 || speedDelta < -1.2);
    const targetDecel = braking ? clamp(decelRate / 3.2, 0.25, 1) : (running && speedKmh > 12 && throttle < 0.06 ? 0.22 : 0);
    this.decelAmount += (targetDecel - this.decelAmount) * Math.min(1, dt * 8);

    this.prevSpeed = speedKmh;
    this.speed = speedKmh;
    this.throttle = throttle;
    this.running = running;

    if (!running) {
      this.rpm += (0 - this.rpm) * Math.min(1, dt * 3.5);
      if (this.rpm < 5) this.rpm = 0;
      this.shiftTimer = 0;
      this.decelAmount = 0;
      if (speedKmh < 3) this.gear = 1;
      this.prevThrottle = throttle;
      return this.rpm;
    }

    const launchSpeed = this.launchSpeed();
    let target;

    if (p.singleSpeed) {
      this.gear = 1;
      const g = gearedRpm(p, 1, speedKmh);
      target = Math.max(p.idle + throttle * 1100, g);
    } else if (speedKmh < launchSpeed) {
      // clutch slip at launch: lively free-rev with throttle, gear 1
      if (this.gear !== 1 && speedKmh < 3) this.gear = 1;
      const slip = gearedRpm(p, this.gear, speedKmh);
      const freeRev = p.idle + throttle * (p.redline * 0.65 - p.idle);
      target = Math.max(slip, freeRev * (1 - speedKmh / launchSpeed) + Math.min(slip, freeRev) * (speedKmh / launchSpeed));
      target = Math.max(p.idle * (0.96 + 0.04 * Math.sin(performanceNow() / 90)), target);
    } else {
      target = gearedRpm(p, this.gear, speedKmh);
      if (target < p.idle) target = p.idle;
    }

    // throttle-stab detector: floor falls instantly, rises slowly (~1 s)
    if (throttle < this.throttleFloor) this.throttleFloor = throttle;
    else this.throttleFloor += (throttle - this.throttleFloor) * Math.min(1, dt * 1.1);
    const throttleStab = throttle > 0.68 && (throttle - this.throttleFloor) > 0.25;
    if (this.upLock > 0) this.upLock -= dt;

    // --- automatic shifting (speed/throttle schedule, kickdown on stab, rev-matched decel downshifts) ---
    if (this.shiftCooldown > 0) this.shiftCooldown -= dt;
    if (this.kickdownHold > 0) this.kickdownHold -= dt;

    if (!p.singleSpeed && this.shiftTimer <= 0 && this.shiftCooldown <= 0 && speedKmh >= launchSpeed * 0.75) {
      const cur = gearedRpm(p, this.gear, speedKmh);
      const upSpeed = upshiftSpeed(p, this.mode, this.gear, throttle);
      // Always shift before the limiter, even at full throttle
      const rpmCeiling = p.redline * (this.mode === 'sport' ? 0.965 : 0.93);

      if (this.gear < p.gears.length && (speedKmh >= upSpeed || cur >= rpmCeiling) && this.kickdownHold <= 0
          && gearedRpm(p, this.gear + 1, speedKmh) > p.idle * 0.9) {
        this.beginShift(this.gear + 1, m, 'upshift');
        this.upLock = 1.1;
      } else if (this.gear > 1) {
        const lower1 = gearedRpm(p, this.gear - 1, speedKmh);
        const lower2 = this.gear > 2 ? gearedRpm(p, this.gear - 2, speedKmh) : Infinity;
        const lowerUpSpeed = upshiftSpeed(p, this.mode, this.gear - 1, throttle);
        const lowerLightUp = upshiftSpeed(p, this.mode, this.gear - 1, 0);

        // Kickdown only on a deliberate hard stab, below the powerband, and only into a gear
        // that will not immediately upshift again (hysteresis against 1-2-1-2 hunting).
        const wantsKick = throttleStab && this.upLock <= 0 && cur < p.redline * m.kickdownBelow
          && lower1 < p.redline * m.kickdownMax && speedKmh < lowerUpSpeed * 0.97
          && !(this.gear - 1 === 1 && speedKmh > 32);
        if (wantsKick) {
          const lower2UpSpeed = this.gear > 2 ? upshiftSpeed(p, this.mode, this.gear - 2, throttle) : 0;
          const drop2 = throttle > 0.82 && this.gear > 2 && lower2 < p.redline * (m.kickdownMax - 0.05) && speedKmh < lower2UpSpeed * 0.97 && (this.gear - 2 > 1 || speedKmh < 32);
          this.kickdownHold = 1.4; // hold the kicked-down gear briefly so it pulls hard
          this.beginShift(drop2 ? this.gear - 2 : this.gear - 1, m, 'kickdown');
        } else {
          // Downshift when speed falls clearly below the speed at which we shifted up into this gear.
          // Hysteresis uses the LIGHT-throttle upshift speed, so squeezing the throttle (which raises
          // the upshift point) can never pull the gearbox back down a gear.
          const enteredAt = lowerLightUp;
          let downSpeed = enteredAt * (braking ? 0.86 : 0.74);
          const toFirst = this.gear - 1 === 1;
          if (toFirst) downSpeed = Math.min(downSpeed, braking ? 20 : 16); // back to 1st only when really slow
          const rpmDown = !toFirst && cur < p.redline * (braking ? m.brakeDown : m.down) && speedKmh < enteredAt * 0.9;
          if ((speedKmh < downSpeed || rpmDown) && lower1 < p.redline * 0.95 && !(toFirst && speedKmh > 20)) {
            this.beginShift(this.gear - 1, m, 'downshift');
          }
        }
      }
    }

    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
      const dur = this.shiftDuration || 0.16;
      const k = clamp(1 - this.shiftTimer / dur, 0, 1);
      const fromRpm = Math.max(p.idle, gearedRpm(p, this.shiftFrom, speedKmh));
      const toRpm = Math.max(p.idle, gearedRpm(p, this.gear, speedKmh));
      if (this.shiftFrom < this.gear) {
        // upshift: ignition cut, rpm falls cleanly to the next gear
        target = fromRpm + (toRpm - fromRpm) * ease(k);
      } else {
        // downshift / kickdown: crisp rev-match throttle blip flare!
        const flareAmt = this.lastShiftKind === 'kickdown' ? 0.32 : 0.38;
        const blip = Math.sin(Math.PI * Math.min(1, k * 1.15)) * Math.max(450, (toRpm - fromRpm) * flareAmt);
        target = fromRpm + (toRpm - fromRpm) * ease(k) + blip;
      }
      if (this.shiftTimer <= 0) this.shiftTimer = 0;
    }

    // rev limiter bounce
    if (this.limiterTimer > 0) this.limiterTimer -= dt;
    if (target > p.limiter) target = p.limiter;
    if (target >= p.redline && this.limiterTimer <= 0 && throttle > 0.5) {
      this.limiterTimer = 0.09;
      this.events.push('limiter');
    }
    if (this.limiterTimer > 0.045) target = p.redline * 0.93;

    // rpm inertia: crisp response on shifts and throttle
    const rate = this.shiftTimer > 0 ? 28 : (target > this.rpm ? 10 + throttle * 10 : 8);
    this.rpm += (target - this.rpm) * Math.min(1, dt * rate);
    this.prevThrottle = throttle;
    return this.rpm;
  }

  launchSpeed() {
    const p = this.preset;
    const wheelRpm = (p.idle * 1.55) / (p.gears[0] * p.finalDrive);
    return Math.max(8, wheelRpm * WHEEL_CIRCUMFERENCE_M * 60 / 1000);
  }

  beginShift(next, m, kind) {
    this.shiftFrom = this.gear;
    this.lastShiftKind = kind;
    if (kind === 'downshift' || kind === 'kickdown') {
      // Crisp 110-140 ms rev-matched blip duration
      this.shiftDuration = this.mode === 'sport' ? 0.115 : 0.14;
    } else {
      this.shiftDuration = this.preset.shiftTime ? this.preset.shiftTime * (this.mode === 'sport' ? 0.8 : 1.35) : m.shiftTime;
    }
    this.shiftTimer = this.shiftDuration;
    this.events.push(kind);
    this.gear = next;
    // Allow rapid sequential downshifts under hard braking (0.45 s), slightly longer after upshifts (0.75 s)
    this.shiftCooldown = (kind === 'downshift') ? 0.45 : 0.75;
  }
}

function ease(k) { return k * k * (3 - 2 * k); }
function performanceNow() { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }

/** Simple longitudinal vehicle model for Demo / Pedal mode. Returns new speed km/h. */
/** Kinderwagen demo physics: gentle push up to ~8.5 km/h, soft stroller braking. */
export function demoStepStroller(speedKmh, throttle, brake, dt) {
  const v = speedKmh / 3.6;
  const accel = throttle * 0.95 * (1 - Math.min(0.9, v / 2.45)) - brake * 1.5;
  const drag = 0.04 + (throttle < 0.02 ? 0.16 : 0);
  let nv = v + (accel - (v > 0.02 ? drag : 0)) * dt;
  if (nv < 0) nv = 0;
  if (throttle < 0.01 && brake < 0.01 && nv < 0.05) nv = 0;
  return nv * 3.6;
}

/** Sledge demo physics: punchy push-off and gravity pull up to ~43 km/h, snow drag when coasting, firm heel braking. */
export function demoStepSledge(speedKmh, throttle, brake, dt) {
  const v = speedKmh / 3.6;
  const accel = throttle * 3.2 * (1 - Math.min(0.9, v / 14.6)) - brake * 3.6;
  const drag = 0.07 + 0.0030 * v * v + (throttle < 0.02 ? 0.30 : 0);
  let nv = v + (accel - (v > 0.03 ? drag : 0)) * dt;
  if (nv < 0) nv = 0;
  if (throttle < 0.01 && brake < 0.01 && nv < 0.08) nv = 0;
  return nv * 3.6;
}

/** Bike demo physics: pedal effort builds speed up to ~35 km/h, low rolling drag when coasting, firm rim-brake stops. */
export function demoStepBike(speedKmh, throttle, brake, dt) {
  const v = speedKmh / 3.6;
  const accel = throttle * 2.4 * (1 - Math.min(0.9, v / 11.5)) - brake * 4.5;
  const drag = 0.06 + 0.0030 * v * v + (throttle < 0.02 ? 0.22 : 0);
  let nv = v + (accel - (v > 0.03 ? drag : 0)) * dt;
  if (nv < 0) nv = 0;
  if (throttle < 0.01 && brake < 0.01 && nv < 0.08) nv = 0;
  return nv * 3.6;
}

export function demoStep(speedKmh, throttle, brake, dt, preset) {
  const v = speedKmh / 3.6;
  const power = preset && preset.id === 'muscle-v8' ? 1.05 : 1;
  const accel = throttle * 4.6 * power * (1 - Math.min(0.75, v / 95)) - brake * 7.5;
  const drag = 0.12 + 0.00045 * v * v + (throttle < 0.02 ? 0.35 : 0);
  let nv = v + (accel - (v > 0.05 ? drag : 0)) * dt;
  if (nv < 0) nv = 0;
  if (throttle < 0.01 && brake < 0.01 && nv < 0.15) nv = 0;
  return nv * 3.6;
}
