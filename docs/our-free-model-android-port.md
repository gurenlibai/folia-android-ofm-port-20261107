# Our Free Model Android port: scope and verification

This is a work-in-progress compatibility project, **not a complete port** of dsh-our-free-model. The copied upstream reference is under `upstream-reference/dsh-our-free-model`; its MIT license is included there. The Windows-only engine binary and bundled binary parts are omitted from that reference. The Folia project retains its own AGPL license.

## Capability matrix

| Upstream feature | Current Android state | Remaining work |
| --- | --- | --- |
| Kilo free model catalog and chat | Experimental non-streaming catalog/chat, model selection, Folia theme and lyric-segmentation integration | Validate both user-facing flows on Android, upstream error/availability changes, full original Kilo model controls and retry behavior |
| OpenCode anonymous lane | Implemented + verified: opencode2api request shaping (canonical session identity, v2 header set, 32000 completion ceiling) over the Android Node transport (`OUR_FREE_MODEL_FREE_TRANSPORT=node`, no Bun in the app sandbox); catalog exposes the pinned free id `deepseek-v4.1-flash-free`; the emulator smoke requires either a real completion or OpenCode's own verbatim `RATE_LIMIT` verdict — region and quota gates pass through untouched, never bypassed; offline contract in `test/unit/ofmOpenCodeLane.test.ts` | — |
| Account channels (LobsterAI, Qoder variants, TRAE, Cline, Loomy, Raccoon, MiniMax Code, ZCode, Gemini) | Not ported | Android-compatible login, secure credential storage, OAuth redirects, account pools, quotas and tests per provider |
| EAC | Not ported | Upstream describes it as desktop-host restricted and server-authorized; do not bypass host or server authorization |
| Third-party aggregate providers | Folia already has a separate generic OpenAI-compatible provider, not plugin-equivalent | Registry, provider-specific auth, discovery, enablement and model lists |
| Combos and routing | Implemented + verified (core): embedded service ships the upstream combo core verbatim — named chains, five strategies (fallback, round-robin, smart, usage, pace), nested chains with cycle fail-closed and referenced-group removal guards, capability-intersection capacities, quota-aware ordering, and the streaming commit rule (thinking never commits; visible text commits; in-stream quota walls advance). Proven offline by `dev/ci/ofm-combo-routing-check.mjs` (upstream combo-advance + quota-routing suites, 24 checks) wrapped by `test/unit/ofmComboRouting.test.ts`; live chain dispatch asserted by the emulator smoke (completion or the chain's own aggregated exhaustion); Folia's browser-port core stays covered against the upstream oracle | Strategy-editing UI flow verification (rides the served management console; closes with the plugin-UI row) |
| Local OpenAI/Anthropic gateway and LAN relay | Not ported | Native service lifecycle, protocol adapters, authentication, loop prevention, foreground/background behavior and security review |
| Statistics, logs and dashboard | Not ported | Privacy-preserving local storage, token/latency counters, charts and provider error classification |
| Token optimization and tool handling | Not ported | Tool protocol handling, compression, prompt modes and equivalence tests |
| Announcements, update and hot reload | Not ported | Android-safe update and integrity design; APK update cannot be treated as desktop plugin replacement |
| Eleven-page plugin UI | Not ported | Accessible Android UI and provider/account settings integration |

## Validation and constraints

- `.github/workflows/android-port-ci.yml` runs TypeScript, full unit tests, Android debug build, and emulator installation/startup. The native-AI smoke check and the embedded-OFM smoke check both exercise real network access with synthetic messages (service readiness, health, catalog, non-stream chat, native SSE, mid-stream cancellation, and the OpenCode free-lane contract); gateway uptime, quotas and regions can affect the result independently of the app.
- Upstream plugin components use Node APIs, filesystem, native/desktop assets and Cordis/DSH host interfaces, and `packages/standalone` requires Node 22.19+ or 24+. The port therefore runs the assembled service in the bundled Node 24 runtime from `@capawesome/capacitor-nodejs` — a separate process behind loopback HTTP with `public/nodejs/index.cjs` as the entry — not inside the WebView; the WebView only loads the upstream management UI through that loopback endpoint. Service lifecycle, catalog, chat and streaming are verified on CI emulator run 46226661648.
- A debug APK is not a release APK. Android update compatibility depends on signing identity and version code; the original Folia signing key is not available in this project.
- The legacy `createAiFetch()` Android bridge still buffers entire responses and has no cancellation or streaming; it only serves the pre-existing native AI path. OFM/gateway traffic does not use it: streaming and mid-stream cancellation go through `FoliaOfm.httpStream` / `FoliaOfm.cancelStream` (native SSE, smoke-verified).
- Credentials must not enter git, Actions logs, web bundles or diagnostic reports. Kilo prompts can be retained or used by upstream providers; the current UI warns users not to send sensitive content.
