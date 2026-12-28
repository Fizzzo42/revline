// Revline procedural engine synthesizer (Web Audio API, no samples).

const OUTPUT_TRIM = 0.65; // headroom so idle/cruise stay calm and full throttle roars without clipping

/** Pure loudness & filter-cutoff curve driven by RPM and decoupled engine load (0..1). */
export function computeAudioParams(preset, rpm, load) {
  const rpmN = Math.min(1.1, Math.max(0, rpm) / preset.redline);
  const thr = Math.min(1, Math.max(0, load));
  const thrCurve = Math.pow(thr, 0.85);
  // Closed throttle plate muffles upper harmonics even at mid/high RPM; open throttle opens exhaust wide.
  const cutoff = Math.min(
    14000,
    (170 + preset.bright * 120)
      + rpmN * (420 + preset.bright * 380)
      + thrCurve * (1650 + preset.bright * 3500) * (0.45 + 0.65 * rpmN),
  );
  // Strong dynamic loudness contrast: idle ~0.22, steady cruise ~0.30, coasting ~0.25, full throttle ~1.10
  const level = Math.min(
    1.25,
    0.20 + 0.14 * rpmN + (0.66 + 0.24 * rpmN) * thrCurve,
  );
  return { rpmN, cutoff, level };
}

const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;

function makeCurve(amount) {
  const n = 1024;
  const c = new Float32Array(n);
  const k = amount;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    c[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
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
    last = 0.6 * last + 0.4 * w; // slightly pink
    d[i] = w * 0.6 + last * 0.6;
  }
  return buf;
}

