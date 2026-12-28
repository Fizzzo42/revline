import assert from 'node:assert/strict';
import { chromium } from '/workspace/coolsolutions-design/node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://localhost:8765/', { waitUntil: 'load' });
await page.click('#sensorSeg button[data-sensor="demo"]');
await page.click('#modeSeg button[data-mode="sport"]');
await page.click('#ignition');
await page.waitForTimeout(2200);

// Measure RMS and high-frequency spectral brightness (700-4500 Hz vs 60-400 Hz) at fixed RPMs
const measure = (rpm, throttle, decel) => page.evaluate(async ([rpm, throttle, decel]) => {
  const a = window.__revline.audio;
  const an = a.ctx.createAnalyser();
  an.fftSize = 2048;
  a.limiter.connect(an);
  const timeBuf = new Float32Array(an.fftSize);
  const freqBuf = new Float32Array(an.frequencyBinCount);
  const sr = a.ctx.sampleRate;
  const hzPerBin = sr / an.fftSize;

  // Drive audio directly for 500 ms so parameters settle
  for (let i = 0; i < 20; i++) {
    a.update({ rpm, throttle, decel, running: true, dt: 0.025, speedKmh: 80 });
    await new Promise((r) => setTimeout(r, 25));
  }

  let sumSq = 0, n = 0, bodyE = 0, biteE = 0, frames = 0;
  for (let f = 0; f < 12; f++) {
    a.update({ rpm, throttle, decel, running: true, dt: 0.025, speedKmh: 80 });
    an.getFloatTimeDomainData(timeBuf);
    for (const v of timeBuf) { sumSq += v * v; n++; }
    an.getFloatFrequencyData(freqBuf);
    for (let i = 1; i < freqBuf.length; i++) {
      const hz = i * hzPerBin;
      const lin = Math.pow(10, freqBuf[i] / 10);
      if (hz >= 60 && hz <= 400) bodyE += lin;
      else if (hz >= 700 && hz <= 4500) biteE += lin;
    }
    frames++;
    await new Promise((r) => setTimeout(r, 25));
  }
  a.limiter.disconnect(an);
  const rms = Math.sqrt(sumSq / n);
  const biteDb = 10 * Math.log10((biteE / frames) + 1e-12);
  const bodyDb = 10 * Math.log10((bodyE / frames) + 1e-12);
  return { rms: +rms.toFixed(4), bodyDb: +bodyDb.toFixed(1), biteDb: +biteDb.toFixed(1), brightnessDb: +(biteDb - bodyDb).toFixed(1) };
}, [rpm, throttle, decel]);

const idle = await measure(800, 0.0, 0.0);
const decel = await measure(3800, 0.0, 0.85);
const cruise = await measure(3400, 0.08, 0.0);
const fullLoad = await measure(3800, 0.95, 0.0);

console.log('Chrome Web Audio character:', { idle, decel, cruise, fullLoad, errors });
assert.strictEqual(errors.length, 0, 'zero console/page errors');
assert.ok(decel.rms > 0.09, 'deceleration is clearly audible in real Web Audio: ' + decel.rms);
assert.ok(fullLoad.rms > decel.rms * 1.2, 'full load is louder than decel');
assert.ok(fullLoad.biteDb > decel.biteDb + 6.0, 'upper-mid snarling bite jumps >6 dB under load (character, not just volume!): ' + fullLoad.biteDb + ' vs ' + decel.biteDb);
assert.ok(fullLoad.brightnessDb > decel.brightnessDb + 3.0, 'spectral brightness shifts up significantly under load: ' + fullLoad.brightnessDb + ' vs ' + decel.brightnessDb);
console.log('CHROME SPECTRAL & RMS CHARACTER TEST PASSED');
await browser.close();
