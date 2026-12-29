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
/** Kinderwagen: gentle stroller pushes (~0.15-1.2 m/s^2) map to lively throttle load. */
export function computeStrollerLoad(aLong, speedKmh) {
  const cruise = speedKmh < 0.4 ? 0 : 0.10;
  if (aLong < -0.08) return 0;
  if (aLong <= 0.06) {
    if (aLong < 0) return cruise * (1 + aLong / 0.08);
    return cruise;
  }
  const drive = clamp((aLong - 0.06) / 1.0, 0, 1);
  return clamp(cruise + Math.pow(drive, 0.65) * (1 - cruise), 0, 1);
}

/**
 * Sledge: a sled run is driven by gravity. Downhill pulls of ~0.3-2.5 m/s^2 and push-offs map to a
 * punchy throttle, steady gliding keeps a lively cruise load, and heel braking / snow drag
 * (aLong < -0.15) drops the load to 0 immediately for overrun pops and engine braking.
 */
export function computeSledgeLoad(aLong, speedKmh) {
  const cruise = speedKmh < 1.5 ? 0 : 0.10 + 0.10 * clamp(speedKmh / 40, 0, 1);
  if (aLong < -0.15) return 0;
  if (aLong <= 0.08) {
    if (aLong < 0) return cruise * (1 + aLong / 0.15);
    return cruise;
  }
  const drive = clamp((aLong - 0.08) / 1.9, 0, 1);
  return clamp(cruise + Math.pow(drive, 0.7) * (1 - cruise), 0, 1);
}

/**
 * Bike: pedalling accelerations of ~0.25-1.8 m/s^2 and downhill pulls map to a lively throttle, steady
 * cruising keeps a light cadence load, coasting tapers it, and braking (aLong < -0.13) drops the load
 * to 0 at once for overrun pops and engine braking.
 */
