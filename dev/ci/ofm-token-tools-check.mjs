/**
 * Offline verification for token optimization and tool handling
 * (S4 gap-matrix item "Token optimization and tool handling — Tool protocol
 * handling, compression, prompt modes and equivalence tests"):
 *
 *  Compression / token savers:
 *   1. `prompt-saver-test`        — prompt families verbatim, injector reversible;
 *   2. `projection-test`          — context projection checks;
 *   3. `truncation-test`          — truncation checks;
 *   4. `local-optimize-test`      — the five local optimizations answer what
 *                                   they should, and only that;
 *   5. `rtk-test` + `rtk-shape-test` — the aggregated saver set (filters,
 *                                   wires, safety, stats; 63 shape checks);
 *   6. `fingerprint-test`         — request fingerprinting for reuse.
 *
 *  Prompt modes / effort:
 *   7. `effort-test`              — "the ladder is the budget";
 *   8. `sniff-test`               — body-sniffing decides, stream survives.
 *
 *  Tool protocol / wire:
 *   9. `wire-tool-alias-test`     — aliases, collisions, schema preservation,
 *                                  tool choice, history/result pairing, and
 *                                  streaming tool-call names restored for
 *                                  host dispatch;
 *  10. `free-lane-wire-test`      — wire checks on the free lane;
 *  11. `opencode-parity-test`     — parity of menus/effort passthrough.
 *
 *  Failure classes / equivalence:
 *  12. `route-test`               — failure table, cooldown contract, advance policy;
 *  13. `retry-safety-test`        — 8 failure shapes classified, retried, durable-log safe;
 *  14. `stream-failure-test`      — 80 checks on stream failure handling;
 *  15. `recovery-test`            — 132/132 recovery checks;
 *  16. `gateway-disconnect-test`  — 9/9 disconnect checks;
 *  17. `model-test-test`          — 9/9 model-test listing semantics;
 *  18. `model-test-probe-race-test` — probe race publishes newer verdicts;
 *  19. `model-test-finish-integration-test` — 11 checks: real local HTTP
 *                                  chat/Messages/Responses with durable failures;
 *  20. `picker-test`              — only what this egress can use is offered;
 *  21. `tui-test`                 — the lane works with no browser half.
 *
 * Privacy sanitization and latency stats live in the dashboard suite;
 * combo advance + quota routing live in the routing suite; the Anthropic
 * codec lives in the gateway suite.
 *
 * prepare-ofm-node-project.mjs copies upstream-reference verbatim, so these
 * checks run against exactly the code the APK ships. Offline by design.
 *
 * Prints one `[token-tools] ... ok` line per suite and the final
 * `TOKEN_TOOLS_CHECKS_PASSED` marker for the vitest wrapper.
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
const ok = (line) => console.log(`[token-tools] ${line} ok`);

const run = (name) => execFileSync(process.execPath, [path.join(scripts, name)], {
  cwd: root, encoding: 'utf8', timeout: 180_000,
});
const expectSentinel = (name, pattern, line) => {
  const output = run(name);
  assert.match(output, pattern);
  ok(line);
};

expectSentinel('prompt-saver-test.mjs', /prompt-saver-test: the prompt families are verbatim and the injector is reversible/,
  'prompt-saver: families verbatim, injector reversible');
expectSentinel('projection-test.mjs', /all projection checks passed/,
  'projection: all checks passed');
expectSentinel('truncation-test.mjs', /all truncation checks passed/,
  'truncation: all checks passed');
expectSentinel('local-optimize-test.mjs', /local-optimize-test: the five local optimizations answer what they should, and only that/,
  'local-optimize: five optimizations answer exactly what they should');
expectSentinel('rtk-test.mjs', /rtk: filters, wires, safety and stats all agree/,
  'rtk: filters, wires, safety, stats agree');
expectSentinel('rtk-shape-test.mjs', /63 checks; 0 failures/,
  'rtk-shape: 63 checks, 0 failures');
expectSentinel('fingerprint-test.mjs', /all fingerprint checks passed/,
  'fingerprint: all checks passed');
expectSentinel('effort-test.mjs', /effort: the ladder is the budget/,
  'effort: the ladder is the budget');
expectSentinel('sniff-test.mjs', /sniff: the body decides, and the stream survives looking at it/,
  'sniff: body decides, stream survives');
expectSentinel('wire-tool-alias-test.mjs', /PASS actual adapter streaming tool-call name restored for host dispatch/,
  'wire-tool-alias: aliases/collisions/schema/history + streaming names restored');
expectSentinel('free-lane-wire-test.mjs', /all wire checks passed/,
  'free-lane-wire: all wire checks passed');
expectSentinel('opencode-parity-test.mjs', /all opencode parity checks passed/,
  'opencode-parity: all parity checks passed');
expectSentinel('route-test.mjs', /route-test: the failure table, the cooldown contract and the advance policy agree/,
  'route: failure table, cooldown contract, advance policy agree');
expectSentinel('retry-safety-test.mjs', /retry-safety: all 8 failure shapes are classified, retried correctly, and durable-log safe/,
  'retry-safety: 8 failure shapes classified, retried, durable-log safe');
expectSentinel('stream-failure-test.mjs', /ℹ fail 0/,
  'stream-failure: 80 checks, 0 failures');
expectSentinel('recovery-test.mjs', /recovery: 132\/132 checks passed/,
  'recovery: 132/132 checks passed');
expectSentinel('gateway-disconnect-test.mjs', /9\/9 checks passed/,
  'gateway-disconnect: 9/9 checks passed');
expectSentinel('model-test-test.mjs', /ℹ fail 0/,
  'model-test: 9/9 listing semantics');
expectSentinel('model-test-probe-race-test.mjs', /a probe actually begun after manual completion may publish a newer verdict/,
  'model-test-probe-race: later probe verdicts publish');
expectSentinel('model-test-finish-integration-test.mjs', /11 checks passed/,
  'model-test-finish-integration: 11 checks over real local HTTP');
expectSentinel('picker-test.mjs', /picker: only what this egress can use is offered/,
  'picker: only usable egress models offered');
expectSentinel('tui-test.mjs', /tui: the lane works with no browser half/,
  'tui: lane works without browser half');

console.log('TOKEN_TOOLS_CHECKS_PASSED');
