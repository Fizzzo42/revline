// Revline procedural engine synthesizer (Web Audio API, zero external samples).
// Designed for visceral timbre/harmonic intensity under load and rich, audible engine braking on decel.

const OUTPUT_TRIM = 0.62;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Pure timbre, saturation, harmonic-crossfade and loudness curves driven by RPM, load (0..1), and decel (0..1).
 * Exported so automated simulation tests verify both loudness and spectral/harmonic intensity directly.
 */
export function computeAudioParams(preset, rpm, load, decel = 0, sport = false) {
  const rpmN = clamp(rpm / preset.redline, 0, 1.15);
  const thr = clamp(load, 0, 1);
  const dec = clamp(decel, 0, 1);
  const thrC = Math.pow(thr, 0.8);

  // Dynamic saturation drive: clean warm mechanical purr on cruise/decel -> snarling rasp under heavy load
  const preDrive = 0.60 + thrC * (1.75 + preset.drive * 0.42) + dec * 0.12;
  // Post-shaper trim keeps saturation about harmonic GRIT & RASP rather than just turning up volume
  const postTrim = 1 / (0.68 + 0.32 * preDrive);

  // Harmonic crossfade: warm fundamental + 2nd at low load, aggressive upper combustion orders (3rd-6th) under load
  const upperGain = 0.04 + Math.pow(thr, 0.72) * (0.50 + 0.20 * rpmN) * (preset.turbine ? 0.5 : 1);

  // Dual-path exhaust filtering:
  // Path A (Warm Body): always active so cruise & engine braking remain rich and clearly audible
  const bodyCutoff = clamp(
    (360 + preset.bright * 150) + rpmN * (640 + preset.bright * 400) + thrC * 520,
    240,
    3400,
  );
  // Path B (Snarling Bite): upper-mid exhaust bark & growl that opens fiercely with throttle load
  const biteFreq = clamp(
    (700 + preset.bright * 340) + rpmN * (1550 + preset.bright * 1350) + thrC * 450,
    550,
    4400,
  );
  const biteGain = 0.05 + thrC * (0.88 + preset.bright * 0.35) * (0.45 + 0.60 * rpmN);

  // Engine-braking resonance: deep hollow exhaust drone + overrun burble when decelerating
  const decelFreq = clamp(150 + rpmN * 290, 130, 520);
  const decelGain = dec * (0.34 + 0.26 * rpmN) * (sport ? 1.25 : 1.0) * (preset.turbine ? 0.2 : 1);

  // Intake induction roar (mid-band air rush scaling strongly with load + RPM)
  const intakeGain = preset.intake * (0.04 + thrC * 0.54) * (0.35 + rpmN);

  // Balanced dynamic loudness: audible cruise/decel (~0.45-0.56), full-load swell (~0.92-1.02, ~5.5 dB rise)
  const level = clamp(
    0.40 + 0.14 * rpmN + 0.08 * dec + (0.38 + 0.10 * rpmN) * thrC,
    0.35,
    1.12,
  );

  // Effective upper cutoff for diagnostics/tests
  const cutoff = clamp(bodyCutoff + biteGain * (1900 + preset.bright * 1400), 240, 14000);

  return {
    rpmN,
    preDrive,
    postTrim,
    upperGain,
    bodyCutoff,
    biteFreq,
    biteGain,
    decelFreq,
    decelGain,
    intakeGain,
    cutoff,
    level,
  };
}

const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;

function makeCurve(amount) {
  const n = 1024;
  const c = new Float32Array(n);
  const k = amount;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // Slight asymmetry adds even-order warmth + odd-order exhaust snarl as preDrive increases
    const ax = x + 0.12 * x * x;
    c[i] = Math.tanh(ax * (1 + k * 0.55));
  }
  return c;
}

function noiseBuffer(ctx, seconds = 2) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    last = 0.6 * last + 0.4 * w;
    d[i] = w * 0.6 + last * 0.6;
  }
  return buf;
}