export function computeBikeLoad(aLong, speedKmh) {
  const cruise = speedKmh < 1.2 ? 0 : 0.08 + 0.08 * clamp(speedKmh / 30, 0, 1);
  if (aLong < -0.13) return 0;
  if (aLong <= 0.07) {
    if (aLong < 0) return cruise * (1 + aLong / 0.13);
    return cruise;
  }
  const drive = clamp((aLong - 0.07) / 1.6, 0, 1);
  return clamp(cruise + Math.pow(drive, 0.7) * (1 - cruise), 0, 1);
}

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
    this.stroller = false;   // Kinderwagen mode: walking-speed sensitivity
    this.sledge = false;     // Sledge mode: 0-45 km/h sled-run sensitivity
    this.bike = false;       // Bike mode: 0-35 km/h bicycle sensitivity (between Kinderwagen and Sledge)
    this.load = 0;           // 0..1 smoothed engine load (fast attack, fast release)
    this.targetLoad = 0;

    this.motionSamples = 0;
    this.lastMotionTime = 0;
    this.linHistory = [];    // ring buffer of { t, x, y, z } horizontal linear accel for GPS alignment

    // Tunnel / GPS-dropout handling
    this.lastSeenT = 0;          // latest GPS timestamp seen (accepted or rejected)
    this.lastAcceptedPos = null; // last accepted coordinates
    this.lastGoodFix = 0;        // wall-clock ms of last accepted fix
    this.hadGoodFix = false;
    this.rejectedStreak = 0;
    this.lastRejectAt = 0;
    this.rejectReason = '';
    this.tunnel = false;         // true while dead-reckoning / holding through a GPS dropout
    this.tunnelSince = 0;
    this.reacquire = [];         // candidate good fixes while in tunnel
    this.blendUntil = 0;         // gentle GPS blend window after tunnel exit
    this.drSpeed = 0;            // km/h dead-reckoned speed
    this.holdSpeed = 0;          // km/h held speed for GPS-only tunnel
    this.lastStepNow = 0;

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
    if (this.lastSeenT && t <= this.lastSeenT) return; // ignore non-increasing timestamps
    this.lastSeenT = t;

    const acc = typeof c.accuracy === 'number' && Number.isFinite(c.accuracy) ? c.accuracy : null;
    const ref = this.tunnel ? this.drSpeed : this.fusedSpeed; // km/h reference for plausibility
    const motionFresh = this.motion.state === 'on' && (now - this.lastMotionTime) < 1500;

    const reject = (reason) => {
      this.rejectedStreak++;
      this.lastRejectAt = now;
      this.rejectReason = reason;
      this.gps.accuracy = acc;
      // Do NOT touch gpsSpeed, gpsAccel, lastGoodFix, bias or alignment.
      this.onStatus();
    };

    // Gate 1: poor accuracy (tunnel mouth / inside tunnel / urban canyon)
    if (acc !== null && acc > 35) { reject('accuracy'); return; }

    let speed = null; // m/s
    let fromDoppler = false;
    const hasDoppler = typeof c.speed === 'number' && Number.isFinite(c.speed) && c.speed >= 0;
    const prevPos = this.lastAcceptedPos;
    if (hasDoppler) {
      speed = c.speed;
      fromDoppler = true;
    } else if (prevPos) {
      const dt = (t - prevPos.t) / 1000;
      if (dt > 0.2 && dt < 10) {
        const d = haversine(prevPos, { lat: c.latitude, lon: c.longitude });
        if (d < 1.0 && ref > 5) {
          // Frozen / duplicate coordinates with no speed: not a real stop.
          reject('frozen');
          return;
        }
        const noise = this.stroller ? Math.max(0.8, (acc || 10) * 0.12) : this.bike ? Math.max(1.2, (acc || 10) * 0.2) : (this.sledge ? Math.max(1.5, (acc || 10) * 0.25) : Math.max(3, (acc || 10) * 0.5));
        if (d < noise && this.gpsSpeed < 4) speed = 0;
        else speed = d / dt;
      }
    } else if (!prevPos) {
      // first fix without speed: accept position only
    }

    if (speed !== null && this.hadGoodFix) {
      const kmh = speed * 3.6;
      const dtFix = this.prevGpsTime ? Math.max(0.3, (t - this.prevGpsTime) / 1000) : 1;
      const dvdt = (kmh - ref) / 3.6 / dtFix; // m/s^2 implied vs current estimate

      // Gate 2: sudden drop to ~0 while moving and the accelerometer shows no strong braking
      if (kmh < 3 && ref > 15) {
        const braking = motionFresh && this.longAccel < -1.2;
        if (!braking) { reject('drop'); return; }
      }
      // Gate 3: unphysical speed jump when accuracy is mediocre (> 15 m) or unknown-quality
      if (acc !== null && acc > 15 && Math.abs(dvdt) > 12) { reject('jump'); return; }
      // Gate 4: wild spike even with good reported accuracy (e.g. 90 -> 170 km/h in 1 s)
      if (Math.abs(dvdt) > 15) { reject('spike'); return; }
      // Gate 5: while dead-reckoning, a fix far from the dead-reckoned speed needs confirmation
      // (handled by re-acquisition consistency below), but reject absurd ones outright.
      if (this.tunnel && Math.abs(kmh - this.drSpeed) > 60) { reject('tunnel-outlier'); return; }
    }

    const here = { lat: c.latitude, lon: c.longitude, t };

    if (this.tunnel && speed !== null) {
      // Re-acquisition: require 2 consistent good fixes before trusting GPS again.
      const kmh = speed * 3.6;
      const last = this.reacquire[this.reacquire.length - 1];
      if (last && (t - last.t) < 4000 && Math.abs(kmh - last.kmh) < Math.max(8, 0.15 * Math.max(kmh, last.kmh)) + 4 * ((t - last.t) / 1000)) {
        this.reacquire.push({ kmh, t });
      } else {
        this.reacquire = [{ kmh, t }];
      }
      this.lastAcceptedPos = here;
      this.gps.accuracy = acc;
      if (this.reacquire.length >= 2) {
        this.exitTunnel(speed, t, now, fromDoppler);
      }
      this.onStatus();
      return;
    }

    this.acceptFix(speed, fromDoppler, here, t, now, acc, c);
  }

  acceptFix(speed, fromDoppler, here, t, now, acc, c) {
    if (speed !== null) {
      // Clamp (not reject) rare large changes on good fixes, as before
      if (this.lastAcceptedPos && this.prevRawGpsMs !== null) {
        const dt = Math.max(0.2, (t - this.lastAcceptedPos.t) / 1000);
        const delta = speed - this.prevRawGpsMs;
        if (delta / dt > 12) speed = this.prevRawGpsMs + 12 * dt;
        else if (delta / dt < -14) speed = Math.max(0, this.prevRawGpsMs - 14 * dt);
      }

      const rawKmh = speed * 3.6;
      this.gps.rawKmh = rawKmh;

      if (this.prevGpsTime && this.prevRawGpsMs !== null) {
        const dt = (t - this.prevGpsTime) / 1000;
        if (dt >= 0.25 && dt <= 3.5) {
          const instAccel = clamp((speed - this.prevRawGpsMs) / dt, -10, 10);
          this.gpsAccel = this.gpsAccel * 0.3 + instAccel * 0.7;

          const accOk = !acc || acc <= 25;
          if (accOk && !this.tunnel && rawKmh > 8 && instAccel > 0.75 && this.motion.state === 'on') {
            this._alignForwardFromWindow(this.prevGpsTime - 250, t);
          }
        }
      }

      const alpha = rawKmh < 2 ? 0.8 : (fromDoppler ? 0.75 : 0.55);
      const smoothed = this.gps.speedKmh === null
        ? rawKmh
        : this.gps.speedKmh + (rawKmh - this.gps.speedKmh) * alpha;

      this.prevRawGpsMs = speed;
      this.prevGpsTime = t;
      this.gps.speedKmh = smoothed < 1.2 ? 0 : smoothed;
      this.gpsSpeed = this.gps.speedKmh;
      this.hadGoodFix = true;
    }

    this.lastAcceptedPos = here;
    this.lastPos = here;
    this.gps.accuracy = acc;
    if (speed !== null) {
      this.lastGoodFix = now;
      this.gps.lastFix = now;
      this.rejectedStreak = 0;
    }
    this.gps.state = 'locked';
    this.onStatus();
  }

  exitTunnel(speed, t, now, fromDoppler) {
    this.tunnel = false;
    this.reacquire = [];
    this.rejectedStreak = 0;
    // Re-anchor GPS speed directly to the confirmed fix, then blend fused speed gently.
    const kmh = speed * 3.6;
    this.gps.speedKmh = kmh < 1.2 ? 0 : kmh;
    this.gpsSpeed = this.gps.speedKmh;
    this.gps.rawKmh = kmh;
    this.prevRawGpsMs = speed;
    this.prevGpsTime = t;
    this.gpsAccel = 0;
    this.lastGoodFix = now;
    this.gps.lastFix = now;
    this.gps.state = 'locked';
    this.hadGoodFix = true;
    this.blendUntil = now + 1800; // ~1.8 s gentle convergence, no RPM jump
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
    const gpsFresh = this.gps.state === 'locked' && this.lastGoodFix > 0 && (now - this.lastGoodFix) < 3500 && !this.tunnel;
    const gpsSteady = gpsFresh && (this.gpsSpeed < 1.5 || Math.abs(this.gpsAccel) < 0.28);
    // In a tunnel the bias estimate is frozen: stale GPS must not make real acceleration look like bias.
    const accelQuiet = !gpsFresh && !this.tunnel && Math.abs(rawLong - this.bias) < 0.55;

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
    // Sledge: 0.12 m/s^2 keeps push-offs and gravity pulls but ignores sled chatter on bumps.
    // Bike: 0.10 m/s^2 (between Kinderwagen 0.07 and Sledge 0.12) ignores pedal-stroke bob and cobblestone buzz.
    this.longAccel = applyDeadzone(this.filteredLong, this.stroller ? 0.07 : this.bike ? 0.10 : (this.sledge ? 0.12 : 0.20));

    // Accel-only velocity integration (used when mode === 'accel' or no GPS lock).
    // Give lively RPM climb through the gears on positive accel and clean downshift sweeps on braking;
    // only bleed gently when coasting near zero accel so decay never fights active acceleration.
    // Stroller pushes are short and gentle: integrate close to true speed (no car-style boost).
    const gain = this.stroller ? 1.0
      : this.bike ? (this.longAccel > 0 ? 1.15 : 1.3) // steady pedal effort, braking registers promptly
      : this.sledge ? (this.longAccel > 0 ? 1.2 : 1.3) // quick bursts, and braking registers promptly
      : (this.longAccel > 0 ? 1.45 : 1.25);
    let v = this.accelSpeed / 3.6 + this.longAccel * gain * dt;
    if (this.tunnel) {
      // dead-reckoning owns speed in tunnels
    } else if (gpsFresh) {
      v += ((this.gpsSpeed / 3.6) - v) * (1 - Math.exp(-dt / 2.2));
    } else if (Math.abs(this.longAccel) < (this.stroller ? 0.03 : this.bike ? 0.035 : (this.sledge ? 0.04 : 0.05))) {
      // Gentle coasting decay only when neither accelerating nor braking.
      // Sledge: snow drag slows a coasting sled faster than a car rolls.
      // Bike: a coasting bicycle rolls on with little drag, longer than a sled but less than a car.
      v *= Math.exp(-dt / (this.stroller ? 5.0 : this.bike ? 7.0 : (this.sledge ? 6.0 : 8.0)));
      const settle = this.stroller ? 0.3 : this.bike ? 0.6 : (this.sledge ? 0.8 : 1.4); // m/s
      if (v < settle) { v *= Math.exp(-dt / 0.35); if (v < (this.stroller ? 0.04 : this.bike ? 0.07 : (this.sledge ? 0.08 : 0.15))) v = 0; }
    }
    this.accelSpeed = clamp(v, 0, this.stroller ? 3.2 : this.bike ? 12 : (this.sledge ? 15 : 70)) * 3.6; // stroller cap ~11.5 km/h, bike cap ~43 km/h, sledge cap 54 km/h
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
   */
  step(dt, mode, nowMs) {
    const now = nowMs !== undefined ? nowMs : Date.now();
    this.lastStepNow = now;
    const goodAge = this.lastGoodFix ? (now - this.lastGoodFix) : Infinity;
    const gpsFresh = this.gps.state !== 'off' && this.hadGoodFix && goodAge < 4000 && !this.tunnel;
    const motionFresh = this.motion.state === 'on' && (now - this.lastMotionTime) < 1500;

    // ---- Tunnel detection ----
    // Enter when no accepted fix for > 2.4 s, or degraded fixes keep being rejected.
    if (!this.tunnel && this.hadGoodFix && mode !== 'accel' && mode !== 'demo') {
      const lost = goodAge > 2400;
      const degraded = this.rejectedStreak >= 2 && goodAge > 1800;
      if (lost || degraded) {
        this.tunnel = true;
        this.tunnelSince = now;
        this.reacquire = [];
        this.blendUntil = 0;
        this.drSpeed = this.fusedSpeed;
        this.holdSpeed = this.fusedSpeed;
        this.gpsAccel = 0;
      }
    }

    if (gpsFresh && goodAge > 1200) {
      this.gpsAccel *= Math.exp(-dt / 0.35);
      if (Math.abs(this.gpsAccel) < 0.05) this.gpsAccel = 0;
    }

    let speedKmh = 0;
    let source = '';
    let aLongForLoad = 0;
    const blending = !this.tunnel && this.blendUntil > now;

    if (this.tunnel && (mode === 'auto' || mode === 'gps')) {
      if (mode === 'auto' && motionFresh) {
        // Accelerometer dead-reckoning from the tunnel-entry speed.
        let v = this.drSpeed / 3.6 + this.longAccel * dt;
        // Near standstill without forward acceleration, settle to a full stop
        // (the deadzone trims a little of each braking sample, so creep is removed here).
        if (v < 1.6 && this.longAccel <= 0.05) {
          v *= Math.exp(-dt / 0.3);
          if (v < 0.15) v = 0;
        }
        v = clamp(v, 0, 75);
        this.drSpeed = v * 3.6;
        speedKmh = this.drSpeed;
        aLongForLoad = this.longAccel;
        source = 'TUNNEL · Accel dead-reckoning';
      } else {
        // GPS-only (Tesla browser) or motion unavailable: hold last good speed, quiet cruise.
        this.drSpeed = this.holdSpeed;
        speedKmh = this.holdSpeed;
        aLongForLoad = 0; // -> cruise load for this speed
        source = 'TUNNEL · holding speed';
      }
    } else if (mode === 'gps') {
      if (gpsFresh || blending) {
        const tau = blending ? 0.7 : 0.22;
        const alphaS = 1 - Math.exp(-dt / tau);
        speedKmh = this.fusedSpeed + (this.gpsSpeed - this.fusedSpeed) * alphaS;
        if (this.gpsSpeed < (this.stroller ? 0.5 : this.bike ? 0.7 : (this.sledge ? 0.8 : 1)) && speedKmh < (this.stroller ? 0.5 : this.bike ? 0.7 : (this.sledge ? 0.8 : 1))) speedKmh = 0;
        source = blending ? 'GPS re-acquired' : 'GPS';
      } else {
        speedKmh = this.fusedSpeed; // never had GPS yet or waiting: hold, don't slam to 0
        if (!this.hadGoodFix) speedKmh = 0;
        source = 'GPS (no fix)';
      }
      aLongForLoad = (gpsFresh || blending) ? this.gpsDeadzone(this.gpsAccel) : 0;
    } else if (mode === 'accel') {
      if (motionFresh) {
        speedKmh = this.accelSpeed;
        aLongForLoad = this.longAccel;
        source = 'Accelerometer';
      } else if (gpsFresh) {
        speedKmh = this.gpsSpeed;
        aLongForLoad = this.gpsDeadzone(this.gpsAccel);
        source = 'Accel (enable motion)';
      } else {
        speedKmh = 0;
        aLongForLoad = 0;
        source = 'Accel (enable motion)';
      }
    } else {
      // Auto mode: complementary GPS + accelerometer velocity fusion
      if ((gpsFresh || blending) && motionFresh) {
        const vGps = this.gpsSpeed / 3.6;
        const vPred = this.fusedSpeed / 3.6 + this.longAccel * dt;
        const tau = blending ? 0.75 : 0.45;
        const kGps = 1 - Math.exp(-dt / tau);
        let vFused = vPred + (vGps - vPred) * kGps;
        if (!blending) {
          vFused = clamp(vFused, Math.max(0, vGps - 3.5), vGps + 3.5);
        } else {
          // after a tunnel allow a wider band but still limit sudden jumps
          vFused = clamp(vFused, Math.max(0, vGps - 8), vGps + 8);
        }
        const stopBelow = this.stroller ? 0.5 : this.bike ? 0.8 : (this.sledge ? 0.9 : 1.5);
        if (this.gpsSpeed < stopBelow && Math.abs(this.longAccel) < (this.stroller ? 0.1 : this.bike ? 0.14 : (this.sledge ? 0.16 : 0.25))) {
          vFused *= Math.exp(-dt / 0.15);
          if (vFused < (this.stroller ? 0.06 : this.bike ? 0.09 : (this.sledge ? 0.1 : 0.2))) vFused = 0;
        }
        speedKmh = Math.max(0, vFused * 3.6);
        aLongForLoad = this.longAccel;
        source = blending ? 'GPS re-acquired + Accel' : (this.motion.aligned ? 'GPS + Accel ✓' : 'GPS + Accel');
      } else if (gpsFresh || blending) {
        const alphaS = 1 - Math.exp(-dt / (blending ? 0.7 : 0.22));
        speedKmh = this.fusedSpeed + (this.gpsSpeed - this.fusedSpeed) * alphaS;
        aLongForLoad = this.gpsDeadzone(this.gpsAccel);
        source = blending ? 'GPS re-acquired' : 'GPS';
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
    if (this.tunnel) this.drSpeed = speedKmh;

    const target = this.stroller ? computeStrollerLoad(aLongForLoad, speedKmh)
      : this.bike ? computeBikeLoad(aLongForLoad, speedKmh)
      : this.sledge ? computeSledgeLoad(aLongForLoad, speedKmh)
      : computeTargetLoad(aLongForLoad, speedKmh);
    this.targetLoad = target;
    let tau;
    if (target > this.load) {
      tau = 0.075;
    } else if (aLongForLoad < -0.35) {
      tau = 0.085;
    } else {
      tau = 0.13;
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
      tunnel: this.tunnel,
    };
  }

  /** GPS-derived acceleration deadzone for the active vehicle mode. */
  gpsDeadzone(a) {
    return applyDeadzone(a, this.stroller ? 0.08 : this.bike ? 0.10 : (this.sledge ? 0.12 : 0.22));
  }

  get gForce() { return this.longAccel / G; }
}
