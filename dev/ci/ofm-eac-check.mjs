/**
 * Offline verification for EAC — the server-authorized, host-restricted
 * GitHub channel authorization (S4 gap-matrix item "EAC").
 *
 * Standing rule (README acceptance 3): never bypass EAC server
 * authorization or host restrictions. Everything here verifies the FENCES,
 * not a bypass:
 *
 *  1. `eac-auth-test` — OAuth start without credentials answers 503 with a
 *     readable page, same-IP slot freshness (no leaked slots), token
 *     settlement rules;
 *  2. `eac-login-test` — pre-registration before browser launch, real
 *     cancellation endpoint blocking a late token, lost-acknowledgement
 *     convergence, honest already-committed reporting;
 *  3. `mint-eac-seal-test` — the seal round trip, disk exports, randomness,
 *     tamper detection, validation, no-overwrite, redacted failures and the
 *     host gate (the seal IS the server-authorization artifact);
 *  4. `eac-abort-test` (node:test, name-filtered) — pre-aborted requests
 *     never invoke the transport, no URL parsing or socket allocation after
 *     abort, live signals preserve transport arguments.
 *
 * Excluded on purpose (recorded, not silently dropped):
 *  - `eac-abort-test` case "preserves signed bytes through a selected HTTP
 *    proxy": hangs on this environment's undici 6.28.1 ProxyAgent — minimal
 *    standalone repro: ProxyAgent loopback→loopback never opens a socket.
 *    The proxy path is default-off (LAN relay disabled) and eac.js fails
 *    loud (not silently direct) when undici is unavailable; revisit when
 *    undici is upgraded;
 *  - `eac-router-ui-test`: needs the upstream package's esbuild dependency,
 *    which this project does not install (host-route checks already run in
 *    eac-login-test and standalone-channels-test).
 *
 * On-device: the emulator smoke asserts `capabilities.eac === true` on the
 * installed APK's live /health (with `accountChannels`), and the EAC
 * login/sign/exit chain runs offline inside standalone-channels 15/15
 * (see dev/ci/ofm-account-channels-check.mjs).
 *
 * prepare-ofm-node-project.mjs copies upstream-reference verbatim, so these
 * checks run against exactly the code the APK ships. Offline by design.
 *
 * Prints one `[eac] ... ok` line per suite and the final
 * `EAC_CHECKS_PASSED` marker for the vitest wrapper.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor < 24) {
  // package.json engines is >=24 and CI plus the embedded runtime are Node 24.
  console.error(`[check] Node >= 24 required by package.json engines, running ${process.versions.node}`);
  process.exit(1);
}

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const scripts = path.join(root, 'upstream-reference', 'dsh-our-free-model', 'scripts');
const ok = (line) => console.log(`[eac] ${line} ok`);

const run = (args, options = {}) => execFileSync(process.execPath, args, {
  cwd: root, encoding: 'utf8', timeout: 180_000, ...options,
});

const auth = run([path.join(scripts, 'eac-auth-test.mjs')]);
assert.match(auth, /eac-auth-test: all checks passed/);
assert.match(auth, /start without OAuth credentials answers 503 with a readable page/);
ok('eac-auth-test: OAuth fences, IP slots, no leaked slots, 503 without credentials');

const login = run([path.join(scripts, 'eac-login-test.mjs')]);
assert.match(login, /eac-login-test: all checks passed/);
assert.match(login, /real cancellation endpoint blocks a late token/);
ok('eac-login-test: host routes, cancellation, committed-login honesty');

const seal = run([path.join(scripts, 'mint-eac-seal-test.mjs')]);
assert.match(seal, /mint-eac-seal-test: all checks passed/);
assert.match(seal, /host gate/);
ok('mint-eac-seal-test: seal round trip, tamper, no-overwrite, host gate');

// Name-filtered: the proxy-preservation case is excluded above (undici
// ProxyAgent hang in this environment); the three abort semantics run.
const abort = run([
  '--test',
  '--test-name-pattern=pre-aborted|pre-abort prevents|live signal',
  path.join(scripts, 'eac-abort-test.mjs'),
]);
assert.match(abort, /✔ a pre-aborted request never invokes the injected EAC transport/);
assert.match(abort, /✔ a live signal preserves the existing transport arguments and result/);
assert.match(abort, /ℹ pass 3/);
assert.match(abort, /ℹ fail 0/);
ok('eac-abort-test: pre-abort, no socket allocation, live signal (3/3; proxy case excluded)');

console.log('EAC_CHECKS_PASSED');