function engineWave(ctx, preset) {
  const amps = preset.wave.amps;
  const real = new Float32Array(amps.length + 2);
  const imag = new Float32Array(amps.length + 2);
  for (let h = 0; h < amps.length; h++) {
    const phase = (h * 1.7) % (Math.PI * 2);
    imag[h + 1] = amps[h] * Math.cos(phase);
    real[h + 1] = amps[h] * Math.sin(phase) * 0.6;
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

/** Upper combustion harmonics wave (3rd, 4th, 5th, 6th order emphasis for snarling load intensity). */
function upperWave(ctx, preset) {
  const amps = [0, 0.25, 0.95, 0.80, 0.65, 0.55, 0.35, 0.28, 0.18, 0.12];
  if (preset.id === 'v10' || preset.id === 'v12' || preset.id === 'flat-six') {
    amps[3] = 1.0; amps[4] = 0.85; amps[5] = 0.75; amps[6] = 0.50;
  } else if (preset.id === 'muscle-v8') {
    amps[1] = 0.55; amps[2] = 1.0; amps[3] = 0.75; amps[4] = 0.55;
  }
  const real = new Float32Array(amps.length + 2);
  const imag = new Float32Array(amps.length + 2);
  for (let h = 0; h < amps.length; h++) {
    const phase = (h * 2.1) % (Math.PI * 2);
    imag[h + 1] = amps[h] * Math.cos(phase);
    real[h + 1] = amps[h] * Math.sin(phase) * 0.5;
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

/** 0.4 s of digital silence as a WAV data URI. */
function silentWavUrl() {
  const sampleRate = 8000, samples = 3200;
  const bytes = new Uint8Array(44 + samples * 2);
  const dv = new DataView(bytes.buffer);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); dv.setUint32(4, 36 + samples * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  str(36, 'data'); dv.setUint32(40, samples * 2, true);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return 'data:audio/wav;base64,' + btoa(bin);
}

/** Short pulse per cycle (chuff / diesel knock envelope). */
function chuffWave(ctx) {
  const n = 24;
  const real = new Float32Array(n + 1);
  const imag = new Float32Array(n + 1);
  for (let h = 1; h <= n; h++) imag[h] = Math.exp(-h / 7);
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

export class EngineAudio {
  constructor() {
    this.ctx = null;
    this.preset = null;
    this.running = false;
    this.volume = 0.7;
    this.nodes = null;
    this.sport = false;
    this.boost = 0;
    this.lastThrottle = 0;
    this.peakLoad = 0;
    this.popCooldown = 0;
    this.popQueue = 0;
    this.popTimer = 0;
    this.popStrength = 0;
    this.blipTimer = 0;
    this.flutterTimer = 0;
  }

  ensure() {
    if (this.ctx) return;
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
    } catch (e) {
      this.ctx = new AC(); // older WebKit rejects the options dictionary
    }
    this.ctx.addEventListener('statechange', () => {
      if (this.onStateChange) this.onStateChange(this.ctx.state);
    });
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.volume * OUTPUT_TRIM;

    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -6;
    this.comp.knee.value = 10;
    this.comp.ratio.value = 2.4;
    this.comp.attack.value = 0.005;
    this.comp.release.value = 0.16;

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -1.5;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.001;
    this.limiter.release.value = 0.08;

    this.master.connect(this.comp);
    this.comp.connect(this.limiter);
    this.limiter.connect(ctx.destination);

    this.noise = noiseBuffer(ctx);
  }

  async resume() {
    this.unlock();
    if (this.ctx && this.ctx.state !== 'running') {
      try { await this.ctx.resume(); } catch (e) { /* ignore */ }
    }
  }

  /**
   * iOS audio session: by default Web Audio is "ambient" and the iPhone Ring/Silent switch mutes it.
   * Switching the session to "playback" lets the engine play even with the silent switch on (iOS 17+).
   */
  setPlaybackSession() {
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch (e) { /* not supported */ }
  }

  /**
   * Silent looping <audio> element (HTMLMediaElement). Playing media during the tap switches the iOS
   * audio session to playback on older iOS versions that lack navigator.audioSession.
   */
  playSilentLoop() {
    try {
      if (!this.silentEl) {
        const el = document.createElement('audio');
        el.setAttribute('playsinline', '');
        el.setAttribute('webkit-playsinline', '');
        el.preload = 'auto';
        el.loop = true;
        el.src = silentWavUrl();
        el.style.display = 'none';
        document.body.appendChild(el);
        this.silentEl = el;
      }
      const p = this.silentEl.play();
      if (p && p.catch) p.catch(() => { /* retried on next gesture */ });
    } catch (e) { /* ignore */ }
  }

  stopSilentLoop() {
    try { if (this.silentEl) this.silentEl.pause(); } catch (e) { /* ignore */ }
  }

  /**
   * MUST be called synchronously inside a user gesture (touchend/click/pointerdown), before any await.
   * Creates and resumes the AudioContext and unlocks playback on iOS (silent switch, gesture rules).
   */
  unlock() {
    this.setPlaybackSession();
    this.playSilentLoop();
    this.ensure();
    const ctx = this.ctx;
    if (ctx.state !== 'running') {
      try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
    }
    // Play a silent 1-sample buffer: the classic iOS Web Audio unlock.
    try {
      const b = ctx.createBuffer(1, 1, 22050);
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(ctx.destination);
      s.start(0);
    } catch (e) { /* ignore */ }
    return ctx;
  }

  get state() { return this.ctx ? this.ctx.state : 'none'; }

  /** Try to recover from iOS interruptions (calls, Siri, lock screen, background tab). */
  recover() {
    if (!this.ctx || !this.running) return;
    this.setPlaybackSession();
    if (this.ctx.state !== 'running') {
      try { const p = this.ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
    }
    if (this.silentEl && this.silentEl.paused) this.playSilentLoop();
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(v * OUTPUT_TRIM, this.ctx.currentTime, 0.03);
  }

  setSport(s) { this.sport = s; }

  buildVoice(preset) {
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.master);

    // 1. Main firing-order oscillator
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(engineWave(ctx, preset));
    const oscGain = ctx.createGain();
    oscGain.gain.value = 0.55;

    // 2. Upper combustion harmonic oscillator (crossfaded in aggressively with load)
    const upper = ctx.createOscillator();
    upper.setPeriodicWave(upperWave(ctx, preset));
    upper.detune.value = 4;
    const upperGain = ctx.createGain();
    upperGain.gain.value = 0.05;

    // 3. Half-order rumble / crossplane lope / decel burble
    const half = ctx.createOscillator();
    half.type = 'sawtooth';
    const halfGain = ctx.createGain();
    halfGain.gain.value = preset.wave.half * 0.35;

    // 4. Warm sub fundamental (keeps idle, cruise & engine braking rich)
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    const subGain = ctx.createGain();
    subGain.gain.value = Math.max(0.22, preset.sub * 0.52);

    // 5. Rotary buzz
    let buzz = null, buzzGain = null;
    if (preset.buzz) {
      buzz = ctx.createOscillator();
      buzz.type = 'square';
      buzz.detune.value = 14;
      buzzGain = ctx.createGain();
      buzzGain.gain.value = preset.buzz * 0.14;
    }

    // Dynamic pre-shaper drive -> WaveShaper -> compensating post-trim
    const preDrive = ctx.createGain();
    preDrive.gain.value = 0.8;

    const shaper = ctx.createWaveShaper();
    shaper.curve = makeCurve(preset.drive);
    shaper.oversample = '2x';

    const postTrim = ctx.createGain();
    postTrim.gain.value = 0.9;

    osc.connect(oscGain).connect(preDrive);
    upper.connect(upperGain).connect(preDrive);
    half.connect(halfGain).connect(preDrive);
    sub.connect(subGain).connect(preDrive);
    if (buzz) buzz.connect(buzzGain).connect(preDrive);

    preDrive.connect(shaper).connect(postTrim);

    // Dual-path exhaust filtering:
    // Path A: Warm Body lowpass (always audible on cruise & decel)
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    lp.Q.value = 0.9;
    const body = ctx.createGain();
    body.gain.value = 0.82;
    postTrim.connect(lp).connect(body).connect(out);

    // Path A2: Hollow Engine-Braking Resonator (boosts rich throaty drone on decel)
    const decelBp = ctx.createBiquadFilter();
    decelBp.type = 'bandpass';
    decelBp.frequency.value = 240;
    decelBp.Q.value = 2.4;
    const decelGain = ctx.createGain();
    decelGain.gain.value = 0;
    postTrim.connect(decelBp).connect(decelGain).connect(out);

    // Path B: Snarling Upper-Mid Bite & Exhaust Formants (opens dynamically with load)
    const biteBp = ctx.createBiquadFilter();
    biteBp.type = 'bandpass';
    biteBp.frequency.value = 1400;
    biteBp.Q.value = 1.1;
    const biteGain = ctx.createGain();
    biteGain.gain.value = 0.08;
    postTrim.connect(biteBp).connect(biteGain).connect(out);

    const formants = preset.formants.map(([f, q, g]) => {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      const gg = ctx.createGain();
      gg.gain.value = g * 0.25;
      postTrim.connect(bp).connect(gg).connect(out);
      return { bp, gg, base: f, baseGain: g };
    });

    // Lope & overrun burble LFO
    const lopeLfo = ctx.createOscillator();
    lopeLfo.type = 'sine';
    lopeLfo.frequency.value = 7.5;
    const lopeDepth = ctx.createGain();
    lopeDepth.gain.value = 0;
    lopeLfo.connect(lopeDepth).connect(oscGain.gain);

    // Intake roar & exhaust turbulence noise
    const intake = ctx.createBufferSource();
    intake.buffer = this.noise;
    intake.loop = true;
    const intakeBp = ctx.createBiquadFilter();
    intakeBp.type = 'bandpass';
    intakeBp.frequency.value = 950;
    intakeBp.Q.value = 1.1;
    const intakeGain = ctx.createGain();
    intakeGain.gain.value = 0;
    intake.connect(intakeBp).connect(intakeGain).connect(out);

    const exh = ctx.createBufferSource();
    exh.buffer = this.noise;
    exh.loop = true;
    const exhLp = ctx.createBiquadFilter();
    exhLp.type = 'lowpass';
    exhLp.frequency.value = 340;
    const exhGain = ctx.createGain();
    exhGain.gain.value = 0;
    exh.connect(exhLp).connect(exhGain).connect(out);

    // Turbo spool
    let turbo = null;
    if (preset.turbo) {
      const tOsc = ctx.createOscillator();
      tOsc.type = 'sine';
      tOsc.frequency.value = 1200;
      const tOsc2 = ctx.createOscillator();
      tOsc2.type = 'triangle';
      tOsc2.frequency.value = 1800;
      const tGain = ctx.createGain();
      tGain.gain.value = 0;
      const tBp = ctx.createBiquadFilter();
      tBp.type = 'bandpass';
      tBp.frequency.value = 2500;
      tBp.Q.value = 4;
      tOsc.connect(tGain);
      tOsc2.connect(tGain);
      tGain.connect(tBp).connect(out);

      const wN = ctx.createBufferSource();
      wN.buffer = this.noise;
      wN.loop = true;
      const wBp = ctx.createBiquadFilter();
      wBp.type = 'bandpass';
      wBp.frequency.value = 3000;
      wBp.Q.value = 8;
      const wGain = ctx.createGain();
      wGain.gain.value = 0;
      wN.connect(wBp).connect(wGain).connect(out);

      turbo = { tOsc, tOsc2, tGain, wN, wBp, wGain };
      tOsc.start(t);
      tOsc2.start(t);
      wN.start(t);
    }

    osc.start(t);
    upper.start(t);
    half.start(t);
    sub.start(t);
    if (buzz) buzz.start(t);

    // Steam Express: rhythmic chuffs. A pulse LFO gates the steam hiss and body,
    // cadence rising smoothly with RPM.
    let steam = null;
    if (preset.steam) {
      const chuffGain = ctx.createGain();
      chuffGain.gain.value = 0.35;
      out.disconnect();
      out.connect(chuffGain).connect(this.master);
      const pulse = ctx.createOscillator();
      pulse.setPeriodicWave(chuffWave(ctx));
      pulse.frequency.value = 2;
      const depth = ctx.createGain();
      depth.gain.value = 0.6;
      pulse.connect(depth).connect(chuffGain.gain);
      pulse.start(t);
      const hiss = ctx.createBufferSource();
      hiss.buffer = this.noise;
      hiss.loop = true;
      const hissBp = ctx.createBiquadFilter();
      hissBp.type = 'bandpass';
      hissBp.frequency.value = 1400;
      hissBp.Q.value = 0.7;
      const hissGain = ctx.createGain();
      hissGain.gain.value = 0.5;
      hiss.connect(hissBp).connect(hissGain).connect(chuffGain);
      hiss.start(t);
      // steady soft steam leak underneath so it never goes fully silent between chuffs
      const leak = ctx.createGain();
      leak.gain.value = 0.12;
      hissBp.connect(leak).connect(this.master);
      steam = { chuffGain, pulse, hiss, leak, sources: [pulse, hiss] };
    }

    // Turbo Tractor: chunky diesel clatter (band-passed noise pulsed at the firing rate)
    let diesel = null;
    if (preset.diesel) {
      const dn = ctx.createBufferSource();
      dn.buffer = this.noise;
      dn.loop = true;
      const dbp = ctx.createBiquadFilter();
      dbp.type = 'bandpass';
      dbp.frequency.value = 1150;
      dbp.Q.value = 1.4;
      const dg = ctx.createGain();
      dg.gain.value = 0.10;
      const dlfo = ctx.createOscillator();
      dlfo.setPeriodicWave(chuffWave(ctx));
      dlfo.frequency.value = 13;
      const ddepth = ctx.createGain();
      ddepth.gain.value = 0.10;
      dlfo.connect(ddepth).connect(dg.gain);
      dn.connect(dbp).connect(dg).connect(this.master);
      dn.start(t);
      dlfo.start(t);
      diesel = { dg, dlfo, dn, sources: [dn, dlfo] };
    }
    lopeLfo.start(t);
    intake.start(t);
    exh.start(t);

    return {
      out, osc, upper, half, sub, buzz,
      oscGain, upperGain, halfGain, preDrive, postTrim,
      lp, decelBp, decelGain, biteBp, biteGain, formants,
      lopeLfo, lopeDepth, intakeBp, intakeGain, exhLp, exhGain, turbo,
      steam, diesel,
      sources: [osc, upper, half, sub, buzz, lopeLfo, intake, exh, turbo && turbo.tOsc, turbo && turbo.tOsc2, turbo && turbo.wN, ...(steam ? steam.sources : []), ...(diesel ? diesel.sources : [])].filter(Boolean),
    };
  }

  stopVoice(voice, fade = 0.25) {
    if (!voice) return;
    const t = this.ctx.currentTime;
    voice.out.gain.cancelScheduledValues(t);
    voice.out.gain.setTargetAtTime(0, t, fade / 3);
    setTimeout(() => {
      for (const s of voice.sources) { try { s.stop(); } catch (e) {} }
      try { voice.out.disconnect(); } catch (e) {}
    }, fade * 1000 + 150);
  }

  setPreset(preset) {
    this.preset = preset;
    this.nodesPreset = preset.id;
    if (!this.ctx) return;
    if (this.nodes) this.stopVoice(this.nodes, 0.2);
    this.nodes = this.buildVoice(preset);
    if (this.running) this.nodes.out.gain.setTargetAtTime(0.55, this.ctx.currentTime, 0.08);
  }

  async start(preset) {
    await this.resume();
    this.preset = preset;
    if (!this.nodes || this.nodesPreset !== preset.id) {
      if (this.nodes) this.stopVoice(this.nodes, 0.05);
      this.nodes = this.buildVoice(preset);
      this.nodesPreset = preset.id;
    }
    const ctx = this.ctx;
    const t = ctx.currentTime;
    this.running = true;

    if (preset.turbine) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(80, t);
      o.frequency.exponentialRampToValueAtTime(900, t + 1.4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      bp.Q.value = 2;
      o.connect(bp).connect(g).connect(this.master);
      o.start(t); o.stop(t + 1.9);
      this.nodes.out.gain.setValueAtTime(0, t);
      this.nodes.out.gain.setTargetAtTime(0.55, t + 1.1, 0.25);
      return 1.5;
    }

    const starterDur = 0.85;
    const sq = ctx.createOscillator();
    sq.type = 'square';
    sq.frequency.value = 38;
    const sGain = ctx.createGain();
    sGain.gain.value = 0;
    const sLp = ctx.createBiquadFilter();
    sLp.type = 'lowpass';
    sLp.frequency.value = 500;
    sq.connect(sLp).connect(sGain).connect(this.master);
    const pulses = preset.cylinders >= 8 ? 9 : 7;
    for (let i = 0; i < pulses; i++) {
      const ts = t + 0.05 + (i * starterDur) / pulses;
      sGain.gain.setValueAtTime(0.0, ts);
      sGain.gain.linearRampToValueAtTime(0.22, ts + 0.015);
      sGain.gain.exponentialRampToValueAtTime(0.02, ts + 0.07);
    }
    sGain.gain.setTargetAtTime(0, t + starterDur, 0.03);
    sq.start(t); sq.stop(t + starterDur + 0.2);

    const sn = ctx.createBufferSource();
    sn.buffer = this.noise;
    const snBp = ctx.createBiquadFilter();
    snBp.type = 'bandpass';
    snBp.frequency.value = 1800;
    snBp.Q.value = 1.5;
    const snG = ctx.createGain();
    snG.gain.setValueAtTime(0.0001, t);
    snG.gain.exponentialRampToValueAtTime(0.05, t + 0.1);
    snG.gain.setTargetAtTime(0.0001, t + starterDur - 0.05, 0.05);
    sn.connect(snBp).connect(snG).connect(this.master);
    sn.start(t); sn.stop(t + starterDur + 0.3);

    this.nodes.out.gain.setValueAtTime(0, t);
    this.nodes.out.gain.setValueAtTime(0, t + starterDur);
    this.nodes.out.gain.linearRampToValueAtTime(0.95, t + starterDur + 0.08);
    this.nodes.out.gain.setTargetAtTime(0.55, t + starterDur + 0.35, 0.2);
    this.burst(t + starterDur + 0.02, 0.25, 180, 0.45);
    return starterDur + 0.1;
  }

  stop() {
    this.running = false;
    this.stopSilentLoop();
    if (!this.ctx || !this.nodes) return;
    const t = this.ctx.currentTime;
    this.nodes.out.gain.cancelScheduledValues(t);
    this.nodes.out.gain.setTargetAtTime(0, t, 0.18);
    if (!this.preset.turbine) this.burst(t + 0.15, 0.18, 90, 0.35);
  }

  burst(when, dur, tone, level) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.5;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(tone * (1.6 + Math.random()), when);
    bp.frequency.exponentialRampToValueAtTime(Math.max(40, tone * 0.6), when + dur);
    bp.Q.value = 1.2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, level), when + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(bp).connect(lp).connect(g).connect(this.master);
    src.start(when, Math.random());
    src.stop(when + dur + 0.05);
  }

  pop(strength) {
    const p = this.preset;
    const t = this.ctx.currentTime + Math.random() * 0.02;
    const level = (0.30 + Math.random() * 0.42) * strength;
    this.burst(t, 0.05 + Math.random() * 0.07, p.popTone, level);
    if (Math.random() < 0.35) this.burst(t + 0.05 + Math.random() * 0.06, 0.04, p.popTone * 1.2, level * 0.6);
  }

  /**
   * Shift event audio:
   * - upshift: brief ignition-cut dip + shift bark
   * - downshift / kickdown: crisp rev-match throttle blip (brief bite/drive surge + throaty bark)
   */
  shiftBark(up, kickdown = false) {
    if (!this.ctx || !this.running) return;
    if (this.preset && this.preset.steam) { this.steamWhistle(up ? 0.32 : 0.42); return; }
    const t = this.ctx.currentTime;
    const tone = this.preset.popTone * (up ? 0.85 : 1.05);
    const lvl = up ? (this.sport ? 0.50 : 0.28) : (kickdown ? 0.45 : (this.sport ? 0.42 : 0.30));
    this.burst(t + 0.015, up ? 0.07 : 0.09, tone, lvl);

    if (this.nodes) {
      const g = this.nodes.out.gain;
      g.cancelScheduledValues(t);
      if (up) {
        g.setTargetAtTime(0.28, t, 0.01);
        g.setTargetAtTime(0.85, t + 0.085, 0.03);
      } else {
        // Rev-match blip: briefly spike throttle-like bite & drive for ~120 ms
        this.blipTimer = kickdown ? 0.14 : 0.12;
      }
    }
  }

  /** Cheerful dual-tone steam whistle "toot-toot" (two notes a major third apart). */
  steamWhistle(dur = 0.36) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const toot = (start, len, f1) => {
      for (const [f, g] of [[f1, 0.16], [f1 * 1.26, 0.12], [f1 * 2.0, 0.03]]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(f * 0.985, start);
        o.frequency.linearRampToValueAtTime(f, start + 0.05);
        const gn = ctx.createGain();
        gn.gain.setValueAtTime(0.0001, start);
        gn.gain.exponentialRampToValueAtTime(g, start + 0.03);
        gn.gain.setValueAtTime(g, start + len - 0.06);
        gn.gain.exponentialRampToValueAtTime(0.0001, start + len);
        o.connect(gn).connect(this.master);
        o.start(start);
        o.stop(start + len + 0.02);
      }
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f1 * 2;
      bp.Q.value = 1.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, start);
      ng.gain.exponentialRampToValueAtTime(0.05, start + 0.02);
      ng.gain.exponentialRampToValueAtTime(0.0001, start + len);
      n.connect(bp).connect(ng).connect(this.master);
      n.start(start, Math.random());
      n.stop(start + len + 0.02);
    };
    toot(t0, dur * 0.45, 740);
    toot(t0 + dur * 0.55, dur * 0.6, 740);
  }

  bovFlutter() {
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const n = 5 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * 0.045;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2200 - i * 180;
      bp.Q.value = 3;
      const g = ctx.createGain();
      const lvl = 0.28 * (1 - i / (n + 1)) * Math.min(1, this.boost * 1.5);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.001, lvl), t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      src.connect(bp).connect(g).connect(this.master);
      src.start(t, Math.random());
      src.stop(t + 0.05);
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, 0.18 * this.boost), t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
    src.connect(hp).connect(g).connect(this.master);
    src.start(t0, Math.random());
    src.stop(t0 + 0.35);
  }

  /**
   * Per-frame parameter update.
   * s: { rpm, throttle, decel, running, dt, speedKmh }
   */
  update(s) {
    if (!this.ctx || !this.nodes || !this.preset) return;
    const p = this.preset;
    const v = this.nodes;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const rpm = Math.max(0, s.rpm);
    const rev = rpm / 60;
    const firing = rev * p.firingPerRev;
    const rawThr = clamp(s.throttle || 0, 0, 1);
    const decel = clamp(s.decel || 0, 0, 1);

    // Downshift rev-match blip temporarily adds crisp throttle bite
    if (this.blipTimer > 0) this.blipTimer = Math.max(0, this.blipTimer - s.dt);
    const thr = this.blipTimer > 0 ? Math.max(rawThr, 0.72) : rawThr;

    const smooth = 0.022;
    v.osc.frequency.setTargetAtTime(Math.max(8, firing), t, smooth);
    v.upper.frequency.setTargetAtTime(Math.max(16, firing * 2.0), t, smooth);
    v.half.frequency.setTargetAtTime(Math.max(4, firing * 0.5), t, smooth);
    v.sub.frequency.setTargetAtTime(Math.max(10, p.turbine ? rev * 0.5 : rev), t, smooth);
    if (v.steam) {
      // ~4 chuffs per wheel revolution, tied to RPM so the cadence follows speed and gear
      v.steam.pulse.frequency.setTargetAtTime(Math.max(0.6, rev * 1.6), t, 0.05);
    }
    if (v.diesel) {
      v.diesel.dlfo.frequency.setTargetAtTime(Math.max(6, firing), t, 0.04);
      v.diesel.dg.gain.setTargetAtTime(this.running ? 0.08 + 0.10 * thr : 0, t, 0.06);
    }
    if (v.buzz) v.buzz.frequency.setTargetAtTime(Math.max(8, firing * 2.01), t, smooth);

    const ap = computeAudioParams(p, rpm, thr, decel, this.sport);

    // Dynamic saturation & harmonic crossfade
    v.preDrive.gain.setTargetAtTime(ap.preDrive, t, 0.035);
    v.postTrim.gain.setTargetAtTime(ap.postTrim, t, 0.035);
    v.upperGain.gain.setTargetAtTime(ap.upperGain, t, 0.035);

    // Dual-path exhaust filters (Warm Body + Engine-Braking Resonator + Snarling Bite)
    v.lp.frequency.setTargetAtTime(ap.bodyCutoff, t, 0.035);
    v.decelBp.frequency.setTargetAtTime(ap.decelFreq, t, 0.045);
    v.decelGain.gain.setTargetAtTime(ap.decelGain, t, 0.05);
    v.biteBp.frequency.setTargetAtTime(ap.biteFreq, t, 0.035);
    v.biteGain.gain.setTargetAtTime(ap.biteGain, t, 0.035);

    // Formants: warmer on decel, sharper and more prominent under load
    for (const fm of v.formants) {
      fm.bp.frequency.setTargetAtTime(fm.base * (1 + ap.rpmN * 0.34 + thr * 0.14), t, 0.05);
      fm.gg.gain.setTargetAtTime(fm.baseGain * (0.14 + 0.28 * thr + 0.08 * decel), t, 0.045);
    }

    if (this.running && s.running) {
      v.out.gain.setTargetAtTime(ap.level, t, 0.045);
    }

    // Lope at idle + subtle throaty overrun burble on deceleration (stronger in Sport)
    const idleLope = p.lope * Math.max(0, 1 - ap.rpmN * 4) * (1 - thr * 0.6) * 0.35;
    const overrunBurble = !p.turbine && decel > 0.2 && ap.rpmN > 0.2
      ? decel * (this.sport ? 0.22 : 0.11) * (0.5 + p.pops * 0.5)
      : 0;
    v.lopeDepth.gain.setTargetAtTime(idleLope + overrunBurble, t, 0.08);
    v.lopeLfo.frequency.setTargetAtTime(overrunBurble > idleLope ? (11 + ap.rpmN * 9) : Math.max(3, rev * 0.5), t, 0.08);

    // Half-order rumble stays present on decel for mechanical weight
    v.halfGain.gain.setTargetAtTime(p.wave.half * 0.36 * (1 - ap.rpmN * 0.42) * (0.72 + thr * 0.45 + decel * 0.35), t, 0.07);

    // Intake roar & exhaust turbulence
    v.intakeGain.gain.setTargetAtTime(ap.intakeGain, t, 0.04);
    v.intakeBp.frequency.setTargetAtTime(550 + ap.rpmN * 2400 + thr * 400, t, 0.05);
    v.exhGain.gain.setTargetAtTime(p.exhaustNoise * (0.16 + thr * 0.28 + decel * 0.20 + ap.rpmN * 0.18), t, 0.05);
    v.exhLp.frequency.setTargetAtTime(220 + ap.rpmN * 520 + thr * 400, t, 0.05);

    // Turbo spool with lag
    if (v.turbo) {
      const targetBoost = this.running ? Math.min(1, Math.pow(ap.rpmN, 1.25) * (0.20 + thr * 1.0)) * (p.turbine ? 0.8 : 1) : 0;
      const lag = targetBoost > this.boost ? 1.8 : 4.2;
      this.boost += (targetBoost - this.boost) * Math.min(1, s.dt * lag);
      const f = 950 + this.boost * 4300 + ap.rpmN * 850;
      v.turbo.tOsc.frequency.setTargetAtTime(f, t, 0.045);
      v.turbo.tOsc2.frequency.setTargetAtTime(f * 1.5, t, 0.045);
      v.turbo.wBp.frequency.setTargetAtTime(f * 1.2, t, 0.045);
      const audible = p.turbine ? 0.055 : 0.085;
      v.turbo.tGain.gain.setTargetAtTime(audible * this.boost * this.boost, t, 0.05);
      v.turbo.wGain.gain.setTargetAtTime(0.06 * this.boost, t, 0.05);
    }

    // Lift-off overrun crackles & BOV flutter (using rawThr so rev-match blips don't self-trigger pops)
    if (this.popCooldown > 0) this.popCooldown = Math.max(0, this.popCooldown - s.dt);
    if (rawThr > this.peakLoad) this.peakLoad = rawThr;
    else this.peakLoad *= Math.exp(-s.dt / 0.55);

    const sharpLift = this.lastThrottle - rawThr > 0.30 && this.lastThrottle > 0.45;
    const smoothLift = this.peakLoad > 0.52 && rawThr < 0.14;
    if (this.running && this.popCooldown <= 0 && (sharpLift || smoothLift)) {
      if (p.turbo && !p.turbine && this.boost > 0.32) this.bovFlutter();
      if (p.pops > 0 && rpm > p.redline * 0.35) {
        this.popQueue = Math.round((2 + Math.random() * 2.5) * p.pops * (this.sport ? 1.4 : 0.7));
        this.popStrength = p.pops * (this.sport ? 1.15 : 0.65) * Math.min(1, ap.rpmN + 0.25);
        this.popTimer = 0.05;
      }
      if (p.turbo && !p.turbine && this.sport) this.popQueue = (this.popQueue || 0) + 2;
      this.peakLoad = 0;
      this.popCooldown = 1.1;
    }
    this.lastThrottle = rawThr;

    if (this.popQueue > 0) {
      this.popTimer -= s.dt;
      if (this.popTimer <= 0) {
        this.pop(this.popStrength);
        this.popQueue--;
        this.popTimer = 0.06 + Math.random() * 0.12;
      }
    }
  }
}
