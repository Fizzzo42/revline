// Revline main loop: ties sensors, drivetrain, audio and the HUD together.
import { PRESETS, presetById, Drivetrain, demoStep, MODES } from './engine.js';
import { EngineAudio } from './audio.js';
import { Sensors } from './sensors.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const store = {
  get(k, d) { try { const v = localStorage.getItem('revline.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('revline.' + k, JSON.stringify(v)); } catch (e) {} },
};

const state = {
  preset: presetById(store.get('preset', 'muscle-v8')),
  mode: store.get('mode', 'comfort'),
  sensor: store.get('sensor', 'auto'),
  units: store.get('units', 'kmh'),
  volume: store.get('volume', 0.7),
  running: false,
  starting: false,
  speed: 0,          // km/h used by the drivetrain
  throttle: 0,
  pedal: false,
  brake: false,
  demoSpeed: 0,
  prevSpeed: 0,
  fusedSpeed: 0,
  source: '—',
};

const audio = new EngineAudio();
const drive = new Drivetrain(state.preset, state.mode);
const sensors = new Sensors(() => renderPills());

// ---------------- UI setup ----------------
const presetSel = $('preset');
for (const p of PRESETS) {
  const o = document.createElement('option');
  o.value = p.id; o.textContent = p.name + ' · ' + p.tag;
  presetSel.appendChild(o);
}
presetSel.value = state.preset.id;
$('volume').value = Math.round(state.volume * 100);

function setSeg(groupId, attr, value) {
  document.querySelectorAll('#' + groupId + ' button').forEach((b) => {
    b.classList.toggle('active', b.dataset[attr] === value);
    b.setAttribute('aria-pressed', b.dataset[attr] === value ? 'true' : 'false');
  });
}
setSeg('modeSeg', 'mode', state.mode);
setSeg('sensorSeg', 'sensor', state.sensor);
$('units').textContent = state.units === 'mph' ? 'mph' : 'km/h';

presetSel.addEventListener('change', () => {
  state.preset = presetById(presetSel.value);
  store.set('preset', state.preset.id);
  drive.setPreset(state.preset);
  if (audio.ctx) audio.setPreset(state.preset);
  $('engineName').textContent = state.preset.name;
  tach.staticDirty = true;
});
$('engineName').textContent = state.preset.name;

document.querySelectorAll('#modeSeg button').forEach((b) => b.addEventListener('click', () => {
  state.mode = b.dataset.mode;
  drive.setMode(state.mode);
  audio.setSport(state.mode === 'sport');
  store.set('mode', state.mode);
  setSeg('modeSeg', 'mode', state.mode);
}));

document.querySelectorAll('#sensorSeg button').forEach((b) => b.addEventListener('click', async () => {
  state.sensor = b.dataset.sensor;
  store.set('sensor', state.sensor);
  setSeg('sensorSeg', 'sensor', state.sensor);
  if (state.sensor !== 'demo') sensors.startGpsIfNeeded = true;
  if ((state.sensor === 'auto' || state.sensor === 'accel')) {
    if (sensors.motion.state === 'off') await sensors.enableMotion();
  }
  if (state.sensor !== 'demo' && state.sensor !== 'accel') sensors.startGps();
  if (state.sensor === 'accel') sensors.startGps(); // GPS still helps correct drift when available
  updatePedalVisibility();
  renderPills();
}));

$('volume').addEventListener('input', (e) => {
  state.volume = Number(e.target.value) / 100;
  store.set('volume', state.volume);
  audio.setVolume(state.volume);
});

$('units').addEventListener('click', () => {
  state.units = state.units === 'kmh' ? 'mph' : 'kmh';
  store.set('units', state.units);
  $('units').textContent = state.units === 'mph' ? 'mph' : 'km/h';
});

$('calibrate').addEventListener('click', async () => {
  if (sensors.motion.state === 'off' || sensors.motion.state === 'denied') await sensors.enableMotion();
  const ok = sensors.calibrate();
  flash($('calibrate'), ok ? 'Calibrated' : 'Hold still…');
});

function flash(btn, text) {
  const old = btn.dataset.label || btn.textContent;
  btn.dataset.label = old;
  btn.textContent = text;
  setTimeout(() => { btn.textContent = btn.dataset.label; }, 1200);
}

$('fullscreen').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen).call(document.fullscreenElement ? document : document.documentElement);
  } catch (e) { /* not supported (iPhone Safari) */ }
});