function engineWave(ctx, preset) {
  const amps = preset.wave.amps;
  const real = new Float32Array(amps.length + 2);
  const imag = new Float32Array(amps.length + 2);
  // half-order (crossplane lope) lives at index... PeriodicWave harmonics are integer.
  // We synthesize half-order separately with a second oscillator, so only integers here.
  for (let h = 0; h < amps.length; h++) {
    const phase = (h * 1.7) % (Math.PI * 2);
    imag[h + 1] = amps[h] * Math.cos(phase);
    real[h + 1] = amps[h] * Math.sin(phase) * 0.6;
  }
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
    this.flutterTimer = 0;
  }

  ensure() {
    if (this.ctx) return;
    this.ctx = new AC({ latencyHint: 'interactive' });
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.volume * OUTPUT_TRIM;

    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -6;
    this.comp.knee.value = 10;
    this.comp.ratio.value = 2.5;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.18;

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
    this.ensure();
    if (this.ctx.state !== 'running') {
      try { await this.ctx.resume(); } catch (e) { /* ignore */ }
    }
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

    // firing oscillator
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(engineWave(ctx, preset));
    const oscGain = ctx.createGain();
    oscGain.gain.value = 0.55;

    // half-order rumble
    const half = ctx.createOscillator();
    half.type = 'sawtooth';
    const halfGain = ctx.createGain();
    halfGain.gain.value = preset.wave.half * 0.35;

    // sub fundamental
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    const subGain = ctx.createGain();
    subGain.gain.value = preset.sub * 0.5;

    // rotary buzz: slight detune pair
    let buzz = null, buzzGain = null;
    if (preset.buzz) {
      buzz = ctx.createOscillator();
      buzz.type = 'square';
      buzz.detune.value = 14;
      buzzGain = ctx.createGain();
      buzzGain.gain.value = preset.buzz * 0.12;
    }

    const shaper = ctx.createWaveShaper();
    shaper.curve = makeCurve(preset.drive);
    shaper.oversample = '2x';

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    lp.Q.value = 0.8;

    const formants = preset.formants.map(([f, q, g]) => {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      const gg = ctx.createGain();
      gg.gain.value = g * 0.35;
      return { bp, gg, base: f };
    });

    const body = ctx.createGain();
    body.gain.value = 0.9;

    osc.connect(oscGain).connect(shaper);
    half.connect(halfGain).connect(shaper);
    sub.connect(subGain).connect(shaper);
    if (buzz) buzz.connect(buzzGain).connect(shaper);
    shaper.connect(lp);
    lp.connect(body);
    for (const fm of formants) {
      lp.connect(fm.bp);
      fm.bp.connect(fm.gg);
      fm.gg.connect(out);
    }
    body.connect(out);

    // lope amplitude modulation at idle
    const lopeLfo = ctx.createOscillator();
    lopeLfo.type = 'sine';
    lopeLfo.frequency.value = 7.5;
    const lopeDepth = ctx.createGain();
    lopeDepth.gain.value = 0;
    lopeLfo.connect(lopeDepth).connect(oscGain.gain);

    // intake / exhaust noise
    const intake = ctx.createBufferSource();
    intake.buffer = this.noise;
    intake.loop = true;
    const intakeBp = ctx.createBiquadFilter();
    intakeBp.type = 'bandpass';
    intakeBp.frequency.value = 900;
    intakeBp.Q.value = 0.9;
    const intakeGain = ctx.createGain();
    intakeGain.gain.value = 0;
    intake.connect(intakeBp).connect(intakeGain).connect(out);

    const exh = ctx.createBufferSource();
    exh.buffer = this.noise;
    exh.loop = true;
    const exhLp = ctx.createBiquadFilter();
    exhLp.type = 'lowpass';
    exhLp.frequency.value = 320;
    const exhGain = ctx.createGain();
    exhGain.gain.value = 0;
    exh.connect(exhLp).connect(exhGain).connect(out);

    // turbo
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
      // whistle noise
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
    half.start(t);
    sub.start(t);
    if (buzz) buzz.start(t);
    lopeLfo.start(t);
    intake.start(t);
    exh.start(t);

    return { out, osc, half, sub, buzz, oscGain, halfGain, lp, formants, lopeLfo, lopeDepth, intakeBp, intakeGain, exhLp, exhGain, turbo, sources: [osc, half, sub, buzz, lopeLfo, intake, exh, turbo && turbo.tOsc, turbo && turbo.tOsc2, turbo && turbo.wN].filter(Boolean) };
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
    if (!this.ctx) return;
    if (this.nodes) this.stopVoice(this.nodes, 0.2);
    this.nodes = this.buildVoice(preset);
    if (this.running) this.nodes.out.gain.setTargetAtTime(1, this.ctx.currentTime, 0.08);
  }

  /** Starter motor + catch. Resolves when the engine has caught. */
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
      // turbine spin-up whine instead of a starter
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
      this.nodes.out.gain.setTargetAtTime(1, t + 1.1, 0.25);
      return 1.5;
    }

    // starter: chugging pulses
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

    // catch: engine comes in with a flare
    this.nodes.out.gain.setValueAtTime(0, t);
    this.nodes.out.gain.setValueAtTime(0, t + starterDur);
    this.nodes.out.gain.linearRampToValueAtTime(1.25, t + starterDur + 0.08);
    this.nodes.out.gain.setTargetAtTime(1, t + starterDur + 0.35, 0.2);
    this.burst(t + starterDur + 0.02, 0.25, 180, 0.5);
    return starterDur + 0.1;
  }

  stop() {
    this.running = false;
    if (!this.ctx || !this.nodes) return;
    const t = this.ctx.currentTime;
    this.nodes.out.gain.cancelScheduledValues(t);
    this.nodes.out.gain.setTargetAtTime(0, t, 0.18);
    // shutdown shudder
    if (!this.preset.turbine) this.burst(t + 0.15, 0.18, 90, 0.35);
  }

  /** Short filtered noise burst (pops, catches, shutdown). */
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
    lp.frequency.value = 1800;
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
    const level = (0.35 + Math.random() * 0.45) * strength;
    this.burst(t, 0.05 + Math.random() * 0.07, p.popTone, level);
    if (Math.random() < 0.35) this.burst(t + 0.05 + Math.random() * 0.06, 0.04, p.popTone * 1.2, level * 0.6);
  }

  shiftBark(up) {
    if (!this.ctx || !this.running) return;
    const t = this.ctx.currentTime;
    this.burst(t + 0.02, up ? 0.07 : 0.05, this.preset.popTone * 0.8, up ? (this.sport ? 0.55 : 0.3) : 0.25);
    if (this.nodes) {
      // brief ignition cut dip
      const g = this.nodes.out.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(up ? 0.25 : 0.6, t, 0.01);
      g.setTargetAtTime(1, t + (up ? 0.09 : 0.05), 0.03);
    }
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
    // pshhh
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
   * s: { rpm, throttle, running, dt, speedKmh }
   */
  update(s) {
    if (!this.ctx || !this.nodes || !this.preset) return;
    const p = this.preset;
    const v = this.nodes;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const rpm = Math.max(0, s.rpm);
    const rev = rpm / 60; // revolutions per second
    const firing = rev * p.firingPerRev;
    const thr = s.throttle;

    const smooth = 0.025;
    v.osc.frequency.setTargetAtTime(Math.max(8, firing), t, smooth);
    v.half.frequency.setTargetAtTime(Math.max(4, firing * 0.5), t, smooth);
    v.sub.frequency.setTargetAtTime(Math.max(10, p.turbine ? rev * 0.5 : rev), t, smooth);
    if (v.buzz) v.buzz.frequency.setTargetAtTime(Math.max(8, firing * 2.01), t, smooth);

    const { rpmN, cutoff, level } = computeAudioParams(p, rpm, thr);

    // load opens the exhaust: closed throttle stays warm/muffled, open throttle roars
    v.lp.frequency.setTargetAtTime(cutoff, t, 0.035);
    for (const fm of v.formants) {
      fm.bp.frequency.setTargetAtTime(fm.base * (1 + rpmN * 0.32 + thr * 0.12), t, 0.05);
    }

    // level: idle & cruise calm, coasting quiet, acceleration loud
    if (this.running && s.running) {
      v.out.gain.setTargetAtTime(level, t, 0.045);
    }

    // lope only near idle and light throttle
    const lopeAmt = p.lope * Math.max(0, 1 - rpmN * 4) * (1 - thr * 0.6) * 0.35;
    v.lopeDepth.gain.setTargetAtTime(lopeAmt, t, 0.1);
    v.lopeLfo.frequency.setTargetAtTime(Math.max(3, rev * 0.5), t, 0.1);

    // half-order fades as revs climb
    v.halfGain.gain.setTargetAtTime(p.wave.half * 0.35 * (1 - rpmN * 0.5) * (0.7 + thr * 0.5), t, 0.08);

    v.intakeGain.gain.setTargetAtTime(p.intake * (0.05 + thr * 0.35) * (0.3 + rpmN), t, 0.05);
    v.intakeBp.frequency.setTargetAtTime(500 + rpmN * 2200, t, 0.06);
    v.exhGain.gain.setTargetAtTime(p.exhaustNoise * (0.12 + thr * 0.3 + rpmN * 0.2), t, 0.05);
    v.exhLp.frequency.setTargetAtTime(200 + rpmN * 500 + thr * 300, t, 0.06);

    // turbo spool with lag
    if (v.turbo) {
      const targetBoost = this.running ? Math.min(1, Math.pow(rpmN, 1.3) * (0.25 + thr * 0.95)) * (p.turbine ? 0.8 : 1) : 0;
      const lag = targetBoost > this.boost ? 1.6 : 4.0;
      this.boost += (targetBoost - this.boost) * Math.min(1, s.dt * lag);
      const f = 900 + this.boost * 4200 + rpmN * 800;
      v.turbo.tOsc.frequency.setTargetAtTime(f, t, 0.05);
      v.turbo.tOsc2.frequency.setTargetAtTime(f * 1.5, t, 0.05);
      v.turbo.wBp.frequency.setTargetAtTime(f * 1.2, t, 0.05);
      const audible = p.turbine ? 0.05 : 0.07;
      v.turbo.tGain.gain.setTargetAtTime(audible * this.boost * this.boost, t, 0.06);
      v.turbo.wGain.gain.setTargetAtTime(0.05 * this.boost, t, 0.06);
    }

    // lift-off detection: tracks recent peak load so smooth 130 ms release still triggers once on real lift-off
    if (this.popCooldown > 0) this.popCooldown = Math.max(0, this.popCooldown - s.dt);
    if (thr > this.peakLoad) this.peakLoad = thr;
    else this.peakLoad *= Math.exp(-s.dt / 0.55);

    const sharpLift = this.lastThrottle - thr > 0.30 && this.lastThrottle > 0.45;
    const smoothLift = this.peakLoad > 0.52 && thr < 0.14;
    if (this.running && this.popCooldown <= 0 && (sharpLift || smoothLift)) {
      if (p.turbo && !p.turbine && this.boost > 0.35) this.bovFlutter();
      if (p.pops > 0 && rpm > p.redline * 0.36) {
        this.popQueue = Math.round((2 + Math.random() * 2.5) * p.pops * (this.sport ? 1.35 : 0.65));
        this.popStrength = p.pops * (this.sport ? 1.15 : 0.65) * Math.min(1, rpmN + 0.25);
        this.popTimer = 0.05;
      }
      if (p.turbo && !p.turbine && this.sport) this.popQueue = (this.popQueue || 0) + 2;
      this.peakLoad = 0;
      this.popCooldown = 1.1;
    }
    this.lastThrottle = thr;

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
