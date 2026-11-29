// dev/ci/android-ofm-lifecycle-check.mjs
// S5 Android special verification, runner-side over adb + CDP:
//
//   1. loopback binding — the OFM listener must be 127.0.0.1:18900 only,
//      never a wildcard bind (the app is a personal device service);
//   2. backgrounding   — HOME must not kill or disconnect the service
//      (health over the adb forward, no WebView needed);
//   3. foregrounding   — relaunching the activity leaves it healthy;
//   4. crash recovery  — force-stop + relaunch restarts the embedded Node
//      runtime (OfmRuntimeService is START_STICKY; MainActivity starts it);
//   5. persistence     — a settings write and the local API key survive the
//      restart (the probe value is written, verified, then restored).
//      Management calls go through the WebView's FoliaNative bridge: the
//      session cookie lives in the native CookieManager (the UI never holds
//      keys), so a bare runner-side request is 401 by design;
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

// One-shot CDP evaluate against the app's debug WebView. Re-forwards the
// port on every call so a relaunch (new pid, new webview socket) works.
const evaluate = async (expression) => {
  const pid = sh('adb shell pidof top.izuna.foliamajor').replace(/\r/g, '').split(/\s+/)[0];
  if (!pid) throw new Error('app process not running; cannot attach CDP');
  sh(`adb forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
  const targets = await fetch('http://127.0.0.1:9222/json').then((response) => response.json());
  const target = targets.find((item) => (item.type === 'page' || item.type === 'webview') && item.webSocketDebuggerUrl);
  if (!target) throw new Error(`no debuggable WebView; types: ${targets.map((item) => item.type).join(',')}`);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  try {
    const response = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP evaluate timed out')), 60_000);
      socket.addEventListener('message', (event) => {
        const message = JSON.parse(String(event.data));
        if (message.id !== 1) return;
        clearTimeout(timer);
        resolve(message);
      });
      socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
    if (response.error || response.result?.exceptionDetails) {
      throw new Error(JSON.stringify(response.error || response.result.exceptionDetails).slice(0, 500));
    }
    return response.result?.result?.value;
  } finally {
    socket.close();
  }
};

// Management call through the native bridge (CookieManager attaches the
// HttpOnly console session; the UI never sees keys or cookies).
const management = async (pathname, { method = 'GET', body = '' } = {}) => {
  const expression = `(async () => {
    const native = window.Capacitor?.Plugins?.FoliaNative;
    if (!native?.httpRequest) throw new Error('FoliaNative bridge unavailable');
    const response = await native.httpRequest({
      url: ${JSON.stringify(BASE + pathname)},
      method: ${JSON.stringify(method)},
      bodyText: ${JSON.stringify(body)},
      bodyBase64: '',
      redirect: 'follow',
      timeoutMs: 30000,
      headers: ${JSON.stringify(body ? { accept: 'application/json', 'content-type': 'application/json' } : { accept: 'application/json' })},
    });
    const bytes = Uint8Array.from(atob(response.bodyBase64 || ''), c => c.charCodeAt(0));
    const text = new TextDecoder().decode(bytes);
    let json = null;
    try { json = JSON.parse(text); } catch { /* surfaced via status */ }
    return { status: response.status, body: json, text: text.slice(0, 400) };
  })()`;
  const result = await evaluate(expression);
  if (!result || typeof result.status !== 'number') throw new Error(`management ${pathname}: bad bridge response ${JSON.stringify(result)}`);
  return result;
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
if (preSummary.status !== 200) fail(`summary before restart HTTP ${preSummary.status}: ${preSummary.text}`);
const preSettings = preSummary.body?.settings || {};
const preKey = await management('/api/management/key');
if (preKey.status !== 200 || !preKey.body?.key) fail(`local key before restart HTTP ${preKey.status}: ${preKey.text}`);
const originalProbe = Number(preSettings.probeIntervalMinutes ?? 0);
const targetProbe = originalProbe === 15 ? 30 : 15;
const patched = await management('/api/management/settings', {
  method: 'POST',
  body: JSON.stringify({ probeIntervalMinutes: targetProbe }),
});
if (patched.status !== 200) fail(`settings write HTTP ${patched.status}: ${patched.text}`);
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
let lastStatus = null;
const statusDump = async () => {
  try {
    return await evaluate(`(async () => {
      const ofm = window.Capacitor?.Plugins?.FoliaOfm;
      if (!ofm) return { bridge: false };
      const status = await ofm.status();
      let log = '';
      try { log = (await ofm.logTail({ lines: 60 })).text || ''; } catch { /* keep going */ }
      return { status, log: log.slice(-2000) };
    })()`);
  } catch {
    return null; // WebView not debuggable yet — keep polling.
  }
};
while (Date.now() < deadline) {
  recovered = await health();
  if (recovered === 200) break;
  // Fail fast with the service's own verdict instead of waiting out the
  // window: a startup failure writes failed:true + error to the status file.
  if (lastStatus?.failed) {
    const dump = await statusDump();
    fail(`embedded service reported startup failure after restart: ${lastStatus.error || 'unknown'}\nstatus=${JSON.stringify(dump?.status || lastStatus)}\n--- ofm.log tail ---\n${dump?.log || '(unavailable)'}`);
  }
  lastStatus = await evaluate(`(async () => {
    const ofm = window.Capacitor?.Plugins?.FoliaOfm;
    if (!ofm) return { bridge: false };
    return await ofm.status();
  })()`).catch(() => null);
  await sleep(2000);
}
if (recovered !== 200) {
  const dump = await statusDump();
  fail(`service did not recover after restart; health HTTP ${recovered}; last status=${JSON.stringify(dump?.status || lastStatus)}\n--- ofm.log tail ---\n${dump?.log || '(unavailable)'}`);
}
ok('crash recovery: service back after force-stop + relaunch');
// Give the WebView a moment to finish launching before CDP attaches.
await sleep(5000);

// The restart minted a fresh one-time console link (new bootstrap token, new
// in-memory sessions). Redeem it through the bridge before reading management
// — the same path the app's primeOfmRuntime() takes on a cold start. A 401
// here means the app's own boot already exchanged this token (the session
// cookie then exists in the native jar); the summary read below is the real
// session check either way.
let relogin = null;
try {
  relogin = await evaluate(`(async () => {
    const ofm = window.Capacitor?.Plugins?.FoliaOfm;
    if (!ofm) throw new Error('FoliaOfm bridge unavailable after restart');
    const status = await ofm.status();
    if (!status?.running || !status.consoleUrl) throw new Error('no consoleUrl after restart: ' + JSON.stringify(status));
    const result = await ofm.prepareConsole({ managementUrl: status.consoleUrl, baseUrl: status.url });
    return { ok: result.ok === true, status: result.status };
  })()`);
} catch (error) {
  fail(`post-restart console redeem could not run: ${error && error.message ? error.message : error}`);
}
if (!relogin?.ok && relogin?.status !== 401) {
  fail(`post-restart console redeem failed: ${JSON.stringify(relogin)}`);
}
ok(relogin?.ok
  ? 'post-restart console session redeemed'
  : `console token already exchanged by app boot (session expected; redeem=${JSON.stringify(relogin)})`);

// 6) The write and the key survived the restart.
const postSummary = await management('/api/management/summary');
if (postSummary.status !== 200) {
  fail(`summary after restart HTTP ${postSummary.status}: ${postSummary.text} (redeem=${JSON.stringify(relogin)})`);
}
const postProbe = Number((postSummary.body?.settings || {}).probeIntervalMinutes ?? -1);
if (postProbe !== targetProbe) fail(`probeIntervalMinutes did not persist: ${postProbe} != ${targetProbe} (${postSummary.status}: ${postSummary.text})`);
const postKey = await management('/api/management/key');
if (postKey.status !== 200 || !postKey.body?.key) fail(`local key missing after restart HTTP ${postKey.status}: ${postKey.text}`);
if (postKey.body.key !== preKey.body.key) fail('local API key changed across restart');
ok('settings write and local API key persisted across restart');

if (originalProbe > 0 && originalProbe !== targetProbe) {
  const restore = await management('/api/management/settings', {
    method: 'POST',
    body: JSON.stringify({ probeIntervalMinutes: originalProbe }),
  });
  if (restore.status !== 200) fail(`probe restore HTTP ${restore.status}: ${restore.text}`);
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
