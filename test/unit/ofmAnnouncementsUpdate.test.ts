// test/unit/ofmAnnouncementsUpdate.test.ts
// Announcements and updates are trust rows: numbers on cards must be real
// or absent, integrity digests must hold behind update prompts, and the
// Android copy must state the APK path instead of desktop hot reload. The
// embedded service ships upstream's feed/updater code verbatim, so the
// offline proof runs upstream's own suites; the Android-update design is
// asserted in the matrix row and the in-app 插件升级 page copy.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');

describe('announcements, update and hot-reload posture (embedded service)', () => {
    it('passes the feed, picks, trust, updater, upgrade-UI and client-lint suites', () => {
        const output = execFileSync(process.execPath, ['dev/ci/ofm-announcements-update-check.mjs'], {
            cwd: root,
            encoding: 'utf8',
            timeout: 300_000,
        });
        expect(output).toContain('feed-test: announcement feed surfaces');
        expect(output).toContain('picks-test: numbers real or absent, never invented');
        expect(output).toContain('trust-test: integrity checks behind update prompts');
        expect(output).toContain('upgrade-ui-test: 24 upgrade UI and host checks');
        expect(output).toContain('client-lint: 769 copy keys, 210 style rules');
        expect(output).toContain('ANNOUNCEMENTS_CHECKS_PASSED');
    }, 330_000);
});
