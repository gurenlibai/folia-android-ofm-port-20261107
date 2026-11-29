/**
 * Offline verification for the third-party aggregate provider registry
 * (S4 gap-matrix item "Third-party aggregate providers — Registry,
 * provider-specific auth, discovery, enablement and model lists"):
 *
 *  1. `registry-test`        — the provider registry itself: 76 providers,
 *     502 model ids, every wire path resolves;
 *  2. `aggregate-test`       — discovery over the registry's dialects,
 *     empty-roster vs failure distinction, null where nothing to fetch;
 *  3. `aggregate-wiring-test` — the catalog, the token savers, the failure
 *     chain, the Anthropic surface and every new route agree (the host
 *     actually reaches the registry);
 *  4. `offline-test`         — no key needed offline, managed installs
 *     self-govern (the model lane untouched by the gate).
 *
 * On-device evidence: the smoke's live catalog/chat run through the
 * registry-resolved lanes (modelCount 24, chatStatus 200, kilo-auto/free).
 *
 * prepare-ofm-node-project.mjs copies upstream-reference verbatim, so these
 * checks run against exactly the code the APK ships. Offline by design.
 *
 * Prints one `[registry] ... ok` line per suite and the final
 * `REGISTRY_CHECKS_PASSED` marker for the vitest wrapper.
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
const ok = (line) => console.log(`[registry] ${line} ok`);

const run = (name) => execFileSync(process.execPath, [path.join(scripts, name)], {
  cwd: root, encoding: 'utf8', timeout: 180_000,
});

const registry = run('registry-test.mjs');
assert.match(registry, /registry-test: 76 providers, 502 model ids, every wire path resolves/);
ok('registry-test: 76 providers, 502 model ids, every wire path resolves');

const aggregate = run('aggregate-test.mjs');
assert.match(aggregate, /aggregate-test: all checks passed/);
assert.match(aggregate, /fetchProviderModels reads the dialects the registry points at/);
assert.match(aggregate, /fetchProviderModels distinguishes an empty roster from a failure/);
ok('aggregate-test: discovery dialects, empty-vs-failure, null roster');

const wiring = run('aggregate-wiring-test.mjs');
assert.match(wiring, /aggregate-wiring: the catalog, the savers, the chain, the Anthropic surface and every new route agree/);
ok('aggregate-wiring-test: catalog, savers, chain, Anthropic surface, routes agree');

const offline = run('offline-test.mjs');
assert.match(offline, /offline: no key needed offline, and managed installs self-govern/);
ok('offline-test: offline lane needs no key; managed installs self-govern');

console.log('REGISTRY_CHECKS_PASSED');
