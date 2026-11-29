/**
 * Offline verification for statistics, logs and the dashboard
 * (S4 gap-matrix item "Statistics, logs and dashboard"):
 *
 *  1. `heatmap-test`                 — 40 checks on the usage heatmap
 *     (privacy-preserving local aggregation);
 *  2. `speed-stat-test`              — latency/speed panel statistics that
 *     "can no longer be averaged into nonsense" (plus damaged-byte
 *     write/read integrity of the stat file);
 *  3. `stat-bucket-ui-test`          — stat bucket aggregation and the
 *     summary's own scope statement;
 *  4. `usage-sanitize-test`          — privacy: usage records are sanitized
 *     (unit + adapter integration), non-target usage preserved;
 *  5. `private-file-permissions-test` — 5/5 private-file permission checks
 *     (local storage stays private).
 *
 * Turn/token counters also run offline in `turn-accounting-test` (7 checks,
 * part of the account-channels suite) and the failure/latency chain in
 * `aggregate-wiring-test` (registry suite).
 *
 * Excluded on purpose (recorded, not silently dropped):
 *  - `catalog-test` is upstream's release-readiness suite: it validates the
 *    release manifest, provenance digests and engine-parts against upstream
 *    git history — release content this port does not ship (src/engine-parts
 *    absent by design; revision provenance points at this repo's history).
 *
 * Chart/UI rendering rows ride the plugin-UI matrix row.
 *
 * prepare-ofm-node-project.mjs copies upstream-reference verbatim, so these
 * checks run against exactly the code the APK ships. Offline by design.
 *
 * Prints one `[dashboard] ... ok` line per suite and the final
 * `DASHBOARD_CHECKS_PASSED` marker for the vitest wrapper.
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
const ok = (line) => console.log(`[dashboard] ${line} ok`);

const run = (name) => execFileSync(process.execPath, [path.join(scripts, name)], {
  cwd: root, encoding: 'utf8', timeout: 180_000,
});

const heatmap = run('heatmap-test.mjs');
assert.match(heatmap, /40 heatmap checks passed/);
ok('heatmap-test: 40 usage-heatmap checks (local aggregation)');

const speed = run('speed-stat-test.mjs');
assert.match(speed, /speed-stat: the panel can no longer be averaged into nonsense/);
ok('speed-stat-test: latency panel integrity, damaged-byte write/read');

const buckets = run('stat-bucket-ui-test.mjs');
assert.match(buckets, /all stat bucket checks passed/);
ok('stat-bucket-ui-test: stat bucket aggregation and summary scope');

const sanitize = run('usage-sanitize-test.mjs');
assert.match(sanitize, /usage-sanitize: unit and Adapter integration checks passed/);
ok('usage-sanitize-test: privacy sanitization, non-target usage preserved');

const perms = run('private-file-permissions-test.mjs');
assert.match(perms, /5\/5 private-file checks passed/);
ok('private-file-permissions-test: 5/5 private local-storage permissions');

console.log('DASHBOARD_CHECKS_PASSED');
