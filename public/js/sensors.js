// Revline sensor inputs: GPS speed, phone accelerometer, fusion.

const G = 9.80665;

export function haversine(a, b) {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLon = (b.lon - a.lon) * toRad;
  const la1 = a.lat * toRad, la2 = b.lat * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export class Sensors {
  constructor(onStatus) {
    this.onStatus = onStatus || (() => {});
    this.gps = { state: 'off', speedKmh: null, accuracy: null, lastFix: 0, raw: null };
    this.motion = { state: 'off', supported: typeof window !== 'undefined' && 'DeviceMotionEvent' in window };
    this.watchId = null;
    this.lastPos = null;
    this.gpsSpeed = 0;       // smoothed km/h
    this.gpsAccel = 0;       // m/s^2 derived from GPS speed
    this.prevGpsSpeed = 0;
    this.prevGpsTime = 0;

    this.gravity = null;     // baseline gravity vector
    this.calibGravity = null;
    this.forward = null;     // learned/assumed forward unit vector
    this.forwardSign = 1;
    this.longAccel = 0;      // m/s^2, filtered, forward positive
    this.accelSpeed = 0;     // km/h integrated (accel-only)
    this.motionSamples = 0;
    this.lastMotionTime = 0;
    this.corr = 0;           // correlation accumulator for sign learning
    this.axisEnergy = [0, 0, 0];

    this._onMotion = (e) => this.handleMotion(e);
  }

  // ---------------- GPS ----------------
  startGps() {
    if (!('geolocation' in navigator)) { this.gps.state = 'unsupported'; return; }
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
    if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
    this.gps.state = 'off';
  }

  handlePosition(pos) {
    const c = pos.coords;
    const t = pos.timestamp || Date.now();
    if (this.lastPos && t <= this.lastPos.t) return; // non-increasing timestamp
    let speed = null; // m/s
    if (typeof c.speed === 'number' && isFinite(c.speed) && c.speed >= 0) {
      speed = c.speed;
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
      // reject impossible jumps (> 15 m/s^2 change)
      if (this.lastPos && this.gps.speedKmh !== null) {
        const dt = Math.max(0.2, (t - this.lastPos.t) / 1000);
        const prev = this.gps.speedKmh / 3.6;
        if (Math.abs(speed - prev) / dt > 15 && speed > prev) speed = prev + 15 * dt;
      }
      const kmh = speed * 3.6;
      const alpha = kmh < 2 ? 0.6 : 0.45;
      const smoothed = this.gps.speedKmh === null ? kmh : this.gps.speedKmh + (kmh - this.gps.speedKmh) * alpha;
      if (this.prevGpsTime) {
        const dt = (t - this.prevGpsTime) / 1000;
        if (dt > 0.2) {
          const a = (smoothed - this.prevGpsSpeed) / 3.6 / dt;
          this.gpsAccel += (a - this.gpsAccel) * 0.5;
        }
      }
      this.prevGpsSpeed = smoothed;
      this.prevGpsTime = t;
      this.gps.speedKmh = smoothed < 1.2 ? 0 : smoothed;
      this.gpsSpeed = this.gps.speedKmh;
    }
    this.lastPos = here;
    this.gps.accuracy = c.accuracy;
    this.gps.lastFix = Date.now();
    this.gps.state = 'locked';
    this.onStatus();
  }

  // ---------------- Motion ----------------
  /** Must be called from a user gesture (iOS permission prompt). */
  async enableMotion() {
    if (!this.motion.supported) { this.motion.state = 'unsupported'; this.onStatus(); return false; }
    try {
      const DME = window.DeviceMotionEvent;
      if (typeof DME.requestPermission === 'function') {
        const res = await DME.requestPermission();
        if (res !== 'granted') { this.motion.state = 'denied'; this.onStatus(); return false; }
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

  handleMotion(e) {
    const now = performance.now();
    let lin = null;
    const a = e.acceleration;
    const ag = e.accelerationIncludingGravity;
    if (ag && ag.x !== null && ag.x !== undefined) {
      // low-pass gravity estimate
      const g = { x: ag.x || 0, y: ag.y || 0, z: ag.z || 0 };
      if (!this.gravity) this.gravity = { ...g };
      else {
        const k = 0.04;
        this.gravity.x += (g.x - this.gravity.x) * k;
        this.gravity.y += (g.y - this.gravity.y) * k;
        this.gravity.z += (g.z - this.gravity.z) * k;
      }
    }
    if (a && a.x !== null && a.x !== undefined && (a.x || a.y || a.z)) {
      lin = { x: a.x || 0, y: a.y || 0, z: a.z || 0 };
    } else if (ag && ag.x !== null && ag.x !== undefined && this.gravity) {
      const base = this.calibGravity || this.gravity;
      lin = { x: (ag.x || 0) - base.x, y: (ag.y || 0) - base.y, z: (ag.z || 0) - base.z };
    }
    if (!lin) return;
    this.motionSamples++;
    if (this.motion.state !== 'on') { this.motion.state = 'on'; this.onStatus(); }

    const fwd = this.forwardVector();
    let longitudinal = lin.x * fwd.x + lin.y * fwd.y + lin.z * fwd.z;
    longitudinal *= this.forwardSign;

    // learn sign from GPS acceleration when clearly accelerating or braking
    if (this.gps.state === 'locked' && Math.abs(this.gpsAccel) > 0.8) {
      const raw = lin.x * fwd.x + lin.y * fwd.y + lin.z * fwd.z;
      this.corr += raw * this.gpsAccel;
      if (this.corr < -3) { this.forwardSign = -1; this.corr = 0; }
      else if (this.corr > 3) { this.forwardSign = 1; this.corr = 0; }
      this.corr *= 0.995;
    }

    // reject spikes
    if (Math.abs(longitudinal) > 12) longitudinal = Math.sign(longitudinal) * 12;
    this.longAccel += (longitudinal - this.longAccel) * 0.35;

    // integrate for accel-only mode
    const dt = this.lastMotionTime ? Math.min(0.1, (now - this.lastMotionTime) / 1000) : 0.016;
    this.lastMotionTime = now;
    const la = Math.abs(this.longAccel) < 0.25 ? 0 : this.longAccel; // dead zone
    let v = this.accelSpeed / 3.6 + la * dt;
    // gentle decay toward GPS speed if GPS is fresh, otherwise slow decay to limit drift
    const gpsFresh = this.gps.state === 'locked' && Date.now() - this.gps.lastFix < 3000;
    if (gpsFresh) v += ((this.gpsSpeed / 3.6) - v) * Math.min(1, dt * 0.6);
    else v *= Math.exp(-dt * 0.12);
    if (v < 0) v = 0;
    if (v > 70) v = 70;
    this.accelSpeed = v * 3.6;
  }

  /**
   * Forward axis in device coordinates.
   * Flat (gravity mostly on z): forward is the top of the phone (-/+ y... top is +y).
   * Upright portrait (gravity on y): forward points out the back of the phone, -z, if screen faces the driver.
   * Upright landscape (gravity on x): forward is -z as well.
   */
  forwardVector() {
    const g = this.calibGravity || this.gravity;
    if (!g) return { x: 0, y: 1, z: 0 };
    const ax = Math.abs(g.x), ay = Math.abs(g.y), az = Math.abs(g.z);
    let f;
    if (az >= ax && az >= ay) {
      // lying flat: top edge (+y) points toward the windshield
      f = { x: 0, y: 1, z: 0 };
    } else {
      // upright in a mount: back of the phone faces forward
      f = { x: 0, y: 0, z: -1 };
    }
    // project onto horizontal plane (remove gravity component)
    const n = Math.hypot(g.x, g.y, g.z) || 1;
    const gx = g.x / n, gy = g.y / n, gz = g.z / n;
    const d = f.x * gx + f.y * gy + f.z * gz;
    let px = f.x - d * gx, py = f.y - d * gy, pz = f.z - d * gz;
    const pn = Math.hypot(px, py, pz);
    if (pn < 0.2) return f;
    return { x: px / pn, y: py / pn, z: pz / pn };
  }

  /** Capture current orientation as the stationary baseline. */
  calibrate() {
    if (this.gravity) this.calibGravity = { ...this.gravity };
    this.longAccel = 0;
    this.accelSpeed = this.gps.state === 'locked' ? this.gpsSpeed : 0;
    this.corr = 0;
    return !!this.calibGravity;
  }

  get gForce() { return this.longAccel / G; }
}
