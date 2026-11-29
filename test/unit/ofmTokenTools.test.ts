// test/unit/ofmTokenTools.test.ts
// Token optimization and tool handling are equivalence rows: compression
// must be reversible where promised, tool-call names must round-trip
// through aliasing, and every failure shape must classify and retry the
// same way the upstream routers do. The embedded service ships upstream's
// savers and wire code verbatim, so the offline proof runs upstream's own
// suites (22 of them); live behavior rides the smoke's streaming checks.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');

describe('token optimization and tool handling (embedded service)', () => {
    it('passes the saver, wire, failure-class and equivalence suites', () => {
        const output = execFileSync(process.execPath, ['dev/ci/ofm-token-tools-check.mjs'], {
            cwd: root,
            encoding: 'utf8',
            timeout: 600_000,
        });
        expect(output).toContain('prompt-saver: families verbatim, injector reversible');
        expect(output).toContain('wire-tool-alias: aliases/collisions/schema/history + streaming names restored');
        expect(output).toContain('retry-safety: 8 failure shapes classified, retried, durable-log safe');
        expect(output).toContain('recovery: 132/132 checks passed');
        expect(output).toContain('model-test-finish-integration: 11 checks over real local HTTP');
        expect(output).toContain('rtk-shape: 63 checks, 0 failures');
        expect(output).toContain('TOKEN_TOOLS_CHECKS_PASSED');
    }, 630_000);
});
