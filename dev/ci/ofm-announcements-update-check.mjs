/**
 * Offline verification for announcements, update and hot-reload posture
 * (S4 gap-matrix item "Announcements, update and hot reload"):
 *
 *  1. `feed-test`       — the announcement/feed surfaces (versioned copy,
 *     re-announce-once semantics);
 *  2. `picks-test`      — recommended numbers "are real or absent, never
 *     invented";
 *  3. `picks-ui-test`   — three cards, three working asks;
 *  4. `trust-test`      — integrity/digest trust checks behind update
 *     prompts;
 *  5. `updater-test`    — the desktop updater's own logic;
 *  6. `upgrade-ui-test` — 24 upgrade UI and host checks;
 *  7. `client-lint.mjs` — 769 copy keys used, 210 style rules over the
 *     browser half (the same announcement/upgrade copy the Android UI
 *     mirrors).
 *
 * Android design (recorded in the matrix row): the shipped artifact is the
 * signed Folia APK — desktop hot reload and desktop package replacement do
 * not apply, and the in-app 插件升级 page states the Android path instead of
 * pretending. The Android-safe update + integrity story lands with the
 * release-signing stage.
 *
 * Excluded on purpose (recorded, not silently dropped):
 *  - `reload-test` (hot reload): imports the upstream-private
 *    `@deepseek-ai/cordis` package this project never installs (README
 *    known pitfall) AND models the desktop host's hot-reload window, which
 *    the Android row explicitly does not map to;
 *  - `manifest` / `legacy-payload` / release suites: upstream release
 *    artifacts (engine-parts content) this port does not ship — same
 *    exclusion recorded in the dashboard suite.
 *
 * prepare-ofm-node-project.mjs copies upstream-reference verbatim, so these
 * checks run against exactly the code the APK ships. Offline by design.
 *
 * Prints one `[announcements] ... ok` line per suite and the final
 * `ANNOUNCEMENTS_CHECKS_PASSED` marker for the vitest wrapper.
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
const ok = (line) => console.log(`[announcements] ${line} ok`);

const run = (name) => execFileSync(process.execPath, [path.join(scripts, name)], {
  cwd: root, encoding: 'utf8', timeout: 180_000,
});

const feed = run('feed-test.mjs');
assert.match(feed, /feed-test: OK/);
ok('feed-test: announcement feed surfaces');

const picks = run('picks-test.mjs');
assert.match(picks, /picks: the numbers are real or absent, never invented/);
ok('picks-test: numbers real or absent, never invented');

const picksUi = run('picks-ui-test.mjs');
assert.match(picksUi, /picks-ui: three cards, three working asks/);
ok('picks-ui-test: three cards, three working asks');

const trust = run('trust-test.mjs');
assert.match(trust, /trust-test: OK/);
ok('trust-test: integrity checks behind update prompts');

const updater = run('updater-test.mjs');
assert.match(updater, /updater-test: OK/);
ok('updater-test: updater logic');

const upgradeUi = run('upgrade-ui-test.mjs');
assert.match(upgradeUi, /24 upgrade UI and Host checks passed/);
ok('upgrade-ui-test: 24 upgrade UI and host checks');

const clientLint = run('client-lint.mjs');
assert.match(clientLint, /client-lint: OK \(769 copy keys used, 210 style rules\)/);
ok('client-lint: 769 copy keys, 210 style rules');

console.log('ANNOUNCEMENTS_CHECKS_PASSED');
