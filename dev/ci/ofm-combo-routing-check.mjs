/**
 * Offline verification for combos and routing as the embedded service runs
 * them (S4 gap-matrix item "Combos and routing"):
 *
 *  1. upstream's own `combo-advance-test` — the streaming commit rule driven
 *     through the real Adapter against a local stand-in (thinking never
 *     commits, visible text commits, in-stream quota walls advance, chain
 *     refusals for RegionError/FreeTierError/AuthorizationRequired);
 *  2. upstream's `quota-routing-test` — strategy ordering (fallback, smart,
 *     usage, pace, round-robin), nested chains, cycle fail-closed, and the
 *     routing management validation surface;
 *  3. our extra binding of `packages/standalone/routing.mjs` management wiring:
 *     nested save, self-reference/unknown-strategy rejection, the
 *     referenced-group removal guard, preview ordering, strategy advertisement.
 *
 * prepare-ofm-node-project.mjs copies upstream-reference verbatim into
 * public/nodejs/ofm, so checks against the reference exercise the exact code
 * the APK ships. Everything here is offline; live chain dispatch is asserted
 * by dev/ci/android-ofm-embedded-smoke.mjs.
 *
 * Prints one `[combo-routing] ... ok` line per block and the final
 * `COMBO_ROUTING_CHECKS_PASSED` marker for the vitest wrapper.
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
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const reference = path.join(root, 'upstream-reference', 'dsh-our-free-model');
const ok = (line) => console.log(`[combo-routing] ${line} ok`);

// --- upstream suites against the exact tree the APK assembles ---------------
const advance = execFileSync(process.execPath, [path.join(reference, 'scripts', 'combo-advance-test.mjs')], {
  cwd: root, encoding: 'utf8', timeout: 120_000,
});
assert.match(advance, /the chain commits on answers only and fails over on everything else/);
assert.match(advance, /thinking then an in-stream quota wall advances/);
assert.match(advance, /chain refusal: RegionError/);
ok('combo advance: streaming commit rule and fail-over scenarios');

const routing = execFileSync(process.execPath, [path.join(reference, 'scripts', 'quota-routing-test.mjs')], {
  cwd: root, encoding: 'utf8', timeout: 120_000,
});
assert.match(routing, /quota routing: 11 checks passed/);
assert.match(routing, /nested cycles and every dependent group fail closed/);
assert.match(routing, /routing management stores validated groups and exposes all real strategies/);
ok('quota routing: strategies, nested chains, cycles and management validation');

// --- our binding of the standalone management surface ----------------------
const { createRoutingManagement } = await import(
  pathToFileURL(path.join(reference, 'packages', 'standalone', 'routing.mjs')).href
);
const { COMBO_STRATEGIES } = await import(pathToFileURL(path.join(reference, 'src', 'combos.js')).href);

const catalog = [
  { id: 'kilo-auto/free', name: 'kilo', channel: 'kilo', contextWindow: 128000, maxOutput: 8000, vision: true, reasoning: true },
  { id: 'deepseek-v4.1-flash-free', name: 'deepseek', channel: 'opencode', contextWindow: 64000, maxOutput: 4000, vision: false, reasoning: true },
];
let combos = [{ id: 'combo:recommended-free', name: '推荐免费组', models: ['deepseek-v4.1-flash-free'], strategy: 'fallback', stickyLimit: 1, enabled: true }];
const stores = { settings: { get: () => ({ combos }) } };
const runtime = { state: () => ({ routing: {} }), catalog, syncAggregateCatalog: () => {} };
const persist = (next) => { combos = next.combos; };
const management = createRoutingManagement({ stores, runtime, persist });

const listed = management.list();
assert.deepEqual([...listed.strategies].sort(), [...COMBO_STRATEGIES].sort());
assert.equal(listed.combos.length, 1);
ok('management advertises every real strategy and the saved chain');

assert.throws(() => management.save({
  combo: { name: 'self', models: ['combo:self'], strategy: 'fallback', stickyLimit: 1, enabled: true },
}), /路由组不能引用自身/);
assert.throws(() => management.save({
  combo: { name: 'bad strategy', models: ['kilo-auto/free'], strategy: 'yolo', stickyLimit: 1, enabled: true },
}), /请选择有效的路由策略/);
ok('management rejects self-referencing chains and unknown strategies');

management.save({ combo: { name: 'inner', models: ['kilo-auto/free'], strategy: 'round-robin', stickyLimit: 2, enabled: true } });
management.save({ combo: { name: 'outer', models: ['combo:inner', 'deepseek-v4.1-flash-free'], strategy: 'smart', stickyLimit: 1, enabled: true } });
assert.deepEqual(combos.map((row) => row.id), ['combo:recommended-free', 'combo:inner', 'combo:outer']);
assert.throws(() => management.save({
  combo: { id: 'combo:inner', name: 'inner', models: ['combo:outer'], strategy: 'round-robin', stickyLimit: 2, enabled: true },
}), /嵌套路由组形成循环引用/);
assert.throws(() => management.remove({ id: 'combo:inner' }), /其他路由组仍在引用此组/);
ok('management saves nested chains, fails cycles closed and guards removals');

const preview = management.preview({ models: ['kilo-auto/free', 'deepseek-v4.1-flash-free'], strategy: 'fallback' });
assert.equal(preview.order.length, 2);
assert.deepEqual(preview.order.map((row) => row.id), ['kilo-auto/free', 'deepseek-v4.1-flash-free']);
assert.equal(preview.capacity?.contextWindow, Math.min(catalog[0].contextWindow, catalog[1].contextWindow),
  'chain capacity is the intersection of member capabilities');
ok('preview resolves chain order and capacity for a fresh proposal');

console.log('COMBO_ROUTING_CHECKS_PASSED');
