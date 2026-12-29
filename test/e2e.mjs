// Serves public/ locally and runs every browser regression script against it.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { assetsBinding, serve } from "./harness.mjs";

const assets = assetsBinding("public");
// On Linux, "system-ui" resolves to whatever the distro ships (often wide DejaVu Sans).
// Measure layout with Roboto, the system font Android uses and part of the app's own stack.
const srv = await serve(async (r) => {
  const res = await assets.fetch(r);
  if (!new URL(r.url).pathname.endsWith("/styles.css")) return res;
  const css = (await res.text()).replace("font-family: system-ui,", "font-family: Roboto, system-ui,");
  return new Response(css, { headers: { "content-type": "text/css" } });
});
for (const d of ["test-output/screenshots", "test-output/mobile-check"]) fs.mkdirSync(d, { recursive: true });
const url = srv.url + "/";
const suite = [
  ["scripts/kinderwagen-mobile-test.mjs", url],
  ["test/smoke.mjs", url],
  ["scripts/sensor-test.mjs"],
  ["scripts/browser-test.mjs"],
  ["scripts/motion-test.mjs"],
  ["scripts/audio-character-test.mjs"],
  ["scripts/mobile-touch-test.mjs", url],
  ["scripts/sledge-visual.mjs", url, "mobile"],
  ["scripts/bike-visual.mjs", url, "mobile"],
  ["scripts/bike-visual.mjs", url, "desktop"],
].filter((s) => !process.env.ONLY || s[0].includes(process.env.ONLY));

function run(args) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, args, { env: { ...process.env, REVLINE_URL: url }, timeout: 240000 });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => {
      const name = args.filter((a) => a !== url).join(" ");
      console.log((code === 0 ? "PASS " : "FAIL ") + name + " (" + ((Date.now() - t0) / 1000).toFixed(0) + "s)");
      if (code !== 0 || process.env.VERBOSE) console.log(out);
      resolve(code === 0);
    });
  });
}
const queue = [...suite];
let failed = 0;
const workers = Number(process.env.E2E_WORKERS || 2);
await Promise.all(Array.from({ length: workers }, async () => { while (queue.length) if (!(await run(queue.shift()))) failed++; }));
await srv.close();
if (failed) { console.error(failed + " browser suite(s) failed"); process.exit(1); }
console.log("All browser suites passed");
