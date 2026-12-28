// Revline engine presets + virtual gearbox / vehicle model.
// Pure logic, no DOM: also imported by scripts/test.mjs in Node.

export const WHEEL_CIRCUMFERENCE_M = 2.05; // ~235/45 R18

export const PRESETS = [
  {
    id: 'muscle-v8', name: 'Muscle V8', tag: 'Crossplane rumble',
    cylinders: 8, firingPerRev: 4, idle: 720, redline: 6800, limiter: 7000,
    gears: [2.97, 2.07, 1.43, 1.00, 0.74], finalDrive: 3.55,
    wave: { half: 0.55, amps: [1.0, 0.62, 0.48, 0.30, 0.34, 0.18, 0.20, 0.10, 0.12, 0.07, 0.08, 0.05] },
    lope: 0.55, sub: 0.55, drive: 3.2, bright: 0.55,
    formants: [[110, 1.1, 5], [420, 1.6, 3.5], [1250, 2.2, 2]],
    intake: 0.22, exhaustNoise: 0.30, turbo: 0, pops: 0.55, popTone: 140,
    mass: 'heavy',
  },
  {
    id: 'flat-six', name: 'Flat-Six GT', tag: 'Crisp boxer howl',
    cylinders: 6, firingPerRev: 3, idle: 850, redline: 9000, limiter: 9200,
    gears: [3.91, 2.29, 1.58, 1.19, 0.97, 0.83, 0.67], finalDrive: 3.44,
    wave: { half: 0.08, amps: [0.75, 0.55, 0.95, 0.45, 0.40, 0.85, 0.30, 0.25, 0.55, 0.20, 0.18, 0.35, 0.12, 0.22] },
    lope: 0, sub: 0.25, drive: 2.4, bright: 1.0,
    formants: [[260, 1.4, 4], [880, 2.0, 4], [2400, 2.5, 3]],
    intake: 0.42, exhaustNoise: 0.22, turbo: 0, pops: 0.7, popTone: 220,
    shiftTime: 0.11,
  },
  {
    id: 'v10', name: 'Screaming V10', tag: 'Exotic high-rev shriek',
    cylinders: 10, firingPerRev: 5, idle: 950, redline: 9500, limiter: 9700,
    gears: [3.15, 2.18, 1.63, 1.29, 1.03, 0.84, 0.68], finalDrive: 3.9,
    wave: { half: 0.05, amps: [0.55, 0.70, 0.45, 0.60, 0.95, 0.40, 0.35, 0.30, 0.50, 0.75, 0.25, 0.22, 0.20, 0.35, 0.45] },
    lope: 0, sub: 0.15, drive: 2.2, bright: 1.25,
    formants: [[380, 1.5, 3], [1500, 2.2, 4.5], [3600, 3.0, 3.5]],
    intake: 0.5, exhaustNoise: 0.2, turbo: 0, pops: 0.6, popTone: 300,
    shiftTime: 0.1,
  },
  {
    id: 'v12', name: 'Italian V12', tag: 'Supercar crescendo',
    cylinders: 12, firingPerRev: 6, idle: 900, redline: 8500, limiter: 8700,
    gears: [3.08, 2.19, 1.63, 1.29, 1.03, 0.84, 0.69], finalDrive: 3.7,
    wave: { half: 0.04, amps: [0.6, 0.5, 0.7, 0.45, 0.55, 0.9, 0.35, 0.3, 0.4, 0.3, 0.35, 0.6, 0.2, 0.25, 0.3] },
    lope: 0, sub: 0.18, drive: 2.0, bright: 1.1,
    formants: [[320, 1.3, 3.5], [1100, 2.0, 4], [2900, 2.8, 3.5]],
    intake: 0.48, exhaustNoise: 0.18, turbo: 0, pops: 0.5, popTone: 280,
    shiftTime: 0.12,
  },
  {
    id: 'rally-i4', name: 'Turbo Rally I4', tag: 'Spool, flutter & anti-lag',
    cylinders: 4, firingPerRev: 2, idle: 900, redline: 7500, limiter: 7700,
    gears: [3.08, 2.05, 1.48, 1.13, 0.91, 0.74], finalDrive: 4.11,
    wave: { half: 0.18, amps: [1.0, 0.7, 0.45, 0.55, 0.28, 0.25, 0.18, 0.2, 0.1, 0.12, 0.07, 0.08] },
    lope: 0.12, sub: 0.4, drive: 3.0, bright: 0.8,
    formants: [[180, 1.2, 4.5], [620, 1.8, 3.5], [1700, 2.4, 2.5]],
    intake: 0.3, exhaustNoise: 0.28, turbo: 1, pops: 1.0, popTone: 190,
    shiftTime: 0.14,
  },
  {
    id: 'rotary', name: 'Rotary 13B', tag: 'Wankel brap & buzz',
    cylinders: 2, firingPerRev: 2, idle: 850, redline: 9000, limiter: 9200,
    gears: [3.48, 2.02, 1.39, 1.00, 0.76, 0.61], finalDrive: 4.10,
    wave: { half: 0.3, amps: [0.9, 0.85, 0.5, 0.7, 0.35, 0.55, 0.25, 0.4, 0.18, 0.3, 0.12, 0.22, 0.1, 0.16] },
    lope: 0.1, sub: 0.3, drive: 3.6, bright: 1.05,
    formants: [[200, 1.0, 5], [760, 1.4, 4], [2100, 2.0, 3]],
    intake: 0.38, exhaustNoise: 0.34, turbo: 0, pops: 0.75, popTone: 240,
    buzz: 0.35, shiftTime: 0.13,
  },
  {
    id: 'turbine', name: 'Cyber Turbine', tag: 'Sci-fi EV harmonic',
    cylinders: 0, firingPerRev: 1, idle: 600, redline: 12000, limiter: 12200,
    gears: [1, 1, 1], finalDrive: 9.0, singleSpeed: true,
    wave: { half: 0, amps: [1.0, 0.25, 0.5, 0.12, 0.3, 0.08, 0.2, 0.05, 0.12] },
    lope: 0, sub: 0.35, drive: 1.4, bright: 1.3,
    formants: [[500, 3.0, 3], [1800, 4.0, 4], [4200, 5.0, 3]],
    intake: 0.35, exhaustNoise: 0.05, turbo: 0.6, pops: 0, popTone: 400,
    turbine: true,
  },
];

