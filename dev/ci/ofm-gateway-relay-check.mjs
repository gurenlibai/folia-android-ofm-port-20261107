/**
 * Offline verification for the local gateway, LAN relays and the auth fence
 * (S4 gap-matrix item "Local OpenAI/Anthropic gateway and LAN relay"):
 *
 *  1. `anthropic-test`    — the Anthropic Messages codec (request translation,
 *     SSE lifecycle, stop reasons, token counts), pure, no sockets;
 *  2. `chan-relay-test`   — the channels' gateway relay as a security
 *     boundary: wrong key, no key, loop attempts ("a request that already
 *     hopped once is refused"), off-switch, credential lookup;
 *  3. `forward-test`      — the OpenAI wire on the forward path;
 *  4. `standalone-lan-test` — LAN exposure defaults to off, management stays
 *     on loopback, every relay bind is 127.0.0.1, switches release ports;
 *  5. `forward-boot-test` — the forward port binds without waiting on the
 *     network (no startup deadlock).
 *
 * Excluded on purpose: `gateway-source-test` imports the upstream-private
 * `@deepseek-ai/dsh-llm` packages, which this project never installs (vendor
 * .ts stays runtime-copy-only) — see README known pitfalls.
 *
 * Live protocol checks (401 without credentials on /v1/models and
 * /v1/messages, real Anthropic-shaped completion) run on the device in
 * dev/ci/android-ofm-embedded-smoke.mjs; service defaults (loopback bind,
 * LAN off) are asserted by the standalone-lan suite above.
 *
 * prepare-ofm-node-project.mjs copies upstream-reference verbatim, so these
 * checks run against exactly the code the APK ships. Offline by design.
 *
 * Prints one `[gateway-relay] ... ok` line per suite and the final
 * `GATEWAY_RELAY_CHECKS_PASSED` marker for the vitest wrapper.
 */
import assert from 'node:assert/strict';
const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor < 24) {
  // package.json engines is >=24 and CI plus the embedded runtime are Node 24;
  // upstream's standalone suites rely on newer Node internals (e.g. undici).
  console.error(`[check] Node >= 24 required by package.json engines, running ${process.versions.node}`);
  process.exit(1);
}
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const scripts = path.join(root, 'upstream-reference', 'dsh-our-free-model', 'scripts');
const ok = (line) => console.log(`[gateway-relay] ${line} ok`);

const run = (name) => execFileSync(process.execPath, [path.join(scripts, name)], {
  cwd: root, encoding: 'utf8', timeout: 120_000,
});

const anthropic = run('anthropic-test.mjs');
assert.match(anthropic, /the Messages codec speaks Anthropic the way Claude clients expect/);
assert.match(anthropic, /streaming lifecycle|message_start/, 'the SSE lifecycle must be covered');
ok('anthropic-test: Messages codec request/response and streaming lifecycle');

const relay = run('chan-relay-test.mjs');
assert.match(relay, /25 check\(s\) passed/);
assert.match(relay, /a request that already hopped once is refused/, 'loop prevention must be pinned');
assert.match(relay, /the hop marker rode along \(loop protection armed upstream\)/);
ok('chan-relay-test: credential fence, loop prevention, off-switch');

const forward = run('forward-test.mjs');
assert.match(forward, /the wire speaks OpenAI the way callers expect/);
ok('forward-test: OpenAI wire compatibility on the forward path');

const lan = run('standalone-lan-test.mjs');
assert.match(lan, /25\/25 checks passed; all relay binds used 127\.0\.0\.1/);
assert.match(lan, /fresh service keeps LAN off and management on IPv4 loopback/);
ok('standalone-lan-test: LAN defaults off, loopback management, all binds 127.0.0.1');

const boot = run('forward-boot-test.mjs');
assert.match(boot, /the port never waits on the network/);
ok('forward-boot-test: forward port binds without waiting on the network');

console.log('GATEWAY_RELAY_CHECKS_PASSED');
