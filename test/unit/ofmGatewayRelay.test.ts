// test/unit/ofmGatewayRelay.test.ts
// The gateway row is a security row: an OpenAI-compatible surface, an
// Anthropic Messages surface, LAN relays that must default to loopback/off,
// and an auth fence that must refuse unauthenticated callers on both
// protocols with loop prevention on the relay hops. The embedded service
// ships upstream's gateway and relay code verbatim, so the offline proof runs
// upstream's own suites; the device-level 401 fence and a live Anthropic
// completion ride the emulator smoke.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');

describe('local gateway and LAN relays (embedded service)', () => {
    it('passes the offline codec, relay security and LAN-default checks', () => {
        const output = execFileSync(process.execPath, ['dev/ci/ofm-gateway-relay-check.mjs'], {
            cwd: root,
            encoding: 'utf8',
            timeout: 180_000,
        });
        expect(output).toContain('anthropic-test: Messages codec request/response and streaming lifecycle');
        expect(output).toContain('chan-relay-test: credential fence, loop prevention, off-switch');
        expect(output).toContain('standalone-lan-test: LAN defaults off, loopback management, all binds 127.0.0.1');
        expect(output).toContain('forward-boot-test: forward port binds without waiting on the network');
        expect(output).toContain('GATEWAY_RELAY_CHECKS_PASSED');
    }, 200_000);
});
