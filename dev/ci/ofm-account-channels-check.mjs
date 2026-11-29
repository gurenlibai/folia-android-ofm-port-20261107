/**
 * Offline verification for the ten account channels and their pools
 * (S4 gap-matrix item "Account channels (LobsterAI, Qoder variants, TRAE,
 * Cline, Loomy, Raccoon, MiniMax Code, ZCode, Gemini)"):
 *
 *  1. `channel-pack-test` (default) — the generated ten-provider pack:
 *     image pricing for all ten, provider registration without OpenCode,
 *     account RPCs refused outside the pack, refresh RPC across all ten
 *     providers with exact ref/pool/id, seven-provider balance queries with
 *     ZCode pool fallback, Gemini OAuth settlement, the ten-card channel
 *     page, model/bulk actions, credits UI with 签到反馈, shared-card
 *     failure recovery, and the retained OFM anonymous lane;
 *  2. `channel-login-test` — login status generation, polling overlap and
 *     stale-completion fencing;
 *  3. `channel-pack-gate-test` — the channel-pack gate contract;
 *  4. `standalone-channels-test` (15/15) — ten real channels registered,
 *     real Cline/Loomy adapter chains (streaming/SSE/Responses/tools),
 *     Anthropic Messages through real channel adapters, inline-image
 *     rejection, model/provider switches with permanent credit lock,
 *     backend-only credential persistence, cancel propagation, isolation
 *     between parallel instances, and the EAC login/sign/token/exit chain;
 *  5. `standalone-test` (24/24) — the standalone service surface;
 *  6. `standalone-management-test` (20/20) — management/library;
 *  7. `standalone-frontend-test` — channel filter, four-page bundle,
 *     settings validation;
 *  8. `standalone-settings-host-test` — login page and host lifecycle;
 *  9. `standalone-package-test --sources-only` — source package inventory;
 * 10. `free-pool-test` (12/12) — the free pool watermark rules;
 * 11. `turn-accounting-test` (7) — usage accounting;
 * 12. `channel-network-test` (6/6) — channel network stubs;
 * 13. `standalone-model-operation-test` — model operation guards.
 *
 * Excluded on purpose (recorded, not silently dropped):
 *  - `channel-pack-test --source` and the queue-rotation/storage-compat
 *    verifiers behind it import the upstream-private `@deepseek-ai/*`
 *    packages (cordis, dsh-llm, dsh-credentials, schemastery, dsh-agent),
 *    which this project never installs by design (README known pitfalls).
 *    Queue/rotation behavior is instead exercised live by the embedded
 *    service (rate-limit queue, cooldown, chain backoff — observed in the
 *    emulator smoke routing chain) and the standing-service logs;
 *  - `auto-checkin-tick-test` needs the typescript@5 `transpileModule`
 *    JS API; this repo pins typescript@7 (native) which dropped it. 签到
 *    feedback is covered by the credits UI checks above and the tick loop
 *    itself runs in the shipped service (startup log shows the pass);
 *  - `standalone-login-ui-test` needs a Playwright browser download; login
 *    UI behavior is covered by standalone-settings-host/standalone-frontend.
 *
 * Device-level proof: the emulator smoke asserts `capabilities.accountChannels`
 * and `capabilities.eac` on the live /health of the installed APK.
 *
 * prepare-ofm-node-project.mjs copies upstream-reference verbatim, so these
 * checks run against exactly the code the APK ships. Offline by design.
 *
 * Prints one `[account-channels] ... ok` line per suite and the final
 * `ACCOUNT_CHANNELS_CHECKS_PASSED` marker for the vitest wrapper.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor < 24) {
  // package.json engines is >=24 and CI plus the embedded runtime are Node 24;
  // upstream's standalone suites rely on newer Node internals (e.g. undici).
  console.error(`[check] Node >= 24 required by package.json engines, running ${process.versions.node}`);
  process.exit(1);
}

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const scripts = path.join(root, 'upstream-reference', 'dsh-our-free-model', 'scripts');
const ok = (line) => console.log(`[account-channels] ${line} ok`);

const run = (name, args = []) => execFileSync(process.execPath, [path.join(scripts, name), ...args], {
  cwd: root, encoding: 'utf8', timeout: 180_000,
});

const pack = run('channel-pack-test.mjs');
assert.match(pack, /refresh RPC: all 10 providers pass exact ref\/pool\/id/);
assert.match(pack, /actual channel page: 10 account cards, OpenCode and unsupported providers removed/);
assert.match(pack, /retained OFM anonymous lane: model listing and streaming with no account/);
ok('channel-pack-test: ten-provider pack, refresh RPC, credits UI, OAuth, anonymous lane');

const login = run('channel-login-test.mjs');
assert.match(login, /slow same-transport status requests still publish while polling overlaps/);
ok('channel-login-test: status generation, polling overlap, stale-completion fencing');

const gate = run('channel-pack-gate-test.mjs');
assert.match(gate, /all channel-pack gate checks passed/);
ok('channel-pack-gate-test: pack gate contract');

const channels = run('standalone-channels-test.mjs');
assert.match(channels, /standalone-channels: 15\/15 checks passed/);
assert.match(channels, /十个真实渠道注册/);
assert.match(channels, /EAC 原 GitHub 登录、签名、用户 token、清单及退出链路可用/);
assert.match(channels, /账号轮询完成后凭据只在后端落盘/);
assert.match(channels, /真实 Cline \/ Loomy 适配器非流式、SSE、Responses、工具及用量链路/);
ok('standalone-channels-test: 15/15 — ten channels, adapters, credentials, EAC chain');

const standalone = run('standalone-test.mjs');
assert.match(standalone, /standalone: 24\/24 checks passed/);
ok('standalone-test: 24/24 standalone service surface');

const management = run('standalone-management-test.mjs');
assert.match(management, /standalone-management: 20\/20 checks passed/);
ok('standalone-management-test: 20/20 management and library');

const frontend = run('standalone-frontend-test.mjs');
assert.match(frontend, /standalone-frontend: 资源登记、四页面分包、模型筛选/);
ok('standalone-frontend-test: channel filter, page bundle, settings validation');

const settingsHost = run('standalone-settings-host-test.mjs');
assert.match(settingsHost, /登录页、连接页和宿主生命周期检查通过/);
ok('standalone-settings-host-test: login page and host lifecycle');

const source = run('standalone-package-test.mjs', ['--sources-only']);
assert.match(source, /Source package verification passed: 105 files/);
ok('standalone-package-test: source package inventory');

const pool = run('free-pool-test.mjs');
assert.match(pool, /12\/12 免费池核验通过/);
ok('free-pool-test: 12/12 free pool watermark rules');

const accounting = run('turn-accounting-test.mjs');
assert.match(accounting, /turn-accounting: 7 checks passed/);
ok('turn-accounting-test: 7 usage-accounting checks');

const network = run('channel-network-test.mjs');
assert.match(network, /channel-network: 6\/6 项通过/);
ok('channel-network-test: 6/6 channel network stubs');

run('standalone-model-operation-test.mjs');
ok('standalone-model-operation-test: exit 0 (assert-only suite)');

console.log('ACCOUNT_CHANNELS_CHECKS_PASSED');