export function presetById(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[0];
}

export const MODES = {
  comfort: { up: 0.62, down: 0.30, kickdown: 0.80, shiftTime: 0.32, pops: 0.45, throttleGain: 0.85 },
  sport: { up: 0.93, down: 0.42, kickdown: 0.97, shiftTime: 0.16, pops: 1.0, throttleGain: 1.0 },
};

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
    this.shiftFrom = 1;
    this.limiterTimer = 0;
    this.events = [];
    this.speed = 0;
    this.throttle = 0;
    this.prevThrottle = 0;
    this.running = false;
    this.shiftCooldown = 0;
  }

  setPreset(preset) {
    this.preset = preset;
    this.gear = 1;
    this.shiftTimer = 0;
  }

  setMode(mode) { this.mode = mode; }

  get shifting() { return this.shiftTimer > 0; }

  /** Consume queued events: 'upshift' | 'downshift' | 'limiter'. */
  takeEvents() { const e = this.events; this.events = []; return e; }

  /**
   * Advance the model.
   * speedKmh: road speed, throttle: 0..1, dt seconds, running: engine on.
   */
  update(dt, speedKmh, throttle, running) {
    const p = this.preset;
    const m = MODES[this.mode] || MODES.comfort;
    this.speed = speedKmh;
    this.throttle = throttle;
    this.running = running;

    if (!running) {
      // spin down
      this.rpm += (0 - this.rpm) * Math.min(1, dt * 3.5);
      if (this.rpm < 5) this.rpm = 0;
      this.shiftTimer = 0;
      if (speedKmh < 3) this.gear = 1;
      this.prevThrottle = throttle;
      return this.rpm;
    }

    const launchSpeed = this.launchSpeed();
    let target;

    if (p.singleSpeed) {
      this.gear = 1;
      const g = gearedRpm(p, 1, speedKmh);
      target = Math.max(p.idle + throttle * 900, g);
    } else if (speedKmh < launchSpeed) {
      // clutch slip at launch: free-rev with the pedal, gear 1
      if (this.gear !== 1 && speedKmh < 2) this.gear = 1;
      const slip = gearedRpm(p, this.gear, speedKmh);
      const freeRev = p.idle + throttle * (p.redline * 0.62 - p.idle);
      target = Math.max(slip, freeRev * (1 - speedKmh / launchSpeed) + Math.min(slip, freeRev) * (speedKmh / launchSpeed));
      target = Math.max(p.idle * (0.96 + 0.04 * Math.sin(performanceNow() / 90)), target);
    } else {
      target = gearedRpm(p, this.gear, speedKmh);
      if (target < p.idle) target = p.idle;
    }

    // --- automatic shifting ---
    if (this.shiftCooldown > 0) this.shiftCooldown -= dt;
    if (!p.singleSpeed && this.shiftTimer <= 0 && this.shiftCooldown <= 0 && speedKmh >= launchSpeed * 0.8) {
      const upRpm = p.redline * m.up;
      const downRpm = p.redline * m.down;
      const cur = gearedRpm(p, this.gear, speedKmh);
      if (this.gear < p.gears.length && cur > upRpm && throttle > 0.05) {
        this.beginShift(this.gear + 1, m, speedKmh);
      } else if (this.gear > 1) {
        const lower = gearedRpm(p, this.gear - 1, speedKmh);
        // kickdown only when the driver asks for more throttle and the lower gear lands in the power band
        const kick = throttle > 0.85 && throttle > this.prevThrottle + 0.15 && cur < p.redline * (m.kickdown - 0.25) && lower < p.redline * m.kickdown && lower > cur * 1.2;
        if ((cur < downRpm && lower < upRpm * 0.95) || kick) {
          this.beginShift(this.gear - 1, m, speedKmh);
        }
      }
    }

    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
      const dur = this.shiftDuration || 0.2;
      const k = clamp(1 - this.shiftTimer / dur, 0, 1);
      const fromRpm = Math.max(p.idle, gearedRpm(p, this.shiftFrom, speedKmh));
      const toRpm = Math.max(p.idle, gearedRpm(p, this.gear, speedKmh));
      if (this.shiftFrom < this.gear) {
        // upshift: ignition cut, rpm falls to the next gear
        target = fromRpm + (toRpm - fromRpm) * ease(k);
      } else {
        // downshift: rev-match blip
        const blip = Math.sin(Math.PI * Math.min(1, k * 1.15)) * Math.max(0, toRpm - fromRpm) * 0.25;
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

    // rpm inertia: engine responds quickly but not instantly
    const rate = this.shiftTimer > 0 ? 22 : (target > this.rpm ? 9 + throttle * 8 : 7);
    if (this.rpm < p.idle * 0.9 && running) {
      // just started: handled by caller via start animation; still ease
    }
    this.rpm += (target - this.rpm) * Math.min(1, dt * rate);
    this.prevThrottle = throttle;
    return this.rpm;
  }

  launchSpeed() {
    const p = this.preset;
    // speed where 1st gear reaches ~1.6x idle
    const wheelRpm = (p.idle * 1.6) / (p.gears[0] * p.finalDrive);
    return Math.max(8, wheelRpm * WHEEL_CIRCUMFERENCE_M * 60 / 1000);
  }

  beginShift(next, m, speedKmh) {
    this.shiftFrom = this.gear;
    this.shiftDuration = this.preset.shiftTime ? this.preset.shiftTime * (this.mode === 'sport' ? 0.8 : 1.4) : m.shiftTime;
    this.shiftTimer = this.shiftDuration;
    this.events.push(next > this.gear ? 'upshift' : 'downshift');
    this.gear = next;
    this.shiftCooldown = 0.9;
  }
}

function ease(k) { return k * k * (3 - 2 * k); }
function performanceNow() { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }

/** Simple longitudinal vehicle model for Demo / Pedal mode. Returns new speed km/h. */
export function demoStep(speedKmh, throttle, brake, dt, preset) {
  const v = speedKmh / 3.6;
  const power = preset && preset.id === 'muscle-v8' ? 1.05 : 1;
  const accel = throttle * 4.6 * power * (1 - Math.min(0.75, v / 95)) - brake * 7.5;
  const drag = 0.12 + 0.00045 * v * v + (throttle < 0.02 ? 0.35 : 0); // engine braking
  let nv = v + (accel - (v > 0.05 ? drag : 0)) * dt;
  if (nv < 0) nv = 0;
  if (throttle < 0.01 && brake < 0.01 && nv < 0.15) nv = 0;
  return nv * 3.6;
}
