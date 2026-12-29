// Revline main loop: ties sensors, drivetrain, audio and the HUD together.
import { PRESETS, presetById, Drivetrain, demoStep, demoStepStroller, demoStepSledge, demoStepBike, STROLLER_SCALE, SLEDGE_SCALE, BIKE_SCALE, DRIVE_MODES, isRecommended } from './engine.js';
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

// Sound tiles: every engine is always selectable; the ones recommended for the current drive mode
// get a highlight and a "★ Recommended" badge, updated live when the drive mode changes.
const MODE_NAMES = { comfort: 'Comfort', sport: 'Sport', kinderwagen: 'Kinderwagen', sledge: 'Sledge', bike: 'Bike' };
const soundGrid = $('soundGrid');
for (const p of PRESETS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sound-tile';
  b.dataset.preset = p.id;
  const nm = document.createElement('span'); nm.className = 'sound-name'; nm.textContent = p.name;
  const tg = document.createElement('span'); tg.className = 'sound-tag'; tg.textContent = p.tag;
  const badge = document.createElement('span'); badge.className = 'rec-badge'; badge.textContent = '★ Recommended';
  b.append(nm, tg, badge);
  b.addEventListener('click', () => { if (presetSel.value !== p.id) { presetSel.value = p.id; presetSel.dispatchEvent(new Event('change')); } });
  soundGrid.appendChild(b);
}
function renderSoundRecommendations() {
  const mode = DRIVE_MODES.includes(state.mode) ? state.mode : 'comfort';
  soundGrid.querySelectorAll('.sound-tile').forEach((b) => {
    const p = presetById(b.dataset.preset);
    const rec = isRecommended(p, mode);
    const sel = p.id === state.preset.id;
    b.classList.toggle('recommended', rec);
    b.classList.toggle('selected', sel);
    b.setAttribute('aria-pressed', sel ? 'true' : 'false');
    b.setAttribute('aria-label', p.name + ', ' + p.tag + (rec ? ', recommended for ' + MODE_NAMES[mode] : ''));
  });
  [...presetSel.options].forEach((o) => {
    const p = presetById(o.value);
    o.textContent = p.name + ' · ' + p.tag + (isRecommended(p, mode) ? ' ★ Recommended' : '');
  });
  $('recModeName').textContent = MODE_NAMES[mode];
  soundGrid.dataset.recMode = mode;
}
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
  renderSoundRecommendations();
});
$('engineName').textContent = state.preset.name;

const isStroller = () => state.mode === 'kinderwagen';
const isSledge = () => state.mode === 'sledge';
const isBike = () => state.mode === 'bike';
// Speed multiplier from the real vehicle speed onto the virtual car drivetrain (1 = car).
const modeScale = () => (isStroller() ? STROLLER_SCALE : isBike() ? BIKE_SCALE : (isSledge() ? SLEDGE_SCALE : 1));
function applyMode() {
  // Kinderwagen uses the Comfort shift logic on a stroller-scaled speed.
  // Sledge uses the Sport shift logic (holds gears, louder barks and pops) on a sledge-scaled speed.
  // Bike uses the Sport shift logic on a bicycle-scaled speed, with the normal (non-sport) sound level.
  drive.setMode(isStroller() ? 'comfort' : (isSledge() || isBike()) ? 'sport' : state.mode);
  audio.setSport(state.mode === 'sport' || isSledge());
  sensors.stroller = isStroller();
  sensors.sledge = isSledge();
  sensors.bike = isBike();
  document.body.classList.toggle('kinderwagen', isStroller());
  document.body.classList.toggle('sledge', isSledge());
  document.body.classList.toggle('bike', isBike());
  renderSoundRecommendations();
}
document.querySelectorAll('#modeSeg button').forEach((b) => b.addEventListener('click', () => {
  const prevScale = modeScale();
  state.mode = b.dataset.mode;
  applyMode();
  if (prevScale !== modeScale()) {
    // Don't carry 60 km/h into stroller/sledge mode or a stroller push into car mode.
    state.demoSpeed = 0;
    state.speed = 0;
    state.throttle = 0;
    sensors.accelSpeed = 0;
    sensors.fusedSpeed = 0;
    drive.gear = 1;
  }
  store.set('mode', state.mode);
  setSeg('modeSeg', 'mode', state.mode);
}));
if (!DRIVE_MODES.includes(state.mode)) state.mode = 'comfort';
setSeg('modeSeg', 'mode', state.mode);
applyMode();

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

// ---------------- Audio unlock & status toast ----------------
let toastTimer = 0;
function toast(text, sticky = false) {
  const el = $('toast');
  if (!text) { el.hidden = true; return; }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  if (!sticky) toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}
function refreshAudioToast() {
  if (!state.running && !state.starting) return;
  const st = audio.state;
  if (st !== 'running' && st !== 'none') toast('🔇 Sound is paused by iOS. Tap anywhere to turn sound on.', true);
  else if ($('toast').dataset.audio === '1') toast('');
  $('toast').dataset.audio = st !== 'running' ? '1' : '0';
}
audio.onStateChange = () => refreshAudioToast();