// Ignition
$('ignition').addEventListener('click', async () => {
  if (state.starting) return;
  if (state.running) {
    state.running = false;
    audio.stop();
    $('ignition').classList.remove('on');
    $('ignition').querySelector('.lbl').textContent = 'IGNITION';
    return;
  }
  state.starting = true;
  $('ignition').classList.add('starting');
  // request sensors inside the user gesture
  if (state.sensor === 'auto' || state.sensor === 'accel') sensors.enableMotion();
  if (state.sensor !== 'demo') sensors.startGps();
  audio.setVolume(state.volume);
  audio.setSport(state.mode === 'sport');
  const wait = await audio.start(state.preset);
  audio.nodesPreset = state.preset.id;
  const t0 = performance.now();
  const crank = () => {
    const el = (performance.now() - t0) / 1000;
    if (el < wait) {
      drive.rpm = state.preset.turbine ? 200 + el * 300 : 180 + 80 * Math.sin(el * 40);
      requestAnimationFrame(crank);
    } else {
      drive.rpm = state.preset.idle * 1.45; // startup flare
      state.running = true;
      state.starting = false;
      $('ignition').classList.remove('starting');
      $('ignition').classList.add('on');
      $('ignition').querySelector('.lbl').textContent = 'STOP';
    }
  };
  crank();
});

// Pedal
const pedal = $('pedal');
function pedalDown(e) { if (e) e.preventDefault(); state.pedal = true; pedal.classList.add('pressed'); }
function pedalUp() { state.pedal = false; pedal.classList.remove('pressed'); }
pedal.addEventListener('pointerdown', pedalDown);
window.addEventListener('pointerup', pedalUp);
window.addEventListener('pointercancel', pedalUp);
pedal.addEventListener('contextmenu', (e) => e.preventDefault());

const brakeBtn = $('brake');
function brakeDown(e) { if (e) e.preventDefault(); state.brake = true; brakeBtn.classList.add('pressed'); }
function brakeUp() { state.brake = false; brakeBtn.classList.remove('pressed'); }
brakeBtn.addEventListener('pointerdown', brakeDown);
window.addEventListener('pointerup', brakeUp);

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); if (state.sensor !== 'demo' && !state.pedal) { /* pedal works in any mode as an override */ } pedalDown(); }
  if (e.code === 'ArrowDown') { e.preventDefault(); brakeDown(); }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp') pedalUp();
  if (e.code === 'ArrowDown') brakeUp();
});

function updatePedalVisibility() {
  document.body.classList.toggle('demo', state.sensor === 'demo');
}
updatePedalVisibility();

// ---------------- Tachometer ----------------
const canvas = $('tach');
const ctx2d = canvas.getContext('2d');
const tach = { staticDirty: true, staticCanvas: null, w: 0, h: 0, dpr: 1 };

function sizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (rect.width === tach.w && rect.height === tach.h && dpr === tach.dpr) return;
  tach.w = rect.width; tach.h = rect.height; tach.dpr = dpr;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  tach.staticDirty = true;
}
window.addEventListener('resize', () => { tach.staticDirty = true; });

const START_ANG = Math.PI * 0.75;
const END_ANG = Math.PI * 2.25;

function drawStatic() {
  const { w, h, dpr } = tach;
  const off = document.createElement('canvas');
  off.width = Math.round(w * dpr); off.height = Math.round(h * dpr);
  const c = off.getContext('2d');
  c.scale(dpr, dpr);
  const cx = w / 2, cy = h / 2;
  const R = Math.min(w, h) / 2 - 6;
  const p = state.preset;
  const maxRpm = Math.ceil(p.limiter / 1000) * 1000;

  // face
  const grad = c.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
  grad.addColorStop(0, '#1a1f2a');
  grad.addColorStop(1, '#0b0d12');
  c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2);
  c.fillStyle = grad; c.fill();
  c.lineWidth = 3; c.strokeStyle = '#2a3140'; c.stroke();

  // track
  c.beginPath(); c.arc(cx, cy, R * 0.86, START_ANG, END_ANG);
  c.lineWidth = R * 0.07; c.strokeStyle = '#232a37'; c.stroke();

  const redStart = START_ANG + (p.redline / maxRpm) * (END_ANG - START_ANG);
  // redline zone: annular sector with radial ends (stroke caps would stick out past the track)
  {
    const rr = R * 0.86, hw = R * 0.035;
    c.beginPath();
    c.arc(cx, cy, rr + hw, redStart, END_ANG);
    c.arc(cx, cy, rr - hw, END_ANG, redStart, true);
    c.closePath();
    c.fillStyle = '#e3312b';
    c.fill();
  }

  // ticks
  const step = maxRpm > 10000 ? 1000 : 1000;
  for (let r = 0; r <= maxRpm; r += step / 2) {
    const a = START_ANG + (r / maxRpm) * (END_ANG - START_ANG);
    const major = r % step === 0;
    const r1 = R * 0.80, r2 = major ? R * 0.68 : R * 0.74;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    c.strokeStyle = r >= p.redline ? '#ff5a52' : '#c9d1de';
    c.lineWidth = major ? 3 : 1.5;
    c.stroke();
    if (major) {
      c.fillStyle = r >= p.redline ? '#ff6b64' : '#e8edf5';
      c.font = '600 ' + Math.round(R * 0.11) + 'px system-ui, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(r / 1000), cx + Math.cos(a) * R * 0.57, cy + Math.sin(a) * R * 0.57);
    }
  }
  c.fillStyle = '#8b95a7';
  c.font = '600 ' + Math.round(R * 0.07) + 'px system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText('RPM x1000', cx, cy + R * 0.62);
  tach.staticCanvas = off;
  tach.maxRpm = maxRpm;
  tach.staticDirty = false;
}

