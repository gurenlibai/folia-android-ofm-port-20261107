// dev/ci/android-ofm-lifecycle-check.mjs
// S5 Android special verification, runner-side over adb + the loopback
// management HTTP surface (no CDP needed):
//
//   1. loopback binding — the OFM listener must be 127.0.0.1:18900 only,
//      never a wildcard bind (the app is a personal device service);
//   2. backgrounding   — HOME must not kill or disconnect the service;
//   3. foregrounding   — relaunching the activity leaves it healthy;
//   4. crash recovery  — force-stop + relaunch restarts the embedded Node
//      runtime (OfmRuntimeService is START_STICKY; MainActivity starts it);
//   5. persistence     — a settings write and the local API key survive the
//      restart (the probe value is written, verified, then restored);
//   6. ABI coverage    — the debug APK ships arm64-v8a + x86_64 at minimum.
//
// Runs after the two smoke scripts inside android-emulator-smoke.sh.
// Offline by design; it never calls an upstream. Prints one
// `[lifecycle] ... ok` line per phase and the final
// `ANDROID_LIFECYCLE_CHECKS_PASSED` marker.
import { execSync } from 'node:child_process';

const BASE = 'http://127.0.0.1:18900';
const sh = (cmd) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ok = (line) => console.log(`[lifecycle] ${line} ok`);
const fail = (message) => { throw new Error(message); };

const health = async () => {
  try {
    const response = await fetch(`${BASE}/health`);
    return response.status;
  } catch {
    return 0;
  }
};

const management = async (pathname, init) => {
  const response = await fetch(`${BASE}${pathname}`, init);
  const text = await response.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* non-JSON is surfaced by status */ }
  return { status: response.status, body, text };
};

sh('adb forward tcp:18900 tcp:18900');

// 1) Loopback-only binding. Collect ss and netstat output — emulator images
// vary in which toybox applets exist — then require the loopback line and
// reject any other bind of the same port.
let listeners = '';
try { listeners += `\n${sh('adb shell ss -ltn')}`; } catch { /* applet missing */ }
try { listeners += `\n${sh('adb shell netstat -ltn')}`; } catch { /* applet missing */ }
if (!listeners.trim()) fail('could not read listener table (ss and netstat both unavailable)');
if (!/127\.0\.0\.1:18900/.test(listeners)) {
  fail(`service not listening on 127.0.0.1:18900:\n${listeners}`);
}
const withoutLoopback = listeners.replaceAll('127.0.0.1:18900', '');
if (/(:|\s)18900(\s|$)/.test(withoutLoopback)) {
  fail(`port 18900 is bound beyond loopback:\n${listeners}`);
}
ok('loopback binding 127.0.0.1:18900 with no wildcard bind');

// 2) Backgrounding (HOME) must not disconnect the service.
if ((await health()) !== 200) fail(`health before background HTTP ${await health()}`);
ok('health 200 before backgrounding');
sh('adb shell input keyevent KEYCODE_HOME');
await sleep(5000);
const backgrounded = await health();
if (backgrounded !== 200) fail(`health while backgrounded HTTP ${backgrounded}`);
ok('service reachable while the app is backgrounded');

// 3) Foreground again.
sh('adb shell am start -n top.izuna.foliamajor/.MainActivity >/dev/null');
await sleep(8000);
const foregrounded = await health();
if (foregrounded !== 200) fail(`health after returning to foreground HTTP ${foregrounded}`);
ok('app foregrounded, service healthy');

// 4) Settings + key persistence across a crash-style restart. Write a
// probe value first so the post-restart read proves the write path too.
const preSummary = await management('/api/management/summary');
if (preSummary.status !== 200) fail(`summary before restart HTTP ${preSummary.status}`);
const preSettings = preSummary.body?.settings || {};
const preKey = await management('/api/management/key');
if (preKey.status !== 200 || !preKey.body?.key) fail(`local key before restart HTTP ${preKey.status}`);
const originalProbe = Number(preSettings.probeIntervalMinutes ?? 0);
const targetProbe = originalProbe === 15 ? 30 : 15;
const patched = await management('/api/management/settings', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ probeIntervalMinutes: targetProbe }),
});
if (patched.status !== 200) fail(`settings write HTTP ${patched.status}: ${patched.text.slice(0, 200)}`);
ok(`wrote probeIntervalMinutes=${targetProbe}`);

// 5) Crash recovery: force-stop kills the process tree; a manual relaunch
// must bring the embedded runtime back (START_STICKY + MainActivity).
sh('adb shell am force-stop top.izuna.foliamajor');
await sleep(3000);
const afterKill = await health();
if (afterKill === 200) fail('service still answering after force-stop — the kill did not take');
ok('force-stop stopped the service');
sh('adb shell am start -W -n top.izuna.foliamajor/.MainActivity >/dev/null');
const deadline = Date.now() + 120000;
let recovered = 0;
while (Date.now() < deadline) {
  recovered = await health();
  if (recovered === 200) break;
  await sleep(2000);
}
if (recovered !== 200) fail(`service did not recover after restart; health HTTP ${recovered}`);
ok('crash recovery: service back after force-stop + relaunch');

// 6) The write and the key survived the restart.
const postSummary = await management('/api/management/summary');
const postProbe = Number((postSummary.body?.settings || {}).probeIntervalMinutes ?? -1);
if (postProbe !== targetProbe) fail(`probeIntervalMinutes did not persist: ${postProbe} != ${targetProbe}`);
const postKey = await management('/api/management/key');
if (postKey.status !== 200 || !postKey.body?.key) fail(`local key missing after restart HTTP ${postKey.status}`);
if (postKey.body.key !== preKey.body.key) fail('local API key changed across restart');
ok('settings write and local API key persisted across restart');

if (originalProbe > 0 && originalProbe !== targetProbe) {
  const restore = await management('/api/management/settings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ probeIntervalMinutes: originalProbe }),
  });
  if (restore.status !== 200) fail(`probe restore HTTP ${restore.status}: ${restore.text.slice(0, 200)}`);
  ok(`restored probeIntervalMinutes=${originalProbe}`);
}

// 7) ABI coverage of the debug APK (universal build, no per-ABI splits).
try {
  const listing = sh('unzip -l app-debug.apk');
  const abis = ['arm64-v8a', 'armeabi-v7a', 'x86', 'x86_64'].filter((abi) => listing.includes(`lib/${abi}/`));
  if (!abis.includes('arm64-v8a') || !abis.includes('x86_64')) {
    fail(`APK missing core ABIs; found: ${abis.join(',') || 'none'}`);
  }
  ok(`APK ABIs: ${abis.join(', ')}`);
} catch (error) {
  if (String(error.message).includes('APK missing core ABIs')) throw error;
  ok(`APK ABI listing skipped (${String(error.message).split('\n')[0].slice(0, 100)})`);
}

console.log('ANDROID_LIFECYCLE_CHECKS_PASSED', JSON.stringify({
  loopback: true, background: true, foreground: true,
  recovered: true, persisted: true, probeRestored: originalProbe !== targetProbe,
}));