// Unlock audio synchronously inside the gesture (iOS drops the gesture after any await / permission prompt).
function unlockAudio() {
  try { audio.unlock(); } catch (e) { /* reported by refreshAudioToast */ }
}
for (const evName of ['touchend', 'pointerdown', 'click']) {
  $('ignition').addEventListener(evName, () => { if (!state.running) unlockAudio(); }, { passive: true });
}
// Recover from iOS interruptions on any later touch, and when returning to the page.
for (const evName of ['touchend', 'pointerdown', 'click']) {
  window.addEventListener(evName, () => { if (audio.running) { audio.recover(); setTimeout(refreshAudioToast, 250); } }, { passive: true });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && audio.running) { audio.recover(); setTimeout(refreshAudioToast, 300); } });
window.addEventListener('pageshow', () => { if (audio.running) audio.recover(); });
setInterval(() => { if (audio.running && audio.ctx && audio.ctx.state !== 'running') { audio.recover(); refreshAudioToast(); } }, 1500);

// Ignition
$('ignition').addEventListener('click', async () => {
  if (state.starting) return;
  if (state.running) {
    state.running = false;
    audio.stop();
    toast('');
    $('ignition').classList.remove('on');
    $('ignition').querySelector('.lbl').textContent = 'IGNITION';
    return;
  }
  state.starting = true;
  unlockAudio();
  $('ignition').classList.add('starting');
  // request sensors inside the user gesture
  if (state.sensor === 'auto' || state.sensor === 'accel') sensors.enableMotion();
  if (state.sensor !== 'demo') sensors.startGps();
  audio.setVolume(state.volume);
  audio.setSport(state.mode === 'sport' || isSledge());
  let wait = 1.0;
  try {
    wait = await audio.start(state.preset);
    audio.nodesPreset = state.preset.id;
  } catch (e) {
    state.starting = false;
    $('ignition').classList.remove('starting');
    toast('Could not start engine sound: ' + (e && e.message ? e.message : e), true);
    return;
  }
  setTimeout(refreshAudioToast, 400);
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

// Pedals: pointer + touch events. iOS Safari can cancel pointer streams (scroll, callout, multi-touch),
// so each pedal tracks its own active pointer/touch ids and only releases when all of them are gone.
function bindHold(el, setActive) {
  const active = new Set();
  const refresh = () => {
    setActive(active.size > 0);
    el.classList.toggle('pressed', active.size > 0);
  };
  const add = (id, e) => { if (e && e.cancelable) e.preventDefault(); active.add(id); refresh(); if (audio.running) audio.recover(); };
  const remove = (id) => { if (active.delete(id)) refresh(); };
  el.addEventListener('pointerdown', (e) => {
    add('p' + e.pointerId, e);
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  el.addEventListener('pointerup', (e) => remove('p' + e.pointerId));
  el.addEventListener('pointercancel', (e) => remove('p' + e.pointerId));
  el.addEventListener('lostpointercapture', (e) => remove('p' + e.pointerId));
  el.addEventListener('touchstart', (e) => { for (const t of e.changedTouches) add('t' + t.identifier, e); }, { passive: false });
  const touchEnd = (e) => { for (const t of e.changedTouches) remove('t' + t.identifier); };
  el.addEventListener('touchend', touchEnd);
  el.addEventListener('touchcancel', touchEnd);
  // mouse fallback for browsers without pointer events
  if (!('PointerEvent' in window)) {
    el.addEventListener('mousedown', (e) => add('m', e));
    window.addEventListener('mouseup', () => remove('m'));
  }
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  // keyboard
  el._keyDown = () => add('k');
  el._keyUp = () => remove('k');
  el._releaseAll = () => { active.clear(); refresh(); };
}
const pedal = $('pedal');
const brakeBtn = $('brake');
bindHold(pedal, (on) => { state.pedal = on; });
bindHold(brakeBtn, (on) => { state.brake = on; });
// Safety: if the page loses focus while a pedal is held, release it.
window.addEventListener('blur', () => { pedal._releaseAll(); brakeBtn._releaseAll(); });

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); pedal._keyDown(); }
  if (e.code === 'ArrowDown') { e.preventDefault(); brakeBtn._keyDown(); }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp') pedal._keyUp();
  if (e.code === 'ArrowDown') brakeBtn._keyUp();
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
  let gpsTxt = { off: 'GPS off', waiting: 'GPS searching', locked: 'GPS locked' + (g.accuracy ? ' ±' + Math.round(g.accuracy) + ' m' : ''), denied: 'GPS denied', error: 'GPS unavailable', unsupported: 'No GPS' }[g.state] || g.state;
  if (sensors.tunnel && state.sensor !== 'demo') gpsTxt = 'TUNNEL · GPS ' + (sensors.rejectedStreak > 0 ? 'degraded' : 'lost');
  $('pillGps').textContent = gpsTxt;
  $('pillGps').dataset.state = sensors.tunnel && state.sensor !== 'demo' ? 'tunnel' : (g.state === 'locked' ? 'ok' : (g.state === 'denied' || g.state === 'error' ? 'bad' : 'idle'));

  const m = sensors.motion;
  const gSigned = (sensors.gForce >= 0 ? '+' : '') + sensors.gForce.toFixed(2);
  const mTxt = !m.supported ? 'No motion sensor' : { off: 'Motion off', waiting: 'Motion waiting', on: 'Motion ' + gSigned + ' g' + (m.aligned ? ' ✓' : ''), denied: 'Motion denied', unsupported: 'No motion sensor' }[m.state];
  $('pillMotion').textContent = mTxt;
  $('pillMotion').dataset.state = m.state === 'on' ? 'ok' : (m.state === 'denied' ? 'bad' : 'idle');

  $('pillSource').textContent = 'Source: ' + state.source;
}
setInterval(renderPills, 500);

// ---------------- Main loop ----------------
let last = performance.now();
let hudTimer = 0;

function computeInputs(dt) {
  // demo physics always integrates so switching back is smooth
  const pedalThr = state.pedal ? 1 : 0;
  state.demoSpeed = isStroller()
    ? demoStepStroller(state.demoSpeed, pedalThr, state.brake ? 1 : 0, dt)
    : isSledge()
      ? demoStepSledge(state.demoSpeed, pedalThr, state.brake ? 1 : 0, dt)
      : isBike()
        ? demoStepBike(state.demoSpeed, pedalThr, state.brake ? 1 : 0, dt)
        : demoStep(state.demoSpeed, pedalThr, state.brake ? 1 : 0, dt, state.preset);

  if (state.sensor === 'demo') {
    state.speed = state.demoSpeed;
    // Fast attack / fast release on demo pedal too
    const tau = pedalThr > state.throttle ? 0.06 : 0.12;
    state.throttle += (pedalThr - state.throttle) * (1 - Math.exp(-dt / tau));
    if (state.throttle < 0.005 && pedalThr === 0) state.throttle = 0;
    state.source = 'Demo pedal';
    return;
  }

  const fused = sensors.step(dt, state.sensor);
  let speed = fused.speedKmh;
  let throttle = fused.load;
  let source = fused.source;

  // pedal override in sensor modes: lets you rev while parked
  if (state.pedal) {
    speed = Math.max(speed, state.demoSpeed);
    throttle = 1;
    source += ' + pedal';
  }
  if (state.brake) throttle = 0;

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

  const longA = state.sensor === 'demo' ? (state.brake ? -4 : 0) : sensors.longAccel;
  // Kinderwagen: map real stroller speed (0-9 km/h) onto the virtual car drivetrain.
  // Kinderwagen: map real stroller speed (0-9 km/h) onto the virtual car drivetrain.
  // Sledge: map real sledge speed (0-45 km/h) onto the virtual car drivetrain.
  // Bike: map real bicycle speed (0-35 km/h) onto the virtual car drivetrain.
  const driveSpeed = state.speed * modeScale();
  const rpm = drive.update(dt, driveSpeed, state.throttle, state.running, longA);
  for (const ev of drive.takeEvents()) {
    if (ev === 'upshift') audio.shiftBark(true, false);
    else if (ev === 'downshift') audio.shiftBark(false, false);
    else if (ev === 'kickdown') audio.shiftBark(false, true);
  }
  if (audio.ctx) audio.update({ rpm, throttle: state.throttle, decel: drive.decelAmount, running: state.running, dt, speedKmh: state.speed });

  drawTach(state.running || state.starting ? rpm : 0, state.throttle);

  hudTimer += dt;
  if (hudTimer > 0.08) {
    hudTimer = 0;
    const shown = state.units === 'mph' ? state.speed * 0.621371 : state.speed;
    $('speed').textContent = isStroller() ? shown.toFixed(1) : String(Math.round(shown));
    $('gear').textContent = !state.running ? 'N' : (state.preset.singleSpeed ? 'D' : String(drive.gear));
    const thrPct = Math.round(state.throttle * 100);
    $('throttleBar').style.width = thrPct + '%';
    $('throttleVal').textContent = thrPct + '%';
    const gf = sensors.motion.state === 'on' ? sensors.gForce : 0;
    $('gforce').textContent = (gf >= 0 ? '+' : '') + gf.toFixed(2) + ' g';
    const gp = clamp(gf / 0.8, -1, 1);
    const bar = $('gBar');
    if (gp >= 0) { bar.style.left = '50%'; bar.style.width = (gp * 50) + '%'; }
    else { bar.style.left = (50 + gp * 50) + '%'; bar.style.width = (-gp * 50) + '%'; }
    $('modeLabel').textContent = isStroller() ? 'KINDERWAGEN' : isSledge() ? '🛷 SLEDGE' : isBike() ? '🚲 BIKE' : (state.mode === 'sport' ? 'SPORT' : 'COMFORT');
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