function drawTach(rpm, throttle) {
  sizeCanvas();
  if (tach.staticDirty || !tach.staticCanvas) drawStatic();
  const { w, h, dpr } = tach;
  ctx2d.setTransform(1, 0, 0, 1, 0, 0);
  ctx2d.clearRect(0, 0, canvas.width, canvas.height);
  ctx2d.drawImage(tach.staticCanvas, 0, 0);
  ctx2d.scale(dpr, dpr);
  const cx = w / 2, cy = h / 2;
  const R = Math.min(w, h) / 2 - 6;
  const maxRpm = tach.maxRpm;
  const frac = clamp(rpm / maxRpm, 0, 1);
  const a = START_ANG + frac * (END_ANG - START_ANG);

  // progress arc
  ctx2d.beginPath();
  ctx2d.arc(cx, cy, R * 0.86, START_ANG, a);
  ctx2d.lineWidth = R * 0.07;
  ctx2d.strokeStyle = rpm >= state.preset.redline ? '#ff3b30' : '#ffb020';
  ctx2d.stroke();

  // needle
  ctx2d.save();
  ctx2d.translate(cx, cy);
  ctx2d.rotate(a);
  ctx2d.beginPath();
  ctx2d.moveTo(R * 0.12, -R * 0.018);
  ctx2d.lineTo(R * 0.80, 0);
  ctx2d.lineTo(R * 0.12, R * 0.018);
  ctx2d.closePath();
  ctx2d.fillStyle = '#ff4d3d';
  ctx2d.fill();
  ctx2d.restore();
  ctx2d.beginPath(); ctx2d.arc(cx, cy, R * 0.05, 0, Math.PI * 2);
  ctx2d.fillStyle = '#d7dde8'; ctx2d.fill();

  // digital rpm
  ctx2d.fillStyle = '#f4f1ea';
  ctx2d.font = '700 ' + Math.round(R * 0.16) + 'px system-ui, sans-serif';
  ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'middle';
  ctx2d.fillText(String(Math.round(rpm)), cx, cy + R * 0.30);
}

// ---------------- Status pills ----------------
function renderPills() {
  const g = sensors.gps;
  const gpsTxt = { off: 'GPS off', waiting: 'GPS searching', locked: 'GPS locked' + (g.accuracy ? ' ±' + Math.round(g.accuracy) + ' m' : ''), denied: 'GPS denied', error: 'GPS unavailable', unsupported: 'No GPS' }[g.state] || g.state;
  $('pillGps').textContent = gpsTxt;
  $('pillGps').dataset.state = g.state === 'locked' ? 'ok' : (g.state === 'denied' || g.state === 'error' ? 'bad' : 'idle');

  const m = sensors.motion;
  const mTxt = !m.supported ? 'No motion sensor' : { off: 'Motion off', waiting: 'Motion waiting', on: 'Motion ' + sensors.gForce.toFixed(2) + ' g', denied: 'Motion denied', unsupported: 'No motion sensor' }[m.state];
  $('pillMotion').textContent = mTxt;
  $('pillMotion').dataset.state = m.state === 'on' ? 'ok' : (m.state === 'denied' ? 'bad' : 'idle');

  $('pillSource').textContent = 'Source: ' + state.source;
}
setInterval(renderPills, 500);

// ---------------- Main loop ----------------
let last = performance.now();
let hudTimer = 0;

