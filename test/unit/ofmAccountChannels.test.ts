// test/unit/ofmAccountChannels.test.ts
// The ten account channels are a security-and-persistence row: credentials
// must stay backend-only, pools must not leak across instances, OAuth must
// settle correctly, and the anonymous OFM lane must survive with zero
// accounts. The embedded service ships upstream's channel pack verbatim, so
// the offline proof runs upstream's own suites; the device smoke asserts the
// accountChannels/eac capability flags on the installed APK's /health.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');

describe('ten account channels and pools (embedded service)', () => {
    it('passes the offline pack, login, channels and pool suites', () => {
        const output = execFileSync(process.execPath, ['dev/ci/ofm-account-channels-check.mjs'], {
            cwd: root,
            encoding: 'utf8',
            timeout: 300_000,
        });
        expect(output).toContain('channel-pack-test: ten-provider pack, refresh RPC, credits UI, OAuth, anonymous lane');
        expect(output).toContain('channel-login-test: status generation, polling overlap, stale-completion fencing');
        expect(output).toContain('standalone-channels-test: 15/15 — ten channels, adapters, credentials, EAC chain');
        expect(output).toContain('standalone-test: 24/24 standalone service surface');
        expect(output).toContain('free-pool-test: 12/12 free pool watermark rules');
        expect(output).toContain('turn-accounting-test: 7 usage-accounting checks');
        expect(output).toContain('ACCOUNT_CHANNELS_CHECKS_PASSED');
    }, 330_000);
});
