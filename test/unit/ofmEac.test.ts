// test/unit/ofmEac.test.ts
// EAC is the authorization row: server-authorized seals, host-restricted
// login, cancellation that never resurrects a late token, and abort
// semantics that never touch the network after a pre-abort. The embedded
// service ships upstream's EAC lane verbatim, so the offline proof runs
// upstream's own suites; the device smoke asserts capabilities.eac on the
// installed APK. The standing rule: never bypass EAC server authorization
// or host restrictions — these tests verify the fences.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');

describe('EAC server authorization (embedded service)', () => {
    it('passes the offline auth, login, seal and abort suites', () => {
        const output = execFileSync(process.execPath, ['dev/ci/ofm-eac-check.mjs'], {
            cwd: root,
            encoding: 'utf8',
            timeout: 300_000,
        });
        expect(output).toContain('eac-auth-test: OAuth fences, IP slots, no leaked slots, 503 without credentials');
        expect(output).toContain('eac-login-test: host routes, cancellation, committed-login honesty');
        expect(output).toContain('mint-eac-seal-test: seal round trip, tamper, no-overwrite, host gate');
        expect(output).toContain('eac-abort-test: pre-abort, no socket allocation, live signal (3/3; proxy case excluded)');
        expect(output).toContain('EAC_CHECKS_PASSED');
    }, 330_000);
});
