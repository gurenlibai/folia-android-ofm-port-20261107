/**
 * Static checks for the OpenCode anonymous lane exactly as Android runs it:
 * `OUR_FREE_MODEL_FREE_TRANSPORT=node` (no Bun exists in the app sandbox) plus
 * the opencode2api request shaping (session identity, v2 headers, body limits).
 *
 * Everything here is offline on purpose: free-tier quota, region answers and
 * gateway flakiness must never make these assertions flaky, and a live turn
 * belongs to the emulator smoke, not to the unit suite.
 *
 * Prints one `[opencode-lane] ... ok` line per check and a final
 * `OPENCODE_LANE_CHECKS_PASSED` marker for the vitest wrapper to assert on.
 */
import assert from 'node:assert/strict';
const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor < 24) {
  // package.json engines is >=24 and CI plus the embedded runtime are Node 24;
  // upstream's standalone suites rely on newer Node internals (e.g. undici).
  console.error(`[check] Node >= 24 required by package.json engines, running ${process.versions.node}`);
  process.exit(1);
}
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const upstreamSrc = path.join(root, 'upstream-reference', 'dsh-our-free-model', 'src');
const importUpstream = (rel) => import(pathToFileURL(path.join(upstreamSrc, rel)).href);

const { egressFetch } = await importUpstream('egress.js');
const identity = await importUpstream('o2a/identity.js');
const headers = await importUpstream('o2a/headers.js');
const body = await importUpstream('o2a/gateway-body.js');
const version = await importUpstream('o2a/version.js');

const ok = (line) => console.log(`[opencode-lane] ${line} ok`);

// --- transport selection: the Android contract -----------------------------
const savedEnv = { ...process.env };
const savedFetch = globalThis.fetch;
const calls = [];
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), init });
  return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
};

try {
  process.env.OUR_FREE_MODEL_FREE_TRANSPORT = 'node';
  calls.length = 0;
  const response = await egressFetch('https://opencode.ai/inference/anthropic/v1/messages', {
    method: 'POST', body: '{}', headers: { 'content-type': 'application/json' },
  });
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1, 'node transport must issue exactly one fetch');
  assert.equal(calls[0].url, 'https://opencode.ai/inference/anthropic/v1/messages');
  ok('transport=node walks the plain fetch path for the official free lane');

  process.env.OUR_FREE_MODEL_FREE_TRANSPORT = 'bogus';
  await assert.rejects(
    () => egressFetch('https://opencode.ai/inference/anthropic/v1/messages', { method: 'POST' }),
    /must be auto, bun, or node/,
  );
  ok('an unknown transport value is rejected before any request leaves');

  // Make every bun candidate miss: empty PATH/BUN_INSTALL/APPDATA and a HOME
  // without ~/.bun, plus an OUR_FREE_MODEL_BUN that does not exist.
  const emptyHome = fs.mkdtempSync(path.join(os.tmpdir(), 'ofm-no-home-'));
  process.env.OUR_FREE_MODEL_FREE_TRANSPORT = 'auto';
  process.env.OUR_FREE_MODEL_BUN = path.join(emptyHome, 'missing-bun');
  process.env.PATH = '';
  delete process.env.BUN_INSTALL;
  delete process.env.APPDATA;
  process.env.HOME = emptyHome;
  process.env.USERPROFILE = emptyHome;
  await assert.rejects(
    () => egressFetch('https://opencode.ai/inference/anthropic/v1/messages', { method: 'POST' }),
    /requires a local Bun executable/,
  );
  ok('transport=auto without a Bun executable fails fast with the documented message');

  process.env.OUR_FREE_MODEL_FREE_TRANSPORT = 'node';
  calls.length = 0;
  await egressFetch('https://example.com/health', { method: 'GET' });
  assert.equal(calls.length, 1, 'non-lane targets keep their fetch path');
  ok('non-OpenCode targets are untouched by the transport switch');
} finally {
  globalThis.fetch = savedFetch;
  for (const key of Object.keys(process.env)) delete process.env[key];
  Object.assign(process.env, savedEnv);
}

// --- session identity: the encoding upstream fingerprints ------------------
const sessionId = identity.canonicalSessionID('conversation-1');
assert.match(sessionId, identity.CANONICAL_SESSION_RE);
assert.equal(identity.isOfficialSessionID(sessionId), true);
assert.equal(identity.canonicalSessionID(sessionId), sessionId, 'official ids pass through verbatim');
const phase = identity.sessionPhaseMs(sessionId);
assert.notEqual(phase, null);
const ageMs = identity.phaseAgeMs(phase, Date.now());
assert.ok(ageMs >= 0 && ageMs <= identity.SESSION_TIMESTAMP_WINDOW_MS,
  `minted session date must sit inside the 30-day window, got ${ageMs}ms`);
ok(`canonical session ${sessionId} is official-shaped and dated inside the window`);

// --- v2 headers: what the gate fingerprints --------------------------------
const headerSet = headers.gatewayHeaders({ session: sessionId, project: 'global' });
assert.equal(headerSet.authorization, `Bearer ${version.ANONYMOUS_CREDENTIAL}`);
assert.equal(version.ANONYMOUS_CREDENTIAL, 'public');
assert.match(headerSet['user-agent'], /^opencode\/latest\/\d+\.\d+\.\d+\/cli$/);
assert.equal(headerSet['user-agent'], version.CLIENT_UA);
assert.equal(headerSet['x-opencode-project'], 'global');
assert.ok(/^[0-9a-f]{40}$/.test(headers.projectID('my workspace')), 'arbitrary projects hash to 40-hex');
assert.equal(headers.projectID('a'.repeat(40)), 'a'.repeat(40), 'git commits pass through');
const anthropicSet = headers.gatewayHeaders({ session: sessionId, anthropic: true });
assert.equal(anthropicSet['anthropic-beta'], 'interleaved-thinking-2025-05-14');
assert.ok(!('x-opencode-request' in headerSet), 'the v1-only header must never be sent');
ok('v2 header set carries the pinned credential, UA shape and project shape');

// --- body shaping: the fields a 2.x chat body always carries ---------------
const chatBody = { stream: true, messages: [] };
assert.equal(body.ensureChatUsage(chatBody, 'chat'), true);
assert.deepEqual(chatBody.stream_options, { include_usage: true });
assert.equal(body.ensureChatUsage(chatBody, 'chat'), false, 'idempotent');
assert.equal(body.ensureV2CompletionLimit(chatBody, 'chat'), true, 'a streamed chat body also gains the ceiling');
assert.equal(chatBody.max_completion_tokens, version.V2_COMPLETION_LIMIT);
const limitBody = { messages: [] };
assert.equal(body.ensureV2CompletionLimit(limitBody, 'chat'), true);
assert.equal(limitBody.max_completion_tokens, version.V2_COMPLETION_LIMIT);
assert.equal(version.V2_COMPLETION_LIMIT, 32000);
const keptBody = { messages: [], max_tokens: 512 };
assert.equal(body.ensureV2CompletionLimit(keptBody, 'chat'), false, 'an explicit ceiling is respected');
ok('chat bodies gain include_usage and the 32000 completion ceiling');

console.log('OPENCODE_LANE_CHECKS_PASSED');
