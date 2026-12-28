// Revline sensor inputs: GPS speed, phone accelerometer, adaptive bias, and complementary fusion.
// Pure logic (no DOM): imported by both main.js and Node simulation tests.

const G = 9.80665;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function haversine(a, b) {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLon = (b.lon - a.lon) * toRad;
  const la1 = a.lat * toRad, la2 = b.lat * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function norm3(v) {
  const m = Math.hypot(v.x, v.y, v.z);
  return m > 1e-6 ? { x: v.x / m, y: v.y / m, z: v.z / m } : null;
}

function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function projectHorizontal(v, gUnit) {
  if (!gUnit) return { ...v };
  const d = dot3(v, gUnit);
  return { x: v.x - d * gUnit.x, y: v.y - d * gUnit.y, z: v.z - d * gUnit.z };
}

/** Soft deadzone around zero so road vibration maps cleanly to 0 without a step jump. */
export function applyDeadzone(val, dz) {
  const a = Math.abs(val);
  if (a <= dz) return 0;
  return Math.sign(val) * (a - dz);
}

/** Realistic aerodynamic + rolling cruise load (0.04..0.15 at road speed, 0 when stopped). */
export function computeCruiseLoad(speedKmh) {
  if (speedKmh < 3) return 0;
  const s = clamp(speedKmh / 130, 0, 1.3);
  return clamp(0.04 + 0.10 * s * s, 0.04, 0.15);
}

/**
 * Map instantaneous signed longitudinal acceleration (m/s^2) and road speed (km/h)
 * to instantaneous target engine load (0..1).
 * - Braking / lift-off (aLong < -0.22): immediate 0.0
 * - Steady cruise (-0.22 <= aLong <= 0.18): quiet realistic cruiseLoad
 * - Accelerating (aLong > 0.18): smooth ramp up to 1.0 around ~3.4 m/s^2 (~0.35 g)
 */
export function computeTargetLoad(aLong, speedKmh) {
  const cruise = computeCruiseLoad(speedKmh);
  if (aLong < -0.22) return 0;
  if (aLong <= 0.18) {
    // gentle taper toward 0 during light coasting (-0.22..0)
    if (aLong < 0) return cruise * (1 + aLong / 0.22);
    return cruise;
  }
  const drive = clamp((aLong - 0.18) / 3.2, 0, 1);
  return clamp(cruise + Math.pow(drive, 0.85) * (1 - cruise * 0.5), 0, 1);
}

export class Sensors {
  constructor(onStatus) {
    this.onStatus = onStatus || (() => {});
    this.gps = { state: 'off', speedKmh: null, accuracy: null, lastFix: 0, rawKmh: null };
    this.motion = {
      state: 'off',
      supported: typeof window !== 'undefined' && 'DeviceMotionEvent' in window,
      source: 'none', // 'linear' | 'gravity-sub' | 'none'
      aligned: false,
    };
    this.watchId = null;
    this.lastPos = null;
    this.gpsSpeed = 0;       // smoothed km/h
    this.gpsAccel = 0;       // m/s^2 derived from GPS speed deltas
    this.prevRawGpsMs = null;
    this.prevGpsTime = 0;

    this.gravity = null;     // smoothed gravity vector (m/s^2)
    this.calibGravity = null;
    this.learnedForward = null; // 3D unit vector learned from GPS acceleration
    this.oppositeCount = 0;

    this.bias = 0;           // adaptive DC offset on longitudinal axis (m/s^2)
    this.steadyTime = 0;     // seconds spent at steady speed / stationary
    this.rawLong = 0;        // latest raw signed longitudinal accel before bias removal
    this.filteredLong = 0;   // time-based LPF unbiased longitudinal accel (m/s^2)
    this.longAccel = 0;      // deadzoned longitudinal accel used for fusion & load (m/s^2)

    this.fusedSpeed = 0;     // km/h complementary GPS + accel speed
    this.accelSpeed = 0;     // km/h accel-only integrated speed
    this.load = 0;           // 0..1 smoothed engine load (fast attack, fast release)
    this.targetLoad = 0;

    this.motionSamples = 0;
    this.lastMotionTime = 0;
    this.linHistory = [];    // ring buffer of { t, x, y, z } horizontal linear accel for GPS alignment

    this._onMotion = (e) => this.handleMotion(e);
  }

  // ---------------- GPS ----------------
  startGps() {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      this.gps.state = 'unsupported';
      return;
    }
    if (this.watchId !== null) return;
    this.gps.state = 'waiting';
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => this.handlePosition(pos),
      (err) => {
        this.gps.state = err && err.code === 1 ? 'denied' : 'error';
        this.onStatus();
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  }

  stopGps() {
    if (this.watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.watchId);
    }
    this.watchId = null;
    this.gps.state = 'off';
  }

  handlePosition(pos, nowMs) {
    const c = pos.coords;
    const now = nowMs !== undefined ? nowMs : Date.now();
    const t = pos.timestamp || now;
    if (this.lastPos && t <= this.lastPos.t) return; // ignore non-increasing timestamps

    let speed = null; // m/s
    let fromDoppler = false;
    if (typeof c.speed === 'number' && Number.isFinite(c.speed) && c.speed >= 0) {
      speed = c.speed;
      fromDoppler = true;
    } else if (this.lastPos) {
      const dt = (t - this.lastPos.t) / 1000;
      if (dt > 0.2 && dt < 10) {
        const d = haversine(this.lastPos, { lat: c.latitude, lon: c.longitude });
        const noise = Math.max(3, (c.accuracy || 10) * 0.5);
        if (d < noise && this.gpsSpeed < 4) speed = 0;
        else speed = d / dt;
      }
    }

    const here = { lat: c.latitude, lon: c.longitude, t };
    if (speed !== null) {
      // Reject physically impossible single-tick spikes (> 12 m/s^2)
      if (this.lastPos && this.prevRawGpsMs !== null) {
        const dt = Math.max(0.2, (t - this.lastPos.t) / 1000);
        const delta = speed - this.prevRawGpsMs;
        if (delta / dt > 12) speed = this.prevRawGpsMs + 12 * dt;
        else if (delta / dt < -14) speed = Math.max(0, this.prevRawGpsMs - 14 * dt);
      }

      const rawKmh = speed * 3.6;
      this.gps.rawKmh = rawKmh;

      // Compute GPS acceleration from raw unsmoothed speed delta so it doesn't linger for seconds after lift-off
      if (this.prevGpsTime && this.prevRawGpsMs !== null) {
        const dt = (t - this.prevGpsTime) / 1000;
        if (dt >= 0.25 && dt <= 3.5) {
          const instAccel = clamp((speed - this.prevRawGpsMs) / dt, -10, 10);
          // Light 2-tick smoothing so 1 Hz GPS jitter is tame without multi-second lag
          this.gpsAccel = this.gpsAccel * 0.3 + instAccel * 0.7;

          // Time-matched forward-axis alignment: compare GPS acceleration window with
          // mean horizontal linear acceleration recorded over that exact same window!
          const accOk = !c.accuracy || c.accuracy <= 25;
          if (accOk && rawKmh > 8 && instAccel > 0.75 && this.motion.state === 'on') {
            this._alignForwardFromWindow(this.prevGpsTime - 250, t);
          }
        }
      }

      // Doppler speed is already clean: use responsive alpha=0.75; haversine uses 0.55
      const alpha = rawKmh < 2 ? 0.8 : (fromDoppler ? 0.75 : 0.55);
      const smoothed = this.gps.speedKmh === null
        ? rawKmh
        : this.gps.speedKmh + (rawKmh - this.gps.speedKmh) * alpha;

      this.prevRawGpsMs = speed;
      this.prevGpsTime = t;
      this.gps.speedKmh = smoothed < 1.2 ? 0 : smoothed;
      this.gpsSpeed = this.gps.speedKmh;
    }

    this.lastPos = here;
    this.gps.accuracy = c.accuracy;
    this.gps.lastFix = now;
    this.gps.state = 'locked';
    this.onStatus();
  }

  _alignForwardFromWindow(tStart, tEnd) {
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let i = this.linHistory.length - 1; i >= 0; i--) {
      const s = this.linHistory[i];
      if (s.t < tStart) break;
      if (s.t <= tEnd) {
        sx += s.x; sy += s.y; sz += s.z; n++;
      }
    }
    if (n < 3) return;
    const mean = { x: sx / n, y: sy / n, z: sz / n };
    const mag = Math.hypot(mean.x, mean.y, mean.z);
    if (mag < 0.45) return; // too small to trust direction

    const gUnit = this.gravityUnit();
    const hMean = projectHorizontal(mean, gUnit);
    const u = norm3(hMean);
    if (!u) return;

    const current = this.forwardVector();
    const alignment = dot3(u, current);
    if (!this.learnedForward) {
      this.learnedForward = u;
      this.oppositeCount = 0;
      this.motion.aligned = true;
    } else if (alignment < -0.5) {
      // Require 2 consistent acceleration events before flipping 180 deg
      this.oppositeCount++;
      if (this.oppositeCount >= 2) {
        this.learnedForward = u;
        this.oppositeCount = 0;
        this.bias = 0;
        this.motion.aligned = true;
      }
    } else {
      this.oppositeCount = 0;
      const blended = norm3({
        x: this.learnedForward.x * 0.72 + u.x * 0.28,
        y: this.learnedForward.y * 0.72 + u.y * 0.28,
        z: this.learnedForward.z * 0.72 + u.z * 0.28,
      });
      if (blended) {
        this.learnedForward = blended;
        this.motion.aligned = true;
      }
    }
  }

  // ---------------- Motion ----------------
  /** Must be called from a user gesture (iOS permission prompt). */
  async enableMotion() {
    if (!this.motion.supported) {
      this.motion.state = 'unsupported';
      this.onStatus();
      return false;
    }
    try {
      const DME = window.DeviceMotionEvent;
      if (typeof DME.requestPermission === 'function') {
        const res = await DME.requestPermission();
        if (res !== 'granted') {
          this.motion.state = 'denied';
          this.onStatus();
          return false;
        }
      }
    } catch (e) {
      this.motion.state = 'denied';
      this.onStatus();
      return false;
    }
    if (this.motion.state !== 'on') {
      window.addEventListener('devicemotion', this._onMotion, { passive: true });
      this.motion.state = 'waiting';
    }
    this.onStatus();
    return true;
  }

  handleMotion(e, nowMs) {
    const now = nowMs !== undefined ? nowMs : Date.now();
    const dt = this.lastMotionTime ? clamp((now - this.lastMotionTime) / 1000, 0.002, 0.1) : 0.016;
    this.lastMotionTime = now;

    const a = e.acceleration;
    const ag = e.accelerationIncludingGravity;
    const hasLinear = !!(a && Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z));
    const hasAg = !!(ag && Number.isFinite(ag.x) && Number.isFinite(ag.y) && Number.isFinite(ag.z));

    // Update gravity vector:
    // If both ag and OS-fused linear a exist, (ag - a) is the exact gyro-stabilized gravity vector!
    if (hasAg) {
      const gInst = hasLinear
        ? { x: ag.x - a.x, y: ag.y - a.y, z: ag.z - a.z }
        : { x: ag.x, y: ag.y, z: ag.z };
      if (!this.gravity) {
        this.gravity = { ...gInst };
      } else {
        const tauG = hasLinear ? 0.25 : 1.5;
        const alphaG = 1 - Math.exp(-dt / tauG);
        this.gravity.x += (gInst.x - this.gravity.x) * alphaG;
        this.gravity.y += (gInst.y - this.gravity.y) * alphaG;
        this.gravity.z += (gInst.z - this.gravity.z) * alphaG;
      }
    }

    let lin = null;
    if (hasLinear) {
      lin = { x: a.x, y: a.y, z: a.z };
      this.motion.source = 'linear';
    } else if (hasAg && this.gravity) {
      const base = this.calibGravity || this.gravity;
      lin = { x: ag.x - base.x, y: ag.y - base.y, z: ag.z - base.z };
      this.motion.source = 'gravity-sub';
    }
    if (!lin) return;

    this.motionSamples++;
    if (this.motion.state !== 'on') {
      this.motion.state = 'on';
      this.onStatus();
    }

    // Project linear acceleration onto horizontal plane (rejects vertical bumps/potholes)
    const gUnit = this.gravityUnit();
    const linH = projectHorizontal(lin, gUnit);

    // Record in ring buffer (last 3.5 s) for time-aligned GPS forward learning
    this.linHistory.push({ t: now, x: linH.x, y: linH.y, z: linH.z });
    const cutoff = now - 3500;
    while (this.linHistory.length > 0 && this.linHistory[0].t < cutoff) {
      this.linHistory.shift();
    }

    // Strictly signed projection onto forward unit vector (rejects lateral cornering G)
    const fwd = this.forwardVector();
    const rawLong = clamp(dot3(linH, fwd), -12, 12);
    this.rawLong = rawLong;

    // Adaptive zero-bias tracker:
    // Absorbs road incline, slight mount shift, or gravity-filter residual whenever speed is steady.
    const gpsFresh = this.gps.state === 'locked' && (now - this.gps.lastFix) < 3500;
    const gpsSteady = gpsFresh && (this.gpsSpeed < 1.5 || Math.abs(this.gpsAccel) < 0.28);
    const accelQuiet = !gpsFresh && Math.abs(rawLong - this.bias) < 0.55;

    if (gpsSteady || accelQuiet) {
      this.steadyTime += dt;
    } else {
      this.steadyTime = 0;
    }

    if (gpsFresh && this.gpsSpeed < 1.5 && Math.abs(rawLong - this.bias) < 2.5) {
      // Stationary: quickly zero any tilt bias
      const alphaB = 1 - Math.exp(-dt / 0.55);
      this.bias = clamp(this.bias + (rawLong - this.bias) * alphaB, -2.5, 2.5);
    } else if (gpsSteady && this.steadyTime > 0.45 && Math.abs(rawLong - this.bias) < 2.0) {
      // Steady cruise: trim road slope / mount shift bias smoothly
      const alphaB = 1 - Math.exp(-dt / 1.4);
      this.bias = clamp(this.bias + (rawLong - this.bias) * alphaB, -2.5, 2.5);
    } else if (accelQuiet && this.steadyTime > 1.5) {
      // Accel-only mode without GPS: slow bleed so tilt doesn't stick forever
      const alphaB = 1 - Math.exp(-dt / 3.5);
      this.bias = clamp(this.bias + (rawLong - this.bias) * alphaB, -2.5, 2.5);
    }

    // Time-based low-pass filter (~110 ms) to reject road vibration without sluggishness
    const unbiased = rawLong - this.bias;
    const alphaLpf = 1 - Math.exp(-dt / 0.11);
    this.filteredLong += (unbiased - this.filteredLong) * alphaLpf;

    // Deadzone (~0.20 m/s^2) so noise around 0 maps cleanly to 0
    this.longAccel = applyDeadzone(this.filteredLong, 0.20);

    // Accel-only velocity integration (used when mode === 'accel' or no GPS lock)
    let v = this.accelSpeed / 3.6 + this.longAccel * dt;
    if (gpsFresh) {
      v += ((this.gpsSpeed / 3.6) - v) * (1 - Math.exp(-dt / 1.2));
    } else {
      v *= Math.exp(-dt * 0.18);
    }
    this.accelSpeed = clamp(v, 0, 70) * 3.6;
  }

  gravityUnit() {
    const g = this.calibGravity || this.gravity;
    return g ? norm3(g) : null;
  }

  /**
   * Horizontal forward unit vector in device coordinates.
   * Uses GPS-learned vector when available, otherwise a sensible default for flat vs upright/angled mount.
   */
  forwardVector() {
    const gUnit = this.gravityUnit();
    if (this.learnedForward) {
      const h = projectHorizontal(this.learnedForward, gUnit);
      const u = norm3(h);
      if (u) return u;
    }
    if (!gUnit) return { x: 0, y: 1, z: 0 };
    const ax = Math.abs(gUnit.x), ay = Math.abs(gUnit.y), az = Math.abs(gUnit.z);
    // Flat on console -> top edge (+y) faces forward; upright/angled mount -> back (-z) faces forward
    const def = (az >= ax && az >= ay) ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: -1 };
    const h = projectHorizontal(def, gUnit);
    return norm3(h) || def;
  }

  /** Capture current orientation as stationary baseline and zero bias. */
  calibrate() {
    if (this.gravity) this.calibGravity = { ...this.gravity };
    this.learnedForward = null;
    this.oppositeCount = 0;
    this.motion.aligned = false;
    this.bias = this.rawLong;
    this.filteredLong = 0;
    this.longAccel = 0;
    this.load = 0;
    this.targetLoad = 0;
    this.steadyTime = 0;
    this.accelSpeed = this.gps.state === 'locked' ? this.gpsSpeed : 0;
    this.fusedSpeed = this.accelSpeed;
    return !!this.calibGravity;
  }

  /**
   * Advance sensor fusion and decoupled engine load for one animation frame.
   * mode: 'auto' | 'gps' | 'accel'
   * Returns { speedKmh, longAccel, load, targetLoad, source, gpsFresh, motionOn }.
   */
  step(dt, mode, nowMs) {
    const now = nowMs !== undefined ? nowMs : Date.now();
    const gpsAge = this.gps.lastFix ? (now - this.gps.lastFix) : Infinity;
    const gpsFresh = this.gps.state === 'locked' && gpsAge < 4000;
    const motionFresh = this.motion.state === 'on' && (now - this.lastMotionTime) < 1500;

    // Decay stale GPS acceleration if no new fix has arrived for > 1.2 s
    if (gpsAge > 1200) {
      this.gpsAccel *= Math.exp(-dt / 0.35);
      if (Math.abs(this.gpsAccel) < 0.05) this.gpsAccel = 0;
    }

    let speedKmh = 0;
    let source = '';
    let aLongForLoad = 0;

    if (mode === 'gps') {
      if (gpsFresh) {
        // Smoothly interpolate toward GPS speed so 1 Hz updates don't cause harsh RPM steps
        const alphaS = 1 - Math.exp(-dt / 0.22);
        speedKmh = this.fusedSpeed + (this.gpsSpeed - this.fusedSpeed) * alphaS;
        if (this.gpsSpeed < 1 && speedKmh < 1) speedKmh = 0;
        source = 'GPS';
      } else {
        speedKmh = this.fusedSpeed * Math.exp(-dt * 0.5);
        source = 'GPS (no fix)';
      }
      aLongForLoad = gpsFresh ? applyDeadzone(this.gpsAccel, 0.22) : 0;
    } else if (mode === 'accel') {
      if (motionFresh) {
        speedKmh = this.accelSpeed;
        aLongForLoad = this.longAccel;
        source = 'Accelerometer';
      } else if (gpsFresh) {
        speedKmh = this.gpsSpeed;
        aLongForLoad = applyDeadzone(this.gpsAccel, 0.22);
        source = 'Accel (enable motion)';
      } else {
        speedKmh = 0;
        aLongForLoad = 0;
        source = 'Accel (enable motion)';
      }
    } else {
      // Auto mode: complementary GPS + accelerometer velocity fusion
      if (gpsFresh && motionFresh) {
        const vGps = this.gpsSpeed / 3.6;
        // Predict sub-second delta from deadzoned longitudinal accel
        const vPred = this.fusedSpeed / 3.6 + this.longAccel * dt;
        // Strong anchor back to GPS (tau = 0.45 s) so speed never runs away or stays high when coasting
        const kGps = 1 - Math.exp(-dt / 0.45);
        let vFused = vPred + (vGps - vPred) * kGps;
        // Hard innovation clamp: fused speed can never stray > 3.5 m/s (~12.6 km/h) from GPS
        vFused = clamp(vFused, Math.max(0, vGps - 3.5), vGps + 3.5);
        if (this.gpsSpeed < 1.5 && Math.abs(this.longAccel) < 0.25) {
          vFused *= Math.exp(-dt / 0.15);
          if (vFused < 0.2) vFused = 0;
        }
        speedKmh = Math.max(0, vFused * 3.6);
        // Load is driven directly by instantaneous longitudinal acceleration!
        aLongForLoad = this.longAccel;
        source = this.motion.aligned ? 'GPS + Accel ✓' : 'GPS + Accel';
      } else if (gpsFresh) {
        const alphaS = 1 - Math.exp(-dt / 0.22);
        speedKmh = this.fusedSpeed + (this.gpsSpeed - this.fusedSpeed) * alphaS;
        aLongForLoad = applyDeadzone(this.gpsAccel, 0.22);
        source = 'GPS';
      } else if (motionFresh) {
        speedKmh = this.accelSpeed;
        aLongForLoad = this.longAccel;
        source = 'Accelerometer';
      } else {
        speedKmh = 0;
        aLongForLoad = 0;
        source = 'Waiting for sensors';
      }
    }

    this.fusedSpeed = speedKmh;

    // Decoupled Engine Load (0..1) with fast attack and fast release
    const target = computeTargetLoad(aLongForLoad, speedKmh);
    this.targetLoad = target;
    let tau;
    if (target > this.load) {
      tau = 0.075; // 75 ms attack: snappy throttle response
    } else if (aLongForLoad < -0.35) {
      tau = 0.085; // 85 ms release on regen/braking: immediate shutoff
    } else {
      tau = 0.13;  // 130 ms release to cruise: drops within ~200-250 ms
    }
    this.load += (target - this.load) * (1 - Math.exp(-dt / tau));
    if (this.load < 0.005 && target === 0) this.load = 0;

    return {
      speedKmh,
      longAccel: aLongForLoad,
      load: this.load,
      targetLoad: target,
      source,
      gpsFresh,
      motionOn: motionFresh,
    };
  }

  get gForce() { return this.longAccel / G; }
}
