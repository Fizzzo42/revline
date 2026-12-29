# Revline

Engine sounds for electric cars. Open Revline in the Tesla browser or on a phone, press **IGNITION**, and the app turns live speed into a synthesized combustion engine: idle lope, revs, gear shifts, overrun pops and turbo flutter, played through the car or phone speakers.

**Live:** https://revline.coolsolutions.ch · Part of the AI projects on [CoolSolutions.ch](https://coolsolutions.ch) · This repository is the source of truth.

Revline is a static web app with no backend, no accounts and no audio files. Every sound is generated in the browser with the Web Audio API, so it loads quickly on the Intel Atom Tesla browser and keeps working offline after the first visit (service worker cache).

## Setup & Secrets

Revline needs **no secrets**, no API keys and no Worker bindings.

| Name | Type | Purpose |
|---|---|---|
| Static Assets | `assets.directory` = `./public` | The `public/` folder, served as-is (no binding needed for an assets-only Worker) |

GPS and motion sensors only work on HTTPS (or `localhost`).

## Engines

| Preset | Character | Gears | Redline |
|---|---|---|---|
| Muscle V8 | Deep crossplane rumble with idle lope | 5 | 6,800 |
| Flat-Six GT | Crisp Porsche-style boxer howl, snappy shifts | 7 | 9,000 |
| Screaming V10 | High-revving exotic shriek | 7 | 9,500 |
| Italian V12 | Harmonic supercar crescendo | 7 | 8,500 |
| Turbo Rally I4 | 4-cylinder with turbo spool, blow-off flutter and anti-lag pops | 6 | 7,500 |
| Rotary 13B | High-RPM Wankel brap and buzz | 6 | 9,000 |
| Cyber Turbine | Futuristic sci-fi EV whine, single speed | 1 | 12,000 |

Each engine has a virtual automatic gearbox with gear ratios, upshifts with a brief ignition cut and shift bark, and rev-matched downshifts. **Comfort** shifts early and pops less; **Sport** holds gears to the redline and crackles more on lift-off.

## Drive modes

| Mode | For | Speed range | Behaviour |
|---|---|---|---|
| Comfort | Car | car speeds | Shifts early, pops less |
| Sport | Car | car speeds | Holds gears to the redline, louder shift barks and more crackle |
| Kinderwagen | Pushing a stroller | 0–9 km/h | Real stroller speed × 13.2 on the Comfort gearbox, walking-speed sensor sensitivity, speed shown with one decimal |
| Sledge 🛷 | Sledging (Schlitteln) | 0–45 km/h | Real sledge speed × 3.6 on the Sport gearbox: full throttle upshifts around 20 and 30 km/h, so the engine keeps revving hard through 15–35 km/h. Sensors are tuned for a phone strapped to the sledge or in a jacket pocket: 0.12 m/s² deadzone (filters sled chatter), downhill pulls of ~0.3–2 m/s² give a punchy load, heel braking / snow drag drops the load at once, accel-only speed is capped at 54 km/h. Demo pedal tops out around 44 km/h. |
| Bike 🚲 | Riding a normal bicycle (not a motorbike) | 0–35 km/h | Real cycling speed × 5.0 on the Sport gearbox: hard pedalling upshifts around 14–17 km/h and again around 21–26 km/h, easy pedalling short-shifts every few km/h, so city rides and hills keep shifting through 12–28 km/h. Sensors sit between Kinderwagen and Sledge: 0.10 m/s² deadzone filters pedal-stroke bob and cobblestones while accelerations and braking stay responsive, braking drops the load at once, a coasting bike rolls on longer than a sledge, accel-only speed is capped at ~43 km/h. Demo pedal tops out around 35 km/h. |

On phones the five mode buttons form a balanced 3 + 2 grid (Comfort, Sport, Kinderwagen / Sledge, Bike).

### Recommended sounds

The **Sounds** tiles under the drive mode highlight the sounds that fit the selected mode with a gold outline and a **★ Recommended** badge, and the Engine dropdown marks them too. The highlights update as soon as you switch modes. They are only hints: every sound stays selectable in every mode.

| Mode | Recommended sounds |
|---|---|
| Comfort | Muscle V8, Flat-Six GT, Italian V12 |
| Sport | Screaming V10, Turbo Rally I4, Rotary 13B |
| Kinderwagen | 50cc Mofa, Turbo Tractor, Steam Express |
| Sledge 🛷 | Muscle V8, Screaming V10, Turbo Rally I4 |
| Bike 🚲 | Turbo Rally I4, 50cc Mofa, Steam Express |

The selected drive mode is remembered in the browser (`localStorage`).

## Sensor modes

- **Auto**: GPS speed plus phone accelerometer fusion. GPS gives the absolute speed; the accelerometer adds instant throttle and load changes between the ~1 Hz GPS updates.
- **GPS**: `navigator.geolocation.watchPosition` with high accuracy. Uses `coords.speed` when the device reports it, otherwise estimates speed from the distance between fixes (haversine), ignoring repeated timestamps and impossible jumps.
- **Accel**: integrates the phone's longitudinal acceleration into a virtual speed, with a dead zone and gentle decay so it reacts even without a GPS fix. A fresh GPS fix, when available, slowly corrects drift.
- **Demo**: hold the **THROTTLE** pedal (or Space / Up arrow) to drive a simulated car through the gears while parked. The pedal also works as an override in the other modes, so you can rev any engine while standing still. **BRAKE** (or Down arrow) slows the simulated car.

**Calibrate** stores the phone's current orientation while it is stationary, so the accelerometer works with the phone upright in a dash mount or lying flat. On iPhone, motion access is requested from the Ignition or Calibrate tap, as iOS requires.

## Use in the car

1. While parked, open https://revline.coolsolutions.ch in the Tesla browser.
2. Allow location access when asked.
3. Press **IGNITION**, pick an engine and drive.

A phone can ride along as the motion sensor: open the same page on the phone, choose **Auto** or **Accel**, tap **Calibrate** while parked, and play it over the phone speaker or Bluetooth.

Safety: set everything up while parked, and keep the volume low enough to hear traffic, horns and sirens.

## Develop

No build step. Serve the `public/` folder:

```bash
cd public && python3 -m http.server 8765
```

Deploy (needs a logged-in Wrangler):

```bash
npx wrangler deploy
```

`wrangler.jsonc` attaches the custom domain `revline.coolsolutions.ch` and keeps `revline.fizzzo42.workers.dev` enabled.

## Files

```
public/index.html          HUD markup and mobile web app meta tags
public/styles.css          dark cluster layout, Tesla landscape and phone portrait
public/js/engine.js        engine presets, virtual gearbox, demo vehicle model
public/js/audio.js         procedural engine synthesizer
public/js/sensors.js       GPS speed, accelerometer, calibration
public/js/main.js          UI, sensor fusion, animation loop
public/sw.js               offline cache
wrangler.jsonc             Cloudflare Worker static assets + custom domain
```

## Testing & CI

```bash
npm ci && npx playwright install chromium
npm test
```

`npm test` runs syntax checks, drivetrain/sensor/audio unit tests and the headless Chromium suites in `scripts/` and `test/` against a local server.

GitHub Actions (`.github/workflows/ci.yml`) runs these checks on every push to `main` and every pull request. No secrets are needed. Dependabot (`.github/dependabot.yml`) checks for updates monthly, groups minor and patch updates into one PR and keeps major updates separate.
