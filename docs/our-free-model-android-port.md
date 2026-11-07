# Our Free Model Android port: scope and verification

This is a work-in-progress compatibility project, **not a complete port** of dsh-our-free-model. The copied upstream reference is under `upstream-reference/dsh-our-free-model`; its MIT license is included there. The Windows-only engine binary and bundled binary parts are omitted from that reference. The Folia project retains its own AGPL license.

## Capability matrix

| Upstream feature | Current Android state | Remaining work |
| --- | --- | --- |
| Kilo free model catalog and chat | Experimental non-streaming catalog/chat, model selection, Folia theme and lyric-segmentation integration | Validate both user-facing flows on Android, upstream error/availability changes, full original Kilo model controls and retry behavior |
| OpenCode anonymous lane | Not ported | Multiple protocol families, request shaping and persisted session identity; preserve upstream regional and access restrictions |
| Account channels (LobsterAI, Qoder variants, TRAE, Cline, Loomy, Raccoon, MiniMax Code, ZCode, Gemini) | Not ported | Android-compatible login, secure credential storage, OAuth redirects, account pools, quotas and tests per provider |
| EAC | Not ported | Upstream describes it as desktop-host restricted and server-authorized; do not bypass host or server authorization |
| Third-party aggregate providers | Folia already has a separate generic OpenAI-compatible provider, not plugin-equivalent | Registry, provider-specific auth, discovery, enablement and model lists |
| Combos and routing | Browser-compatible catalog/order core, plus experimental Kilo-only non-streaming fallback/rotation in settings, themes and segmentation | Multiple named/nested chains, cross-channel dispatch, remaining strategies in UI, streaming commit behavior and end-to-end validation |
| Local OpenAI/Anthropic gateway and LAN relay | Not ported | Native service lifecycle, protocol adapters, authentication, loop prevention, foreground/background behavior and security review |
| Statistics, logs and dashboard | Not ported | Privacy-preserving local storage, token/latency counters, charts and provider error classification |
| Token optimization and tool handling | Not ported | Tool protocol handling, compression, prompt modes and equivalence tests |
| Announcements, update and hot reload | Not ported | Android-safe update and integrity design; APK update cannot be treated as desktop plugin replacement |
| Eleven-page plugin UI | Not ported | Accessible Android UI and provider/account settings integration |

## Validation and constraints

- `.github/workflows/android-port-ci.yml` runs TypeScript, full unit tests, Android debug build, and emulator installation/startup. The native-AI smoke check exercises real network access with a synthetic message; gateway uptime, quotas and regions can affect the result independently of the app.
- A debug APK is not a release APK. Android update compatibility depends on signing identity and version code; the original Folia signing key is not available in this project.
- The existing `createAiFetch()` Android bridge buffers entire responses and does not implement cancellation or streaming. It is insufficient for full upstream gateway and streaming semantics without further design.
- Upstream plugin components use Node APIs, filesystem, native/desktop assets and Cordis/DSH host interfaces. The `packages/standalone` service still requires Node 22.19+ or 24+, so copying it into a Capacitor WebView is not a working Android port.
- Credentials must not enter git, Actions logs, web bundles or diagnostic reports. Kilo prompts can be retained or used by upstream providers; the current UI warns users not to send sensitive content.