function computeInputs(dt, now) {
  const gpsFresh = sensors.gps.state === 'locked' && Date.now() - sensors.gps.lastFix < 4000;
  const motionOn = sensors.motion.state === 'on';
  let speed = 0;
  let throttle = 0;
  let source = '';

  // demo physics always integrates so switching back is smooth
  const pedalThr = state.pedal ? 1 : 0;
  state.demoSpeed = demoStep(state.demoSpeed, pedalThr, state.brake ? 1 : 0, dt, state.preset);

  if (state.sensor === 'demo') {
    speed = state.demoSpeed;
    throttle = pedalThr;
    source = 'Demo pedal';
  } else if (state.sensor === 'gps') {
    speed = gpsFresh ? sensors.gpsSpeed : state.fusedSpeed * Math.exp(-dt * 0.5);
    source = gpsFresh ? 'GPS' : 'GPS (no fix)';
  } else if (state.sensor === 'accel') {
    speed = motionOn ? sensors.accelSpeed : (gpsFresh ? sensors.gpsSpeed : 0);
    source = motionOn ? 'Accelerometer' : 'Accel (enable motion)';
  } else {
    // auto fusion
    if (gpsFresh && motionOn) {
      // complementary: follow GPS, let accel add short-term dynamics
      const predicted = state.fusedSpeed / 3.6 + sensors.longAccel * dt;
      const gps = sensors.gpsSpeed / 3.6;
      const fused = predicted + (gps - predicted) * Math.min(1, dt * 1.2);
      speed = Math.max(0, fused * 3.6);
      source = 'GPS + Accel';
    } else if (gpsFresh) {
      speed = sensors.gpsSpeed;
      source = 'GPS';
    } else if (motionOn) {
      speed = sensors.accelSpeed;
      source = 'Accelerometer';
    } else {
      speed = 0;
      source = 'Waiting for sensors';
    }
  }

  // pedal override in sensor modes: adds throttle for testing while parked
  if (state.sensor !== 'demo' && state.pedal) {
    speed = Math.max(speed, state.demoSpeed);
    throttle = 1;
    source += ' + pedal';
  }

  if (state.sensor !== 'demo' && !(state.pedal)) {
    const dv = (speed - state.prevSpeed) / 3.6 / Math.max(dt, 0.001); // m/s^2
    const speedAccel = clamp(dv / 3.0, -1, 1.5);
    let a = speedAccel;
    if (motionOn && (state.sensor === 'auto' || state.sensor === 'accel')) {
      // instant longitudinal acceleration from the phone
      a = sensors.longAccel / 3.0;
      // blend a little speed-derived accel for stability
      a = a * 0.75 + speedAccel * 0.25;
    }
    const cruise = clamp(speed / 130, 0, 0.45) * (dv < -0.6 ? 0.2 : 1);
    if (dv < -1.2 || (motionOn && sensors.longAccel < -1.2)) throttle = 0; // braking / lift-off
    else throttle = clamp(cruise + Math.max(0, a) * 0.9, 0, 1);
    if (speed < 1 && Math.abs(a) < 0.05) throttle = 0;
  }
  if (state.brake && state.sensor !== 'demo') throttle = 0;

  state.prevSpeed = speed;
  state.fusedSpeed = speed;
  state.speed = speed;
  state.throttle = throttle;
  state.source = source;
}

function frame(now) {
  const dt = clamp((now - last) / 1000, 0.001, 0.1);
  last = now;
  computeInputs(dt, now);

  const rpm = drive.update(dt, state.speed, state.throttle, state.running);
  for (const ev of drive.takeEvents()) {
    if (ev === 'upshift') audio.shiftBark(true);
    else if (ev === 'downshift') audio.shiftBark(false);
  }
  if (audio.ctx) audio.update({ rpm, throttle: state.throttle, running: state.running, dt, speedKmh: state.speed });

  drawTach(state.running || state.starting ? rpm : 0, state.throttle);

  hudTimer += dt;
  if (hudTimer > 0.08) {
    hudTimer = 0;
    const shown = state.units === 'mph' ? state.speed * 0.621371 : state.speed;
    $('speed').textContent = String(Math.round(shown));
    $('gear').textContent = !state.running ? 'N' : (state.preset.singleSpeed ? 'D' : String(drive.gear));
    $('throttleBar').style.width = Math.round(state.throttle * 100) + '%';
    const gf = sensors.motion.state === 'on' ? sensors.gForce : 0;
    $('gforce').textContent = gf.toFixed(2) + ' g';
    const gp = clamp(gf / 0.8, -1, 1);
    const bar = $('gBar');
    if (gp >= 0) { bar.style.left = '50%'; bar.style.width = (gp * 50) + '%'; }
    else { bar.style.left = (50 + gp * 50) + '%'; bar.style.width = (-gp * 50) + '%'; }
    $('modeLabel').textContent = state.mode === 'sport' ? 'SPORT' : 'COMFORT';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// If motion permission is not needed (Android), we still wait for a tap on Ignition to start GPS,
// because geolocation prompts are fine anytime but audio needs a gesture.

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}

// expose for debugging / tests
window.__revline = { state, drive, sensors, audio };
